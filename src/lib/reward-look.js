// ჯილდოს ბარათის იერი (დაფა Rewards.dc.html): დონის ფერი და მარაგის ზოლი.
// ბაზაში ცალკე ველი არ არის: დონე = min_points-ის ზღვარი (levels.js), მარაგი = quantity − taken.
// ტექსტი ლექსიკონიდანაა (rw.gp.*, rw.stockLeft): ბოლო არგუმენტი loc = { lang, t } (src/i18n); მის გარეშე ქართულია.
import { LEVELS } from './levels.js';
import { KA } from '../i18n/ka-default.js';

// ფერი დონის მიხედვით, LEVELS-ის რიგით: ახალბედა … ლეგენდა.
export const TIER_COLORS = ['#9AA0AC', '#22C57A', '#3B82F6', '#A855F7', '#E76624', '#F5C542', '#E5202E'];
export const MONTH_COLOR = '#E0A91B'; // მხოლოდ თვის აქტივობის პირობა
export const OPEN_COLOR = '#6B7280'; // ყველა წევრისთვის

// { n, color, name }: n = დონის ნომერი (1–7) ან 0, თუ დონის პირობა არ არის.
export function tierOf(r) {
  const minPoints = Number(r?.min_points) || 0;
  const minMonth = Number(r?.min_month) || 0;
  if (minPoints <= 0) return { n: 0, color: minMonth > 0 ? MONTH_COLOR : OPEN_COLOR, name: null };
  const n = Math.max(1, LEVELS.filter((l) => minPoints >= l.min).length);
  return { n, color: TIER_COLORS[n - 1], name: LEVELS[n - 1].name };
}

// რამდენი ქულა აქვს წევრს პირობიდან (gate() რომ კარს არ უღებს): g = gate(r, me).
// პასუხი: null (დონე/თვე არ არის მიზეზი) ან { have, target, pct, text, aria }.
export function gateProgress(g, r, me, loc = KA) {
  if (!g || !me || (g.why !== 'points' && g.why !== 'month')) return null;
  const month = g.why === 'month';
  const target = Math.max(0, Number(month ? r?.min_month : r?.min_points) || 0);
  if (!target) return null;
  const have = Math.min(target, Math.max(0, Number(month ? me.month : me.points) || 0));
  const vars = { have, target, n: target };
  return { have, target, pct: Math.round((have / target) * 100), text: loc.t('rw.gp.text', vars), aria: loc.t(month ? 'rw.gp.month' : 'rw.gp.level', vars) };
}

// { left, total, pct, color, text, aria }: რამდენი დარჩა. ფერი: ≤30% წითელი, ≤70% ყვითელი, მეტი მწვანე.
export function stockOf(r, loc = KA) {
  const total = Math.max(0, Math.trunc(Number(r?.quantity) || 0));
  const left = Math.min(total, Math.max(0, total - (Math.trunc(Number(r?.taken) || 0))));
  const pct = total ? Math.round((left / total) * 100) : 0;
  const color = pct <= 30 ? '#E5202E' : pct <= 70 ? '#F5C542' : '#22C57A';
  return { left, total, pct, color, text: `${left} / ${total}`, aria: loc.t('rw.stockLeft', { left, total }) };
}
