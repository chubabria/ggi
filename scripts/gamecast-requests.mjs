// gamecast.ge-ის ახალი მოთხოვნები (gc_requests, emailed_at ცარიელია) → თითო მეილი მფლობელს.
// პასუხი („Reply“) პირდაპირ მომთხოვნთან მიდის. სახელი, მისამართი და ტექსტი ლოგში არ იწერება: რეპო საჯაროა.
// სჭირდება: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, RESEND_API_KEY, MAIL_FROM, MAIL_TO.
const env = process.env;
const lack = ['SUPABASE_URL', 'SUPABASE_SERVICE_ROLE_KEY', 'RESEND_API_KEY', 'MAIL_FROM', 'MAIL_TO'].filter((k) => !env[k]);
if (lack.length) { console.error(`::error::აკლია: ${lack.join(', ')}.`); process.exit(1); }

const KINDS = { recording: 'ეპიზოდის ჩაწერა', partnership: 'პარტნიორობა', other: 'სხვა' };
const db = (path, init = {}) => fetch(`${env.SUPABASE_URL}/rest/v1/${path}`, {
  ...init,
  headers: { apikey: env.SUPABASE_SERVICE_ROLE_KEY, authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`, 'content-type': 'application/json' },
  signal: AbortSignal.timeout(20000),
});
const oneLine = (s) => s.replace(/[\r\n]+/g, ' ').trim();

const r = await db('gc_requests?select=*&emailed_at=is.null&order=created_at.asc&limit=50');
if (!r.ok) { console.error(`::error::ბაზა არ პასუხობს: HTTP ${r.status}`); process.exit(1); }
const list = await r.json();
let failed = 0;

for (const q of list) {
  const from = env.MAIL_FROM.match(/<([^>]+)>/)?.[1] || env.MAIL_FROM;
  const who = q.org ? `${q.name}, ${q.org}` : q.name;
  const m = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { authorization: `Bearer ${env.RESEND_API_KEY}`, 'content-type': 'application/json', 'idempotency-key': `gc-request-${q.id}` },
    body: JSON.stringify({
      from: `GameCast <${from}>`,
      to: [env.MAIL_TO],
      reply_to: q.contact,
      subject: oneLine(`GameCast: ${KINDS[q.kind] || q.kind} — ${who}`),
      text: `${who}\n${q.contact}\n\n${q.message}\n\n—\nყველა მოთხოვნა: https://gamecast.ge/admin/`,
    }),
    signal: AbortSignal.timeout(20000),
  });
  if (!m.ok) { failed += 1; console.error(`::error::მეილი ვერ გაიგზავნა: HTTP ${m.status}`); continue; }
  const u = await db(`gc_requests?id=eq.${q.id}`, { method: 'PATCH', body: JSON.stringify({ emailed_at: new Date().toISOString() }) });
  if (!u.ok) { failed += 1; console.error(`::error::ჩანიშვნა ვერ მოხერხდა: HTTP ${u.status}`); }
}
console.log(`ახალი მოთხოვნა: ${list.length}, შეცდომა: ${failed}.`);
if (failed) process.exit(1);
