// აგზავნის წერილებს, რომლებზეც ადმინმა /admin/games/-ზე „გაგზავნე“ ან „შეახსენე“ დააჭირა. სხვა არაფერს: რიგს მხოლოდ ეს დაჭერა ავსებს.
// ეშვება .github/workflows/studio-letters.yml-დან. მისამართები და ტექსტი ლოგში არ იწერება (რეპო საჯაროა).
//
// სჭირდება: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, SITE_URL, RESEND_API_KEY, MAIL_FROM. LETTERS_REPLY_TO არასავალდებულოა.
import { letterMail } from '../src/lib/studio-letters.js';

const env = process.env;
const lack = ['SUPABASE_URL', 'SUPABASE_SERVICE_ROLE_KEY', 'SITE_URL', 'RESEND_API_KEY', 'MAIL_FROM'].filter((k) => !env[k]);
if (lack.length) { console.log(`წერილები არ იგზავნება, აკლია: ${lack.join(', ')}.`); process.exit(0); }

async function rpc(fn, body = {}) {
  const res = await fetch(`${env.SUPABASE_URL.replace(/\/+$/, '')}/rest/v1/rpc/${fn}`, {
    method: 'POST', headers: { apikey: env.SUPABASE_SERVICE_ROLE_KEY, authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`, 'content-type': 'application/json' },
    body: JSON.stringify(body), signal: AbortSignal.timeout(20000),
  });
  if (res.status === 404) return null; // მიგრაცია 027 ჯერ არ გაშვებულა
  if (!res.ok) throw new Error(`${fn}: HTTP ${res.status}`);
  const text = await res.text();
  return text ? JSON.parse(text) : null;
}
async function send(letter) {
  const mail = letterMail(letter, env.SITE_URL);
  const res = await fetch('https://api.resend.com/emails', {
    // Idempotency-Key: თუ გაგზავნის მერე ბაზაში ჩანიშვნა ჩავარდა, შემდეგი გაშვება იგივე წერილს მეორედ არ გააგზავნის (Resend 24 საათს ახსოვს).
    method: 'POST', headers: { authorization: `Bearer ${env.RESEND_API_KEY}`, 'content-type': 'application/json', 'idempotency-key': `letter-${letter.id}-${letter.kind}-${letter.at ?? ''}` },
    body: JSON.stringify({ from: env.MAIL_FROM, to: [letter.to], subject: mail.subject, html: mail.html, text: mail.text, ...(env.LETTERS_REPLY_TO ? { reply_to: env.LETTERS_REPLY_TO } : {}) }),
    signal: AbortSignal.timeout(20000),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
}

const queue = await rpc('letters_queued');
if (!queue?.length) console.log('გასაგზავნი წერილი არ არის.');
let failed = 0;
for (const letter of queue ?? []) {
  let ok = true;
  try { await send(letter); } catch (e) { ok = false; failed++; console.error(`::error::წერილი ვერ გაიგზავნა (${letter.id}): ${e.message}`); }
  await rpc('letter_emailed', { p_id: letter.id, p_ok: ok });
  if (ok) console.log(`გაიგზავნა: ${letter.id} (${letter.kind}).`);
}
if (failed) process.exitCode = 1;
