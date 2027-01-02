// აგზავნის გამომცემლის განაცხადის წერილებს (მიგრაცია 029-ის რიგი). ლოგიკა და ტექსტი: scripts/lib/publisher-letters.mjs.
// ეშვება .github/workflows/publisher-letters.yml-დან. მისამართები ლოგში არ იწერება (რეპო საჯაროა).
//
// სჭირდება: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, SITE_URL, RESEND_API_KEY, MAIL_FROM.
// TEAM_MAIL_TO: ვის მიუვა „ახალი განაცხადია“ (მძიმით რამდენიმეც). PUBLISHER_REPLY_TO არასავალდებულოა.
// საცდელი: NOTIFY_TEST=1 და NOTIFY_TEST_TO=<მისამართი> — ხუთივე ნიმუში მხოლოდ ამ მისამართზე; ბაზას არ ეხება.
import { runLetters, sampleLetters } from './lib/publisher-letters.mjs';

const env = process.env;
if (env.NOTIFY_TEST === '1') {
  const lack = ['RESEND_API_KEY', 'MAIL_FROM', 'NOTIFY_TEST_TO'].filter((k) => !env[k]);
  if (lack.length) { console.error(`::error::საცდელი მეილისთვის აკლია: ${lack.join(', ')}.`); process.exit(1); }
  for (const m of sampleLetters(env.SITE_URL || 'https://ggi.ge', { canReply: Boolean(env.PUBLISHER_REPLY_TO) })) {
    const r = await fetch('https://api.resend.com/emails', {
      method: 'POST', headers: { authorization: `Bearer ${env.RESEND_API_KEY}`, 'content-type': 'application/json' },
      body: JSON.stringify({ from: env.MAIL_FROM, to: [env.NOTIFY_TEST_TO], subject: m.subject, html: m.html, text: m.text }), signal: AbortSignal.timeout(20000),
    });
    if (!r.ok) { console.error(`::error::საცდელი მეილი ვერ გაიგზავნა: HTTP ${r.status}`); process.exit(1); }
    await new Promise((done) => setTimeout(done, 600));
  }
  console.log('საცდელი წერილები გაიგზავნა.');
} else {
  try {
    const { failed } = await runLetters({ env });
    if (failed) process.exitCode = 1;
  } catch (e) {
    console.error(`::error::ბაზა არ პასუხობს (${e.message}). შემდეგ გაშვებაზე ხელახლა სცდის.`);
    process.exitCode = 1;
  }
}
