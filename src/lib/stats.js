import stats from '../data/game-stats.json';

// მაღაზიის მონაცემები თამაშზე (scripts/fetch-stats.mjs ანახლებს დღეში ერთხელ).
export const statsOf = (slug) => stats[slug] || null;

const num = (n) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
const STORE = { steam: 'Steam', appstore: 'App Store' };

// მოკლე წარწერა: „Steam: 87% დადებითი · 804 რევიუ“ ან „App Store: 4.5 / 5 · 2 075 შეფასება“. რევიუების გარეშე — null.
export function ratingLabel(s) {
  if (!s || !s.total) return null;
  if (s.store === 'steam') return `${STORE.steam}: ${s.percent}% დადებითი · ${num(s.total)} რევიუ`;
  if (s.store === 'appstore' && s.rating != null) return `${STORE.appstore}: ${s.rating} / 5 · ${num(s.total)} შეფასება`;
  return null;
}

// ფერის კლასი: კარგი / საშუალო / ცუდი. ცოტა რევიუზე (10-ზე ნაკლები) ნეიტრალური, როგორც Steam-ზე.
export function ratingTone(s) {
  if (!s || !s.total || s.total < 10) return '';
  const p = s.store === 'steam' ? s.percent : s.rating != null ? s.rating * 20 : null;
  if (p == null) return '';
  return p >= 70 ? 'good' : p >= 40 ? 'mid' : 'bad';
}
