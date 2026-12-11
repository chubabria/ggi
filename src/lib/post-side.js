// პოსტების გვერდების გვერდითი ბლოკები და ახალი პოსტის წინასწარი ხედი. აქ მხოლოდ სუფთა ლოგიკაა (DOM-ის გარეშე):
// გვერდები მონაცემს post-card.js-ის ბარათით და h()-ით ხატავს, ანუ ტექსტი მხოლოდ textContent-ით ჩაიწერება.
import { KINDS, LIMITS, isPostId } from './posts.js';

// ბლოკის „ყველა …“ ბმულის წარწერა კატეგორიის მიხედვით.
const KIND_ALL = { talk: 'ყველა განხილვა', question: 'ყველა კითხვა', devlog: 'ყველა დევლოგი', team: 'ყველა გუნდის ძებნა' };
export const kindAll = (k) => (Object.hasOwn(KIND_ALL, k) ? KIND_ALL[k] : 'ყველა პოსტი');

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
export function publishChecks(f = {}) {
  const kind = String(f.kind ?? '');
  const title = String(f.title ?? '').trim();
  const tl = count(title);
  const bl = count(f.body);
  const okKind = Object.hasOwn(KINDS, kind);
  const okTitle = tl >= LIMITS.title[0] && tl <= LIMITS.title[1] && !CONTROL.test(title);
  const okBody = bl >= LIMITS.body[0] && bl <= LIMITS.body[1];
  return [
    { key: 'kind', ok: okKind, label: 'კატეგორია', note: okKind ? KINDS[kind] : 'აირჩიე კატეგორია' },
    { key: 'title', ok: okTitle, label: 'სათაური', note: `${LIMITS.title[0]}-დან ${LIMITS.title[1]} სიმბოლომდე, ახლა ${tl}` },
    { key: 'body', ok: okBody, label: 'ტექსტი',
      note: bl > LIMITS.body[1] ? `მაქსიმუმ ${LIMITS.body[1]} სიმბოლო, ახლა ${bl}` : `მინიმუმ ${LIMITS.body[0]} სიმბოლო, ახლა ${bl}` },
  ];
}

export const PREVIEW_ID = '00000000-0000-4000-8000-000000000000';
export const PREVIEW_EMPTY = { title: 'შენი სათაური აქ გამოჩნდება', excerpt: 'ტექსტის პირველი სტრიქონები აქ გამოჩნდება.' };

// ფორმის ველები → post_feed-ის სტრიქონის ფორმა, რომ ლენტის ბარათმა (postCard) ზუსტად ისე დახატოს, როგორც გამოქვეყნების შემდეგ.
// excerpt = left(body, 300), როგორც post_feed-ში; ტექსტი ბაზაში მოჭრილი ინახება (postArgs). ცარიელ ველს ნიმუშის წარწერა ცვლის.
export function previewRow(f = {}, now = new Date()) {
  const title = String(f.title ?? '').trim();
  const body = String(f.body ?? '').trim();
  const game = String(f.game ?? '').trim();
  return {
    id: PREVIEW_ID,
    kind: Object.hasOwn(KINDS, f.kind) ? f.kind : 'talk',
    title: title || PREVIEW_EMPTY.title,
    excerpt: body ? [...body].slice(0, 300).join('') : PREVIEW_EMPTY.excerpt,
    game_slug: game || null,
    username: '',
    display_name: 'შენ',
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
