import { kaCompare } from './ka.js';
// სტუდიების კატალოგი (/studios/): ტიპი, ძებნა, ქალაქი, პლატფორმა, დალაგება და „ახალი გუნდები და ღია როლები“.
// სუფთა ფუნქციები: გვერდი აწყობისას და ბრაუზერში ერთსა და იმავეს იყენებს, ტესტიც.

// კატალოგში სამი ტიპია. კომპანია, გუნდი და უცნობი ფორმა „სტუდიაა“; სოლო დეველოპერი ცალკეა.
// „გუნდი“ (early) არის ის, ვისაც ჯერ საჩვენებელი არაფერი აქვს: არც თამაში კატალოგში, არც საკუთარი საიტი, არც მაღაზიის გვერდი.
// ასეთი ჩანაწერი მთავარ სიაში („ყველა“) არ ჩანს, მხოლოდ თავის ჩანართში; როგორც კი რამე გამოჩნდება, თავისით გადადის.
export const TYPES = { studio: 'სტუდია', solo: 'სოლო', early: 'გუნდი' };
export const STORE_PAGE = /^https:\/\/(store\.steampowered\.com\/(app|developer|publisher|curator)\/|play\.google\.com\/store\/|apps\.apple\.com\/|[a-z0-9-]+\.itch\.io(\/|$))/i;
export const showsSomething = ({ games = 0, website, links } = {}) => games > 0 || Boolean(website) || Object.values(links ?? {}).some((u) => STORE_PAGE.test(String(u)));
export const typeOf = (kind, shows = true) => (!shows ? 'early' : kind === 'solo' ? 'solo' : 'studio');
// ვინც მთავარ სიაში ჩანს. მთავარი გვერდი და პრესის გვერდი ამ რიცხვს წერს, რომ /studios/-ს დაემთხვეს.
export const listedStudios = (studios, games) => studios.filter((s) => showsSomething({
  games: games.filter((g) => g.data.studio === s.id).length, website: s.data.website, links: s.data.links,
}));

// პლატფორმები ბარათზე და ფილტრში ჯგუფებად ჩანს: Windows და Linux ორივე „PC“-ა.
const GROUP_OF = {
  windows: 'PC', pc: 'PC', macos: 'PC', mac: 'PC', linux: 'PC', 'steam deck': 'PC',
  android: 'Mobile', ios: 'Mobile', mobile: 'Mobile',
  switch: 'Console', 'nintendo switch': 'Console', xbox: 'Console', playstation: 'Console', ps4: 'Console', ps5: 'Console', console: 'Console',
  vr: 'VR', 'meta quest': 'VR', quest: 'VR',
  web: 'Web', browser: 'Web',
};
export const PLATFORM_ORDER = ['PC', 'Console', 'Mobile', 'VR', 'Web'];
export function platformGroups(platforms) {
  const out = new Set();
  for (const p of Array.isArray(platforms) ? platforms : []) {
    const name = String(p ?? '').trim();
    if (name) out.add(GROUP_OF[name.toLowerCase()] || name);
  }
  const rank = (g) => (PLATFORM_ORDER.includes(g) ? PLATFORM_ORDER.indexOf(g) : PLATFORM_ORDER.length);
  return [...out].sort((a, b) => rank(a) - rank(b) || a.localeCompare(b));
}

export const SORTS = { new: 'ახალი დამატებული', games: 'მეტი თამაშით', az: 'ანბანით' };
export const EMPTY = { type: 'all', q: '', city: '', platform: '', focus: '', sort: 'new' };

const clean = (v) => String(v ?? '').replace(/\s+/g, ' ').trim();
const fold = (v) => clean(v).toLowerCase();

// მისამართი → მდგომარეობა. options: { cities, platforms, focuses } — რა არსებობს მონაცემებში; უცნობი მნიშვნელობა იგნორირდება.
export function parseState(search, options = {}) {
  const params = new URLSearchParams(search);
  const pick = (key, allowed) => { const v = params.get(key) || ''; return Array.isArray(allowed) && allowed.includes(v) ? v : ''; };
  const type = params.get('type');
  const sort = params.get('sort');
  return {
    type: Object.hasOwn(TYPES, type) ? type : 'all',
    q: clean(params.get('q')).slice(0, 60),
    city: pick('city', options.cities),
    platform: pick('platform', options.platforms),
    focus: pick('focus', options.focuses),
    sort: Object.hasOwn(SORTS, sort) ? sort : 'new',
  };
}
export function toSearch(state) {
  const params = new URLSearchParams();
  if (state.type && state.type !== 'all') params.set('type', state.type);
  for (const key of ['q', 'city', 'platform', 'focus']) if (clean(state[key])) params.set(key, clean(state[key]));
  if (state.sort && state.sort !== 'new') params.set('sort', state.sort);
  const s = params.toString();
  return s ? `?${s}` : '';
}
// დალაგება ფილტრი არ არის: „გასუფთავება“ მას არ ეხება.
export const anyActive = (state) => state.type !== 'all' || Boolean(clean(state.q) || state.city || state.platform || state.focus);
export const filterCount = (state) => [state.city, state.platform, state.focus].filter(Boolean).length;

// row: { type, name, city, platforms: [ჯგუფები], focus: [], games, added, order }
export function matches(row, state) {
  const q = fold(state.q);
  return (state.type === 'all' ? row.type !== 'early' : row.type === state.type)
    && (!state.city || row.city === state.city)
    && (!state.platform || (row.platforms || []).includes(state.platform))
    && (!state.focus || (row.focus || []).includes(state.focus))
    && (!q || fold(row.name).includes(q));
}
export function compare(sort) {
  const byName = (a, b) => kaCompare(fold(a.name), fold(b.name));
  if (sort === 'games') return (a, b) => (b.games || 0) - (a.games || 0) || byName(a, b);
  if (sort === 'az') return byName;
  return (a, b) => String(b.added || '').localeCompare(String(a.added || '')) || byName(a, b);
}
export const view = (rows, state) => rows.filter((r) => matches(r, state)).sort(compare(state.sort));

// ── ახალი გუნდები და ღია როლები ───────────────────────────────────
// როლს ტექსტიდან ვცნობთ (ვაკანსიის სათაური, პოსტის სათაური და დასაწყისი): ცალკე ველი არც ვაკანსიას აქვს, არც პოსტს.
export const ROLES = { dev: 'პროგრამისტი', art: 'არტისტი', design: 'გეიმ დიზაინერი', audio: 'ხმა და მუსიკა', qa: 'QA' };
const ROLE_WORDS = {
  dev: /პროგრამისტ|დეველოპერ|ინჟინერ|კოდ(?:ი|ერ)|programmer|developer|engineer|coder|\bunity\b|\bunreal\b|\bgodot\b|c\+\+|c#|backend|frontend|gameplay/i,
  art: /არტისტ|მხატვა|ანიმატორ|ილუსტრატორ|მოდელერ|artist|animator|illustrator|modell?er|\b[23]d\b|concept art|\bvfx\b|pixel art|\bui\b/i,
  design: /დიზაინერ|სცენარისტ|designer|level design|game design|narrative|writer/i,
  audio: /ხმის|ხმა(?![ა-ჿ])|მუსიკ|კომპოზიტორ|საუნდ|sound|audio|composer|music/i,
  qa: /\bqa\b|ტესტერ|ტესტირებ|tester|quality assurance/i,
};
export function rolesIn(...texts) {
  const s = texts.map((t) => String(t ?? '')).join(' \n ');
  return Object.keys(ROLES).filter((k) => ROLE_WORDS[k].test(s));
}
export const isRole = (k) => Object.hasOwn(ROLES, k);
