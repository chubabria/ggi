// გამომცემლების მეილები: კვირის შერჩევა ყველა დამტკიცებულ (არა-დემო) გამომცემელს, ვისაც მეილი არ გამოურთავს, და
// შეტყობინებები დეველოპერებს (pitch დამტკიცდა, დაბრუნდა, გაიგზავნა, გამომცემელმა უპასუხა).
// რა გაიგზავნა, ბაზა ინახავს (pitch_deliveries.emailed_at, notifications.email_state); რეპოში ფაილი არ იწერება.
// ლოგიკა: scripts/lib/publisher-digest.mjs (runDigest). საიტის გვერდები, რომლებზეც მეილის ბმულები მიდის:
// /publishers/answer/?t=…&a=…, /publishers/manage/?t=…, /publishers/cabinet/, /dev/.
//
// სჭირდება (GitHub-ის secrets/variables; რომელიმეს გარეშე მეილი არ იგზავნება):
//   SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY   ბაზა (service_role გასაღები საიდუმლოა!)
//   SITE_URL, RESEND_API_KEY, MAIL_FROM       საიტის მისამართი და მეილის სერვისი (დომენი Resend-ში დადასტურებული)
//
// გაშვება:  node scripts/publisher-digest.mjs         (აგზავნის და ბაზაში ინიშნავს)
//           node scripts/publisher-digest.mjs --dry   (მხოლოდ ითვლის; ბაზაში არაფერს წერს)
// საცდელი მეილი: NOTIFY_TEST=1 და NOTIFY_TEST_TO=<მისამართი> — ერთი ნიმუში მხოლოდ ამ მისამართზე; ბაზას არ ეხება.
// მისამართები ლოგში არ იწერება.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parse } from 'yaml';
import { runDigest, sampleDigest } from './lib/publisher-digest.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const dir = path.join(here, '..', 'src', 'content', 'games');
const env = process.env;
const games = Object.fromEntries(fs.readdirSync(dir).filter((f) => f.endsWith('.md')).map((f) => {
  const m = /^---\r?\n([\s\S]*?)\r?\n---/.exec(fs.readFileSync(path.join(dir, f), 'utf8'));
  const data = m ? parse(m[1]) : {};
  return [f.replace(/\.md$/, ''), { name: data?.name || f.replace(/\.md$/, '') }];
}));

if (env.NOTIFY_TEST === '1') {
  const lack = ['RESEND_API_KEY', 'MAIL_FROM', 'NOTIFY_TEST_TO'].filter((k) => !env[k]);
  if (lack.length) { console.error(`::error::საცდელი მეილისთვის აკლია: ${lack.join(', ')}.`); process.exit(1); }
  const mail = sampleDigest(env.SITE_URL || 'https://ggi.ge', 'en');
  const r = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { authorization: `Bearer ${env.RESEND_API_KEY}`, 'content-type': 'application/json' },
    body: JSON.stringify({ from: env.MAIL_FROM, to: [env.NOTIFY_TEST_TO], subject: mail.subject, html: mail.html, text: mail.text }),
    signal: AbortSignal.timeout(20000),
  });
  if (!r.ok) { console.error(`::error::საცდელი მეილი ვერ გაიგზავნა: HTTP ${r.status}`); process.exit(1); }
  console.log('საცდელი მეილი გაიგზავნა.');
  process.exit(0);
}

try {
  await runDigest({ env, games, dry: process.argv.includes('--dry') });
} catch (e) {
  console.error(`::error::ბაზა არ პასუხობს (${e.message}). შემდეგ გაშვებაზე ხელახლა სცდის.`);
  process.exit(1);
}
