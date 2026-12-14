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

// ფაილის მომზადება ატვირთვისთვის (მხოლოდ ბრაუზერში) → { blob, ext, type } ან { error }.
// ფოტო თავიდან იხატება და ინახება WebP-ად (ან JPEG-ად, თუ ბრაუზერს WebP არ შეუძლია): ასე მცირდება და მასთან ერთად
// იშლება ფაილში ჩაწერილი მონაცემები (გადაღების ადგილი, მოწყობილობა). გიფი უცვლელად იტვირთება, რომ მოძრაობა არ დაიკარგოს.
export async function prepare(file, loc = KA) {
  const checked = mediaCheck(file, loc);
  if (checked.error) return checked;
  if (checked.gif) return { blob: file, ext: 'gif', type: 'image/gif' };
  try {
    const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
    const size = fitSize(bitmap.width, bitmap.height);
    const canvas = Object.assign(document.createElement('canvas'), size);
    canvas.getContext('2d').drawImage(bitmap, 0, 0, size.width, size.height);
    bitmap.close?.();
    const save = (type) => new Promise((done) => { canvas.toBlob(done, type, 0.85); });
    let blob = await save('image/webp');
    if (blob?.type !== 'image/webp') blob = await save('image/jpeg');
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
