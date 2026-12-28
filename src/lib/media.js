// სურათი, გიფი და ემოჯი კომენტარში. წესებს ბაზა და Storage წყვეტს (supabase/migrations/011_comment_media.sql);
// აქ იგივე რიცხვებია, რომ შეცდომა ატვირთვამდე გამოჩნდეს, და ფოტოს მომზადება ბრაუზერში.
// შეცდომის ტექსტი ლექსიკონიდანაა (th.media.*): ბოლო არგუმენტი loc = { lang, t }; მის გარეშე ქართულია.
import { KA } from '../i18n/ka-default.js';

export const MEDIA_BUCKET = 'comment-media';
export const MEDIA_TYPES = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/gif': 'gif' };
// bytes = რამდენი შეიძლება აიტვირთოს; sourceBytes = რამდენი შეიძლება იყოს ფოტო შემცირებამდე;
// side = ფოტოს გრძელი გვერდი შემცირების შემდეგ; perDay = ატვირთვები დღეში.
export const MEDIA_LIMITS = { bytes: 5242880, sourceBytes: 26214400, side: 1600, perDay: 60 };

const UUID = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
const MEDIA_PATH = new RegExp(`^${UUID}[.](jpg|png|webp|gif)$`);
const mb = (n) => n / 1048576;

// ფაილის შემოწმება არჩევისას → { type, gif } ან { error }. გიფი ისე იტვირთება, როგორც არის, ამიტომ მისი ლიმიტი
// მაშინვე მოწმდება; ფოტო ჯერ მცირდება (prepare), ამიტომ არჩევისას უფრო დიდიც შეიძლება.
export function mediaCheck(file, loc = KA) {
  const type = String(file?.type ?? '');
  if (!Object.hasOwn(MEDIA_TYPES, type)) return { error: loc.t('th.media.type') };
  const size = Number(file?.size);
  if (!(size > 0)) return { error: loc.t('th.media.empty') };
  const gif = type === 'image/gif';
  if (gif && size > MEDIA_LIMITS.bytes) return { error: loc.t('th.media.gifBig', { n: mb(MEDIA_LIMITS.bytes) }) };
  if (!gif && size > MEDIA_LIMITS.sourceBytes) return { error: loc.t('th.media.big', { n: mb(MEDIA_LIMITS.sourceBytes) }) };
  return { type, gif };
}

// ფაილის სახელი კალათაში: <შემთხვევითი ნომერი>.<გაფართოება>. ორიგინალი სახელი და წევრის ნომერი მასში არ წერია.
export const mediaPath = (id, ext) => `${id}.${ext}`;
export const isMediaPath = (p) => typeof p === 'string' && MEDIA_PATH.test(p);
// საჯარო ბმული ფაილზე. უცნობი ფორმის სახელზე null: სურათი მხოლოდ ჩვენი კალათიდან იტვირთება.
export const mediaUrl = (supabaseUrl, path) =>
  (isMediaPath(path) ? `${String(supabaseUrl).replace(/\/+$/, '')}/storage/v1/object/public/${MEDIA_BUCKET}/${path}` : null);
export const isGif = (path) => String(path ?? '').endsWith('.gif');

// ფოტოს ზომა შემცირების შემდეგ: გრძელი გვერდი მაქსიმუმ max, პროპორცია იგივე; პატარა ფოტო არ იზრდება.
export function fitSize(width, height, max = MEDIA_LIMITS.side) {
  const w = Number(width);
  const h = Number(height);
  if (!(w > 0) || !(h > 0)) return null;
  const k = Math.min(1, max / Math.max(w, h));
  return { width: Math.max(1, Math.round(w * k)), height: Math.max(1, Math.round(h * k)) };
}

// სურათის ხატვა მოცემულ ზომაზე და შენახვა WebP-ად (ან JPEG-ად, თუ ბრაუზერს WebP არ შეუძლია). ახალ ფაილში ძველის
// ჩაწერილი მონაცემები (გადაღების ადგილი, მოწყობილობა) აღარ არის.
async function redraw(bitmap, side, quality) {
  const size = fitSize(bitmap.width, bitmap.height, side);
  const canvas = Object.assign(document.createElement('canvas'), size);
  canvas.getContext('2d').drawImage(bitmap, 0, 0, size.width, size.height);
  const save = (type) => new Promise((done) => { canvas.toBlob(done, type, quality); });
  const blob = await save('image/webp');
  return blob?.type === 'image/webp' ? blob : save('image/jpeg');
}

// ფაილის მომზადება ატვირთვისთვის (მხოლოდ ბრაუზერში) → { blob, ext, type } ან { error }.
// ფოტო თავიდან იხატება და ინახება WebP-ად (ან JPEG-ად, თუ ბრაუზერს WebP არ შეუძლია): ასე მცირდება და მასთან ერთად
// იშლება ფაილში ჩაწერილი მონაცემები (გადაღების ადგილი, მოწყობილობა). გიფი უცვლელად იტვირთება, რომ მოძრაობა არ დაიკარგოს.
export async function prepare(file, loc = KA) {
  const checked = mediaCheck(file, loc);
  if (checked.error) return checked;
  if (checked.gif) return { blob: file, ext: 'gif', type: 'image/gif' };
  try {
    const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
    const blob = await redraw(bitmap, MEDIA_LIMITS.side, 0.85);
    bitmap.close?.();
    if (!blob || !Object.hasOwn(MEDIA_TYPES, blob.type)) return { error: loc.t('th.media.prepare') };
    if (blob.size > MEDIA_LIMITS.bytes) return { error: loc.t('th.media.big', { n: mb(MEDIA_LIMITS.bytes) }) };
    return { blob, ext: MEDIA_TYPES[blob.type], type: blob.type };
  } catch {
    return { error: loc.t('th.media.read') };
  }
}

// Storage-ის შეცდომა ატვირთვისას.
export function explainUpload(error, loc = KA) {
  const msg = String(error?.message ?? '').toLowerCase();
  if (msg.includes('maximum allowed size') || msg.includes('too large')) return loc.t('th.media.fileBig', { n: mb(MEDIA_LIMITS.bytes) });
  if (msg.includes('mime type')) return loc.t('th.media.type');
  if (msg.includes('row-level security') || msg.includes('unauthorized')) return loc.t('th.media.denied', { n: MEDIA_LIMITS.perDay });
  return loc.t('th.media.failed');
}

// ── ფოტოები პოსტში ──────────────────────────────────────────────────────────
// წესებს ბაზა წყვეტს (supabase/migrations/026_post_photos.sql). აქ ფოტო კომენტარის სურათზე მეტად მცირდება, რომ
// საცავი და ტრაფიკი დაიზოგოს: ერთ პოსტზე 4-მდეა და პირველი ლენტაშიც ჩანს. გიფი არ მიიღება: ბრაუზერი მას ვერ კუმშავს.
export const PHOTO_BUCKET = 'post-media';
export const PHOTO_TYPES = { 'image/jpeg': 'jpg', 'image/webp': 'webp' }; // რა ინახება
export const PHOTO_SOURCES = ['image/jpeg', 'image/png', 'image/webp']; // რისი არჩევა შეიძლება
// count = ფოტოები ერთ პოსტზე; bytes = კალათის ზღვარი; target = რა ზომამდე ვკუმშავთ; side = გრძელი გვერდი.
export const PHOTO_LIMITS = { count: 4, bytes: 1048576, sourceBytes: 26214400, target: 307200, side: 1280, perDay: 30 };
// ცდები რიგით: ჯერ ხარისხი იკლებს, მერე ზომაც. ვჩერდებით პირველზე, რომელიც target-ში ეტევა.
export const PHOTO_STEPS = [[1280, 0.8], [1280, 0.68], [1280, 0.55], [1024, 0.55]];

const PHOTO_PATH = new RegExp(`^${UUID}[.](jpg|webp)$`);
export const isPhotoPath = (p) => typeof p === 'string' && PHOTO_PATH.test(p);
export const photoUrl = (supabaseUrl, path) =>
  (isPhotoPath(path) ? `${String(supabaseUrl).replace(/\/+$/, '')}/storage/v1/object/public/${PHOTO_BUCKET}/${path}` : null);
// ბაზიდან მოსული სია → მხოლოდ სწორი სახელები.
export const photoList = (media) => (Array.isArray(media) ? media : []).filter(isPhotoPath).slice(0, PHOTO_LIMITS.count);

export function photoCheck(file, loc = KA) {
  if (!PHOTO_SOURCES.includes(String(file?.type ?? ''))) return { error: loc.t('photo.type') };
  if (!(Number(file.size) > 0)) return { error: loc.t('photo.empty') };
  if (Number(file.size) > PHOTO_LIMITS.sourceBytes) return { error: loc.t('photo.big', { n: mb(PHOTO_LIMITS.sourceBytes) }) };
  return { ok: true };
}

// ფოტოს შეკუმშვა ბრაუზერში → { blob, ext, type } ან { error }.
export async function shrinkPhoto(file, loc = KA) {
  const checked = photoCheck(file, loc);
  if (checked.error) return checked;
  try {
    const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
    let blob = null;
    for (const [side, quality] of PHOTO_STEPS) {
      blob = await redraw(bitmap, side, quality);
      if (blob && blob.size <= PHOTO_LIMITS.target) break;
    }
    bitmap.close?.();
    if (!blob || !Object.hasOwn(PHOTO_TYPES, blob.type) || blob.size > PHOTO_LIMITS.bytes) return { error: loc.t('photo.read') };
    return { blob, ext: PHOTO_TYPES[blob.type], type: blob.type };
  } catch {
    return { error: loc.t('photo.read') };
  }
}

export function explainPhotoUpload(error, loc = KA) {
  const msg = String(error?.message ?? '').toLowerCase();
  return msg.includes('row-level security') || msg.includes('unauthorized')
    ? loc.t('photo.denied', { n: PHOTO_LIMITS.perDay }) : loc.t('photo.failed');
}

// ── ემოჯი ───────────────────────────────────────────────────────────────────
// პატარა ნაკრები ხელით: გარე ბიბლიოთეკა და სურათები არ სჭირდება, ემოჯი ჩვეულებრივი ტექსტია.
// key: ჯგუფის სახელი ლექსიკონში (th.emoji.<key>); name: ქართული სახელი.
export const EMOJI = [
  { key: 'faces', name: 'სახეები', list: ['😀', '😄', '😁', '😂', '🤣', '😊', '🙂', '😉', '😍', '😘', '😎', '🤩', '🤔', '🤨', '😐', '🙄', '😅', '😬', '😴', '😢', '😭', '😡', '🤯', '🥳', '😱', '🤗', '🫡', '🤝'] },
  { key: 'gestures', name: 'ჟესტები', list: ['👍', '👎', '👏', '🙌', '🙏', '💪', '👀', '👋', '🤞', '✌️', '🤘', '👌', '🫶', '❤️', '💔', '🔥', '✨', '💯', '🎉', '✅', '❌', '❓', '❗', '⚠️'] },
  { key: 'games', name: 'თამაშები', list: ['🎮', '🕹️', '👾', '🎲', '🧩', '🏆', '🥇', '🎯', '⚔️', '🛡️', '🐉', '🧙', '🚀', '💎', '🪙', '💡', '🐛', '🔧', '💻', '🎨', '🎵', '📢', '📅', '🇬🇪'] },
];
export const ALL_EMOJI = EMOJI.flatMap((g) => g.list);

// ტექსტის ჩასმა კურსორის ადგილას (ან მონიშნულის ნაცვლად) → { value, caret }.
export function insertAt(value, start, end, text) {
  const v = String(value ?? '');
  const a = Math.max(0, Math.min(Number.isInteger(start) ? start : v.length, v.length));
  const b = Math.max(a, Math.min(Number.isInteger(end) ? end : a, v.length));
  return { value: v.slice(0, a) + text + v.slice(b), caret: a + text.length };
}
