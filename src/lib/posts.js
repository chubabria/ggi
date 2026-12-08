// პოსტები და კომენტარები. წესებს ბაზა წყვეტს (supabase/migrations/008_posts.sql); აქ მხოლოდ ის არის,
// რა წარწერა ჩანდეს, ფორმების შემოწმება გაგზავნამდე და ტექსტში ბმულების უსაფრთხო გამოყოფა.

// კატეგორიები. გასაღებები იგივეა, რაც ბაზაში.
export const KINDS = { talk: 'განხილვა', question: 'კითხვა', devlog: 'დევლოგი', team: 'ვეძებ გუნდს' };
export const KIND_HINTS = {
  talk: 'აზრი, გამოცდილება ან თემა სასაუბროდ.',
  question: 'რამე გაინტერესებს: ძრავა, ხელსაწყო, გამოცემა, კარიერა.',
  devlog: 'რას აკეთებ შენს თამაშზე: პროგრესი, სურათების ბმულები, გაკვეთილები.',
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
export const kindName = (k) => (Object.hasOwn(KINDS, k) ? KINDS[k] : 'პოსტი');

// ── ფორმები ─────────────────────────────────────────────────────────────────
function fields(f) {
  const kind = text(f.kind);
  const title = text(f.title);
  const body = text(f.body);
  const game = text(f.game);
  if (!Object.hasOwn(KINDS, kind)) return { error: 'აირჩიე კატეგორია.' };
  if (CONTROL.test(title)) return { error: 'სათაური ერთ ხაზზე უნდა იყოს.' };
  if (len(title) < LIMITS.title[0] || len(title) > LIMITS.title[1]) return { error: `სათაური უნდა იყოს ${LIMITS.title[0]}-დან ${LIMITS.title[1]} სიმბოლომდე.` };
  if (len(body) < LIMITS.body[0]) return { error: `ტექსტი ძალიან მოკლეა: დაწერე მინიმუმ ${LIMITS.body[0]} სიმბოლო.` };
  if (len(body) > LIMITS.body[1]) return { error: `ტექსტი ძალიან გრძელია (მაქსიმუმ ${LIMITS.body[1]} სიმბოლო).` };
  if (game && !SLUG.test(game)) return { error: 'თამაში აირჩიე სიიდან.' };
  return { args: { p_kind: kind, p_title: title, p_body: body, p_game: game || null } };
}

// ახალი პოსტის ფორმა → create_post-ის არგუმენტები ან შეცდომა.
export const postArgs = (f) => fields(f || {});

// შესწორება → edit_post-ის არგუმენტები ან შეცდომა.
export function editArgs(pid, f) {
  if (!isPostId(pid)) return { error: 'პოსტი ვერ მოიძებნა.' };
  const res = fields(f || {});
  return res.error ? res : { args: { pid, ...res.args } };
}

// კომენტარი → add_comment-ის არგუმენტები ან შეცდომა.
export function commentArgs(pid, body) {
  const b = text(body);
  if (!isPostId(pid)) return { error: 'პოსტი ვერ მოიძებნა.' };
  if (len(b) < LIMITS.comment[0]) return { error: 'კომენტარი ცარიელია.' };
  if (len(b) > LIMITS.comment[1]) return { error: `კომენტარი ძალიან გრძელია (მაქსიმუმ ${LIMITS.comment[1]} სიმბოლო).` };
  return { args: { pid, p_body: b } };
}

// „შეატყობინე“ → flag_content-ის არგუმენტები ან შეცდომა. target = { post } ან { comment }.
export function flagArgs(target, reason) {
  const post = target?.post ?? null;
  const comment = target?.comment ?? null;
  const why = text(reason);
  if ((post === null) === (comment === null) || !isPostId(post ?? comment)) return { error: 'ვერ მოხერხდა. განაახლე გვერდი.' };
  if (len(why) < LIMITS.reason[0] || len(why) > LIMITS.reason[1]) return { error: `დაწერე მიზეზი (${LIMITS.reason[0]}-დან ${LIMITS.reason[1]} სიმბოლომდე).` };
  return { args: { p_post: post, p_comment: comment, p_reason: why } };
}

// დამალვის მიზეზი (გუნდი) → ტექსტი ან შეცდომა.
export function reasonText(reason) {
  const why = text(reason);
  if (len(why) < LIMITS.reason[0] || len(why) > LIMITS.reason[1]) return { error: `დამალვას მიზეზი სჭირდება (${LIMITS.reason[0]}-დან ${LIMITS.reason[1]} სიმბოლომდე): ავტორი მას დაინახავს.` };
  return { reason: why };
}

// ── ბაზის შეცდომები წევრის ენაზე ────────────────────────────────────────────
const ERR = {
  'not signed in': 'ჯერ შედი ანგარიშში.',
  'bad post': 'პოსტი ვერ შეინახა: შეამოწმე კატეგორია, სათაური და ტექსტის სიგრძე.',
  'too many posts': `დღეში მაქსიმუმ ${LIMITS.perDay} პოსტი შეიძლება. სცადე ხვალ.`,
  'bad comment': 'კომენტარი ცარიელია ან ძალიან გრძელი.',
  'too many comments': `დღეში მაქსიმუმ ${LIMITS.commentsPerDay} კომენტარი შეიძლება. სცადე ხვალ.`,
  'not found': 'ვერ მოიძებნა: შეიძლება წაიშალა ან დაიმალა. განაახლე გვერდი.',
  'not yourself': 'საკუთარ ნაწერზე ეს არ მუშაობს.',
  'reason required': `დაწერე მიზეზი (${LIMITS.reason[0]}-დან ${LIMITS.reason[1]} სიმბოლომდე).`,
  'too many flags': 'დღეს უკვე ბევრი შეტყობინება გააგზავნე. სცადე ხვალ.',
  forbidden: 'ამის უფლება არ გაქვს.',
};
export function explain(error) {
  const msg = String(error?.message ?? '');
  for (const [key, said] of Object.entries(ERR)) if (msg.includes(key)) return said;
  return 'ვერ მოხერხდა. სცადე ცოტა ხანში.';
}

// flag_content-ის პასუხი წევრის ენაზე.
export const flagAnswer = (code) =>
  (code === 'ok' ? { ok: true, text: 'გმადლობთ. გუნდი ნახავს.' }
    : code === 'already' ? { ok: true, text: 'ამაზე უკვე შეატყობინე. გუნდი ნახავს.' }
      : { ok: false, text: 'ვერ მოხერხდა. სცადე ცოტა ხანში.' });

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
export function ago(ts, now = Date.now()) {
  const ms = new Date(ts).getTime();
  if (Number.isNaN(ms)) return null;
  const min = Math.floor((now - ms) / 60000);
  if (min < 1) return 'ახლახან';
  if (min < 60) return `${min} წუთის წინ`;
  const hours = Math.floor(min / 60);
  if (hours < 24) return `${hours} საათის წინ`;
  const days = Math.floor(hours / 24);
  if (days === 1) return 'გუშინ';
  if (days < 7) return `${days} დღის წინ`;
  return null;
}

// გუნდის რიგი (staff_content): ჯერ ის, რასაც გადაწყვეტილება სჭირდება, მერე დამალული.
export const queueParts = (rows) => {
  const list = Array.isArray(rows) ? rows : [];
  return { flagged: list.filter((r) => r.status === 'published'), hidden: list.filter((r) => r.status !== 'published') };
};
