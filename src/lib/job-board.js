// ვაკანსიების გვერდი (/jobs/): ფილები (ყველა, ქართული, უცხოური), ძებნა პოზიციით, სტუდიის სია.
// სუფთა ფუნქციები: გვერდიც და ტესტიც ამას იყენებს.
// row:   { title, studio, origin }        (studio = სტუდიის slug, origin = 'georgian' | 'foreign')
// state: { origin: 'all' | 'georgian' | 'foreign', studio, q }
// loc = { lang, t } (src/i18n); მის გარეშე ქართულია (ტექსტი იგივეა, რაც ORIGIN_TILES-სა და ORIGIN_CHIPS-ში).
import { KA } from '../i18n/ka-default.js';
export const EMPTY = Object.freeze({ origin: 'all', studio: '', q: '' });
export const ORIGIN_TILES = { all: 'ღია ვაკანსია', georgian: 'ქართულ სტუდიებში', foreign: 'უცხოურ სტუდიებში' };
export const ORIGIN_CHIPS = { georgian: 'ქართული', foreign: 'უცხოური, საქართველოში' };
const Q_MAX = 60;
const low = (s) => String(s ?? '').toLowerCase();

// მისამართი → state. უცნობ მნიშვნელობებს აგდებს; ძველი ბმულის რამდენიმე მნიშვნელობიდან (?studio=a,b) პირველი ნაცნობი რჩება.
// studios: სტუდიების slug-ები, რომლებსაც ვაკანსია აქვს.
export function parseJobs(search, studios = []) {
  const p = new URLSearchParams(search);
  const first = (key, allowed) => (p.get(key) || '').split(',').find((v) => allowed.includes(v)) || '';
  return {
    origin: first('origin', ['georgian', 'foreign']) || 'all',
    studio: first('studio', studios),
    q: (p.get('q') || '').trim().slice(0, Q_MAX),
  };
}

export function jobsSearch(state) {
  const p = new URLSearchParams();
  if (state.origin !== 'all') p.set('origin', state.origin);
  if (state.studio) p.set('studio', state.studio);
  if (state.q.trim()) p.set('q', state.q.trim());
  const s = p.toString();
  return s ? `?${s}` : '';
}

// ძებნა მხოლოდ პოზიციის სახელში, რეგისტრის გარეშე.
export function matchJob(row, state) {
  const q = low(state.q).trim();
  return (state.origin === 'all' || row.origin === state.origin)
    && (!state.studio || row.studio === state.studio)
    && (!q || low(row.title).includes(q));
}

// ფილების რიცხვები: რამდენი ვაკანსია და რამდენ სტუდიაში.
export function jobTiles(rows, loc = KA) {
  const of = (origin) => {
    const mine = rows.filter((r) => origin === 'all' || r.origin === origin);
    return { key: origin, label: loc.t(`jobs.tile.${origin}`), n: mine.length, studios: new Set(mine.map((r) => r.studio)).size };
  };
  return ['all', 'georgian', 'foreign'].map(of);
}

// სტუდიებად დაჯგუფება: მეტი ვაკანსია ზემოთ; ტოლზე საწყისი რიგი რჩება. ცარიელი ჯგუფი არ ჩანს.
export function groupJobs(rows) {
  const groups = [];
  for (const r of rows) {
    let g = groups.find((x) => x.studio === r.studio);
    if (!g) groups.push(g = { studio: r.studio, rows: [] });
    g.rows.push(r);
  }
  return groups.sort((a, b) => b.rows.length - a.rows.length);
}

// names: { slug: 'სტუდიის სახელი' }
export function jobChips(state, names = {}, loc = KA) {
  const chips = [];
  if (state.origin !== 'all') chips.push({ key: 'origin', label: loc.t(`origin.${state.origin}`) });
  if (state.studio) chips.push({ key: 'studio', label: names[state.studio] || state.studio });
  if (state.q.trim()) chips.push({ key: 'q', label: loc.t('chip.query', { q: state.q.trim() }) });
  return chips;
}

export const clearKey = (state, key) => ({ ...state, [key]: EMPTY[key] });
