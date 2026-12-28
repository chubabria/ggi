// პოსტები და კომენტარები. წესებს ბაზა წყვეტს (supabase/migrations/008_posts.sql); აქ მხოლოდ ის არის,
// რა წარწერა ჩანდეს, ფორმების შემოწმება გაგზავნამდე და ტექსტში ბმულების უსაფრთხო გამოყოფა.

// ტექსტი ლექსიკონიდანაა (კომენტარები th.*, პოსტები post.*): ბოლო არგუმენტი loc = { lang, t } (src/i18n);
// მის გარეშე ქართულია.
import { isMediaPath } from './media.js';
import { KA } from '../i18n/ka-default.js';

// კატეგორიები. გასაღებები იგივეა, რაც ბაზაში. ქართული სახელები და მინიშნებები ka.js-ის post.kind.* და post.hint.*-ია
// (ტესტი ამოწმებს); სხვა ენაზე იქიდან იკითხება: kindName(k, loc), kindHint(k, loc).
export const KINDS = { talk: 'განხილვა', question: 'კითხვა', devlog: 'დევლოგი', team: 'ვეძებ გუნდს' };
export const KIND_HINTS = {
  talk: 'აზრი, გამოცდილება ან თემა სასაუბროდ.',
  question: 'რამე გაინტერესებს: ძრავა, ხელსაწყო, გამოცემა, კარიერა.',
  devlog: 'რას აკეთებ შენს თამაშზე: პროგრესი, ფოტოები, გაკვეთილები.',
  team: 'ეძებ თანაგუნდელს ან გუნდს: დაწერე, რა პროექტია, ვინ გჭირდება და როგორ დაგიკავშირდნენ.',
};
// იგივე რიცხვებია ბაზაში.
export const LIMITS = { title: [5, 120], body: [30, 8000], comment: [2, 2000], reason: [3, 300], perDay: 5, commentsPerDay: 50 };
export const PAGE = 20;

// სიმბოლოებს ისე ვითვლით, როგორც ბაზა (char_length): ემოჯი ერთი სიმბოლოა და არა ორი.
const len = (s) => [...s].length;
const text = (v) => String(v ?? '').trim();
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const SLUG = /^[a-z0-9-]{1,80}$/;
const USERNAME = /^[a-z0-9_]{3,24}$/;
// eslint-disable-next-line no-control-regex
const CONTROL = /[\u0000-\u001f\u007f]/;

export const isPostId = (s) => typeof s === 'string' && UUID.test(s);
export const kindName = (k, loc = KA) => loc.t(Object.hasOwn(KINDS, k) ? `post.kind.${k}` : 'post.any');
export const kindHint = (k, loc = KA) => (Object.hasOwn(KINDS, k) ? loc.t(`post.hint.${k}`) : '');

// ── ფორმები ─────────────────────────────────────────────────────────────────
function fields(f, loc = KA) {
  const kind = text(f.kind);
  const title = text(f.title);
  const body = text(f.body);
  const game = text(f.game);
  if (!Object.hasOwn(KINDS, kind)) return { error: loc.t('post.err.kind') };
  if (CONTROL.test(title)) return { error: loc.t('post.err.titleLine') };
  if (len(title) < LIMITS.title[0] || len(title) > LIMITS.title[1]) return { error: loc.t('post.err.titleLen', { min: LIMITS.title[0], max: LIMITS.title[1] }) };
  if (len(body) < LIMITS.body[0]) return { error: loc.t('post.err.short', { n: LIMITS.body[0] }) };
  if (len(body) > LIMITS.body[1]) return { error: loc.t('post.err.long', { n: LIMITS.body[1] }) };
  if (game && !SLUG.test(game)) return { error: loc.t('post.err.game') };
  return { args: { p_kind: kind, p_title: title, p_body: body, p_game: game || null } };
}

// ახალი პოსტის ფორმა → create_post-ის არგუმენტები ან შეცდომა.
export const postArgs = (f, loc = KA) => fields(f || {}, loc);

// შესწორება → edit_post-ის არგუმენტები ან შეცდომა.
export function editArgs(pid, f, loc = KA) {
  if (!isPostId(pid)) return { error: loc.t('post.err.missing') };
  const res = fields(f || {}, loc);
  return res.error ? res : { args: { pid, ...res.args } };
}

// კომენტარის ტექსტი → მოჭრილი ტექსტი ან შეცდომა. სურათიან კომენტარს (withMedia) ტექსტი შეიძლება არ ჰქონდეს.
function commentBody(body, withMedia = false, loc = KA) {
  const b = text(body);
  if (withMedia && b === '') return { body: '' };
  if (len(b) < LIMITS.comment[0]) return { error: loc.t(withMedia ? 'th.err.shortWithMedia' : 'th.err.empty') };
  if (len(b) > LIMITS.comment[1]) return { error: loc.t('th.err.long', { n: LIMITS.comment[1] }) };
  return { body: b };
}

// კომენტარი ან პასუხი → დაწერის ფუნქციის არგუმენტები ან შეცდომა. key = რის ქვეშ იწერება ('pid' პოსტი, 'eid' ივენთი);
// parent = კომენტარი, რომელსაც ვპასუხობთ (ან null).
// media = ატვირთული ფაილის სახელი (src/lib/media.js), ან true: „სურათი იქნება“, როცა ტექსტს ატვირთვამდე ვამოწმებთ.
export function threadArgs(key, id, body, parent = null, media = null, loc = KA) {
  if (!isPostId(id) || (parent != null && !isPostId(parent))) return { error: loc.t('th.err.missing') };
  if (media != null && media !== true && !isMediaPath(media)) return { error: loc.t('th.err.badMedia') };
  const res = commentBody(body, media != null, loc);
  if (res.error) return res;
  const args = { [key]: id, p_body: res.body, p_parent: parent ?? null };
  return { args: typeof media === 'string' ? { ...args, p_media: media } : args };
}

// კომენტარი პოსტზე → add_comment-ის არგუმენტები ან შეცდომა.
export function commentArgs(pid, body, parent = null, media = null, loc = KA) {
  if (!isPostId(pid)) return { error: loc.t('post.err.missing') };
  return threadArgs('pid', pid, body, parent, media, loc);
}

// კომენტარის შესწორება → edit_comment-ის არგუმენტები ან შეცდომა.
export function editCommentArgs(cid, body, withMedia = false, loc = KA) {
  if (!isPostId(cid)) return { error: loc.t('th.err.missing') };
  const res = commentBody(body, withMedia, loc);
  return res.error ? res : { args: { cid, p_body: res.body } };
}

// ხმის ღილაკი: იმავე მიმართულებაზე მეორედ დაჭერა ხმას ხსნის. pressed = 1 ან -1.
export const voteValue = (current, pressed) => (Number(current) === pressed ? 0 : pressed);

// „შეატყობინე“ → flag_content-ის არგუმენტები ან შეცდომა. target = { post } ან { comment }.
export function flagArgs(target, reason, loc = KA) {
  const post = target?.post ?? null;
  const comment = target?.comment ?? null;
  const why = text(reason);
  if ((post === null) === (comment === null) || !isPostId(post ?? comment)) return { error: loc.t('th.err.refresh') };
  if (len(why) < LIMITS.reason[0] || len(why) > LIMITS.reason[1]) return { error: loc.t('th.err.reason', { min: LIMITS.reason[0], max: LIMITS.reason[1] }) };
  return { args: { p_post: post, p_comment: comment, p_reason: why } };
}

// დამალვის მიზეზი (გუნდი) → ტექსტი ან შეცდომა.
export function reasonText(reason, loc = KA) {
  const why = text(reason);
  if (len(why) < LIMITS.reason[0] || len(why) > LIMITS.reason[1]) return { error: loc.t('th.err.hideReason', { min: LIMITS.reason[0], max: LIMITS.reason[1] }) };
  return { reason: why };
}

// ── ბაზის შეცდომები წევრის ენაზე ────────────────────────────────────────────
// კოდი → ლექსიკონის გასაღები (th.err.*) და მისი რიცხვები.
const ERR = {
  'not signed in': ['signIn'],
  'bad post': ['badPost'],
  'too many posts': ['tooManyPosts', { n: LIMITS.perDay }],
  'bad comment': ['badComment'],
  'too many comments': ['tooManyComments', { n: LIMITS.commentsPerDay }],
  'not found': ['notFound'],
  'not yourself': ['notYourself'],
  'reason required': ['reason', { min: LIMITS.reason[0], max: LIMITS.reason[1] }],
  'too many flags': ['tooManyFlags'],
  'bad vote': ['badVote'],
  'bad media': ['badMedia'],
  'no file': ['noFile'],
  'not checked': ['notChecked'],
  'file not removed': ['fileNotRemoved'],
  forbidden: ['forbidden'],
};
export function explain(error, loc = KA) {
  const msg = String(error?.message ?? '');
  for (const [code, [key, vars]] of Object.entries(ERR)) if (msg.includes(code)) return loc.t(`th.err.${key}`, vars);
  return loc.t('th.err.generic');
}

// flag_content-ის პასუხი წევრის ენაზე.
export const flagAnswer = (code, loc = KA) =>
  (code === 'ok' ? { ok: true, text: loc.t('th.flag.ok') }
    : code === 'already' ? { ok: true, text: loc.t('th.flag.already') }
      : { ok: false, text: loc.t('th.err.generic') });

// ── ლენტის ფილტრები ─────────────────────────────────────────────────────────
// მისამართის ?kind=…&game=…&u=… → ფილტრები. უცნობი ან არასწორი მნიშვნელობა იგნორირდება.
export function readFilters(search) {
  const q = new URLSearchParams(search || '');
  const kind = q.get('kind');
  const game = q.get('game');
  const author = q.get('u');
  return {
    kind: Object.hasOwn(KINDS, kind) ? kind : null,
    game: game && SLUG.test(game) ? game : null,
    author: author && USERNAME.test(author) ? author : null,
  };
}

// ფილტრები → მისამართის კუდი ('' ან '?kind=devlog&game=hellven').
export function filterQuery(f) {
  const q = new URLSearchParams();
  if (f?.kind) q.set('kind', f.kind);
  if (f?.game) q.set('game', f.game);
  if (f?.author) q.set('u', f.author);
  const s = q.toString();
  return s ? `?${s}` : '';
}

// ფილტრები → post_feed-ის არგუმენტები. before = წინა გვერდის ბოლო პოსტის created_at.
export const feedArgs = (f, before = null, limit = PAGE) =>
  ({ p_kind: f?.kind || null, p_game: f?.game || null, p_author: f?.author || null, p_before: before || null, p_limit: limit });

// ── ტექსტი ──────────────────────────────────────────────────────────────────
// პოსტის ტექსტი უბრალო ტექსტია. ბმულებად მხოლოდ http(s) მისამართები იქცევა; დანარჩენი ტექსტად რჩება.
// აბრუნებს ნაწილებს: { text } ან { text, href }. გვერდი მათ textContent-ით და href-ით სვამს, არასდროს innerHTML-ით.
const LINK = /https?:\/\/[^\s<>"'`]+/g;
const TAIL = /[.,;:!?)\]}»”…]+$/;
export function segments(body) {
  const s = String(body ?? '');
  const out = [];
  let at = 0;
  for (const m of s.matchAll(LINK)) {
    let link = m[0].replace(TAIL, '');
    // ფრჩხილი ბმულის ნაწილია, თუ შიგნით გახსნილია: https://ka.wikipedia.org/wiki/თამაში_(2020)
    const rest = m[0].slice(link.length);
    if (rest.startsWith(')') && (link.match(/\(/g) || []).length > (link.match(/\)/g) || []).length) link += ')';
    let ok = link.length <= 500;
    try { ok = ok && /^https?:$/.test(new URL(link).protocol) && new URL(link).hostname.includes('.'); } catch { ok = false; }
    if (!ok) continue;
    if (m.index > at) out.push({ text: s.slice(at, m.index) });
    out.push({ text: link, href: link });
    at = m.index + link.length;
  }
  if (at < s.length) out.push({ text: s.slice(at) });
  return out;
}

// რამდენი ხნის წინ. ერთ კვირაზე ძველს გვერდი თარიღად აჩვენებს (აბრუნებს null).
// loc = { lang, t } (src/i18n); მის გარეშე ქართულია.
export function ago(ts, now = Date.now(), loc = KA) {
  const ms = new Date(ts).getTime();
  if (Number.isNaN(ms)) return null;
  const min = Math.floor((now - ms) / 60000);
  if (min < 1) return loc.t('ago.now');
  if (min < 60) return loc.t('ago.min', { n: min });
  const hours = Math.floor(min / 60);
  if (hours < 24) return loc.t('ago.hour', { n: hours });
  const days = Math.floor(hours / 24);
  if (days === 1) return loc.t('ago.yesterday');
  if (days < 7) return loc.t('ago.day', { n: days });
  return null;
}

// გუნდის რიგი (staff_content): ჯერ ის, რასაც გადაწყვეტილება სჭირდება, მერე დამალული.
export const queueParts = (rows) => {
  const list = Array.isArray(rows) ? rows : [];
  return { flagged: list.filter((r) => r.status === 'published'), hidden: list.filter((r) => r.status !== 'published') };
};

// ── კომენტარების ხე ─────────────────────────────────────────────────────────
// ბაზა კომენტარებს ერთ სიად აბრუნებს (comment_list / event_comment_list); ხეს აქ ვაწყობთ parent_id-ით.
export const SORTS = { best: 'საუკეთესო', new: 'ახალი', old: 'ძველი' };
// რამდენ საფეხურამდე იწევა პასუხი მარჯვნივ; უფრო ღრმა პასუხი იმავე ხაზზე რჩება (ვიწრო ეკრანზე ტექსტი რომ არ დაიკარგოს).
export const MAX_INDENT = 4;

const time = (c) => new Date(c.created_at).getTime() || 0;
const byOld = (a, b) => time(a) - time(b);
const ORDER = {
  old: byOld,
  new: (a, b) => byOld(b, a),
  best: (a, b) => (Number(b.score) || 0) - (Number(a.score) || 0) || byOld(a, b),
};

// ცარიელი ადგილი: წაშლილი კომენტარი ან დამალული, რომლის ტექსტსაც ეს მნახველი ვერ ხედავს.
export const isGone = (c) => c?.status !== 'published' && c?.body == null;

// სია → ხე: [{ ...კომენტარი, replies: [...] }], არჩეული წესით დალაგებული ყველა საფეხურზე.
// კომენტარი, რომლის მშობელიც სიაში არ არის, ზედა საფეხურზე ჩნდება; ცარიელი ადგილი პასუხების გარეშე არ ჩანს.
export function buildTree(rows, sort = 'best') {
  const list = (Array.isArray(rows) ? rows : []).filter((c) => isPostId(c?.id));
  const nodes = new Map(list.map((c) => [c.id, { ...c, replies: [] }]));
  const tops = [];
  for (const n of nodes.values()) {
    const parent = n.parent_id && n.parent_id !== n.id ? nodes.get(n.parent_id) : null;
    (parent ? parent.replies : tops).push(n);
  }
  const cmp = ORDER[Object.hasOwn(ORDER, sort) ? sort : 'best'];
  const tidy = (arr) => arr
    .map((n) => ({ ...n, replies: tidy(n.replies) }))
    .filter((n) => !isGone(n) || n.replies.length)
    .sort(cmp);
  return tidy(tops);
}

// რამდენი კომენტარი ჩანს (ცარიელი ადგილები არ ითვლება).
export const countLive = (rows) => (Array.isArray(rows) ? rows : []).filter((c) => c?.status === 'published').length;
// რამდენი პასუხია კომენტარის ქვეშ, ყველა საფეხურზე.
export const countReplies = (node) => (node?.replies || []).reduce((sum, r) => sum + (isGone(r) ? 0 : 1) + countReplies(r), 0);
