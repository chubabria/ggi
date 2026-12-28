// სტუდიის სიახლეების შეტყობინებები: რა არის ახალი და როგორი მეილი მიდის. სუფთა ფუნქციები, ქსელის გარეშე
// (ქსელი scripts/notify-subscribers.mjs-შია), რომ ტესტებმა სრულად შეამოწმოს.

import { t } from '../../src/i18n/index.js';
import { DEFAULT_LOCALE, LOCALE_META, isLocale, localePath } from '../../src/i18n/routes.js';

const ORDER = ['game', 'job', 'interview', 'review'];
const isHttp = (u) => typeof u === 'string' && /^https?:\/\/\S+$/.test(u);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// ყველაფერი, რაზეც სტუდიის გამომწერს ვატყობინებთ. გასაღები (key) მუდმივია: იგივე რამ ორჯერ არ გაიგზავნება.
// studios: [{ slug, name, videos }], games: [{ slug, name, studio }], jobs: [{ id, studio, title, url }]
export function snapshot({ studios, games = [], jobs = [] }, siteUrl) {
  const root = String(siteUrl || '').replace(/\/+$/, '');
  const out = {};
  for (const s of studios) {
    const items = [];
    for (const g of games) if (g.studio === s.slug) items.push({ key: `game:${g.slug}`, type: 'game', title: g.name, url: `${root}/games/${g.slug}/`, ...(g.blocked ? { blocked: true } : {}) });
    for (const j of jobs) if (j.studio === s.slug && isHttp(j.url)) items.push({ key: `job:${j.id}`, type: 'job', title: j.title, url: j.url });
    for (const v of s.videos || []) if (isHttp(v.url)) items.push({ key: `video:${v.url}`, type: v.kind === 'review' ? 'review' : 'interview', title: v.title, url: v.url });
    out[s.slug] = { name: s.name, url: `${root}/studios/${s.slug}/`, items };
  }
  return out;
}

// state: { studios: { <slug>: [key, …] } } — რა გვინახავს ბოლო გაშვებაზე.
// სტუდია, რომელიც state-ში საერთოდ არ არის (პირველი გაშვება ან ახალი სტუდია), მხოლოდ ინიშნება: ძველ კატალოგზე მეილი არ მიდის.
export function diff(state, snap) {
  const seen = state?.studios || {};
  const news = {};
  const next = { studios: {} };
  for (const [slug, s] of Object.entries(snap)) {
    const keys = s.items.map((i) => i.key);
    const old = seen[slug];
    if (old) {
      // დაბლოკილი თამაში ნანახად ითვლება, მაგრამ მეილში არ მიდის (გვერდი აღარ აქვს).
      const fresh = s.items.filter((i) => !old.includes(i.key) && !i.blocked);
      if (fresh.length) news[slug] = { name: s.name, url: s.url, items: fresh.sort((a, b) => ORDER.indexOf(a.type) - ORDER.indexOf(b.type)) };
    }
    // ძველი გასაღებებიც რჩება: დროებით გამქრალი და დაბრუნებული ვაკანსია ხელახლა „ახალი“ არ ხდება.
    next.studios[slug] = [...new Set([...(old || []), ...keys])].sort();
  }
  return { news, next };
}

// მეილის ენა: წევრის profiles.lang (studio_subscribers-ის lang სვეტი). უცნობი ან ცარიელი = ქართული.
export const mailLang = (lang) => (isLocale(lang) ? lang : DEFAULT_LOCALE);

// საიტის ბმული ენაზე: https://ggi.ge/games/x/ → https://ggi.ge/en/games/x/ (base-იანი მისამართითაც). გარე ბმული
// (ვაკანსია, ვიდეო) უცვლელია.
export function langUrl(url, siteUrl, lang) {
  const root = String(siteUrl || '').replace(/\/+$/, '');
  const u = String(url || '');
  if (!root || !u.startsWith(`${root}/`)) return u;
  return root + localePath(mailLang(lang), u.slice(root.length));
}

// გაუქმების გვერდი წევრის ენაზე: /unsubscribe/ ან /en/unsubscribe/.
export const unsubscribeUrl = (siteUrl, token, lang) => `${String(siteUrl || '').replace(/\/+$/, '')}${localePath(mailLang(lang), '/unsubscribe/')}?t=${token}`;

// ერთი მეილი ერთ გამომწერს ერთ სტუდიაზე. unsubscribeUrl-ში მხოლოდ ამ გამოწერის გასაღებია. ტექსტი ლექსიკონიდანაა
// (src/i18n, mail.*); სტუდიის, თამაშის, ვაკანსიის და ვიდეოს სახელი კატალოგისაა და არ ითარგმნება.
// studio-ს ბმულები უკვე ამ ენაზე უნდა იყოს (plan / sampleEmail: langUrl).
export function composeEmail(studio, unsubscribeUrl, lang = DEFAULT_LOCALE) {
  const l = mailLang(lang);
  const tr = (k, v) => t(l, k, v);
  const label = (type) => tr(`mail.label.${type}`);
  const n = studio.items.length;
  const subject = n === 1
    ? tr('mail.studio.one', { studio: studio.name, label: label(studio.items[0].type), title: studio.items[0].title })
    : tr('mail.studio.many', { studio: studio.name, n });
  const why = tr('mail.studio.why');
  const text = [
    tr('mail.studio.head', { studio: studio.name }), '',
    ...studio.items.map((i) => `• ${label(i.type)}: ${i.title}\n  ${i.url}`), '',
    `${tr('mail.studio.page')}: ${studio.url}`, '',
    why,
    `${tr('mail.unsub')}: ${unsubscribeUrl}`,
  ].join('\n');
  const html = `<!doctype html><html lang="${LOCALE_META[l].html}"><body style="margin:0;padding:24px;background:#0D0E12;color:#C9CCD4;font-family:Arial,Helvetica,sans-serif;font-size:16px;line-height:1.5">
<div style="max-width:560px;margin:0 auto;background:#14161C;border:1px solid #262A35;border-radius:14px;padding:24px">
<p style="margin:0 0 4px;color:#9AA0AC;font-size:13px">GGI — Georgian Game Industry</p>
<h1 style="margin:0 0 16px;color:#ECEDF0;font-size:22px">${esc(studio.name)}</h1>
<ul style="margin:0 0 20px;padding:0;list-style:none">
${studio.items.map((i) => `<li style="margin:0 0 12px"><span style="color:#9AA0AC;font-size:13px">${esc(label(i.type))}</span><br><a href="${esc(i.url)}" style="color:#FF6B73;font-weight:bold;text-decoration:none">${esc(i.title)}</a></li>`).join('\n')}
</ul>
<p style="margin:0 0 20px"><a href="${esc(studio.url)}" style="display:inline-block;background:#E5202E;color:#FFFFFF;text-decoration:none;font-weight:bold;padding:10px 18px;border-radius:10px">${esc(tr('mail.studio.page'))}</a></p>
<p style="margin:0;color:#9AA0AC;font-size:13px">${esc(why)} <a href="${esc(unsubscribeUrl)}" style="color:#9AA0AC">${esc(tr('mail.unsub'))}</a></p>
</div></body></html>`;
  return { subject, text, html };
}

// სტუდიის სიახლე ენაზე: საიტის ბმულები /en/-ით (ინგლისური მეილი ინგლისურ გვერდებზე მიდის).
const inLang = (studio, siteUrl, lang) => ({
  ...studio,
  url: langUrl(studio.url, siteUrl, lang),
  items: studio.items.map((i) => ({ ...i, url: langUrl(i.url, siteUrl, lang) })),
});

// ვის რა მიდის. subscribers: [{ studio_slug, email, token, lang }] (ბაზის studio_subscribers() ფუნქციიდან; lang 024-დან).
export function plan(news, subscribers, siteUrl) {
  const out = [];
  const done = new Set();
  for (const s of subscribers || []) {
    const studio = news[s.studio_slug];
    const id = `${s.studio_slug}\n${String(s.email).toLowerCase()}`;
    if (!studio || done.has(id)) continue;
    if (!/^[^\s@<>,;]+@[^\s@<>,;]+\.[^\s@<>,;]+$/.test(s.email || '') || !/^[0-9a-f-]{36}$/i.test(s.token || '')) continue;
    done.add(id);
    const lang = mailLang(s.lang);
    const unsub = unsubscribeUrl(siteUrl, s.token, lang);
    out.push({ to: s.email, studio: s.studio_slug, lang, unsubscribeUrl: unsub, ...composeEmail(inLang(studio, siteUrl, lang), unsub, lang) });
  }
  return out;
}

// საცდელი მეილი: ნამდვილი კატალოგიდან აღებული ნიმუში, რომ ნახო, როგორ გამოიყურება. გამომწერებს არ ეხება.
// გაუქმების ბმული ნულოვანი გასაღებითაა: გვერდი იხსნება, მაგრამ არაფერს აუქმებს. lang: მეილის ენა (NOTIFY_TEST_LANG).
export function sampleEmail(snap, siteUrl, lang = DEFAULT_LOCALE) {
  const found = Object.values(snap).find((s) => s.items.length > 0);
  if (!found) return null;
  const l = mailLang(lang);
  const unsub = unsubscribeUrl(siteUrl, '00000000-0000-4000-8000-000000000000', l);
  const mail = composeEmail(inLang({ ...found, items: found.items.slice(0, 3) }, siteUrl, l), unsub, l);
  return { unsubscribeUrl: unsub, lang: l, ...mail, subject: `${t(l, 'mail.test')} ${mail.subject}` };
}
