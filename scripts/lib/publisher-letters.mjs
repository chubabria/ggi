// გამომცემლის განაცხადის წერილები: „მივიღეთ“ და „კატალოგში ხარ“ გამომცემელს, „ახალი განაცხადია“ გუნდს.
// სუფთა ფუნქციები + runLetters (ქსელი მხოლოდ გადაცემული fetch-ით), რომ ტესტმა სრულად შეამოწმოს.
// რიგს ბაზა ავსებს (მიგრაცია 029); ერთი წერილი ერთხელ იგზავნება. წერილის ენა განაცხადის ფორმის ენაა.
import { PLATFORMS, labels, placeText } from '../../src/lib/publishers.js';
import { genreLabels } from '../../src/lib/genres.js';
import { NEEDS, missing, cabinetUrl } from './publisher-digest.mjs';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const EMAIL = /^[^\s@<>,;"'\\]+@[^\s@<>,;"'\\]+\.[^\s@<>,;"'\\]+$/;
const root = (siteUrl) => String(siteUrl || '').replace(/\/+$/, '');
export const listingUrl = (siteUrl, slug, lang) => `${root(siteUrl)}${lang === 'en' ? '/en' : ''}/publishers/view/?s=${encodeURIComponent(slug)}`;
export const queueUrl = (siteUrl) => `${root(siteUrl)}/admin/#queue/publishers`;
// გუნდის მისამართები: ერთი ან რამდენიმე, მძიმით.
export const teamList = (v) => String(v ?? '').split(',').map((s) => s.trim()).filter((s) => EMAIL.test(s));

const T = {
  ka: {
    received: {
      subject: 'GGI: განაცხადი მივიღეთ', title: 'განაცხადი მივიღეთ',
      text: ['ggi.ge-ზე ამ მისამართით გამომცემლის განაცხადი მოგვივიდა.', 'GGI-ის გუნდი გადაამოწმებს, ჩვეულებრივ 2–3 დღეში. დადასტურებისას წერილს მოგწერთ.', 'თუ განაცხადი შენ არ გაგიგზავნია, ეს წერილი წაშალე: დადასტურებამდე საიტზე არაფერი ჩანს.'],
    },
    approved: {
      subject: 'GGI: გამომცემლების კატალოგში ხარ', title: (n) => `${n} GGI-ის კატალოგშია`,
      text: ['განაცხადი დადასტურდა და შენი გვერდი საიტზე ჩანს.', 'როცა ქართული თამაში შენს კრიტერიუმებს დაემთხვევა, მეილით მოგივა: კვირაში მაქსიმუმ ერთი წერილი. თუ დამთხვევა არ არის, არაფერს გწერთ.'],
      mail: 'პასუხის ღილაკები წერილშივეა და ანგარიში არ გჭირდება. დაპაუზება და გამოწერის გაუქმებაც იქვეა.',
      cabinet: 'კრიტერიუმებს, მეილის სიხშირეს და პაუზას შენი კაბინეტიდან ცვლი.',
      button: 'ნახე შენი გვერდი', cabinetButton: 'გახსენი კაბინეტი',
    },
    reply: 'კითხვა გაქვს? უპასუხე ამ წერილს.', sign: 'GGI · ggi.ge',
  },
  en: {
    received: {
      subject: 'GGI: we received your application', title: 'We received your application',
      text: ['A publisher application with this address was sent on ggi.ge.', 'The GGI team will check it, usually within 2–3 days. We will write to you once it is approved.', 'If you did not send it, just delete this email: nothing appears on the site before approval.'],
    },
    approved: {
      subject: 'GGI: you are in the publisher catalogue', title: (n) => `${n} is in the GGI catalogue`,
      text: ['Your application is approved and your page is live.', 'When a Georgian game matches your criteria, it comes to you by email: one email a week at most. No match, no email.'],
      mail: 'The reply buttons are in the email and you do not need an account. Pause and unsubscribe are there too.',
      cabinet: 'You can change your criteria, email frequency and pause from your dashboard.',
      button: 'See your page', cabinetButton: 'Open your dashboard',
    },
    reply: 'Questions? Reply to this email.', sign: 'GGI · ggi.ge',
  },
};

function page(lang, { title, paras, buttons = [], facts = [], foot }) {
  const text = [title, '', ...paras.flatMap((p) => [p, '']), ...facts.map(([k, v]) => `${k}: ${v}`), ...(facts.length ? [''] : []),
    ...buttons.map(([l, u]) => `${l}: ${u}`), ...(buttons.length ? [''] : []), foot].join('\n');
  const html = `<!doctype html><html lang="${lang}"><body style="margin:0;padding:24px;background:#0D0E12;color:#C9CCD4;font-family:Arial,Helvetica,sans-serif;font-size:16px;line-height:1.5">
<div style="max-width:600px;margin:0 auto;background:#14161C;border:1px solid #262A35;border-radius:14px;padding:24px">
<h1 style="margin:0 0 14px;color:#ECEDF0;font-size:22px">${esc(title)}</h1>
${paras.map((p) => `<p style="margin:0 0 14px">${esc(p)}</p>`).join('\n')}
${facts.map(([k, v]) => `<p style="margin:0 0 4px"><span style="color:#9AA0AC">${esc(k)}:</span> ${esc(v)}</p>`).join('\n')}
${buttons.length ? `<p style="margin:20px 0">${buttons.map(([l, u], i) => `<a href="${esc(u)}" style="display:inline-block;margin:0 8px 8px 0;background:${i ? '#1C1E25' : '#E5202E'};color:#FFFFFF;text-decoration:none;font-weight:bold;padding:10px 18px;border-radius:10px">${esc(l)}</a>`).join('')}</p>` : ''}
<p style="margin:16px 0 0;color:#9AA0AC;font-size:13px">${esc(foot)}</p>
</div></body></html>`;
  return { text, html };
}

// რიგის სტრიქონი (publisher_letters_queued) → { subject, text, html }. canReply: წერილს პასუხის მისამართი აქვს.
export function composeLetter(l, { siteUrl, canReply = false }) {
  if (l.kind === 'team') {
    const facts = [['გამომცემელი', l.name], ['ქვეყანა', placeText(l)], ['საიტი', l.site], ['ჟანრები', genreLabels(l.genres).join(', ')],
      ['პლატფორმები', labels(l.platforms, PLATFORMS).join(', ')]].filter(([, v]) => v);
    return { subject: `GGI: ახალი გამომცემელი, ${l.name}`, ...page('ka', {
      title: 'გამომცემლის ახალი განაცხადი', paras: ['განაცხადი გუნდის რიგში გელოდება. გამომცემელს 2–3 დღეში პასუხი დავპირდით.'],
      facts, buttons: [['გახსენი რიგი', queueUrl(siteUrl)]], foot: 'ეს წერილი GGI-ის გუნდს მისდის ყოველ ახალ განაცხადზე.' }) };
  }
  const lang = l.lang === 'en' ? 'en' : 'ka';
  const L = T[lang];
  const t = L[l.kind];
  const foot = canReply ? `${L.reply} ${L.sign}` : L.sign;
  if (l.kind === 'received') return { subject: t.subject, ...page(lang, { title: t.title, paras: t.text, foot }) };
  return { subject: t.subject, ...page(lang, {
    title: t.title(l.name), paras: [...t.text, l.has_owner ? t.cabinet : t.mail], foot,
    buttons: [[t.button, listingUrl(siteUrl, l.slug, lang)], ...(l.has_owner ? [[t.cabinetButton, cabinetUrl(siteUrl, lang)]] : [])] }) };
}

// საცდელი წერილები: გამოგონილი გამომცემელი, ბაზას არ ეხება.
export function sampleLetters(siteUrl, { canReply = false } = {}) {
  const demo = { name: 'Demo Publisher', slug: 'demo-publisher', country: '', city: '', site: 'https://publisher.example', genres: ['Puzzle', 'Strategy'], platforms: ['pc', 'mobile'], has_owner: false };
  return [['received', 'en'], ['approved', 'en'], ['received', 'ka'], ['approved', 'ka'], ['team', 'ka']]
    .map(([kind, lang]) => { const m = composeLetter({ ...demo, kind, lang }, { siteUrl, canReply }); return { ...m, subject: `[test] ${m.subject}` }; });
}

// ერთი გაშვება. მისამართი და სახელი ლოგში არ იწერება (ლოგი საჯაროა). გუნდის მისამართის (TEAM_MAIL_TO) გარეშე გუნდის
// წერილი რიგში რჩება, გამომცემლისა კი იგზავნება. აბრუნებს { sent, failed, waiting }.
export async function runLetters({ env = {}, fetch: get = globalThis.fetch, log = console.log, wait = 600 } = {}) {
  const stats = { sent: 0, failed: 0, waiting: 0 };
  const lack = missing(env, [...NEEDS.read, ...NEEDS.send]);
  if (lack.length) { log(`წერილები არ იგზავნება, აკლია: ${lack.join(', ')}.`); return stats; }
  const base = env.SUPABASE_URL.replace(/\/+$/, '');
  const key = env.SUPABASE_SERVICE_ROLE_KEY;
  async function rpc(fn, args = {}) {
    const r = await get(`${base}/rest/v1/rpc/${fn}`, { method: 'POST', headers: { apikey: key, authorization: `Bearer ${key}`, 'content-type': 'application/json' }, body: JSON.stringify(args), signal: AbortSignal.timeout(20000) });
    if (r.status === 404) return null; // მიგრაცია 029 ჯერ არ გაშვებულა
    if (!r.ok) throw new Error(`${fn}: HTTP ${r.status}`);
    const t = await r.text();
    return t ? JSON.parse(t) : null;
  }
  const queue = await rpc('publisher_letters_queued');
  if (!queue?.length) { log('გასაგზავნი წერილი არ არის.'); return stats; }
  const team = teamList(env.TEAM_MAIL_TO);
  const replyTo = teamList(env.PUBLISHER_REPLY_TO)[0];
  for (const l of queue) {
    const to = l.kind === 'team' ? team : [l.to];
    if (!to.length) { stats.waiting += 1; continue; }
    let ok = true;
    try {
      const m = composeLetter(l, { siteUrl: env.SITE_URL, canReply: Boolean(replyTo) });
      const r = await get('https://api.resend.com/emails', {
        // Idempotency-Key: თუ გაგზავნის მერე ბაზაში ჩანიშვნა ჩავარდა, შემდეგი გაშვება იგივე წერილს მეორედ არ გააგზავნის.
        method: 'POST', headers: { authorization: `Bearer ${env.RESEND_API_KEY}`, 'content-type': 'application/json', 'idempotency-key': `publisher-letter-${l.id}` },
        body: JSON.stringify({ from: env.MAIL_FROM, to, subject: m.subject, html: m.html, text: m.text, ...(replyTo && l.kind !== 'team' ? { reply_to: replyTo } : {}) }),
        signal: AbortSignal.timeout(20000),
      });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
    } catch (e) { ok = false; log(`::warning::წერილი ვერ გაიგზავნა (${l.id}, ${l.kind}): ${e.message}`); }
    stats[ok ? 'sent' : 'failed'] += 1;
    await rpc('publisher_letter_done', { p_id: l.id, p_ok: ok });
    if (wait) await new Promise((done) => setTimeout(done, wait));
  }
  if (stats.waiting) log(`::warning::გუნდის წერილი ელოდება (${stats.waiting}): TEAM_MAIL_TO ცარიელია.`);
  log(`გაიგზავნა ${stats.sent}, ვერ გაიგზავნა ${stats.failed}.`);
  return stats;
}
