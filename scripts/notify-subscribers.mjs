// სტუდიის გამომწერებს უგზავნის მეილს, როცა სტუდიაზე ახალი თამაში, ვაკანსია, ინტერვიუ ან ვიდეო რევიუ ჩნდება.
// რა იყო ნანახი ბოლო გაშვებაზე, ინახება scripts/notify-state.json-ში; ახალი = რაც იქ არ არის.
//
// სჭირდება (GitHub-ის secrets/variables; რომელიმეს გარეშე მეილი არ იგზავნება, მხოლოდ მდგომარეობა ინიშნება):
//   SITE_URL                    გამოქვეყნებული საიტის მისამართი, მაგ. https://ggi.ge
//   SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY   მისამართების წასაკითხად (service_role გასაღები საიდუმლოა!)
//   RESEND_API_KEY, MAIL_FROM   მეილის გამგზავნი სერვისი (resend.com) და გამგზავნის მისამართი
//
// გაშვება:  node scripts/notify-subscribers.mjs         (აგზავნის და ინახავს მდგომარეობას)
//           node scripts/notify-subscribers.mjs --dry   (მხოლოდ აჩვენებს, რა გაიგზავნებოდა)
// საცდელი მეილი: NOTIFY_TEST=1 და NOTIFY_TEST_TO=<მისამართი> — ერთი ნიმუში მხოლოდ ამ მისამართზე;
//           გამომწერებს და მდგომარეობას არ ეხება. NOTIFY_TEST_LANG=en: ნიმუში ინგლისურად (ნაგულისხმევი ქართული).
// მეილის ენა = წევრის ენა (profiles.lang; studio_subscribers()-ის lang სვეტი, მიგრაცია 024). ინგლისური მეილის
//           ბმულები /en/ გვერდებზე მიდის, გაუქმებაც /en/unsubscribe/-ზე. GitHub-ზე: Actions → Subscriber emails → Run workflow → test.
// მისამართები ლოგში არ იწერება.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parse } from 'yaml';
import { snapshot, diff, plan, sampleEmail } from './lib/notify.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(here, '..');
const STATE = path.join(here, 'notify-state.json');
const DRY = process.argv.includes('--dry');
const env = process.env;

const front = (dir) => fs.readdirSync(path.join(root, 'src', 'content', dir)).filter((f) => f.endsWith('.md')).map((f) => {
  const m = /^---\r?\n([\s\S]*?)\r?\n---/.exec(fs.readFileSync(path.join(root, 'src', 'content', dir, f), 'utf8'));
  return { slug: f.replace(/\.md$/, ''), ...(m ? parse(m[1]) : {}) };
});
const readJson = (file, fallback) => { try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return fallback; } };

const siteUrl = env.SITE_URL || 'https://ggi.ge';
async function send(m) {
  const r = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { authorization: `Bearer ${env.RESEND_API_KEY}`, 'content-type': 'application/json' },
    body: JSON.stringify({ from: env.MAIL_FROM, to: [m.to], subject: m.subject, html: m.html, text: m.text, headers: { 'List-Unsubscribe': `<${m.unsubscribeUrl}>` } }),
    signal: AbortSignal.timeout(20000),
  });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
}
const blocked = readJson(path.join(root, 'src', 'data', 'blocked-games.json'), []);
const snap = snapshot({ studios: front('studios'), games: front('games').map((g) => ({ ...g, blocked: blocked.includes(g.slug) })), jobs: readJson(path.join(root, 'src', 'data', 'jobs.json'), []) }, siteUrl);
if (env.NOTIFY_TEST === '1') {
  const lack = ['RESEND_API_KEY', 'MAIL_FROM', 'NOTIFY_TEST_TO'].filter((k) => !env[k]);
  if (lack.length) { console.error(`::error::საცდელი მეილისთვის აკლია: ${lack.join(', ')}.`); process.exit(1); }
  const mail = sampleEmail(snap, siteUrl, env.NOTIFY_TEST_LANG);
  if (!mail) { console.error('::error::კატალოგში ნიმუშისთვის არაფერია.'); process.exit(1); }
  try { await send({ to: env.NOTIFY_TEST_TO, ...mail }); console.log('საცდელი მეილი გაიგზავნა.'); } catch (e) { console.error(`::error::საცდელი მეილი ვერ გაიგზავნა: ${e.message}`); process.exit(1); }
  process.exit(0);
}
const { news, next } = diff(readJson(STATE, { studios: {} }), snap);
const count = Object.values(news).reduce((n, s) => n + s.items.length, 0);
console.log(`სტუდიები: ${Object.keys(snap).length}. სიახლე: ${count} (${Object.keys(news).length} სტუდიაზე).`);
for (const [slug, s] of Object.entries(news)) for (const i of s.items) console.log(`  ${slug}: ${i.type} — ${i.title}`);

const missing = ['SITE_URL', 'SUPABASE_URL', 'SUPABASE_SERVICE_ROLE_KEY', 'RESEND_API_KEY', 'MAIL_FROM'].filter((k) => !env[k]);
let failed = 0;
if (!count) {
  console.log('გასაგზავნი არაფერია.');
} else if (missing.length) {
  console.log(`მეილი არ იგზავნება, აკლია: ${missing.join(', ')}.`);
} else {
  const res = await fetch(`${env.SUPABASE_URL.replace(/\/+$/, '')}/rest/v1/rpc/studio_subscribers`, {
    method: 'POST',
    headers: { apikey: env.SUPABASE_SERVICE_ROLE_KEY, authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`, 'content-type': 'application/json' },
    body: '{}', signal: AbortSignal.timeout(20000),
  });
  if (!res.ok) { console.error(`::error::გამომწერების სია ვერ წაიკითხა (HTTP ${res.status}). მდგომარეობა არ შეცვლილა: შემდეგ გაშვებაზე ხელახლა სცდის.`); process.exit(1); }
  const mails = plan(news, await res.json(), siteUrl);
  console.log(`გასაგზავნია ${mails.length} მეილი (ინგლისურად ${mails.filter((m) => m.lang === 'en').length}).`);
  for (const m of mails) {
    if (DRY) continue;
    try { await send(m);
    } catch (e) { failed += 1; console.log(`::warning::მეილი ვერ გაიგზავნა (${m.studio}): ${e.message}`); }
    await new Promise((ok) => setTimeout(ok, 600)); // ნელა, რომ სერვისის ლიმიტს არ გადავაცდეთ
  }
  console.log(`გაიგზავნა ${mails.length - failed}, ვერ გაიგზავნა ${failed}.`);
}

if (DRY) console.log('--dry: მდგომარეობა არ შენახულა.');
else fs.writeFileSync(STATE, `${JSON.stringify(next, null, 1)}\n`);
