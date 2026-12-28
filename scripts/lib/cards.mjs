// დამტკიცებული ბარათის გადატანა რეპოში: სუფთა ლოგიკა (ქსელისა და დისკის გარეშე), რომ ტესტმა შეამოწმოს.
// ბარათს ბაზა უკვე ამოწმებს (card_clean) და ადმინი ამტკიცებს; აქ ყველაფერი კიდევ ერთხელ მოწმდება, რადგან
// ეს ტექსტი რეპოს ფაილში იწერება და საიტი მისგან ეწყობა.
import { cleanCard, isSlug, isCoverPath, storeName, COVER_BUCKET, COVER_LIMITS, sniffImage, imageSize } from '../../src/lib/cards.js';

const ANY_SLUG = /^[a-z0-9-]{1,80}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const DAY = /^\d{4}-\d{2}-\d{2}$/;

// ბაზის მისამართი და საჯარო გასაღები გარემოდან (PUBLIC_-ით დაწყებულიც ვარგა). null = გამართული არ არის.
export function feedRequest(env = {}) {
  const base = String(env.SUPABASE_URL || env.PUBLIC_SUPABASE_URL || '').trim().replace(/\/+$/, '');
  const key = String(env.SUPABASE_ANON_KEY || env.PUBLIC_SUPABASE_ANON_KEY || '').trim();
  if (!key || !/^https:\/\/[a-z0-9.-]+$/i.test(base)) return null;
  return {
    base,
    url: `${base}/rest/v1/rpc/approved_cards`,
    init: { method: 'POST', headers: { apikey: key, authorization: `Bearer ${key}`, 'content-type': 'application/json' }, body: '{}' },
  };
}
export const coverRequest = (base, path) => (isCoverPath(path) ? `${base}/storage/v1/object/public/${COVER_BUCKET}/${path}` : null);

// რეპოში ჩაწერილი მდგომარეობა: რომელი განაცხადები უკვე გადავიდა (done) და რომელი გამოვტოვეთ და რატომ (skipped).
export function readState(raw) {
  const s = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
  const done = Array.isArray(s.done) ? s.done.filter((id) => UUID.test(id)) : [];
  const skipped = {};
  for (const [id, why] of Object.entries(s.skipped && typeof s.skipped === 'object' ? s.skipped : {})) if (UUID.test(id)) skipped[id] = String(why).slice(0, 200);
  return { done, skipped };
}

// ბაზის პასუხიდან გადასატანი განაცხადები, გადაწყვეტის რიგით. არასწორი ფორმის ჩანაწერი გამოტოვებულია.
export function pendingOf(feed, state) {
  const seen = new Set([...state.done, ...Object.keys(state.skipped)]);
  return (Array.isArray(feed) ? feed : [])
    .filter((r) => r && UUID.test(String(r.id)) && !seen.has(r.id))
    .sort((a, b) => String(a.decided_at).localeCompare(String(b.decided_at)) || String(a.id).localeCompare(String(b.id)));
}

// ── თამაშის ფაილი ───────────────────────────────────────────────────────────
// frontmatter-ის ველების რიგი ფაილში. უცნობი ველი (თუ ვინმემ ხელით დაამატა) ბოლოში რჩება.
const ORDER = ['name', 'developer', 'developerUrl', 'genre', 'platforms', 'status', 'storeName', 'storeUrl', 'image', 'summary', 'summaryEn',
  'free', 'priceUnknown', 'source', 'ai', 'aiNote', 'studio', 'hideRevenue', 'edition', 'added'];

// მნიშვნელობა YAML-ად. ტექსტი ყოველთვის ორმაგ ბრჭყალებშია (JSON-ის ფორმა YAML-შიც სწორია), ამიტომ ბარათის ტექსტი
// ფაილის სტრუქტურას ვერ შეცვლის. თარიღი (added) ბრჭყალების გარეშე იწერება, როგორც დანარჩენ ფაილებში.
function yamlValue(key, v) {
  if (key === 'added' && typeof v === 'string' && DAY.test(v)) return v;
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  return JSON.stringify(v);
}
export function gameFile(data, body = '') {
  const keys = [...ORDER.filter((k) => data[k] !== undefined), ...Object.keys(data).filter((k) => !ORDER.includes(k) && data[k] !== undefined)];
  const head = keys.map((k) => `${k}: ${yamlValue(k, data[k])}`).join('\n');
  const text = String(body || '').trim();
  return `---\n${head}\n---\n${text ? `\n${text}\n` : ''}`;
}

// განაცხადი + არსებული ფაილი (ან null) + სტუდია → ახალი frontmatter ან { skip: მიზეზი }.
//   sub: approved_cards-ის ერთი ჩანაწერი; existing: { data, body } ან null; studio: { name, website } ან null (სტუდია არ არსებობს);
//   image: ყდის მისამართი საიტზე (/img/games/…), თუ ყდა ატვირთულია; today: 'YYYY-MM-DD'.
export function applyCard(sub, { existing = null, studio = null, image = null, today }) {
  const slug = String(sub?.game_slug ?? '');
  const isNew = sub?.kind === 'new';
  if (sub?.kind !== 'new' && sub?.kind !== 'edit') return { skip: 'უცნობი ტიპი' };
  if (isNew ? !isSlug(slug) : !ANY_SLUG.test(slug)) return { skip: 'არასწორი მისამართი' };
  if (!ANY_SLUG.test(String(sub.studio_slug ?? '')) || !studio) return { skip: `სტუდია კატალოგში არ არის: ${sub.studio_slug}` };
  const res = cleanCard(sub.card);
  if (res.error) return { skip: `ბარათი არასწორია: ${res.error}` };
  if (sub.cover != null && !isCoverPath(sub.cover)) return { skip: 'ყდის მისამართი არასწორია' };
  if (existing && existing.data?.studio !== sub.studio_slug) return { skip: `თამაში კატალოგში სხვა სტუდიისაა: ${existing.data?.studio ?? 'სტუდიის გარეშე'}` };
  if (!isNew && !existing) return { skip: 'შესასწორებელი თამაში კატალოგში არ არის' };
  if (!existing && !image) return { skip: 'ახალ თამაშს ყდა არ აქვს' };
  if (!DAY.test(String(today))) return { skip: 'თარიღი არასწორია' };

  const c = res.card;
  const data = { ...(existing?.data || {}) };
  Object.assign(data, { name: c.name, genre: c.genre, platforms: c.platforms, status: c.status, storeName: storeName(c.storeUrl), storeUrl: c.storeUrl, summary: c.summary, free: c.free });
  data.developer = data.developer || studio.name;
  if (!data.developerUrl && studio.website) data.developerUrl = studio.website;
  if (image) data.image = image;
  data.studio = sub.studio_slug;
  data.added = data.added instanceof Date ? data.added.toISOString().slice(0, 10) : DAY.test(String(data.added)) ? String(data.added) : today;
  // არასავალდებულო ველები: ცარიელი ან გამორთული ფაილში საერთოდ არ იწერება.
  const optional = { summaryEn: c.summaryEn || undefined, priceUnknown: c.priceUnknown || undefined, hideRevenue: c.hideRevenue || undefined,
    ai: c.ai || undefined, aiNote: c.ai === 'used' && c.aiNote ? c.aiNote : undefined };
  for (const [k, v] of Object.entries(optional)) { if (v === undefined) delete data[k]; else data[k] = v; }
  // ჩანაწერი ახლა თვითონ დეველოპერისგანაა: „წყარო“ აღარ ეხება.
  delete data.source;
  return { slug, data, body: existing?.body || '', isNew: !existing };
}

// გადმოწერილი ყდის შემოწმება → { ext } ან { error }. ტიპს შიგთავსით ვადგენთ და არა სახელით.
export function checkCover(bytes) {
  const length = bytes?.length ?? 0;
  if (!(length > 0)) return { error: 'ყდა ცარიელია' };
  if (length > COVER_LIMITS.bytes) return { error: 'ყდა ზღვარზე დიდია' };
  const ext = sniffImage(bytes);
  if (!ext) return { error: 'ყდა სურათი არ არის' };
  const size = imageSize(bytes);
  if (!size) return { error: 'ყდის ზომა ვერ დადგინდა' };
  if (Math.max(size.width, size.height) > COVER_LIMITS.maxSide) return { error: `ყდა ძალიან დიდია (${size.width}×${size.height})` };
  return { ext };
}
export const coverFile = (slug, ext) => `/img/games/${slug}.${ext}`;
