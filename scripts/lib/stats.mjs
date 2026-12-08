// მაღაზიის საჯარო მონაცემები თამაშზე: რევიუების რაოდენობა, შეფასება, ფასი. სუფთა ფუნქციები, ტესტებით.
export function steamAppId(url) {
  const m = /^https?:\/\/store\.steampowered\.com\/app\/(\d+)/.exec(url || '');
  return m ? m[1] : null;
}

export function appStoreId(url) {
  const m = /^https?:\/\/apps\.apple\.com\/.*\bid(\d+)/.exec(url || '');
  return m ? m[1] : null;
}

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
  const p = d.platforms || {};
  const platforms = [p.windows && 'Windows', p.mac && 'macOS', p.linux && 'Linux'].filter(Boolean);
  if (platforms.length) out.platforms = platforms;
  if (typeof d.release_date?.coming_soon === 'boolean') out.comingSoon = d.release_date.coming_soon;
  return out;
}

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
    if (!['steam', 'appstore'].includes(s.store)) errors.push(`${at}: store უნდა იყოს steam ან appstore`);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(s.checked || '')) errors.push(`${at}: checked თარიღი აკლია`);
    if (s.total != null && int(s.total) == null) errors.push(`${at}: total არაუარყოფითი მთელი რიცხვი უნდა იყოს`);
    if (s.percent != null && !(s.percent >= 0 && s.percent <= 100)) errors.push(`${at}: percent 0–100`);
    if (s.rating != null && !(s.rating >= 0 && s.rating <= 5)) errors.push(`${at}: rating 0–5`);
    if (s.positive != null && s.total != null && s.positive > s.total) errors.push(`${at}: positive > total`);
  }
  return errors;
}
