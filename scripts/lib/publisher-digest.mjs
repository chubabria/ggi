// გამომცემლების მეილები: კვირის შერჩევა გამომცემელს (PubEmail) და შეტყობინება დეველოპერს (NotifyEmail).
// სუფთა ფუნქციები, ქსელის გარეშე (ქსელი scripts/publisher-digest.mjs-შია), რომ ტესტებმა სრულად შეამოწმოს.
// სიტყვები და წესები src/lib/publishers.js-იდანაა (ის ფაილი ბრაუზერზე არ არის მიბმული).
// დეველოპერის შეტყობინება (composeNotice) წევრის ენაზეა (profiles.lang): სათაური და ტექსტი იგივეა, რაც შეტყობინებების
// გვერდზე (src/lib/notices.js → noticeView), დანარჩენი ლექსიკონიდან (src/i18n, mail.notice.*).
import { ANSWERS, OFFERS, PLATFORMS, STAGES, RULES, labels } from '../../src/lib/publishers.js';
import { noticeView } from '../../src/lib/notices.js';
import { locale } from '../../src/i18n/index.js';
import { LOCALE_META, isLocale } from '../../src/i18n/routes.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const rootOf = (siteUrl) => String(siteUrl || '').replace(/\/+$/, '');
const isHttps = (u) => typeof u === 'string' && /^https:\/\/[^\s<>"'\\]+$/.test(u);
const TOKEN = /^[0-9a-f]{64}$/;
const EMAIL = /^[^\s@<>,;"'\\]+@[^\s@<>,;"'\\]+\.[^\s@<>,;"'\\]+$/;
export const ANSWER_ORDER = ['interested', 'more_info', 'declined'];
// მეილის deck-ის ბმულის ვადა. მოკლეა, რადგან pitch-ის ამოღების შემდეგ ბმული ვადის ბოლომდე მაინც მუშაობს.
export const DECK_LINK_SECONDS = 72 * 3600;

// ბმულები საიტზე. ღილაკი გვერდს ხსნის და პასუხს გვერდზე ადასტურებს (ბმულს ზოგი საფოსტო სერვისი წინასწარ ხსნის).
// ინგლისურენოვანი გამომცემელი (lang 'en') ინგლისურ გვერდზე მიდის: /en/publishers/… (ძველი KA / EN ღილაკი აღარ არის).
const langRoot = (siteUrl, lang) => `${rootOf(siteUrl)}${lang === 'en' ? '/en' : ''}`;
export const answerUrl = (siteUrl, token, answer, lang = 'ka') => `${langRoot(siteUrl, lang)}/publishers/answer/?t=${token}&a=${answer}`;
export const manageUrl = (siteUrl, token, action = '', lang = 'ka') => `${langRoot(siteUrl, lang)}/publishers/manage/?t=${token}${action ? `&a=${action}` : ''}`;
export const cabinetUrl = (siteUrl, lang = 'ka') => `${langRoot(siteUrl, lang)}/publishers/cabinet/`;
export const devUrl = (siteUrl, lang = 'ka') => `${langRoot(siteUrl, lang)}/dev/`;

// რა აკლია გასაგზავნად. ცარიელი სია = შეიძლება გაგზავნა.
export const NEEDS = { read: ['SUPABASE_URL', 'SUPABASE_SERVICE_ROLE_KEY'], send: ['SITE_URL', 'RESEND_API_KEY', 'MAIL_FROM'] };
export const missing = (env, keys) => keys.filter((k) => !env?.[k]);

const T = {
  ka: {
    kicker: 'კვირის შერჩევა',
    title: (n) => (n === 1 ? 'ამ კვირის 1 თამაში შენი კრიტერიუმებით' : `ამ კვირის ${n} თამაში შენი კრიტერიუმებით`),
    sub: 'ყველა მათგანი GGI-ის გუნდმა შეამოწმა. უპასუხე პირდაპირ აქედან: ანგარიში არ გჭირდება.',
    trailer: 'ტრეილერი', build: 'ბილდი', deck: 'pitch deck (PDF, ბმული 72 საათი მუშაობს)', needs: 'ეძებს',
    nologin: 'ღილაკები ერთჯერადი ბმულებია და ანგარიშის გარეშე მუშაობს. „მაინტერესებს“-ზე დეველოპერი შენს საკონტაქტოს მიიღებს.',
    cabinet: 'გახსენი კაბინეტი', foot: 'მეილი მოდის კვირაში ერთხელ, მხოლოდ შენი კრიტერიუმებით შერჩეული თამაშებით. ერთი თამაში მხოლოდ ერთხელ გეგზავნება.',
    edit: 'შეცვალე კრიტერიუმები', pause: 'დააპაუზე', unsub: 'გააუქმე გამოწერა',
    why: 'ეს მეილი მოგივიდა, რადგან ggi.ge-ზე გამომცემლად დარეგისტრირდი.',
  },
  en: {
    kicker: 'WEEKLY MATCHES',
    title: (n) => (n === 1 ? 'This week: 1 game that matches your criteria' : `This week: ${n} games that match your criteria`),
    sub: 'Each one was checked by the GGI team. Reply right from this email: no account needed.',
    trailer: 'Watch trailer', build: 'Build', deck: 'Pitch deck (PDF, link valid for 72 hours)', needs: 'needs',
    nologin: 'Buttons are one-time links and work without an account. On “Interested” the developer receives your contact.',
    cabinet: 'Open your cabinet', foot: 'One email a week, only with games that match your criteria. A game is sent to you only once.',
    edit: 'Edit criteria', pause: 'Pause', unsub: 'Unsubscribe',
    why: 'You received this because you registered as a publisher on ggi.ge.',
  },
};
const BTN = { interested: ['#E5202E', '#FFFFFF'], more_info: ['#1C1E25', '#ECEDF0'], declined: ['#1C1E25', '#C9CCD4'] };

// ერთი თამაშის სტრიქონი: „Puzzle · PC, Mobile · დემო · ეძებს: მარკეტინგი“.
export function itemMeta(item, lang = 'ka') {
  const L = T[lang === 'en' ? 'en' : 'ka'];
  const needs = labels(item.needs, OFFERS, lang).join(', ');
  return [(item.genres || []).join(', '), labels(item.platforms, PLATFORMS, lang).join(', '), labels([item.stage], STAGES, lang)[0], needs ? `${L.needs}: ${needs}` : '']
    .filter(Boolean).join(' · ');
}

// კვირის მეილი ერთ გამომცემელს. pub: digest_due-ის სტრიქონი; items: მისი items, თითოს დამატებული deckUrl (ან null);
// games: { slug: { name } } კატალოგიდან. აბრუნებს { subject, text, html, unsubscribeUrl }.
export function composeDigest(pub, items, { siteUrl, games = {} }) {
  const lang = pub?.lang === 'en' ? 'en' : 'ka';
  const L = T[lang];
  const name = (slug) => (Object.hasOwn(games, slug) && games[slug]?.name) || slug;
  const unsubscribeUrl = manageUrl(siteUrl, pub.manage_token, 'unsubscribe', lang);
  const pauseUrl = manageUrl(siteUrl, pub.manage_token, 'pause', lang);
  const editUrl = pub.has_owner ? cabinetUrl(siteUrl, lang) : manageUrl(siteUrl, pub.manage_token, '', lang);
  const links = (i) => [[L.trailer, i.trailer], [L.build, i.build], [L.deck, i.deckUrl]].filter(([, u]) => isHttps(u));
  const subject = `GGI: ${L.title(items.length)}`;
  const text = [
    `${L.title(items.length)}`, L.sub, '',
    ...items.flatMap((i) => [
      `■ ${name(i.game)}`, `  ${itemMeta(i, lang)}`, ...(i.note ? [`  ${i.note.replace(/\s*\n\s*/g, ' ')}`] : []),
      ...links(i).map(([l, u]) => `  ${l}: ${u}`),
      ...ANSWER_ORDER.map((a) => `  ${ANSWERS[a][lang]}: ${answerUrl(siteUrl, i.token, a, lang)}`), '',
    ]),
    L.nologin, ...(pub.has_owner ? [`${L.cabinet}: ${cabinetUrl(siteUrl, lang)}`] : []), '',
    RULES.review[lang], L.foot,
    `${L.edit}: ${editUrl}`, `${L.pause}: ${pauseUrl}`, `${L.unsub}: ${unsubscribeUrl}`, '', L.why,
  ].join('\n');
  const html = `<!doctype html><html lang="${lang}"><body style="margin:0;padding:24px;background:#0D0E12;color:#C9CCD4;font-family:Arial,Helvetica,sans-serif;font-size:16px;line-height:1.5">
<div style="max-width:600px;margin:0 auto;background:#14161C;border:1px solid #262A35;border-radius:14px;padding:24px">
<p style="margin:0 0 4px;color:#FF6B73;font-size:12px;letter-spacing:.08em;text-transform:uppercase">/// ${esc(L.kicker)}</p>
<h1 style="margin:0 0 8px;color:#ECEDF0;font-size:22px">${esc(L.title(items.length))}</h1>
<p style="margin:0 0 20px;color:#9AA0AC">${esc(L.sub)}</p>
${items.map((i) => `<div style="margin:0 0 16px;padding:16px;background:#101116;border:1px solid #262A35;border-radius:12px">
<h2 style="margin:0 0 4px;color:#ECEDF0;font-size:18px">${esc(name(i.game))}</h2>
<p style="margin:0 0 8px;color:#9AA0AC;font-size:13px">${esc(itemMeta(i, lang))}</p>
${i.note ? `<p style="margin:0 0 10px">${esc(i.note)}</p>` : ''}
${links(i).length ? `<p style="margin:0 0 12px;font-size:14px">${links(i).map(([l, u]) => `<a href="${esc(u)}" style="color:#FF6B73">${esc(l)}</a>`).join(' · ')}</p>` : ''}
<p style="margin:0">${ANSWER_ORDER.map((a) => `<a href="${esc(answerUrl(siteUrl, i.token, a, lang))}" style="display:inline-block;margin:0 6px 6px 0;background:${BTN[a][0]};color:${BTN[a][1]};text-decoration:none;font-weight:bold;padding:9px 14px;border-radius:10px;border:1px solid #2C303A">${esc(ANSWERS[a][lang])}</a>`).join('')}</p>
</div>`).join('\n')}
<p style="margin:0 0 16px;color:#9AA0AC;font-size:13px">${esc(L.nologin)}</p>
${pub.has_owner ? `<p style="margin:0 0 16px"><a href="${esc(cabinetUrl(siteUrl, lang))}" style="color:#FF6B73;font-weight:bold">${esc(L.cabinet)}</a></p>` : ''}
<p style="margin:0 0 8px;color:#9AA0AC;font-size:13px">${esc(RULES.review[lang])} ${esc(L.foot)}</p>
<p style="margin:0 0 8px;font-size:13px"><a href="${esc(editUrl)}" style="color:#9AA0AC">${esc(L.edit)}</a> · <a href="${esc(pauseUrl)}" style="color:#9AA0AC">${esc(L.pause)}</a> · <a href="${esc(unsubscribeUrl)}" style="color:#9AA0AC">${esc(L.unsub)}</a></p>
<p style="margin:0;color:#6B7180;font-size:12px">${esc(L.why)}</p>
</div></body></html>`;
  return { subject, text, html, unsubscribeUrl };
}

// digest_due-ის სია → გასაგზავნი მეილები. deckUrls: { delivery id: დროებითი ბმული }. უვარგისი მისამართი ან გასაღები გამოტოვდება.
// გამოტოვებული გამომცემლები (უვარგისი მისამართი ან გასაღები) dropped-შია: სკრიპტი მათ digest_drop-ით ნიშნავს,
// რომ ყოველ გაშვებაზე ახალი გასაღებები არ გაიცეს. აბრუნებს მასივს (მეილები) dropped თვისებით (publisher id-ები).
export function planDigest(rows, { siteUrl, games = {}, deckUrls = {} }) {
  const out = [];
  out.dropped = [];
  for (const r of Array.isArray(rows) ? rows : []) {
    const drop = () => { if (r?.publisher_id) out.dropped.push(r.publisher_id); };
    if (!EMAIL.test(String(r?.email || '')) || !TOKEN.test(String(r?.manage_token || ''))) { drop(); continue; }
    const items = (Array.isArray(r.items) ? r.items : []).filter((i) => TOKEN.test(String(i?.token || '')))
      .map((i) => ({ ...i, deckUrl: Object.hasOwn(deckUrls, i.delivery) ? deckUrls[i.delivery] : null }));
    if (!items.length) { drop(); continue; }
    out.push({ to: r.email, publisherId: r.publisher_id, deliveries: items.map((i) => i.delivery), ...composeDigest(r, items, { siteUrl, games }) });
  }
  return out;
}

// შეტყობინებები დეველოპერს: ერთ მისამართზე ერთი მეილი ყველა ახალი ამბით. rows: digest_notifications()
// (lang: წევრის ენა, მიგრაცია 024; მის გარეშე ქართული). აბრუნებს [{ to, ids, lang, subject, text, html }].
export function planNotices(rows, { siteUrl, games = {} }) {
  const names = Object.fromEntries(Object.entries(games).map(([k, v]) => [k, v?.name || k]));
  const by = new Map();
  for (const n of Array.isArray(rows) ? rows : []) {
    if (!EMAIL.test(String(n?.email || ''))) continue;
    const key = n.email.toLowerCase();
    if (!by.has(key)) by.set(key, { to: n.email, lang: isLocale(n.lang) ? n.lang : 'ka', list: [] });
    by.get(key).list.push(n);
  }
  return [...by.values()].map(({ to, lang, list }) => ({ to, ids: list.map((n) => n.id), lang, ...composeNotice(list, { siteUrl, names, lang }) }));
}

export function composeNotice(list, { siteUrl, names = {}, lang = 'ka' }) {
  const l = isLocale(lang) ? lang : 'ka';
  const loc = locale(l);
  const url = devUrl(siteUrl, l);
  const items = list.map((n) => noticeView(n, { games: names, devUrl: url, repliesUrl: url, loc }));
  const good = list.some((n) => n.kind === 'pitch_answer' && n.data?.answer === 'interested');
  const subject = items.length === 1 ? `GGI: ${items[0].title}` : loc.t('mail.notice.many', { n: items.length });
  const button = loc.t(good ? 'mail.notice.contacts' : 'mail.notice.open');
  const tip = loc.t('mail.notice.tip');
  const why = loc.t('mail.notice.why');
  const text = [...items.flatMap((i) => [i.title, i.text, '']), `${button}: ${url}`, '',
    good ? tip : '', why].filter((x, k, a) => x !== '' || a[k - 1] !== '').join('\n');
  const html = `<!doctype html><html lang="${LOCALE_META[l].html}"><body style="margin:0;padding:24px;background:#0D0E12;color:#C9CCD4;font-family:Arial,Helvetica,sans-serif;font-size:16px;line-height:1.5">
<div style="max-width:600px;margin:0 auto;background:#14161C;border:1px solid #262A35;border-radius:14px;padding:24px">
<p style="margin:0 0 4px;color:#FF6B73;font-size:12px;letter-spacing:.08em">/// ${esc(loc.t(good ? 'mail.notice.kickerGood' : 'mail.notice.kicker'))}</p>
${items.map((i) => `<h1 style="margin:0 0 6px;color:#ECEDF0;font-size:20px">${esc(i.title)}</h1>${i.text ? `<p style="margin:0 0 16px">${esc(i.text)}</p>` : ''}`).join('\n')}
<p style="margin:0 0 20px"><a href="${esc(url)}" style="display:inline-block;background:#E5202E;color:#FFFFFF;text-decoration:none;font-weight:bold;padding:10px 18px;border-radius:10px">${esc(button)}</a></p>
${good ? `<p style="margin:0 0 8px;color:#9AA0AC;font-size:13px">${esc(tip)}</p>` : ''}
<p style="margin:0;color:#6B7180;font-size:12px">${esc(why)}</p>
</div></body></html>`;
  return { subject, text, html };
}

// საცდელი მეილი: გამოგონილი თამაში და ნულოვანი გასაღებები (ბმულები იხსნება, მაგრამ არაფერს ცვლის). ბაზას არ ეხება.
export function sampleDigest(siteUrl, lang = 'en') {
  const zero = '0'.repeat(64);
  const pub = { name: 'Demo Publisher', lang, has_owner: false, manage_token: zero };
  const items = [{ delivery: 'sample', game: 'demo-game-1', genres: ['Puzzle'], platforms: ['pc', 'mobile'], stage: 'demo', needs: ['marketing', 'localization'],
    trailer: 'https://video.example/demo-game-1-trailer', build: '', note: 'Demo text: a short, calm puzzle game.', deckUrl: null, token: zero }];
  const mail = composeDigest(pub, items, { siteUrl, games: { 'demo-game-1': { name: 'Demo Game 1' } } });
  return { ...mail, subject: `[test] ${mail.subject}` };
}

// ── გაშვება ─────────────────────────────────────────────────────────────────
// ერთი გაშვება. ქსელი მხოლოდ fetch-ით (ტესტი თავისას აწვდის). games: { slug: { name } } კატალოგიდან.
// გასაღებების გარეშე (RESEND_API_KEY, MAIL_FROM, SITE_URL) მეილი არ იგზავნება:
//   - გამომცემლის სია მხოლოდ ითვლება (digest_due(false): ბმულები არ იქმნება, მიწოდება გაუგზავნელად რჩება და
//     პირველივე გაშვებაზე წავა, როცა გასაღებები გაჩნდება; მეილით მიმღებს სხვა არხი არ აქვს);
//   - დეველოპერის შეტყობინებები ინიშნება 'skipped': საიტზე უკვე ჩანს, ძველი ამბავი მეილით მერე აღარ წავა.
// dry = true: არაფერს წერს ბაზაში და არაფერს აგზავნის, მხოლოდ ითვლის.
// აბრუნებს { sent, failed, skipped, publishers, notices }.
export async function runDigest({ env = {}, fetch: get = globalThis.fetch, log = console.log, games = {}, dry = false, wait = 600 } = {}) {
  const stats = { sent: 0, failed: 0, skipped: 0, publishers: 0, notices: 0 };
  const lackRead = missing(env, NEEDS.read);
  if (lackRead.length) { log(`ბაზასთან კავშირი არ არის, აკლია: ${lackRead.join(', ')}. მეილი არ იგზავნება.`); return stats; }
  const base = env.SUPABASE_URL.replace(/\/+$/, '');
  const key = env.SUPABASE_SERVICE_ROLE_KEY;
  const headers = { apikey: key, authorization: `Bearer ${key}`, 'content-type': 'application/json' };
  async function rpc(fn, args = {}) {
    const r = await get(`${base}/rest/v1/rpc/${fn}`, { method: 'POST', headers, body: JSON.stringify(args), signal: AbortSignal.timeout(20000) });
    if (!r.ok) throw new Error(`${fn}: HTTP ${r.status}`);
    const t = await r.text();
    return t ? JSON.parse(t) : null;
  }
  async function sign(path) {
    const r = await get(`${base}/storage/v1/object/sign/pitch-decks/${path.split('/').map(encodeURIComponent).join('/')}`,
      { method: 'POST', headers, body: JSON.stringify({ expiresIn: DECK_LINK_SECONDS }), signal: AbortSignal.timeout(20000) });
    if (!r.ok) throw new Error(`deck: HTTP ${r.status}`);
    const j = await r.json();
    return j?.signedURL ? `${base}/storage/v1${j.signedURL.startsWith('/') ? '' : '/'}${j.signedURL}` : null;
  }
  async function send(m) {
    const r = await get('https://api.resend.com/emails', {
      method: 'POST',
      headers: { authorization: `Bearer ${env.RESEND_API_KEY}`, 'content-type': 'application/json' },
      body: JSON.stringify({ from: env.MAIL_FROM, to: [m.to], subject: m.subject, html: m.html, text: m.text,
        ...(m.unsubscribeUrl ? { headers: { 'List-Unsubscribe': `<${m.unsubscribeUrl}>` } } : {}) }),
      signal: AbortSignal.timeout(20000),
    });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
  }
  const pause = () => (wait ? new Promise((ok) => setTimeout(ok, wait)) : null);
  // გაგზავნილის მონიშვნა: ვერ მოხერხდა → ერთხელ კიდევ. ლოგში მხოლოდ id (მისამართი არა).
  async function markTwice(fn, who) {
    try { await fn(); return; } catch { await pause(); }
    try { await fn(); } catch (e) { log(`::warning::გაიგზავნა, მაგრამ ვერ მოინიშნა (${who}): ${e.message}. შესაძლოა მეორედ წავიდეს.`); }
  }

  const lackSend = missing(env, NEEDS.send);
  const canSend = !dry && lackSend.length === 0;
  if (!canSend) log(dry ? '--dry: ბაზაში არაფერი იწერება და მეილი არ იგზავნება.' : `მეილი არ იგზავნება, აკლია: ${lackSend.join(', ')}.`);
  const siteUrl = env.SITE_URL || 'https://ggi.ge';

  // ახალი დამთხვევები (მაგ. პაუზის თარიღი გავიდა).
  if (!dry) log(`ახალი მიწოდება: ${await rpc('publisher_sweep')}.`);

  // 1. გამომცემლები.
  const due = await rpc('digest_due', { p_issue: canSend });
  stats.publishers = Array.isArray(due) ? due.length : 0;
  log(`გამომცემელი მეილისთვის: ${stats.publishers}, თამაში: ${(due || []).reduce((n, r) => n + (r.items?.length || 0), 0)}.`);
  if (canSend && stats.publishers) {
    const deckUrls = {};
    for (const r of due) {
      for (const i of r.items || []) {
        if (!i.deck) continue;
        try { deckUrls[i.delivery] = await sign(i.deck); } catch (e) { log(`::warning::deck-ის ბმული ვერ შეიქმნა: ${e.message}`); }
      }
    }
    const plan = planDigest(due, { siteUrl, games, deckUrls });
    for (const id of plan.dropped) {
      try { await rpc('digest_drop', { p_publisher: id }); } catch (e) { log(`::warning::digest_drop ვერ მოხერხდა (გამომცემელი ${id}): ${e.message}`); }
    }
    if (plan.dropped.length) log(`გამოტოვებული გამომცემელი (უვარგისი მისამართი ან გასაღები): ${plan.dropped.length}.`);
    for (const m of plan) {
      try {
        await send(m);
      } catch (e) { stats.failed += 1; log(`::warning::გამომცემლის მეილი ვერ გაიგზავნა: ${e.message}`); await pause(); continue; }
      stats.sent += 1;
      // მეილი წავიდა: მონიშვნა აუცილებელია, თორემ შემდეგ გაშვებაზე მეორედ წავა. ერთხელ ვცდით თავიდან.
      await markTwice(() => rpc('digest_mark', { p_publisher: m.publisherId, p_deliveries: m.deliveries }), `გამომცემელი ${m.publisherId}`);
      await pause();
    }
  }

  // 2. დეველოპერები.
  const notes = await rpc('digest_notifications');
  stats.notices = Array.isArray(notes) ? notes.length : 0;
  log(`დეველოპერის შეტყობინება მეილისთვის: ${stats.notices}.`);
  if (stats.notices && canSend) {
    for (const m of planNotices(notes, { siteUrl, games })) {
      try {
        await send(m);
      } catch (e) { stats.failed += 1; log(`::warning::დეველოპერის მეილი ვერ გაიგზავნა: ${e.message}`); await pause(); continue; }
      stats.sent += 1;
      await markTwice(() => rpc('digest_notifications_mark', { p_ids: m.ids, p_state: 'sent' }), `შეტყობინებები ${m.ids.join(',')}`);
      await pause();
    }
  } else if (stats.notices && !dry) {
    stats.skipped = await rpc('digest_notifications_mark', { p_ids: notes.map((n) => n.id), p_state: 'skipped' });
    log(`შეტყობინებები მოინიშნა გაუგზავნელად (საიტზე ჩანს): ${stats.skipped}.`);
  }
  log(`გაიგზავნა ${stats.sent}, ვერ გაიგზავნა ${stats.failed}.`);
  return stats;
}
