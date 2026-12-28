// მაღაზიის საჯარო მონაცემები თამაშზე: რევიუების რაოდენობა, შეფასება, ფასი. სუფთა ფუნქციები, ტესტებით.
export function steamAppId(url) {
  const m = /^https?:\/\/store\.steampowered\.com\/app\/(\d+)/.exec(url || '');
  return m ? m[1] : null;
}

export function appStoreId(url) {
  const m = /^https?:\/\/apps\.apple\.com\/.*\bid(\d+)/.exec(url || '');
  return m ? m[1] : null;
}

export function googlePlayId(url) {
  try {
    const u = new URL(url);
    if (u.hostname !== 'play.google.com' || u.pathname !== '/store/apps/details') return null;
    const id = u.searchParams.get('id');
    return id && /^[A-Za-z0-9._]+$/.test(id) ? id : null;
  } catch { return null; }
}

const https = (u) => (typeof u === 'string' && /^https:\/\//.test(u) ? u : null);
const int = (v) => (Number.isInteger(v) && v >= 0 ? v : null);

// Steam-ის რევიუების შეჯამება: { query_summary: { total_positive, total_negative, total_reviews } }
export function parseSteamReviews(json) {
  const q = json && json.success === 1 ? json.query_summary : null;
  if (!q) return null;
  const pos = int(q.total_positive), neg = int(q.total_negative);
  if (pos == null || neg == null) return null;
  const total = pos + neg;
  return { total, positive: pos, percent: total ? Math.round((pos / total) * 100) : null };
}

// Steam-ის appdetails: { "<id>": { success, data: { is_free, price_overview, platforms, release_date } } }
export function parseSteamDetails(json, appId) {
  const d = json?.[appId]?.success ? json[appId].data : null;
  if (!d || Array.isArray(d)) return null;
  const out = {};
  if (d.is_free === true) out.free = true;
  if (d.price_overview?.final_formatted) { out.price = String(d.price_overview.final_formatted); out.free = false; }
  // სრული ფასი დოლარში (ფასდაკლების გარეშე): გაყიდვების შეფასება ამას ეყრდნობა და არა დღევანდელ ფასდაკლებულ ფასს.
  if (d.price_overview?.currency === 'USD' && int(d.price_overview.initial) > 0) out.basePrice = d.price_overview.initial / 100;
  const p = d.platforms || {};
  const platforms = [p.windows && 'Windows', p.mac && 'macOS', p.linux && 'Linux'].filter(Boolean);
  if (platforms.length) out.platforms = platforms;
  if (typeof d.release_date?.coming_soon === 'boolean') out.comingSoon = d.release_date.coming_soon;
  if (d.release_date?.date && !out.comingSoon) out.released = String(d.release_date.date).slice(0, 40);
  if (Array.isArray(d.publishers) && d.publishers[0]) out.publisher = String(d.publishers[0]).slice(0, 80);
  const shots = (Array.isArray(d.screenshots) ? d.screenshots : [])
    .map((x) => ({ thumb: https(x?.path_thumbnail), full: https(x?.path_full) })).filter((x) => x.thumb && x.full).slice(0, 3);
  if (shots.length) out.shots = shots;
  // დემო: Steam თვითონ ამბობს, აქვს თუ არა თამაშს უფასო დემო (ცალკე აპია თავისი ნომრით). ვინახავთ მხოლოდ ნომერს.
  const demo = (Array.isArray(d.demos) ? d.demos : []).map((x) => x?.appid).find((id) => Number.isInteger(id) && id > 0);
  if (demo) out.demo = String(demo);
  return out;
}

// დამატებები (DLC და საუნდტრეკი): თამაშის appdetails მხოლოდ ნომრებს ასახელებს, სახელს და ფასს თითოს საკუთარი გვერდი.
// თამაშის გვერდზე ერთ ბლოკად ჩანს (src/views/Game.astro); ცალკე ბარათი არ იქმნება.
export const ADDONS_MAX = 12;
export function steamAddonIds(json, appId) {
  const list = json?.[appId]?.success ? json[appId].data?.dlc : null;
  return [...new Set((Array.isArray(list) ? list : []).filter((x) => Number.isInteger(x) && x > 0).map(String))].slice(0, ADDONS_MAX);
}
// null, თუ გვერდი დახურულია ან ეს დამატება არ არის.
export function parseSteamAddon(json, id) {
  const d = json?.[id]?.success ? json[id].data : null;
  if (!d?.name || !['dlc', 'music'].includes(d.type)) return null;
  const out = { id: String(id), name: String(d.name).replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#0?39;/g, "'").trim().slice(0, 120),
    kind: d.type === 'music' || /(^|[^a-z])(soundtrack|ost)([^a-z]|$)/i.test(d.name) ? 'music' : 'dlc' };
  if (d.is_free === true) out.free = true;
  else if (d.price_overview?.final_formatted) out.price = String(d.price_overview.final_formatted).slice(0, 20);
  if (d.release_date?.coming_soon) out.comingSoon = true;
  else if (d.release_date?.date) out.released = String(d.release_date.date).slice(0, 40);
  return out;
}

// რა მოდის appdetails-იდან. თუ დღეს ეს მისამართი არ გვპასუხობს, გუშინდელი რჩება: თორემ ფასი, კადრები და დემო
// ერთი დღით გაქრებოდა და მეორე დღეს დაბრუნდებოდა.
export const DETAIL_KEYS = ['free', 'price', 'basePrice', 'platforms', 'comingSoon', 'released', 'publisher', 'shots', 'demo', 'addons'];
export function carryDetails(old) {
  if (!old || old.store !== 'steam') return {};
  return Object.fromEntries(DETAIL_KEYS.filter((k) => old[k] !== undefined).map((k) => [k, old[k]]));
}

// Steam Playtest: მაღაზიის საჯარო API (IStoreBrowseService/GetItems) ერთ მოთხოვნაში ბევრ თამაშზე პასუხობს, გასაღების გარეშე.
// პასუხი: { response: { store_items: [{ appid, success: 1, related_items: { playtests: [{ appid, is_open? }] } }] } }
// playtests ჩანს მხოლოდ მაშინ, როცა თამაშის გვერდზე „Join the Playtest“ ბლოკია. is_open = ყველა მაშინვე ერთვება;
// მის გარეშე = მოთამაშე ითხოვს წვდომას და დეველოპერი ტალღებად უშვებს.
export const PLAYTEST_MODES = ['open', 'request'];
export function playtestsUrl(appIds) {
  const input = { ids: appIds.map((id) => ({ appid: Number(id) })), context: { language: 'english', country_code: 'US' }, data_request: { include_basic_info: true } };
  return `https://api.steampowered.com/IStoreBrowseService/GetItems/v1?input_json=${encodeURIComponent(JSON.stringify(input))}`;
}
// აბრუნებს { '<appid>': 'open' | 'request' | null } მხოლოდ იმ თამაშებზე, რომლებზეც Steam-მა ნამდვილად უპასუხა.
// რაზეც პასუხი არ მოვიდა, სიაში არ არის: იქ გუშინდელი მნიშვნელობა რჩება (fetch-stats.mjs).
export function parseSteamPlaytests(json) {
  const items = json?.response?.store_items;
  if (!Array.isArray(items)) return null;
  const out = {};
  for (const it of items) {
    if (!it || it.success !== 1 || !Number.isInteger(it.appid) || it.appid <= 0) continue;
    const list = (Array.isArray(it.related_items?.playtests) ? it.related_items.playtests : []).filter((p) => Number.isInteger(p?.appid) && p.appid > 0);
    out[String(it.appid)] = list.length ? (list.some((p) => p.is_open === true || p.is_open === 1) ? 'open' : 'request') : null;
  }
  return out;
}
// დღევანდელი პასუხი ცვლის გუშინდელს; თუ დღეს ამ თამაშზე პასუხი არ არის, გუშინდელი რჩება.
export function playtestOf(fresh, appId, old) {
  if (fresh && Object.hasOwn(fresh, String(appId))) return fresh[String(appId)];
  return old?.store === 'steam' && PLAYTEST_MODES.includes(old.playtest) ? old.playtest : null;
}

export const steamAppUrl = (id) => (/^\d{1,10}$/.test(String(id ?? '')) ? `https://store.steampowered.com/app/${id}/` : null);

// App Store-ის lookup: { results: [{ averageUserRating, userRatingCount, formattedPrice, price }] }
export function parseAppStore(json) {
  const r = json?.results?.[0];
  if (!r) return null;
  const total = int(r.userRatingCount);
  const out = {};
  if (total != null) { out.total = total; if (total > 0 && typeof r.averageUserRating === 'number') out.rating = Math.round(r.averageUserRating * 10) / 10; }
  if (typeof r.price === 'number') { out.free = r.price === 0; if (r.price > 0 && r.formattedPrice) out.price = String(r.formattedPrice); }
  return Object.keys(out).length ? out : null;
}

// Google Play-ს გვერდი: სტრუქტურირებული მონაცემი <script type="application/ld+json"> (SoftwareApplication).
export function parseGooglePlay(html) {
  for (const m of String(html || '').matchAll(/<script type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/g)) {
    let d;
    try { d = JSON.parse(m[1]); } catch { continue; }
    if (!d || d['@type'] !== 'SoftwareApplication') continue;
    const out = { total: 0 };
    const a = d.aggregateRating;
    if (a) {
      const total = int(Number(a.ratingCount)), rating = Number(a.ratingValue);
      if (total != null) out.total = total;
      if (out.total > 0 && rating >= 0 && rating <= 5) out.rating = Math.round(rating * 10) / 10;
    }
    const offer = Array.isArray(d.offers) ? d.offers[0] : d.offers;
    if (offer && offer.price != null && !Number.isNaN(Number(offer.price))) {
      out.free = Number(offer.price) === 0;
      if (!out.free) out.price = `${offer.priceCurrency === 'USD' ? '$' : ''}${offer.price}${offer.priceCurrency && offer.priceCurrency !== 'USD' ? ' ' + offer.priceCurrency : ''}`;
    }
    return out;
  }
  return null;
}

// ახალი შედეგი ცვლის ძველს; რაც ვერ წავიკითხეთ, ძველი რჩება; კატალოგიდან წაშლილი თამაში ქრება.
export function mergeStats(old, fresh, slugs) {
  const out = {};
  for (const slug of [...slugs].sort()) {
    const v = fresh[slug] || old[slug];
    if (v) out[slug] = v;
  }
  return out;
}

export function validateStats(stats, slugs) {
  const errors = [];
  if (!stats || typeof stats !== 'object' || Array.isArray(stats)) return ['game-stats.json ობიექტი უნდა იყოს'];
  for (const [slug, s] of Object.entries(stats)) {
    const at = `game-stats.json → ${slug}`;
    if (slugs && !slugs.has(slug)) errors.push(`${at}: ასეთი თამაში კატალოგში არ არის`);
    if (!['steam', 'appstore', 'googleplay'].includes(s.store)) errors.push(`${at}: store უნდა იყოს steam, appstore ან googleplay`);
    for (const x of s.shots || []) if (!https(x.thumb) || !https(x.full)) errors.push(`${at}: სკრინშოტის მისამართი https უნდა იყოს`);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(s.checked || '')) errors.push(`${at}: checked თარიღი აკლია`);
    if (s.total != null && int(s.total) == null) errors.push(`${at}: total არაუარყოფითი მთელი რიცხვი უნდა იყოს`);
    if (s.percent != null && !(s.percent >= 0 && s.percent <= 100)) errors.push(`${at}: percent 0–100`);
    if (s.rating != null && !(s.rating >= 0 && s.rating <= 5)) errors.push(`${at}: rating 0–5`);
    if (s.positive != null && s.total != null && s.positive > s.total) errors.push(`${at}: positive > total`);
    if (s.bought != null && (int(s.bought) == null || s.bought > (s.total ?? 0))) errors.push(`${at}: bought უნდა იყოს მთელი რიცხვი და არ აღემატებოდეს total-ს`);
    if (s.demo != null && (typeof s.demo !== 'string' || !steamAppUrl(s.demo) || s.store !== 'steam')) errors.push(`${at}: demo უნდა იყოს Steam-ის აპის ნომერი (ციფრები) და მხოლოდ Steam-ის თამაშზე`);
    if (s.playtest != null && (!PLAYTEST_MODES.includes(s.playtest) || s.store !== 'steam')) errors.push(`${at}: playtest უნდა იყოს open ან request და მხოლოდ Steam-ის თამაშზე`);
    if (s.addons != null && (s.store !== 'steam' || !Array.isArray(s.addons) || !s.addons.length || s.addons.length > ADDONS_MAX
      || s.addons.some((a) => !steamAppUrl(a?.id) || typeof a.name !== 'string' || !a.name || !['dlc', 'music'].includes(a.kind)))) errors.push(`${at}: addons: Steam-ის დამატებების სია { id, name, kind: dlc | music }`);
    if (s.basePrice != null && !(typeof s.basePrice === 'number' && s.basePrice > 0 && s.basePrice < 1000)) errors.push(`${at}: basePrice დადებითი რიცხვი უნდა იყოს`);
  }
  return errors;
}
