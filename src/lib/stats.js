import stats from '../data/game-stats.json';
import { MONTHS } from './ka.js';
import { KA } from '../i18n/ka-default.js';
import { formatNumber } from '../i18n/format.js';

// მაღაზიის მონაცემები თამაშზე (scripts/fetch-stats.mjs ანახლებს დღეში ერთხელ).
export const statsOf = (slug) => stats[slug] || null;

// Steam გამოშვების თარიღს ინგლისურად გვაწვდის („Nov 19, 2025“, „19 Nov, 2025“, „Nov 2025“): ქართულად ვწერთ.
// უცნობი ფორმა („Q1 2027“, „2027“) უცვლელად რჩება.
const EN_MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
// lang = 'en': იგივე ფორმა ბრიტანულად („19 November 2025“, „November 2025“).
const EN_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
export function releasedLabel(text, lang = 'ka') {
  const s = String(text ?? '').trim();
  const month = (name) => EN_MONTHS.indexOf(String(name).slice(0, 3).toLowerCase());
  const en = lang !== 'ka';
  const full = (d, mo, y) => (en ? `${Number(d)} ${EN_NAMES[mo]} ${y}` : `${Number(d)} ${MONTHS[mo]}, ${y}`);
  const part = (mo, y) => (en ? `${EN_NAMES[mo]} ${y}` : `${MONTHS[mo]}, ${y}`);
  let m = s.match(/^([A-Za-z]{3,9})\.? (\d{1,2}), (\d{4})$/);
  if (m && month(m[1]) >= 0) return full(m[2], month(m[1]), m[3]);
  m = s.match(/^(\d{1,2}) ([A-Za-z]{3,9})\.?,? (\d{4})$/);
  if (m && month(m[2]) >= 0) return full(m[1], month(m[2]), m[3]);
  m = s.match(/^([A-Za-z]{3,9})\.?,? (\d{4})$/);
  if (m && month(m[1]) >= 0) return part(month(m[1]), m[2]);
  return s;
}

export const num = (n) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
export const STORE = { steam: 'Steam', appstore: 'App Store', googleplay: 'Google Play' };

// დემო: Steam-ზე ცალკე აპია თავისი ნომრით (scripts/lib/stats.mjs წერს მხოლოდ ნომერს). ბმულს აქ ვაწყობთ,
// რომ მონაცემის ფაილში ჩაწერილი უცხო მისამართი საიტზე ვერასდროს მოხვდეს.
export const demoUrl = (s) => (s && s.store === 'steam' && typeof s.demo === 'string' && /^\d{1,10}$/.test(s.demo) ? `https://store.steampowered.com/app/${s.demo}/` : null);

// დამატებები (DLC, საუნდტრეკი) თამაშის გვერდისთვის. სახელიდან თამაშის სახელი იჭრება („Moldwasher - Soundtrack“ → „Soundtrack“):
// ისედაც ამ თამაშის გვერდზე ვართ. ბმული აქაც ნომრიდან იწყობა.
export function addonsOf(s, game = '') {
  if (s?.store !== 'steam' || !Array.isArray(s.addons)) return [];
  const head = String(game).trim().toLowerCase();
  return s.addons.filter((a) => /^\d{1,10}$/.test(String(a?.id)) && a.name).map((a) => {
    const cut = head && a.name.toLowerCase().startsWith(head) ? a.name.slice(head.length).replace(/^[\s:–—-]+/, '').trim() : '';
    return { ...a, name: cut || a.name, url: `https://store.steampowered.com/app/${a.id}/` };
  });
}

// თამაშები, რომელთა დემოც ახლავე შეიძლება ითამაშო. ჯერ გამოუსვლელები (იქ მოთამაშის აზრი ყველაზე მეტად სჭირდებათ), მერე სახელით.
export function demoGames(games, of = statsOf) {
  return games.map((game) => ({ game, demo: demoUrl(of(game.id)) })).filter((x) => x.demo)
    .sort((a, b) => (a.game.data.status === 'released') - (b.game.data.status === 'released') || a.game.data.name.localeCompare(b.game.data.name));
}

// Steam Playtest: 'open' = ყველა მაშინვე ერთვება; 'request' = მოთამაშე ითხოვს წვდომას და დეველოპერი ტალღებად უშვებს.
// შეერთება თამაშის საკუთარ Steam-გვერდზე ხდება, ამიტომ ცალკე ბმული არ გვჭირდება.
export const PLAYTEST_MODE = { open: 'ყველასთვის ღიაა', request: 'წვდომა მოთხოვნით' };
export const steamPlaytest = (s) => (s && s.store === 'steam' && Object.hasOwn(PLAYTEST_MODE, s.playtest) ? s.playtest : null);

// თამაშები, რომლებსაც Steam-ზე ახლა Playtest აქვს: ჯერ ყველასთვის ღია, მერე მოთხოვნით, მერე სახელით.
export function steamPlaytestGames(games, of = statsOf) {
  return games.map((game) => ({ game, mode: steamPlaytest(of(game.id)) })).filter((x) => x.mode)
    .sort((a, b) => (a.mode !== 'open') - (b.mode !== 'open') || a.game.data.name.localeCompare(b.game.data.name));
}

// მოკლე წარწერა: „Steam: 87% დადებითი · 804 რევიუ“ ან „App Store: 4.5 / 5 · 2 075 შეფასება“. რევიუების გარეშე — null.
// loc = { lang, t } (src/i18n); მის გარეშე ქართულია.
export function ratingLabel(s, loc = KA) {
  if (!s || !s.total) return null;
  const total = loc.lang === 'ka' ? num(s.total) : formatNumber(s.total, loc.lang);
  if (s.store === 'steam') return loc.t('rating.steam', { store: STORE.steam, pct: s.percent, total, n: s.total });
  if (s.rating != null && STORE[s.store]) return loc.t('rating.store', { store: STORE[s.store], rating: s.rating, total, n: s.total });
  return null;
}

// ფერის კლასი: კარგი / საშუალო / ცუდი. ცოტა რევიუზე (10-ზე ნაკლები) ნეიტრალური, როგორც Steam-ზე.
export function ratingTone(s) {
  if (!s || !s.total || s.total < 10) return '';
  const p = s.store === 'steam' ? s.percent : s.rating != null ? s.rating * 20 : null;
  if (p == null) return '';
  return p >= 70 ? 'good' : p >= 40 ? 'mid' : 'bad';
}

// თამაშის გვერდის ბლოკებისთვის: მოკლე ხაზი, დიდი რიცხვი, ზოლის სიგანე. რევიუების გარეშე — null.
// loc = { lang, t } (src/i18n); მის გარეშე ქართულია.
export function storeSummary(s, loc = KA) {
  if (!s || !s.total) return null;
  const n = (x) => (loc.lang === 'ka' ? num(x) : formatNumber(x, loc.lang));
  const t = (key, vars) => loc.t(key, vars);
  if (s.store === 'steam') {
    if (s.percent == null) return null;
    const neg = s.total - (s.positive ?? 0);
    const v = { pct: s.percent, total: n(s.total), n: s.total };
    return {
      short: t('store.steam.short', v),
      big: `${s.percent}%`, bigNote: t('store.steam.note', v),
      fill: s.percent, aria: t('store.steam.aria', { pos: n(s.positive ?? 0), neg: n(neg) }),
    };
  }
  if (s.rating == null) return null;
  const v = { rating: s.rating, total: n(s.total), n: s.total };
  return {
    short: t('store.rating.short', v),
    big: String(s.rating), bigNote: t('store.rating.note', v),
    fill: Math.round(s.rating * 20), aria: t('store.rating.aria', v),
  };
}

// „სხვა ქართული თამაშები“: ჯერ იმავე ჟანრის, მერე ყველაზე მეტი რევიუს მქონე. შედეგი ყოველ აწყობაზე ერთნაირია.
export function relatedGames(games, current, n = 4) {
  const total = (g) => statsOf(g.id)?.total || 0;
  return games
    .filter((g) => g.id !== current.id)
    .sort((a, b) =>
      (b.data.genre === current.data.genre) - (a.data.genre === current.data.genre)
      || total(b) - total(a) || a.data.name.localeCompare(b.data.name))
    .slice(0, n);
}
