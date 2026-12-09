// დეველოპერის კაბინეტი. წესებს ბაზა წყვეტს (supabase/migrations/014_developers.sql); აქ მხოლოდ ის არის,
// რა წარწერა ჩანდეს, ფორმის შემოწმება გაგზავნამდე და სიების დალაგება გვერდისთვის.
import { phase } from './playtests.js';

export const CLAIM_STATUS = { pending: 'განიხილება', approved: 'დამტკიცებულია', rejected: 'უარყოფილია', revoked: 'გაუქმებულია' };
// ახსნის სიგრძე („ვინ ხარ სტუდიაში და როგორ გადავამოწმოთ“). იგივეა ბაზაში.
export const NOTE = [20, 600];
export const REASON = [3, 300];

const SLUG = /^[a-z0-9-]{1,80}$/;
// სიმბოლოებს ისე ვითვლით, როგორც ბაზა (char_length): ემოჯი ერთი სიმბოლოა და არა ორი.
const len = (s) => [...s].length;
const text = (v) => String(v ?? '').trim();

// ფორმა → claim_studio-ს არგუმენტები ან შეცდომა.
export function claimArgs(f) {
  const studio = text(f?.studio);
  const note = text(f?.note);
  if (!SLUG.test(studio)) return { error: 'აირჩიე სტუდია.' };
  if (len(note) < NOTE[0]) return { error: `დაწერე, ვინ ხარ სტუდიაში და როგორ გადავამოწმოთ (მინიმუმ ${NOTE[0]} სიმბოლო).` };
  if (len(note) > NOTE[1]) return { error: `ახსნა ძალიან გრძელია (მაქსიმუმ ${NOTE[1]} სიმბოლო).` };
  return { args: { p_studio: studio, p_note: note } };
}

// ბაზის პასუხი (claim_studio) წევრის ენაზე.
const ANSWERS = {
  ok: 'მოთხოვნა გაგზავნილია. ადმინი გადაამოწმებს და პასუხი აქვე გამოჩნდება.',
  exists: 'ამ სტუდიაზე მოთხოვნა უკვე გაქვს.',
};
export function claimAnswer(code) {
  return { ok: code === 'ok', text: (Object.hasOwn(ANSWERS, code) && ANSWERS[code]) || 'ვერ მოხერხდა. სცადე ცოტა ხანში.' };
}

// ბაზის უარი (raise exception) გასაგებ ენაზე. უცნობ შეცდომაზე ზოგადი ტექსტი.
const ERRORS = {
  forbidden: 'ამ თამაშის მართვის უფლება არ გაქვს. თუ სტუდია ახლახან დაგიმტკიცეს, განაახლე გვერდი.',
  'not signed in': 'ჯერ შედი ანგარიშში.',
  'bad claim': 'მოთხოვნა არასწორია. აირჩიე სტუდია და დაწერე ახსნა.',
  'too many claims': 'ძალიან ბევრი მოთხოვნა გაქვს გაგზავნილი. დაელოდე პასუხს ან სცადე მოგვიანებით.',
  'bad playtest': 'ტესტის მონაცემები არასწორია. შეამოწმე ბმული, აღწერა და ვადა.',
  'already open': 'ამ თამაშზე ღია ტესტი უკვე არის. ჯერ ის დახურე ან შეასწორე.',
  'already closed': 'ეს ტესტი უკვე დახურულია.',
  'already decided': 'ეს მოთხოვნა უკვე განხილულია. განაახლე გვერდი.',
  'reason required': `ჩაწერე მიზეზი (${REASON[0]} სიმბოლოდან).`,
  'not yourself': 'საკუთარ მოთხოვნას სხვა ადმინი განიხილავს.',
  'not found': 'ვერ მოიძებნა. განაახლე გვერდი.',
};
export const FAIL = 'ვერ მოხერხდა. სცადე ცოტა ხანში.';
export function explain(error) {
  const msg = String(error?.message ?? '');
  const key = Object.keys(ERRORS).find((k) => msg.includes(k));
  return key ? ERRORS[key] : FAIL;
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
