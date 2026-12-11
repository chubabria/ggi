// თამაშის ბარათი, რომელსაც დეველოპერი თვითონ ამატებს ან ასწორებს. აქ არის ბარათის ველები და ზღვრები (იგივე, რაც
// ბაზაში: supabase/migrations/015_game_cards.sql), ფორმის შემოწმება, ყდის სურათის წესები და შედარება არსებულთან.
// მას იყენებს საიტიც და რეპოში გადამტანი სკრიპტიც (scripts/import-cards.mjs), ამიტომ იმპორტავს მხოლოდ სუფთა ფაილს (genres.js).
import { genreLabel } from './genres.js';

export const GENRES = ['Action', 'Adventure', 'Arcade', 'Card', 'Casual', 'Educational', 'Fighting', 'Hack and Slash', 'Horror', 'Indie',
  'Platformer', 'Puzzle', 'Racing', 'Rhythm', 'Roguelike', 'RPG', 'Sandbox', 'Shooter', 'Simulation', 'Sports',
  'Stealth', 'Strategy', 'Survival', 'Tower Defense', 'Visual Novel'];
export const PLATFORMS = ['Windows', 'macOS', 'Linux', 'Android', 'iOS', 'Web', 'Switch', 'Xbox', 'PlayStation', 'VR'];
// წარწერები იგივეა, რაც კატალოგში (src/config.js → statusLabels); ამას ტესტი ამოწმებს.
export const STATUS = { released: 'გამოშვებულია', 'in-development': 'მზადდება', prototype: 'პროტოტიპი' };
export const AI = { '': 'არ ვაცხადებ', none: 'გენერაციული AI არ გამოგვიყენებია', used: 'გამოვიყენეთ გენერაციული AI' };
export const PRICE = { paid: 'ფასიანია', free: 'უფასოა', unknown: 'ფასი ჯერ უცნობია' };
export const CARD_STATUS = { pending: 'განიხილება', approved: 'დამტკიცებულია', rejected: 'უარყოფილია' };
export const KIND = { new: 'ახალი თამაში', edit: 'შესწორება' };
export const LIMITS = { name: [2, 80], slug: [2, 60], url: [12, 300], summary: [20, 300], summaryEn: [10, 300], aiNote: 200, reason: [3, 300] };

const SLUG = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const ANY_SLUG = /^[a-z0-9-]{1,80}$/;
const URL_OK = /^https:\/\/[^\s<>"'\\]+$/;
const CONTROL = /[\u0000-\u001f\u007f-\u009f]/;
// სიმბოლოებს ისე ვითვლით, როგორც ბაზა (char_length): ემოჯი ერთი სიმბოლოა.
const len = (s) => [...s].length;
const text = (v) => (typeof v === 'string' ? v.trim() : '');

export const isSlug = (s) => typeof s === 'string' && SLUG.test(s) && s.length >= LIMITS.slug[0] && s.length <= LIMITS.slug[1];

// თამაშის სახელი → მისამართის ნაწილი (/games/<slug>/). ქართული ასოები ლათინურად გადადის.
const KA = { ა: 'a', ბ: 'b', გ: 'g', დ: 'd', ე: 'e', ვ: 'v', ზ: 'z', თ: 't', ი: 'i', კ: 'k', ლ: 'l', მ: 'm', ნ: 'n', ო: 'o', პ: 'p', ჟ: 'zh', რ: 'r',
  ს: 's', ტ: 't', უ: 'u', ფ: 'p', ქ: 'k', ღ: 'gh', ყ: 'q', შ: 'sh', ჩ: 'ch', ც: 'ts', ძ: 'dz', წ: 'ts', ჭ: 'ch', ხ: 'kh', ჯ: 'j', ჰ: 'h' };
export function slugify(name) {
  const latin = [...String(name ?? '').toLowerCase()].map((ch) => KA[ch] ?? ch).join('').normalize('NFKD').replace(/[\u0300-\u036f]/g, '');
  return latin.replace(/['’`]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, LIMITS.slug[1]).replace(/-+$/, '');
}

// მაღაზიის სახელი ბმულიდან. უცნობ საიტზე მისი მისამართი (მაგ. mygame.ge): ღილაკზე „ითამაშე mygame.ge-ზე“ იწერება.
const STORES = [[/(^|\.)steampowered\.com$/, 'Steam'], [/(^|\.)itch\.io$/, 'itch.io'], [/^play\.google\.com$/, 'Google Play'], [/^apps\.apple\.com$/, 'App Store'],
  [/(^|\.)epicgames\.com$/, 'Epic Games'], [/(^|\.)gog\.com$/, 'GOG'], [/(^|\.)nintendo\.com$/, 'Nintendo eShop'], [/(^|\.)playstation\.com$/, 'PlayStation Store'], [/(^|\.)xbox\.com$/, 'Xbox']];
export function storeName(url) {
  let host = '';
  try { host = new URL(String(url)).hostname.toLowerCase(); } catch { return 'ვებსაიტი'; }
  return STORES.find(([re]) => re.test(host))?.[1] ?? (host.replace(/^www\./, '') || 'ვებსაიტი');
}

// ბარათის შემოწმება და გასუფთავება, ზუსტად როგორც ბაზის card_clean: აბრუნებს { card } მხოლოდ ნაცნობი ველებით ან { error }.
export function cleanCard(p) {
  if (!p || typeof p !== 'object' || Array.isArray(p)) return { error: 'ბარათი ცარიელია.' };
  const c = {};
  for (const k of ['name', 'genre', 'status', 'storeUrl', 'summary', 'summaryEn', 'ai', 'aiNote']) {
    if (p[k] != null && typeof p[k] !== 'string') return { error: 'ბარათის ველი არასწორია.' };
    c[k] = text(p[k]);
    if (CONTROL.test(c[k])) return { error: 'ტექსტში ახალი ხაზი ან მართვის სიმბოლო არ შეიძლება.' };
  }
  for (const k of ['free', 'priceUnknown', 'hideRevenue']) {
    if (p[k] != null && typeof p[k] !== 'boolean') return { error: 'ბარათის ველი არასწორია.' };
    c[k] = p[k] === true;
  }
  const between = (v, [lo, hi]) => len(v) >= lo && len(v) <= hi;
  if (!between(c.name, LIMITS.name)) return { error: `თამაშის სახელი: ${LIMITS.name[0]}-დან ${LIMITS.name[1]} სიმბოლომდე.` };
  if (!GENRES.includes(c.genre)) return { error: 'აირჩიე ჟანრი.' };
  if (!Object.hasOwn(STATUS, c.status)) return { error: 'აირჩიე, რა ეტაპზეა თამაში.' };
  if (!URL_OK.test(c.storeUrl) || !between(c.storeUrl, LIMITS.url)) return { error: 'მაღაზიის ან თამაშის გვერდის ბმული https://-ით უნდა იწყებოდეს.' };
  if (!between(c.summary, LIMITS.summary)) return { error: `მოკლე აღწერა: ${LIMITS.summary[0]}-დან ${LIMITS.summary[1]} სიმბოლომდე.` };
  if (c.summaryEn && !between(c.summaryEn, LIMITS.summaryEn)) return { error: `ინგლისური აღწერა: ${LIMITS.summaryEn[0]}-დან ${LIMITS.summaryEn[1]} სიმბოლომდე (ან დატოვე ცარიელი).` };
  if (c.free && c.priceUnknown) return { error: 'თამაში ან უფასოა, ან ფასი უცნობია: ორივე ერთად არა.' };
  if (!Object.hasOwn(AI, c.ai) || len(c.aiNote) > LIMITS.aiNote) return { error: `AI-ის ახსნა მაქსიმუმ ${LIMITS.aiNote} სიმბოლოა.` };
  if (c.ai !== 'used') c.aiNote = '';
  if (!Array.isArray(p.platforms) || p.platforms.some((x) => typeof x !== 'string')) return { error: 'აირჩიე მინიმუმ ერთი პლატფორმა.' };
  if (!p.platforms.length || p.platforms.some((x) => !PLATFORMS.includes(x)) || new Set(p.platforms).size !== p.platforms.length) return { error: 'აირჩიე მინიმუმ ერთი პლატფორმა სიიდან.' };
  c.platforms = PLATFORMS.filter((x) => p.platforms.includes(x));
  return { card: c };
}

// ფორმის ველები → ბარათი. price: 'paid' | 'free' | 'unknown'; platforms: მონიშნული მნიშვნელობების სია.
export function cardFromForm(f) {
  const price = Object.hasOwn(PRICE, f?.price) ? f.price : 'paid';
  return cleanCard({
    name: f?.name, genre: f?.genre, status: f?.status, storeUrl: f?.storeUrl, summary: f?.summary, summaryEn: f?.summaryEn,
    ai: f?.ai ?? '', aiNote: f?.aiNote, free: price === 'free', priceUnknown: price === 'unknown', hideRevenue: f?.hideRevenue === true,
    platforms: Array.isArray(f?.platforms) ? f.platforms : [],
  });
}
export const priceOf = (card) => (card?.free ? 'free' : card?.priceUnknown ? 'unknown' : 'paid');

// კატალოგის თამაში (frontmatter) → ბარათის ველები ფორმის შესავსებად და შესადარებლად. უცნობი ჟანრი ან პლატფორმა
// ისე რჩება, როგორც არის: ფორმა მათ არ მონიშნავს და დეველოპერი თავიდან აირჩევს.
export function cardOf(game) {
  const g = game || {};
  return {
    name: text(g.name), genre: text(g.genre), status: text(g.status), storeUrl: text(g.storeUrl), summary: text(g.summary), summaryEn: text(g.summaryEn),
    free: g.free === true, priceUnknown: g.priceUnknown === true, ai: g.ai === 'none' || g.ai === 'used' ? g.ai : '', aiNote: g.ai === 'used' ? text(g.aiNote) : '',
    hideRevenue: g.hideRevenue === true, platforms: Array.isArray(g.platforms) ? g.platforms.filter((x) => typeof x === 'string') : [],
  };
}

// რა იცვლება შესწორებით: [{ key, label, from, to }] მხოლოდ განსხვავებული ველებისთვის (ტექსტად, ადმინისა და დეველოპერისთვის).
const LABELS = { name: 'სახელი', genre: 'ჟანრი', platforms: 'პლატფორმები', status: 'ეტაპი', storeUrl: 'ბმული', summary: 'აღწერა', summaryEn: 'აღწერა ინგლისურად',
  price: 'ფასი', ai: 'AI', aiNote: 'AI-ის ახსნა', hideRevenue: 'გაყიდვების შეფასება' };
export function show(card, key) {
  const c = card || {};
  // სიის რიგით, რომ „iOS, Windows“ და „Windows, iOS“ ცვლილებად არ ჩაითვალოს.
  if (key === 'platforms') {
    const list = Array.isArray(c.platforms) ? c.platforms.map(String) : [];
    return [...PLATFORMS.filter((x) => list.includes(x)), ...list.filter((x) => !PLATFORMS.includes(x))].join(', ');
  }
  if (key === 'status') return STATUS[c.status] ?? c.status ?? '';
  if (key === 'genre') return genreLabel(c.genre ?? '');
  if (key === 'price') return PRICE[priceOf(c)];
  if (key === 'ai') return AI[c.ai ?? ''] ?? '';
  if (key === 'hideRevenue') return c.hideRevenue ? 'არ ჩანს (დეველოპერის თხოვნით)' : 'ჩანს';
  return String(c[key] ?? '');
}
export const isCardUrl = (u) => typeof u === 'string' && URL_OK.test(u);
export const FIELDS = Object.keys(LABELS);
export const fieldLabel = (key) => LABELS[key] ?? key;
export function cardDiff(before, after) {
  return FIELDS.map((key) => ({ key, label: LABELS[key], from: show(before, key), to: show(after, key) })).filter((d) => d.from !== d.to);
}

// ადმინის რიგი: რა ჩანს ერთ განაცხადზე. შესწორებაზე მხოლოდ ის, რაც იცვლება (from → to); ახალზე ყველა შევსებული ველი.
export function reviewRows(sub, live) {
  if (sub?.kind === 'edit' && live) return cardDiff(live, sub.card);
  return FIELDS.map((key) => ({ key, label: LABELS[key], from: '', to: show(sub?.card, key) })).filter((d) => d.to !== '');
}
// staff_cards-ის პასუხი ორ ჯგუფად.
export function cardGroups(list) {
  const rows = Array.isArray(list) ? list : [];
  return { pending: rows.filter((s) => s?.status === 'pending'), decided: rows.filter((s) => s?.status === 'approved' || s?.status === 'rejected') };
}

// ── ყდის სურათი ─────────────────────────────────────────────────────────────
export const COVER_BUCKET = 'game-covers';
export const COVER_TYPES = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };
// bytes: კალათის ზღვარი (ატვირთვამდე სურათი მცირდება); sourceBytes: რა ზომის ფაილს ვიღებთ ასარჩევად; side: გრძელი გვერდი შემცირების შემდეგ.
// maxSide: რა ზომის სურათს იღებს გადამტანი სკრიპტი (საიტი თვითონ side-მდე ამცირებს; მეტი მხოლოდ საიტის გვერდის ავლით მოვა).
export const COVER_LIMITS = { bytes: 1048576, sourceBytes: 26214400, side: 1280, maxSide: 4096, perDay: 20 };
const UUID = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
const COVER_PATH = new RegExp(`^${UUID}/${UUID}[.](jpg|png|webp)$`);
export const isCoverPath = (p) => typeof p === 'string' && COVER_PATH.test(p);
export const coverPath = (userId, id, ext) => `${userId}/${id}.${ext}`;
// საჯარო ბმული ყდაზე. უცნობი ფორმის სახელზე null: სურათი მხოლოდ ჩვენი კალათიდან იტვირთება.
export const coverUrl = (supabaseUrl, path) =>
  (isCoverPath(path) ? `${String(supabaseUrl).replace(/\/+$/, '')}/storage/v1/object/public/${COVER_BUCKET}/${path}` : null);
export function coverCheck(file, what = 'ყდა') {
  const type = String(file?.type ?? '');
  if (!Object.hasOwn(COVER_TYPES, type)) return { error: `${what} უნდა იყოს სურათი: JPG, PNG ან WebP.` };
  const size = Number(file?.size);
  if (!(size > 0)) return { error: 'ფაილი ცარიელია.' };
  if (size > COVER_LIMITS.sourceBytes) return { error: `სურათი ძალიან დიდია (მაქსიმუმ ${COVER_LIMITS.sourceBytes / 1048576} MB).` };
  return { type };
}
// ყდის მომზადება ატვირთვისთვის (მხოლოდ ბრაუზერში) → { blob, ext, type } ან { error }. სურათი თავიდან იხატება და
// მცირდება (გრძელი გვერდი მაქსიმუმ COVER_LIMITS.side), ინახება WebP-ად ან JPEG-ად; ასე იშლება ფაილში ჩაწერილი მონაცემებიც.
export function coverSize(width, height, max = COVER_LIMITS.side) {
  const w = Number(width);
  const hgt = Number(height);
  if (!(w > 0) || !(hgt > 0)) return null;
  const k = Math.min(1, max / Math.max(w, hgt));
  return { width: Math.max(1, Math.round(w * k)), height: Math.max(1, Math.round(hgt * k)) };
}
// what = რა ჰქვია სურათს შეცდომის ტექსტში („ყდა“, „ფოტო“): იგივე მომზადებას ივენთის გვერდიც იყენებს.
export async function prepareCover(file, what = 'ყდა') {
  const checked = coverCheck(file, what);
  if (checked.error) return checked;
  try {
    const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
    const size = coverSize(bitmap.width, bitmap.height);
    if (size.width < 320 || size.height < 180) return { error: `${what} ძალიან პატარაა: მინიმუმ 320×180 პიქსელი.` };
    const canvas = Object.assign(document.createElement('canvas'), size);
    canvas.getContext('2d').drawImage(bitmap, 0, 0, size.width, size.height);
    bitmap.close?.();
    const save = (type, q) => new Promise((done) => { canvas.toBlob(done, type, q); });
    let blob = await save('image/webp', 0.85);
    if (blob?.type !== 'image/webp') blob = await save('image/jpeg', 0.85);
    if (blob && blob.size > COVER_LIMITS.bytes) blob = await save(blob.type, 0.6);
    if (!blob || !Object.hasOwn(COVER_TYPES, blob.type)) return { error: 'სურათი ვერ მომზადდა. სცადე სხვა ფაილი.' };
    if (blob.size > COVER_LIMITS.bytes) return { error: 'სურათი ძალიან დიდია. სცადე უფრო მსუბუქი ფაილი.' };
    return { blob, ext: COVER_TYPES[blob.type], type: blob.type };
  } catch {
    return { error: 'სურათი ვერ წაიკითხა. სცადე სხვა ფაილი.' };
  }
}

// ფაილის ტიპი პირველი ბაიტებით ('jpg' | 'png' | 'webp' | null): სკრიპტი გადმოწერილ ყდას სახელს კი არა, შიგთავსს ენდობა.
export function sniffImage(bytes) {
  const b = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes || []);
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'jpg';
  if (b.length >= 8 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47 && b[4] === 0x0d && b[5] === 0x0a && b[6] === 0x1a && b[7] === 0x0a) return 'png';
  const tag = (i) => String.fromCharCode(...b.slice(i, i + 4));
  if (b.length >= 12 && tag(0) === 'RIFF' && tag(8) === 'WEBP') return 'webp';
  return null;
}

// სურათის ზომა თავსართიდან ({ width, height } ან null), სურათის გაშლის გარეშე: სკრიპტი ამით უარყოფს ფაილს,
// რომელიც ბაიტებით პატარაა, პიქსელებით კი უზარმაზარი.
export function imageSize(bytes) {
  const b = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes || []);
  const type = sniffImage(b);
  const ok = (width, height) => (width > 0 && height > 0 ? { width, height } : null);
  if (type === 'png') {
    if (b.length < 24) return null;
    const be = (i) => ((b[i] << 24) | (b[i + 1] << 16) | (b[i + 2] << 8) | b[i + 3]) >>> 0;
    return ok(be(16), be(20));
  }
  if (type === 'jpg') {
    let i = 2;
    while (i + 9 < b.length) {
      if (b[i] !== 0xff) { i++; continue; }
      const m = b[i + 1];
      if (m === 0xff) { i++; continue; }
      if (m === 0xd8 || m === 0x01 || (m >= 0xd0 && m <= 0xd7)) { i += 2; continue; }
      if (m === 0xd9 || m === 0xda) return null;
      // SOF0–SOF15, გარდა DHT (C4), JPG (C8) და DAC (CC): აქ წერია სიმაღლე და სიგანე.
      if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) return ok((b[i + 7] << 8) | b[i + 8], (b[i + 5] << 8) | b[i + 6]);
      i += 2 + ((b[i + 2] << 8) | b[i + 3]);
    }
    return null;
  }
  if (type === 'webp') {
    if (b.length < 30) return null;
    const kind = String.fromCharCode(b[12], b[13], b[14], b[15]);
    if (kind === 'VP8 ') return ok(((b[27] << 8) | b[26]) & 0x3fff, ((b[29] << 8) | b[28]) & 0x3fff);
    if (kind === 'VP8L') return b[20] === 0x2f ? ok(1 + (((b[22] & 0x3f) << 8) | b[21]), 1 + (((b[24] & 0x0f) << 10) | (b[23] << 2) | ((b[22] & 0xc0) >> 6))) : null;
    if (kind === 'VP8X') return ok(1 + (b[24] | (b[25] << 8) | (b[26] << 16)), 1 + (b[27] | (b[28] << 8) | (b[29] << 16)));
  }
  return null;
}

// ── გაგზავნა და პასუხები ────────────────────────────────────────────────────
// submit_card-ის არგუმენტები ან { error }. game: არსებული თამაშის მისამართი (შესწორება) ან ახალი (isNew).
// hasCover: განსახილველ განაცხადს ყდა უკვე აქვს (ხელახლა გაგზავნისას ახალი ფაილი არ არის საჭირო).
export function submitArgs({ studio, game, isNew, form, cover = null, hasCover = false }) {
  if (!ANY_SLUG.test(String(studio ?? ''))) return { error: 'აირჩიე სტუდია.' };
  const slug = text(game);
  if (isNew ? !isSlug(slug) : !ANY_SLUG.test(slug)) return { error: `მისამართი: მხოლოდ პატარა ლათინური ასოები, ციფრები და ტირე (${LIMITS.slug[0]}-დან ${LIMITS.slug[1]} სიმბოლომდე).` };
  const res = cardFromForm(form);
  if (res.error) return res;
  if (cover != null && !isCoverPath(cover)) return { error: 'ყდის სურათი ვერ მოიძებნა. ატვირთე თავიდან.' };
  if (isNew && !cover && !hasCover) return { error: 'ატვირთე თამაშის ყდა.' };
  return { args: { p_studio: studio, p_game: slug, p_new: isNew === true, p_card: res.card, p_cover: cover } };
}

const ERRORS = {
  forbidden: 'ამ თამაშის ბარათის გაგზავნის უფლება არ გაქვს. თუ სტუდია ახლახან დაგიმტკიცეს, განაახლე გვერდი.',
  'not signed in': 'ჯერ შედი ანგარიშში.',
  'bad card': 'ბარათის მონაცემები არასწორია. შეამოწმე ველები.',
  'bad slug': 'მისამართი არასწორია: მხოლოდ პატარა ლათინური ასოები, ციფრები და ტირე.',
  'slug taken': 'ეს მისამართი უკვე დაკავებულია. აირჩიე სხვა.',
  'cover required': 'ატვირთე თამაშის ყდა.',
  'bad cover': 'ყდის სურათი ვერ მოიძებნა. ატვირთე თავიდან.',
  'too many cards': 'ძალიან ბევრი განაცხადი გაქვს გაგზავნილი. დაელოდე პასუხს ან სცადე ხვალ.',
  'already decided': 'ეს განაცხადი უკვე განხილულია. განაახლე გვერდი.',
  'stale card': 'თამაში კატალოგში აღარ ეკუთვნის ამ სტუდიას: განაცხადი მოძველდა. უარყავი ან სთხოვე თავიდან გაგზავნა.',
  'reason required': `ჩაწერე მიზეზი (${LIMITS.reason[0]} სიმბოლოდან).`,
  'bad decision': 'გადაწყვეტილება ვერ შეინახა.',
  'not yourself': 'საკუთარ განაცხადს სხვა ადმინი განიხილავს.',
  'not found': 'ვერ მოიძებნა. განაახლე გვერდი.',
};
export const FAIL = 'ვერ მოხერხდა. სცადე ცოტა ხანში.';
export function explain(error) {
  const msg = String(error?.message ?? '');
  const key = Object.keys(ERRORS).find((k) => msg.includes(k));
  return key ? ERRORS[key] : FAIL;
}
// Storage-ის შეცდომა ყდის ატვირთვისას.
export function explainCoverUpload(error) {
  const msg = String(error?.message ?? '').toLowerCase();
  if (msg.includes('row-level security') || msg.includes('unauthorized') || String(error?.statusCode ?? error?.status) === '403') {
    return `ატვირთვა ვერ მოხერხდა: ყდას ტვირთავს მხოლოდ დადასტურებული დეველოპერი, დღეში მაქსიმუმ ${COVER_LIMITS.perDay} ფაილს.`;
  }
  if (msg.includes('exceeded') || msg.includes('too large') || String(error?.statusCode ?? error?.status) === '413') return 'სურათი ძალიან დიდია.';
  if (msg.includes('mime')) return 'ყდა უნდა იყოს სურათი: JPG, PNG ან WebP.';
  return 'ყდა ვერ აიტვირთა. სცადე თავიდან.';
}

// ── კაბინეტის სიები ─────────────────────────────────────────────────────────
// ერთი თამაშის მდგომარეობა კაბინეტში. subs: my_cards-ის პასუხი; live: კატალოგის ბარათი (cardOf) ან null.
//   pending: განსახილველი განაცხადი; queued: დამტკიცებული, რომელიც საიტზე ჯერ არ ასახულა;
//   failed: დამტკიცებული, რომელიც გადამტანმა სკრიპტმა გამოტოვა (state-ის მიხედვით);
//   base: რით ივსება შესწორების ფორმა (განსახილველი → დამტკიცებული და ჯერ გამოუქვეყნებელი → საიტის ბარათი).
export function gameCards(subs, slug, live, state = null) {
  const mine = (Array.isArray(subs) ? subs : []).filter((s) => s?.game_slug === slug);
  const pending = mine.find((s) => s.status === 'pending') || null;
  const approved = mine.filter((s) => s.status === 'approved').sort((a, b) => String(b.decided_at || '').localeCompare(String(a.decided_at || '')));
  const last = approved.length ? cardPhase(approved[0], live, state) : '';
  const queued = last === 'queued' ? approved[0] : null;
  return { pending, queued, failed: last === 'failed' ? approved[0] : null, base: pending?.card || queued?.card || live || null };
}
// რამდენ ხანში ჩნდება დამტკიცებული ბარათი საიტზე. გადატანა GitHub-ის განრიგით ეშვება (cards.yml, საათში ერთხელ),
// განრიგი კი ხშირად რამდენიმე საათით აგვიანებს, ამიტომ „ერთ საათს“ არ ვპირდებით.
export const SOON = 'რამდენიმე საათში';
export const PHASE_TEXT = {
  pending: 'განიხილება',
  rejected: 'უარყოფილია',
  queued: `დამტკიცებულია: საიტზე გამოჩნდება ${SOON}`,
  failed: 'დამტკიცებულია, მაგრამ საიტზე ვერ გადავიდა',
  live: 'საიტზეა',
};

// გუნდის გვერდის ხაზი: ბაზა დამტკიცებისთანავე უშვებს გადატანას თუ არა (transfer_status, მიგრაცია 021).
// st = { enabled, last_dispatch_at, code } ან null (ფუნქცია ჯერ არ არის / ვერ წაიკითხა: ხაზი არ ჩანს).
// when = ბოლო გაშვების დრო უკვე ტექსტად (გვერდი აწყობს, ეს ფაილი არაფერს იმპორტავს). code = GitHub-ის პასუხი (204 = მიიღო).
export function transferLine(st, when = '') {
  if (!st || typeof st !== 'object') return '';
  if (!st.enabled) return 'დამტკიცებისთანავე გაშვება გამორთულია (ბაზაში GitHub-ის გასაღები არ არის): გადატანა მხოლოდ განრიგით ეშვება.';
  if (!st.last_dispatch_at) return 'დამტკიცებისთანავე გაშვება ჩართულია; ჯერ არ გაშვებულა.';
  const code = Number(st.code);
  const res = !st.code ? '' : code >= 200 && code < 300 ? ' (GitHub-მა მიიღო)' : ` (GitHub-მა არ მიიღო, კოდი ${code}: შეამოწმე გასაღები)`;
  return `დამტკიცებისთანავე გაშვება ჩართულია. ბოლო ავტომატური გაშვება: ${when || '—'}${res}.`;
}

// scripts/cards-imported.json-ის შიგთავსი უსაფრთხო ფორმით: { done: [id…], skipped: { id: მიზეზი } }.
export function importState(raw) {
  const s = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
  const skipped = {};
  if (s.skipped && typeof s.skipped === 'object' && !Array.isArray(s.skipped)) for (const [id, why] of Object.entries(s.skipped)) skipped[id] = String(why ?? '').slice(0, 200);
  return { done: Array.isArray(s.done) ? s.done.filter((id) => typeof id === 'string') : [], skipped };
}
// რატომ ვერ გადავიდა ბარათი ('' თუ გადავიდა ან ჯერ რიგშია).
export const failReason = (sub, state) => (state && sub && Object.hasOwn(state.skipped, sub.id) ? state.skipped[sub.id] : '');

// განაცხადი ბარათად გადაიქცა? დამტკიცებული ბარათი საიტზე მაშინ ჩანს, როცა სკრიპტი მას რეპოში გადაიტანს და საიტი აეწყობა.
// live: კატალოგის ახლანდელი ბარათი (cardOf) ან null. state: რა გადაიტანა და რა გამოტოვა სკრიპტმა (importState) ან null.
// აბრუნებს 'pending' | 'rejected' | 'queued' | 'failed' | 'live'. სკრიპტის ჩანაწერს ვენდობით პირველ რიგში: გადატანილი
// ბარათი „საიტზეა“ მაშინაც, როცა მოგვიანებით სხვა შესწორებამ ჩაანაცვლა (ტექსტი საიტისას აღარ ემთხვევა).
export function cardPhase(sub, live, state = null) {
  if (sub?.status !== 'approved') return sub?.status === 'rejected' ? 'rejected' : 'pending';
  if (state && Object.hasOwn(state.skipped, sub.id)) return 'failed';
  if (state && state.done.includes(sub.id)) return 'live';
  if (!live) return 'queued';
  return cardDiff(live, sub.card).length ? 'queued' : 'live';
}
