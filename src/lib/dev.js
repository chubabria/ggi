// დეველოპერის კაბინეტი. წესებს ბაზა წყვეტს (supabase/migrations/014_developers.sql); აქ მხოლოდ ის არის,
// რა წარწერა ჩანდეს, ფორმის შემოწმება გაგზავნამდე და სიების დალაგება გვერდისთვის.
// ეკრანის ტექსტი ლექსიკონიდანაა (dash.*): ბოლო არგუმენტი loc = { lang, t }; მის გარეშე ქართულია. CLAIM_STATUS ქართული
// სიაა გუნდის გვერდისთვის; ka.js-ის dash.claimStatus.* იგივე უნდა იყოს (ტესტი ამოწმებს).
import { phase } from './playtests.js';
import { KA } from '../i18n/ka-default.js';

export const CLAIM_STATUS = { pending: 'განიხილება', approved: 'დამტკიცებულია', rejected: 'უარყოფილია', revoked: 'გაუქმებულია' };
// ახსნის სიგრძე („ვინ ხარ სტუდიაში და როგორ გადავამოწმოთ“). იგივეა ბაზაში.
export const NOTE = [20, 600];
export const REASON = [3, 300];
export const claimStatus = (s, loc = KA) => (Object.hasOwn(CLAIM_STATUS, s) ? loc.t(`dash.claimStatus.${s}`) : String(s ?? ''));

const SLUG = /^[a-z0-9-]{1,80}$/;
// სიმბოლოებს ისე ვითვლით, როგორც ბაზა (char_length): ემოჯი ერთი სიმბოლოა და არა ორი.
const len = (s) => [...s].length;
const text = (v) => String(v ?? '').trim();

// ფორმა → claim_studio-ს არგუმენტები ან შეცდომა.
export function claimArgs(f, loc = KA) {
  const studio = text(f?.studio);
  const note = text(f?.note);
  if (!SLUG.test(studio)) return { error: loc.t('dash.err.studio') };
  if (len(note) < NOTE[0]) return { error: loc.t('dash.err.noteShort', { n: NOTE[0] }) };
  if (len(note) > NOTE[1]) return { error: loc.t('dash.err.noteLong', { n: NOTE[1] }) };
  return { args: { p_studio: studio, p_note: note } };
}

// ბაზის პასუხი (claim_studio) წევრის ენაზე: dash.ans.*.
const ANSWERS = ['ok', 'exists'];
export function claimAnswer(code, loc = KA) {
  return { ok: code === 'ok', text: loc.t(ANSWERS.includes(code) ? `dash.ans.${code}` : 'fail.retry') };
}

// ბაზის უარი (raise exception) → ლექსიკონის გასაღები (dash.db.*). უცნობ შეცდომაზე ზოგადი ტექსტი.
const ERRORS = {
  forbidden: 'forbidden', 'not signed in': 'signIn', 'bad claim': 'badClaim', 'too many claims': 'tooMany', 'bad playtest': 'badPlaytest',
  'already open': 'open', 'already closed': 'closed', 'already decided': 'decided', 'reason required': 'reason', 'not yourself': 'yourself', 'not found': 'notFound',
};
export const FAIL = 'ვერ მოხერხდა. სცადე ცოტა ხანში.';
export function explain(error, loc = KA) {
  const msg = String(error?.message ?? '');
  const key = Object.keys(ERRORS).find((k) => msg.includes(k));
  return key ? loc.t(`dash.db.${ERRORS[key]}`, { n: REASON[0] }) : loc.t('fail.retry');
}

// my_studios-ის პასუხიდან: რომელ თამაშებს მართავს წევრი ახლა (მხოლოდ დამტკიცებული სტუდიები), გამეორების გარეშე.
export function ownedGames(claims) {
  const out = [];
  for (const c of Array.isArray(claims) ? claims : []) {
    if (c?.status !== 'approved' || !Array.isArray(c.games)) continue;
    for (const g of c.games) if (typeof g === 'string' && SLUG.test(g) && !out.some((x) => x.game === g)) out.push({ game: g, studio: c.studio_slug });
  }
  return out;
}

// რომელ სტუდიებზე შეიძლება ახალი მოთხოვნის გაგზავნა: ყველა, გარდა იმისა, რომელზეც ცოცხალი მოთხოვნა უკვე არის.
export function claimable(studios, claims) {
  const taken = new Set((Array.isArray(claims) ? claims : []).filter((c) => c?.status === 'pending' || c?.status === 'approved').map((c) => c.studio_slug));
  return (Array.isArray(studios) ? studios : []).filter((s) => !taken.has(s.slug));
}

// dev_playtests-ის პასუხი ერთი თამაშისთვის: ღია ტესტი (თუ არის) და დახურულები, ახლიდან ძველისკენ.
export function testsOf(tests, slug, now = Date.now()) {
  const mine = (Array.isArray(tests) ? tests : []).filter((t) => t?.game_slug === slug);
  const open = mine.find((t) => phase(t, now) === 'open') || null;
  const past = mine.filter((t) => t !== open).sort((a, b) => String(b.closed_at || b.closes_at || b.created_at || '').localeCompare(String(a.closed_at || a.closes_at || a.created_at || '')));
  return { open, past };
}

// ── ადმინის მხარე ───────────────────────────────────────────────────────────
// კატალოგი → sync_catalog-ის არგუმენტი { თამაში: სტუდია }. სტუდიის გარეშე ან არასწორი სახელით ჩანაწერი არ შედის:
// ბაზა ერთ არასწორ ჩანაწერზე მთელ სიას უარყოფს.
export function catalogMap(games) {
  const out = {};
  for (const g of Array.isArray(games) ? games : []) if (SLUG.test(String(g?.slug ?? '')) && SLUG.test(String(g?.studio ?? ''))) out[g.slug] = g.studio;
  return out;
}

// staff_studio_claims-ის პასუხი სამ ჯგუფად, ისე როგორც ადმინის გვერდი აჩვენებს.
export function claimGroups(list) {
  const rows = Array.isArray(list) ? list : [];
  return {
    pending: rows.filter((c) => c.status === 'pending'),
    approved: rows.filter((c) => c.status === 'approved'),
    closed: rows.filter((c) => c.status === 'rejected' || c.status === 'revoked'),
  };
}

// უარის ან გაუქმების მიზეზი → { reason } ან { error }.
export function reasonArg(value) {
  const reason = text(value);
  if (len(reason) < REASON[0]) return { error: `ჩაწერე მიზეზი (${REASON[0]} სიმბოლოდან): წევრი მას დაინახავს.` };
  if (len(reason) > REASON[1]) return { error: `მიზეზი ძალიან გრძელია (მაქსიმუმ ${REASON[1]} სიმბოლო).` };
  return { reason };
}
