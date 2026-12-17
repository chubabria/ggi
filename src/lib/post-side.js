// პოსტების გვერდების გვერდითი ბლოკები და ახალი პოსტის წინასწარი ხედი. აქ მხოლოდ სუფთა ლოგიკაა (DOM-ის გარეშე):
// გვერდები მონაცემს post-card.js-ის ბარათით და h()-ით ხატავს, ანუ ტექსტი მხოლოდ textContent-ით ჩაიწერება.
// ტექსტი ლექსიკონიდანაა (pside.*): ბოლო არგუმენტი loc = { lang, t } (src/i18n); მის გარეშე ქართულია.
import { KINDS, LIMITS, isPostId, kindName } from './posts.js';
import { KA } from '../i18n/ka-default.js';

// ბლოკის „ყველა …“ ბმულის წარწერა კატეგორიის მიხედვით.
export const kindAll = (k, loc = KA) => loc.t(Object.hasOwn(KINDS, k) ? `pside.all.${k}` : 'pside.all.post');

// „ამავე კატეგორიაში“: post_feed-ის სტრიქონები → სხვა პოსტები (მიმდინარე გარეშე), მაქსიმუმ max.
export function relatedPosts(rows, currentId, max = 3) {
  const list = Array.isArray(rows) ? rows : [];
  return list.filter((p) => isPostId(p?.id) && p.id !== currentId && String(p.title ?? '').trim() !== '').slice(0, max);
}

const len = (s) => [...s].length;
// eslint-disable-next-line no-control-regex
const CONTROL = /[\u0000-\u001f\u007f]/;
// იგივე „ახლა N“ რიცხვი, რასაც ფორმის მთვლელი აჩვენებს: მოჭრილი ტექსტის სიმბოლოები.
const count = (v) => len(String(v ?? '').trim());

// „რა აკლია გამოქვეყნებას“: ფორმის ველები → [{ ok, label, note }]. იგივე ზღვრები, რასაც ბაზა და postArgs ამოწმებს.
export function publishChecks(f = {}, loc = KA) {
  const kind = String(f.kind ?? '');
  const title = String(f.title ?? '').trim();
  const tl = count(title);
  const bl = count(f.body);
  const okKind = Object.hasOwn(KINDS, kind);
  const okTitle = tl >= LIMITS.title[0] && tl <= LIMITS.title[1] && !CONTROL.test(title);
  const okBody = bl >= LIMITS.body[0] && bl <= LIMITS.body[1];
  return [
    { key: 'kind', ok: okKind, label: loc.t('pside.kind'), note: okKind ? kindName(kind, loc) : loc.t('pside.pickKind') },
    { key: 'title', ok: okTitle, label: loc.t('pside.title'), note: loc.t('pside.titleNote', { min: LIMITS.title[0], max: LIMITS.title[1], n: tl }) },
    { key: 'body', ok: okBody, label: loc.t('pside.body'),
      note: bl > LIMITS.body[1] ? loc.t('pside.bodyMax', { max: LIMITS.body[1], n: bl }) : loc.t('pside.bodyMin', { min: LIMITS.body[0], n: bl }) },
  ];
}

export const PREVIEW_ID = '00000000-0000-4000-8000-000000000000';
// ცარიელი ველის ნიმუში. PREVIEW_EMPTY ქართულია (ძველი გამომძახებლები); previewRow ენას loc-ით იღებს.
export const previewEmpty = (loc = KA) => ({ title: loc.t('pside.emptyTitle'), excerpt: loc.t('pside.emptyText') });
export const PREVIEW_EMPTY = previewEmpty();

// ფორმის ველები → post_feed-ის სტრიქონის ფორმა, რომ ლენტის ბარათმა (postCard) ზუსტად ისე დახატოს, როგორც გამოქვეყნების შემდეგ.
// excerpt = left(body, 300), როგორც post_feed-ში; ტექსტი ბაზაში მოჭრილი ინახება (postArgs). ცარიელ ველს ნიმუშის წარწერა ცვლის.
export function previewRow(f = {}, now = new Date(), loc = KA) {
  const empty = previewEmpty(loc);
  const title = String(f.title ?? '').trim();
  const body = String(f.body ?? '').trim();
  const game = String(f.game ?? '').trim();
  return {
    id: PREVIEW_ID,
    kind: Object.hasOwn(KINDS, f.kind) ? f.kind : 'talk',
    title: title || empty.title,
    excerpt: body ? [...body].slice(0, 300).join('') : empty.excerpt,
    game_slug: game || null,
    username: '',
    display_name: loc.t('pside.you'),
    created_at: new Date(now).toISOString(),
    edited: false, comments: 0, likes: 0, liked: false,
  };
}

// ფუნქცია, რომელიც ბოლო გამოძახებიდან ms-ის შემდეგ ერთხელ ეშვება (წინასწარი ხედი ყოველ ასოზე რომ არ გადაიხატოს).
export function debounce(fn, ms = 400) {
  let t = null;
  return (...args) => {
    clearTimeout(t);
    t = setTimeout(() => { t = null; fn(...args); }, ms);
  };
}
