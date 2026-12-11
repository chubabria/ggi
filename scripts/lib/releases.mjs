// თამაშების გამოსვლის კალენდარი (/calendar/): სუფთა ფუნქციები.
// აქ AI არ მონაწილეობს: სახელი, თარიღი, ჟანრი, ფასი და სურათი პირდაპირ Steam-ის მონაცემებია.
// რომელი თამაშები: ყველაზე მოლოდინიანი (Steam-ის სურვილების სიის ლიდერები) და ახლახან გამოსული გაყიდვების ლიდერები.

export const UPCOMING_URL = (start) => `https://store.steampowered.com/search/results/?filter=popularwishlist&json=1&cc=us&l=english&count=50&start=${start}`;
export const RECENT_URL = (start) => `https://store.steampowered.com/search/results/?filter=topsellers&json=1&cc=us&l=english&count=50&start=${start}`;
export const DETAILS_URL = (id) => `https://store.steampowered.com/api/appdetails?appids=${id}&cc=us&l=english`;

export const AHEAD_DAYS = 240; // რამდენით წინ იყურება კალენდარი
export const BACK_DAYS = 30; // რამდენი ხნის გამოსულს აჩვენებს
export const MAX_ITEMS = 120;

const MONTHS = { jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5, jul: 6, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11 };
const month = (s) => MONTHS[String(s).slice(0, 3).toLowerCase()];
const iso = (y, m, d) => `${y}-${String(m + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
const clean = (v, max) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, max);

// Steam-ის თარიღი ინგლისურად: „Dec 12, 2026“, „12 Dec, 2026“ (ზუსტი დღე), „March 2027“ (მხოლოდ თვე).
// „Q1 2027“, „2027“, „Coming soon“, „To be announced“ კალენდარში არ ჯდება: null.
export function parseSteamDate(text) {
  const s = clean(text, 40);
  let m = /^([A-Za-z]{3,9})\.? (\d{1,2}), (\d{4})$/.exec(s);
  if (m && month(m[1]) !== undefined) return valid(Number(m[3]), month(m[1]), Number(m[2]));
  m = /^(\d{1,2}) ([A-Za-z]{3,9})\.?,? (\d{4})$/.exec(s);
  if (m && month(m[2]) !== undefined) return valid(Number(m[3]), month(m[2]), Number(m[1]));
  m = /^([A-Za-z]{3,9}) (\d{4})$/.exec(s);
  if (m && month(m[1]) !== undefined && Number(m[2]) >= 2000 && Number(m[2]) <= 2100) return { date: iso(Number(m[2]), month(m[1]), 1), precision: 'month' };
  return null;
}
function valid(y, m, d) {
  const t = new Date(Date.UTC(y, m, d));
  if (y < 2000 || y > 2100 || t.getUTCMonth() !== m || t.getUTCDate() !== d) return null;
  return { date: iso(y, m, d), precision: 'day' };
}

export const appIds = (json) => [...new Set((json?.items ?? []).map((x) => /\/apps\/(\d+)\//.exec(x?.logo ?? '')?.[1]).filter(Boolean))];

// სურათი მხოლოდ Steam-ის სერვერიდან: სხვა მისამართი კალენდარში არ ხვდება.
const STEAM_CDN = /^https:\/\/[a-z0-9.-]+\.(?:steamstatic\.com|akamaihd\.net)\//;
// ზრდასრულთა შიგთავსი (Steam-ის ნიშნები 1, 3, 4, ან 18+): კალენდარი ადამიანის ნახვის გარეშე ქვეყნდება, ამიტომ არ შედის.
const adult = (d) => (d.content_descriptors?.ids ?? []).some((i) => [1, 3, 4].includes(Number(i))) || Number(d.required_age) >= 18;
const https = (u) => { const s = String(u ?? ''); return /^https:\/\/[^\s"'<>\\]+$/.test(s) && s.length < 600 ? s : null; };

// appdetails → კალენდრის ჩანაწერი. null = არ გვერგება (არ არის თამაში, თარიღი არ აქვს, სურათი არ აქვს, დემო).
export function releaseEntry(json, appId) {
  const d = json?.[appId]?.success ? json[appId].data : null;
  if (!d || d.type !== 'game' || !d.name || /(^|[^a-z])(prologue|demo|playtest|soundtrack)([^a-z]|$)/i.test(d.name)) return null;
  const when = parseSteamDate(d.release_date?.date);
  const image = https(d.header_image);
  if (!when || !image || !STEAM_CDN.test(image) || adult(d)) return null;
  const p = d.platforms ?? {};
  const price = d.is_free === true ? 'უფასო' : clean(d.price_overview?.final_formatted, 16) || null;
  return {
    id: String(appId),
    name: clean(d.name, 120),
    date: when.date,
    precision: when.precision,
    released: d.release_date?.coming_soon !== true,
    genres: (d.genres ?? []).map((g) => clean(g?.description, 30)).filter(Boolean).slice(0, 3),
    platforms: [p.windows && 'Windows', p.mac && 'macOS', p.linux && 'Linux'].filter(Boolean),
    developer: clean(d.developers?.[0], 80) || null,
    price,
    image,
    url: `https://store.steampowered.com/app/${appId}/`,
  };
}

const day = (d) => new Date(d).toISOString().slice(0, 10);
// ფანჯარა: გამოსული ბოლო BACK_DAYS დღეში, ან მომავალი AHEAD_DAYS დღეში. თვის სიზუსტის ჩანაწერი თვის ბოლომდე მოქმედებს.
export function inWindow(entry, now = new Date()) {
  const from = day(now.getTime() - BACK_DAYS * 864e5);
  const to = day(now.getTime() + AHEAD_DAYS * 864e5);
  if (entry.precision === 'month') return entry.date.slice(0, 7) >= day(now).slice(0, 7) && entry.date <= to;
  return entry.date >= from && entry.date <= to;
}

// ახალი სკანი ძველს ემატება: რასაც ამჯერად ვერ მივწვდით (Steam-ის ლიმიტი), ფანჯარაში დარჩენამდე ინახება.
export function merge(previous, fresh, now = new Date()) {
  const byId = new Map();
  for (const e of [...(Array.isArray(previous) ? previous : []), ...fresh]) if (e && e.id) byId.set(e.id, e);
  const today = day(now);
  return [...byId.values()]
    .filter((e) => inWindow(e, now))
    // თარიღი გავიდა, მაგრამ ჩანაწერი ისევ „მალე“-ა: თამაში გადაიდო ან თარიღი შეიცვალა, ძველ ჩანაწერს აღარ ვენდობით.
    .filter((e) => e.released || e.precision === 'month' || e.date >= today)
    .sort((a, b) => a.date.localeCompare(b.date) || a.name.localeCompare(b.name))
    .slice(0, MAX_ITEMS);
}

// შემოწმება ჩაწერამდე და ტესტში: [] თუ ყველაფერი რიგზეა.
export function validateReleases(list) {
  const p = [];
  if (!Array.isArray(list)) return ['სია არ არის'];
  if (list.length > MAX_ITEMS) p.push(`ძალიან ბევრია: ${list.length}`);
  const seen = new Set();
  list.forEach((e, i) => {
    const at = `#${i} ${e?.name ?? ''}`;
    if (!e || typeof e !== 'object') return p.push(`${at}: ობიექტი არ არის`);
    if (!/^\d{1,12}$/.test(e.id ?? '')) p.push(`${at}: id`);
    if (seen.has(e.id)) p.push(`${at}: მეორდება`);
    seen.add(e.id);
    if (!e.name || e.name.length > 120 || /[<>]/.test(e.name)) p.push(`${at}: სახელი`);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(e.date ?? '') || Number.isNaN(Date.parse(e.date))) p.push(`${at}: თარიღი`);
    if (!['day', 'month'].includes(e.precision)) p.push(`${at}: სიზუსტე`);
    if (typeof e.released !== 'boolean') p.push(`${at}: released`);
    if (!https(e.image) || !STEAM_CDN.test(e.image)) p.push(`${at}: სურათი`);
    if (e.url !== `https://store.steampowered.com/app/${e.id}/`) p.push(`${at}: ბმული`);
    if (!Array.isArray(e.genres) || !Array.isArray(e.platforms)) p.push(`${at}: ჟანრი/პლატფორმა`);
  });
  return p;
}
