// ჯილდოები საიტზე. წესებს ბაზა წყვეტს (supabase/migrations/006_rewards.sql); აქ მხოლოდ ის არის,
// რა წარწერა და რომელი ღილაკი ჩანდეს, და გუნდის ფორმის შემოწმება გაგზავნამდე.
// წევრის გვერდის ტექსტი ლექსიკონიდანაა (rw.*): ბოლო არგუმენტი loc = { lang, t } (src/i18n); მის გარეშე ქართულია.
// KIND_NAMES და KIND_HELP ქართული სიაა (გუნდის გვერდი); ka.js-ის rw.kind.* და rw.help.* იგივე უნდა იყოს (ტესტი ამოწმებს).
import { LEVELS } from './levels.js';
import { KA } from '../i18n/ka-default.js';

export const KIND_NAMES = { claim: 'ვინც მოასწრებს', raffle: 'გათამაშება' };
export const KIND_HELP = {
  claim: 'ვინც პირობას აკმაყოფილებს, იღებს, სანამ მარაგია.',
  raffle: 'მსურველები ეწერებიან, გამარჯვებულს ბაზა შემთხვევით ირჩევს.',
};

// ჯილდოს მდგომარეობა გვერდისთვის: 'open' | 'expired' (ღიაა, მაგრამ ვადა გავიდა) | 'done' | 'cancelled'.
export function phase(r, now = Date.now()) {
  if (r.status !== 'open') return r.status === 'cancelled' ? 'cancelled' : 'done';
  return r.closes_at && new Date(r.closes_at).getTime() <= now ? 'expired' : 'open';
}

export const left = (r) => Math.max(0, (r.quantity || 0) - (r.taken || 0));

// რა პირობაა: დონის ზღვარი და ამ თვის აქტივობა. დონის სახელი ჩანს, თუ ზღვარი ზუსტად დონეს ემთხვევა.
export function requirements(r, loc = KA) {
  const out = [];
  if (r.min_points > 0) {
    const i = LEVELS.findIndex((l) => l.min === r.min_points);
    out.push(i >= 0 ? loc.t('rw.req.level', { name: loc.t(`level.${i + 1}`), n: r.min_points }) : loc.t('rw.req.points', { n: r.min_points }));
  }
  if (r.min_month > 0) out.push(loc.t('rw.req.month', { n: r.min_month }));
  return out.length ? out : [loc.t('rw.req.all')];
}

export const kindName = (k, loc = KA) => (Object.hasOwn(KIND_NAMES, k) ? loc.t(`rw.kind.${k}`) : String(k ?? ''));
export const kindHelp = (k, loc = KA) => (Object.hasOwn(KIND_HELP, k) ? loc.t(`rw.help.${k}`) : '');

// შეუძლია თუ არა ამ წევრს აღება ან ჩაწერა. me = null (სტუმარი) ან { points, month, rank }.
// პასუხი: { can, why: null | 'login' | 'staff' | 'points' | 'month', need } — need = რამდენი ქულა აკლია.
export function gate(r, me) {
  if (!me) return { can: false, why: 'login', need: 0 };
  if (me.rank >= 2) return { can: false, why: 'staff', need: 0 };
  if ((me.points || 0) < r.min_points) return { can: false, why: 'points', need: r.min_points - (me.points || 0) };
  if ((me.month || 0) < r.min_month) return { can: false, why: 'month', need: r.min_month - (me.month || 0) };
  return { can: true, why: null, need: 0 };
}

export function gateText(g, loc = KA) {
  switch (g.why) {
    case 'staff': return loc.t('rw.staff');
    case 'points': return loc.t('rw.gate.points', { n: g.need });
    case 'month': return loc.t('rw.gate.month', { n: g.need });
    default: return '';
  }
}

// ბაზის პასუხი (claim_reward / enter_reward) წევრის ენაზე. ok: true = წარმატება.
// კოდი → ლექსიკონის გასაღები (rw.ans.*). claim/raffle: წარმატების ტექსტი ჯილდოს ტიპის მიხედვით.
const ANSWERS = ['already', 'closed', 'gone', 'staff', 'points', 'month', 'unknown'];
export function answer(kind, code, loc = KA) {
  if (code === 'ok') return { ok: true, text: loc.t(kind === 'claim' || kind === 'raffle' ? `rw.ans.${kind}` : 'rw.ans.done') };
  return { ok: false, text: ANSWERS.includes(code) ? loc.t(code === 'staff' ? 'rw.staff' : `rw.ans.${code}`) : loc.t('fail.retry') };
}

// ── გუნდის ფორმები ─────────────────────────────────────────────────────────
// გასაღებები ტექსტიდან: თითო ხაზზე ერთი, ცარიელი და გამეორებული იყრება.
export function parseCodes(text) {
  return [...new Set(String(text ?? '').split(/\r?\n/).map((s) => s.trim()).filter(Boolean))];
}

// room = რამდენი გასაღების ადგილია კიდევ (რაოდენობა − გაცემული − უკვე დამატებული).
export function codesError(codes, room) {
  if (!codes.length) return 'ჩასვი მინიმუმ ერთი გასაღები, თითო ხაზზე ერთი.';
  if (codes.some((c) => c.length > 200)) return 'გასაღები ძალიან გრძელია (მაქსიმუმ 200 სიმბოლო).';
  if (codes.length > room) return `ზედმეტია: ამ ჯილდოზე კიდევ ${Math.max(0, room)} გასაღების ადგილია.`;
  return null;
}

// დონეების სია ფორმისთვის: მნიშვნელობა = ქულის ზღვარი.
export const LEVEL_OPTIONS = LEVELS.map((l) => ({ value: l.min, label: l.min ? `${l.name} (${l.min} ქულიდან)` : 'ყველა წევრი' }));

// თარიღი (YYYY-MM-DD) → იმ დღის ბოლო თბილისის დროით. ცარიელი = ვადის გარეშე.
export const closesAt = (day) => (day ? `${day}T23:59:59+04:00` : null);

// ახალი ჯილდოს ფორმა → create_reward-ის არგუმენტები ან შეცდომა.
export function rewardArgs(f, now = Date.now()) {
  const title = String(f.title ?? '').trim();
  const sponsor = String(f.sponsor ?? '').trim();
  const description = String(f.description ?? '').trim();
  const note = String(f.note ?? '').trim();
  const quantity = Number(f.quantity);
  const minPoints = Number(f.min_points || 0);
  const minMonth = Number(f.min_month || 0);
  if (title.length < 3 || title.length > 80) return { error: 'სათაური უნდა იყოს 3-დან 80 სიმბოლომდე.' };
  if (!Object.hasOwn(KIND_NAMES, f.kind)) return { error: 'აირჩიე ტიპი.' };
  if (!Number.isInteger(quantity) || quantity < 1 || quantity > 500) return { error: 'რაოდენობა უნდა იყოს 1-დან 500-მდე.' };
  if (sponsor && (sponsor.length < 2 || sponsor.length > 60)) return { error: 'სპონსორის სახელი უნდა იყოს 2-დან 60 სიმბოლომდე.' };
  if (description.length > 600) return { error: 'აღწერა ძალიან გრძელია (მაქსიმუმ 600 სიმბოლო).' };
  if (note.length < 3) return { error: 'ჩაწერე, როგორ მიიღებს გამარჯვებული ჯილდოს (მას სხვაგან ვერ დავუკავშირდებით).' };
  if (note.length > 400) return { error: 'გამარჯვებულის მითითება ძალიან გრძელია (მაქსიმუმ 400 სიმბოლო).' };
  if (!LEVELS.some((l) => l.min === minPoints)) return { error: 'აირჩიე დონე სიიდან.' };
  if (!Number.isInteger(minMonth) || minMonth < 0 || minMonth > 10000) return { error: 'თვის ქულა უნდა იყოს 0-დან 10 000-მდე.' };
  const closes = closesAt(f.closes);
  if (closes && !(new Date(closes).getTime() > now)) return { error: 'ვადა მომავალში უნდა იყოს.' };
  return { args: { p_title: title, p_description: description, p_sponsor: sponsor, p_kind: f.kind, p_quantity: quantity,
    p_min_points: minPoints, p_min_month: minMonth, p_winner_note: note, p_closes_at: closes } };
}
