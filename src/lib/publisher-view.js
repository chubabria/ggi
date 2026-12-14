// გამომცემლების საჯარო გვერდების ლოგიკა (კატალოგი, ერთი გამომცემელი, განაცხადი, მეილის ბმულები).
// აქ მხოლოდ სუფთა ფუნქციებია (DOM-ის გარეშე, ტესტი: tests/unit/publisher-view.test.js); ბაზის წესები, სიტყვები და
// წარწერები src/lib/publishers.js-შია, აქ მათ ვიყენებთ და არ ვიმეორებთ.
import {
  GENRE_CODES, PLATFORMS, STAGES, OFFERS, TABS, ANSWERS, DELIVERY_MODES,
  isAccepting, isGeorgian, labels, placeText, originText, budgetText, statusText, numsText, initials, todayTbilisi,
} from './publishers.js';
import { genreLabel, genreLabels } from './genres.js';

// ── კატალოგის ფილტრები და მისამართი ─────────────────────────────────────────
export const EMPTY = { tab: 'all', q: '', genre: '', platform: '', stage: '', offer: '' };
export const FILTER_NAMES = { genre: 'ჟანრი', platform: 'პლატფორმა', stage: 'სტადია', offer: 'შეთავაზება' };
const FILTER_NAMES_EN = { genre: 'Genre', platform: 'Platform', stage: 'Stage', offer: 'Offer' };
const ALLOWED = { genre: GENRE_CODES, platform: Object.keys(PLATFORMS), stage: Object.keys(STAGES), offer: Object.keys(OFFERS) };
const VOCAB = { platform: PLATFORMS, stage: STAGES, offer: OFFERS };

// ?tab=geo&genre=Puzzle → { ...EMPTY, tab: 'geo', genre: 'Puzzle' }. უცნობი მნიშვნელობა იგნორდება.
export function parseFilters(search) {
  const sp = new URLSearchParams(typeof search === 'string' ? search : '');
  const f = { ...EMPTY };
  const tab = sp.get('tab');
  if (tab && Object.hasOwn(TABS, tab)) f.tab = tab;
  f.q = String(sp.get('q') ?? '').slice(0, 60);
  for (const k of Object.keys(ALLOWED)) {
    const v = sp.get(k);
    if (v && ALLOWED[k].includes(v)) f[k] = v;
  }
  return f;
}
// პირიქით: მხოლოდ არაცარიელი ველები; ცარიელზე ''.
export function filterSearch(f) {
  const sp = new URLSearchParams();
  if (f?.tab && f.tab !== 'all' && Object.hasOwn(TABS, f.tab)) sp.set('tab', f.tab);
  if (String(f?.q ?? '').trim()) sp.set('q', String(f.q).trim());
  for (const k of Object.keys(ALLOWED)) if (f?.[k]) sp.set(k, f[k]);
  const s = sp.toString();
  return s ? `?${s}` : '';
}
export const filterLabel = (key, value, lang = 'ka') => (key === 'genre' ? genreLabel(value, lang) : labels([value], VOCAB[key], lang)[0]);
// ჩართული ფილტრების „ჩიპები“ მოხსნის ღილაკისთვის.
export function filterChips(f, lang = 'ka') {
  return Object.keys(FILTER_NAMES).filter((k) => f?.[k]).map((k) => {
    const label = filterLabel(k, f[k], lang);
    return { key: k, label, aria: lang === 'en' ? `${FILTER_NAMES_EN[k]}: ${label} — remove` : `${FILTER_NAMES[k]}: ${label} — მოხსნა` };
  });
}
export const filterCount = (f) => filterChips(f).length + (String(f?.q ?? '').trim() ? 1 : 0);
export const anyActive = (f) => filterCount(f) > 0 || (f?.tab ?? 'all') !== 'all';

// ── ბარათი ───────────────────────────────────────────────────────────────────
// ლოგოს ადგილის ფერი (ფონი, ასო) სახელიდან: ერთი და იგივე გამომცემელი ყოველთვის ერთ ფერს იღებს.
export const TONES = [
  ['#0e1c16', '#6fe3a8'], ['#2a1316', '#ff8a90'], ['#0f1828', '#8ab8ff'],
  ['#221c0c', '#e3b866'], ['#1e1b2e', '#b9a8f5'], ['#102727', '#6fd9d0'],
];
export function toneOf(key) {
  let n = 0;
  for (const ch of String(key ?? '')) n = (n * 31 + ch.codePointAt(0)) >>> 0;
  return TONES[n % TONES.length];
}
export const isPubSlug = (s) => typeof s === 'string' && /^[a-z0-9][a-z0-9-]{0,79}$/.test(s);
export const viewHref = (viewUrl, slug) => `${viewUrl}?s=${encodeURIComponent(slug)}`;
// საიტის ბმული მხოლოდ https-ით (სხვა სქემა, მაგ. javascript:, არასდროს ხვდება href-ში).
export const safeSite = (u) => (typeof u === 'string' && /^https:\/\/[^\s<>"'\\]+$/.test(u.trim()) ? u.trim() : '');
export const siteHost = (u) => { try { return new URL(safeSite(u)).host.replace(/^www\./, ''); } catch { return ''; } };

// publisher_list-ის სტრიქონი → ბარათის ტექსტები. ყველაფერი უბრალო ტექსტია (textContent-ით ჩასაწერი).
export function cardView(p, lang = 'ka', today = todayTbilisi()) {
  const open = isAccepting(p, today);
  const account = p?.delivery === 'account';
  return {
    slug: String(p?.slug ?? ''),
    name: String(p?.name ?? ''),
    initials: initials(p?.name) || '?',
    tone: toneOf(p?.slug || p?.name),
    demo: Boolean(p?.is_demo),
    place: placeText(p, lang),
    geo: isGeorgian(p),
    geoTag: originText(p, lang),
    offers: labels(p?.offers, OFFERS, lang),
    genres: genreLabels(p?.genres, lang).join(', '),
    platforms: labels(p?.platforms, PLATFORMS, lang).join(' · '),
    stages: labels(p?.stages, STAGES, lang).join(' / '),
    hasBudget: Boolean(String(p?.budget ?? '').trim()),
    budget: budgetText(p, lang),
    open,
    status: statusText(p, lang, today),
    how: (account ? DELIVERY_MODES.account : DELIVERY_MODES.email)[lang === 'en' ? 'en' : 'ka'],
    howAria: lang === 'en' ? (account ? 'Receives games in the site dashboard' : 'Receives games by email') : (account ? 'იღებს საიტის კაბინეტში' : 'იღებს მეილით'),
    nums: numsText(p, lang),
  };
}
// რიცხვის ხაზი: „<b>4</b> გამომცემელი 6-დან“ / „<b>4</b> of 6 publishers“ (რიცხვი ცალკე იხატება).
export const countNoun = (total, lang = 'ka') => (lang === 'en' ? `of ${total} ${total === 1 ? 'publisher' : 'publishers'}` : `გამომცემელი ${total}-დან`);
// კატალოგის ქვედა შენიშვნა: დემოს ახსნა (თუ დემოა სიაში) და დალაგების წესი.
export function demoNote(list, lang = 'ka') {
  const rows = Array.isArray(list) ? list : [];
  const demo = rows.filter((p) => p?.is_demo).length;
  const en = lang === 'en';
  const order = en ? 'Order: publishers open to pitches first, then alphabetical.' : 'დალაგება: ჯერ ვინც ახლა იღებს pitch-ებს, შემდეგ ანბანით.';
  if (!demo) return order;
  if (demo === rows.length) return en ? `All entries are demos: the site launches with demo publishers first and real ones replace them later. ${order}` : `ყველა ჩანაწერი დემოა: საიტი ჯერ დემო გამომცემლებით გაეშვება და ნამდვილები მერე ჩაენაცვლება. ${order}`;
  return en ? `Publishers marked “Demo” are fictional and do not receive pitches. ${order}` : `„დემო“ ნიშნით მონიშნული გამომცემლები გამოგონილია და pitch-ს არ იღებენ. ${order}`;
}

// ── დეველოპერის თამაშები ↔ გამომცემლები ──────────────────────────────────────
// my_pitchable_games-ის თამაში ემთხვევა გამომცემელს, თუ ის ახლა იღებს და ჟანრიც და პლატფორმაც ემთხვევა.
// სტადიას დეველოპერი pitch-ის გაგზავნისას ირჩევს, ამიტომ აქ არ ითვლება (ზუსტი სია pitch-ის გვერდზეა: pitch_matches).
const hits = (a, b) => (Array.isArray(a) ? a : []).some((x) => (Array.isArray(b) ? b : []).includes(x));
export const gameFits = (pub, game, today = todayTbilisi()) => isAccepting(pub, today) && hits(pub?.genres, game?.genres) && hits(pub?.platforms, game?.platforms);
export function devMatches(games, pubs, today = todayTbilisi()) {
  const list = Array.isArray(pubs) ? pubs : [];
  const per = (Array.isArray(games) ? games : []).filter((g) => g && typeof g.game_slug === 'string')
    .map((g) => ({ slug: g.game_slug, pubs: list.filter((p) => gameFits(p, g, today)).map((p) => p.slug) }));
  const matched = per.filter((g) => g.pubs.length > 0);
  return { games: matched.map((g) => ({ slug: g.slug, count: g.pubs.length })), publishers: new Set(matched.flatMap((g) => g.pubs)).size, total: per.length };
}
// { lead, detail } ბანერისთვის; names: { slug: სახელი }. თამაში არ აქვს → null.
export function matchText(m, names = {}, lang = 'ka') {
  if (!m || !m.total) return null;
  const name = (slug) => (Object.hasOwn(names, slug) && names[slug]) || slug;
  const detail = `${m.games.map((g) => `${name(g.slug)} → ${g.count}`).join(', ')}.`;
  if (lang === 'en') {
    if (!m.games.length) return { lead: m.total === 1 ? 'Your game does not match any publisher right now.' : 'Your games do not match any publisher right now.', detail: 'Criteria change: you can still prepare a pitch.' };
    const games = m.games.length === 1 ? '1 game matches' : `${m.games.length} games match`;
    return { lead: `Your ${games} ${m.publishers} ${m.publishers === 1 ? 'publisher' : 'publishers'}.`, detail };
  }
  if (!m.games.length) return { lead: m.total === 1 ? 'შენი თამაში ახლა არცერთ გამომცემელს არ ემთხვევა.' : 'შენი თამაშები ახლა არცერთ გამომცემელს არ ემთხვევა.', detail: 'კრიტერიუმები იცვლება: შეგიძლია pitch მაინც მოამზადო.' };
  return { lead: `შენი ${m.games.length} თამაში ემთხვევა ${m.publishers} გამომცემელს.`, detail };
}

// ── მეილის ბმულები ─────────────────────────────────────────────────────────────
// ენა ამ გვერდებზე მისამართიდანაა (/en/publishers/answer/ და ა.შ.): მეილი გამომცემლის ენის ბმულს აგზავნის.

// token_delivery-ს პასუხი + ბმულის a → რა ვაჩვენოთ:
//   'invalid' | 'expired' — ბმული აღარ მუშაობს;  'already' — საბოლოო პასუხი უკვე არის (ან იგივე პასუხი);
//   'choose' — პასუხი ბმულში არ არის/უცნობია: სამი ღილაკი;  'confirm' — ერთი დაჭერა დასადასტურებლად.
// „მეტი ინფორმაცია მინდა“ საბოლოო არ არის: მის შემდეგაც შეიძლება „მაინტერესებს“ ან „არ მერგება“.
export const FINAL = ['interested', 'declined'];
export function answerPlan(res, a) {
  const state = res?.state;
  if (state !== 'ok') return { mode: state === 'expired' ? 'expired' : 'invalid' };
  const game = typeof res.game === 'string' ? res.game : '';
  const status = typeof res.status === 'string' ? res.status : 'sent';
  if (FINAL.includes(status)) return { mode: 'already', game, status };
  if (!Object.hasOwn(ANSWERS, a)) return { mode: 'choose', game, status };
  if (status === a) return { mode: 'already', game, status };
  return { mode: 'confirm', game, status, answer: a };
}

// manage_by_token-ის პასუხი → რა მოქმედებები ჩანს. a = ბმულიდან (pause | unsubscribe): ის წინ დგება, მაგრამ
// თავისით არ სრულდება — ადამიანი ღილაკს აჭერს.
export const MANAGE_ACTIONS = ['pause', 'resume', 'unsubscribe', 'subscribe'];
export function managePlan(res, a = '') {
  const state = res?.state;
  if (state !== 'ok') return { mode: state === 'expired' ? 'expired' : 'invalid', actions: [] };
  const paused = Boolean(res.paused);
  const subscribed = res.email_freq !== 'never';
  const actions = [paused ? 'resume' : 'pause', subscribed ? 'unsubscribe' : 'subscribe'];
  const focus = actions.includes(a) ? a : '';
  return {
    mode: 'ok', name: String(res.name ?? ''), paused, until: res.paused_until ? String(res.paused_until).slice(0, 10) : '',
    freq: typeof res.email_freq === 'string' ? res.email_freq : 'weekly', subscribed, actions: focus ? [focus, ...actions.filter((x) => x !== focus)] : actions, focus,
  };
}
// პაუზის თარიღი (არჩევითი): '' ან 'YYYY-MM-DD' ხვალიდან ერთ წლამდე (იგივე წესი, რაც ბაზაში). → null (კარგია) ან შეცდომა.
export function pauseDateError(value, today = todayTbilisi(), lang = 'ka') {
  const v = String(value ?? '').trim();
  if (!v) return null;
  const bad = lang === 'en' ? 'The date must be in the future, within a year.' : 'თარიღი უნდა იყოს მომავალში, ერთ წლამდე.';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v) || Number.isNaN(Date.parse(`${v}T00:00:00Z`))) return bad;
  const max = new Date(Date.parse(`${today}T00:00:00Z`) + 366 * 864e5).toISOString().slice(0, 10);
  return v > today && v <= max ? null : bad;
}

// ── განაცხადის ფორმა ─────────────────────────────────────────────────────────
// ქვეყნების სია ფორმისთვის (საქართველო პირველი, დანარჩენი სახელით). სახელს publishers.js-ის countryName აძლევს.
export const COUNTRY_CODES = [
  'GE', 'AM', 'AZ', 'TR', 'UA', 'PL', 'DE', 'NL', 'GB', 'FR', 'ES', 'IT', 'SE', 'FI', 'DK', 'NO', 'CZ', 'EE', 'LT', 'LV', 'AT', 'CH',
  'BE', 'IE', 'PT', 'RO', 'BG', 'GR', 'HU', 'CY', 'IL', 'AE', 'KZ', 'US', 'CA', 'BR', 'JP', 'KR', 'CN', 'SG', 'AU',
];

// applyArgs-ის შეცდომა → რომელ ველზე გადავიდეს ფოკუსი (ქართული და ინგლისური ტექსტი). ცნობილი არ არის → ''.
// ტექსტები publishers.js-შია; თუ იქ შეიცვლება, ტესტი (tests/unit/publisher-view.test.js) ამას შეამჩნევს.
const FIELD_OF = [
  [/სახელი|publisher name/i, 'name'], [/ქვეყანა|country/i, 'country'], [/მეილი|email/i, 'email'], [/https/i, 'site'],
  [/ჟანრ|genre/i, 'genres'], [/პლატფორმა|platform/i, 'platforms'], [/სტადია|stage/i, 'stages'], [/სთავაზობ|offer/i, 'offers'],
  [/ტელეფონი|phone/i, 'phone'], [/რიცხვი|number/i, 'responseDays'], [/თანხმობა|consent/i, 'consent'], [/გრძელია|too long/i, 'about'],
];
export const errorField = (msg) => (FIELD_OF.find(([re]) => re.test(String(msg ?? ''))) || [null, ''])[1];
