// თამაშების კატალოგი (/games/): ფილები, ძებნა, ფილტრები, დალაგება. სუფთა ფუნქციები: გვერდიც და ტესტიც ამას იყენებს.
// row:   { name, developer, status, free, try, platforms: [], genre, reviews }
// state: { status: 'all' | 'released' | 'upcoming', free, try, q, platform, genre, developer, sort }
import { kaCompare } from './ka.js';
import { genreLabel } from './genres.js';
import { KA } from '../i18n/ka-default.js';

// რამდენი ბარათი ჩანს, სანამ „მეტის ჩვენებას“ დააჭერენ, და რამდენი ემატება ყოველ დაჭერაზე.
export const PAGE = 12;
export const SORTS = { def: 'ჯერ გამოშვებული', pop: 'ჯერ პოპულარული', az: 'ანბანით' };
export const STATUS_TILES = { released: 'გამოშვებულია', upcoming: 'მზადდება' };
export const EMPTY = Object.freeze({ status: 'all', free: false, try: false, q: '', platform: '', genre: '', developer: '', sort: 'def' });
const Q_MAX = 60;
const ORDER = { released: 0, 'in-development': 1, prototype: 2 };
// „მზადდება“ ფილა ორივეს მოიცავს: მზადდება და პროტოტიპი.
const isUpcoming = (status) => status !== 'released';
const low = (s) => String(s ?? '').toLowerCase();

// მისამართი → state. უცნობ მნიშვნელობებს აგდებს. ძველი ბმულებიც მუშაობს: ?status=prototype, ?try=demo,
// ?platform=Windows,Linux (იქიდან პირველი ნაცნობი მნიშვნელობა რჩება).
// options: { platform: [...], genre: [...], developer: [...] } — რა არის ჩამოსაშლელ სიებში.
export function parseCatalog(search, options = {}) {
  const p = new URLSearchParams(search);
  const state = { ...EMPTY };
  const status = (p.get('status') || '').split(',')[0];
  if (status === 'released') state.status = 'released';
  else if (status === 'upcoming' || status === 'in-development' || status === 'prototype') state.status = 'upcoming';
  state.free = (p.get('price') || '').split(',').includes('free');
  state.try = (p.get('try') || '').split(',').some((v) => v === '1' || v === 'demo' || v === 'playtest');
  for (const key of ['platform', 'genre', 'developer']) {
    const raw = p.get(key) || '';
    const allowed = options[key] || [];
    state[key] = allowed.includes(raw) ? raw : raw.split(',').find((v) => allowed.includes(v)) || '';
  }
  state.q = (p.get('q') || '').trim().slice(0, Q_MAX);
  const sort = p.get('sort');
  state.sort = Object.hasOwn(SORTS, sort) ? sort : 'def';
  return state;
}

// state → მისამართის ნაწილი („?price=free&genre=RPG“ ან ცარიელი). ნაგულისხმევი მნიშვნელობები არ იწერება.
export function catalogSearch(state) {
  const p = new URLSearchParams();
  if (state.status !== 'all') p.set('status', state.status);
  if (state.free) p.set('price', 'free');
  if (state.try) p.set('try', '1');
  for (const key of ['platform', 'genre', 'developer']) if (state[key]) p.set(key, state[key]);
  if (state.q.trim()) p.set('q', state.q.trim());
  if (state.sort !== 'def') p.set('sort', state.sort);
  const s = p.toString();
  return s ? `?${s}` : '';
}

// ძებნა სახელსა და დეველოპერში, რეგისტრის გარეშე. ყველა პირობა ერთად უნდა სრულდებოდეს.
export function matchGame(row, state) {
  const q = low(state.q).trim();
  return (state.status === 'all' || (state.status === 'released' ? row.status === 'released' : isUpcoming(row.status)))
    && (!state.free || row.free === true)
    && (!state.try || row.try === true)
    && (!state.platform || (row.platforms || []).includes(state.platform))
    && (!state.genre || row.genre === state.genre)
    && (!state.developer || row.developer === state.developer)
    && (!q || low(row.name).includes(q) || low(row.developer).includes(q));
}

const byDefault = (a, b) => (ORDER[a.status] ?? 9) - (ORDER[b.status] ?? 9) || kaCompare(a.name, b.name);
// def: ჯერ გამოშვებული, მერე მზადდება, მერე პროტოტიპი; pop: მაღაზიის რევიუების რაოდენობით; az: სახელით.
export function sortGames(rows, sort = 'def') {
  const list = [...rows];
  if (sort === 'pop') return list.sort((a, b) => (b.reviews || 0) - (a.reviews || 0) || byDefault(a, b));
  if (sort === 'az') return list.sort((a, b) => kaCompare(a.name, b.name));
  return list.sort(byDefault);
}

// ფილების რიცხვები.
export function tileCounts(rows) {
  const count = (fn) => rows.filter(fn).length;
  return {
    all: rows.length,
    developers: new Set(rows.map((r) => r.developer).filter(Boolean)).size,
    released: count((r) => r.status === 'released'),
    upcoming: count((r) => isUpcoming(r.status)),
    dev: count((r) => r.status === 'in-development'),
    proto: count((r) => r.status === 'prototype'),
    free: count((r) => r.free === true),
    try: count((r) => r.try === true),
  };
}

// ჩართული ფილტრები, იმ რიგით, როგორც ჩიპებად ჩანს. key-ით ჩიპი თავის ფილტრს ხსნის (clearKey).
// loc = { lang, t } (src/i18n); მის გარეშე ქართულია (ტექსტი იგივეა, რაც STATUS_TILES-ში).
export function chipsOf(state, loc = KA) {
  const chips = [];
  if (state.status !== 'all') chips.push({ key: 'status', label: loc.t(`games.tile.${state.status}`) });
  if (state.free) chips.push({ key: 'free', label: loc.t('games.chip.free') });
  if (state.try) chips.push({ key: 'try', label: loc.t('games.chip.try') });
  for (const key of ['platform', 'genre', 'developer']) if (state[key]) chips.push({ key, label: key === 'genre' ? genreLabel(state[key], loc.lang) : state[key] });
  if (state.q.trim()) chips.push({ key: 'q', label: loc.t('chip.query', { q: state.q.trim() }) });
  return chips;
}

export const clearKey = (state, key) => ({ ...state, [key]: EMPTY[key] });
// ყველაფრის მოხსნა; დალაგება ფილტრი არ არის და რჩება.
export const clearAll = (state) => ({ ...EMPTY, sort: state.sort });
// ტელეფონზე „ფილტრები“ ღილაკის რიცხვი: რამდენი ჩამოსაშლელი სიაა არჩეული.
export const listFilters = (state) => ['platform', 'genre', 'developer'].filter((k) => state[k]).length;
// „ყველა თამაში“ ფილა ჩართულია, როცა სხვა ფილა არ არის არჩეული (სიები და ძებნა მას არ თიშავს).
export const allTileOn = (state) => state.status === 'all' && !state.free && !state.try;
