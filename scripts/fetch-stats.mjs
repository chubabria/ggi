// თამაშების სტატისტიკა მაღაზიებიდან: Steam (რევიუების რაოდენობა და დადებითების წილი, მყიდველების რევიუები, ფასი, პლატფორმები, დემო, ღია Playtest)
// App Store და Google Play (შეფასება და შემფასებელთა რაოდენობა). წერს src/data/game-stats.json-ს.
// იყენებს მაღაზიების საჯარო მისამართებს; გასაღები არ სჭირდება. itch.io-ს შეფასება საჯაროდ არ აქვს.
//
// გაშვება:  node scripts/fetch-stats.mjs         (წერს ფაილს)
//           node scripts/fetch-stats.mjs --dry   (მხოლოდ აჩვენებს)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { steamAppId, appStoreId, googlePlayId, parseSteamReviews, parseSteamDetails, parseAppStore, parseGooglePlay, mergeStats, carryDetails, playtestsUrl, parseSteamPlaytests, playtestOf, steamAddonIds, parseSteamAddon } from './lib/stats.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const GAMES = path.join(here, '..', 'src', 'content', 'games');
const FILE = path.join(here, '..', 'src', 'data', 'game-stats.json');
const DRY = process.argv.includes('--dry');
const today = new Date().toISOString().slice(0, 10);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function getJson(url) {
  const res = await fetch(url, { headers: { 'user-agent': 'ggi-stats-reader', accept: 'application/json' }, signal: AbortSignal.timeout(20000) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const text = await res.text();
  try { return JSON.parse(text); } catch { throw new Error('პასუხი JSON არ არის'); }
}
// Steam-ის რევიუების შეჯამებას ორი მისამართი აქვს; ზოგ ქსელში პირველი მთავარ გვერდზე ამისამართებს.
// type: 'all' = ყველა რევიუ; 'steam' = მხოლოდ მათი, ვინც თამაში Steam-ზე იყიდა (გასაღებით გააქტიურებულის გარეშე).
async function steamReviews(id, type = 'all') {
  const q = `json=1&language=all&purchase_type=${type}&num_per_page=0`;
  let last;
  for (const p of ['appreviews', 'ajaxappreviews']) {
    try { const r = parseSteamReviews(await getJson(`https://store.steampowered.com/${p}/${id}?${q}`)); if (r) return r; } catch (e) { last = e; }
  }
  throw last || new Error('რევიუების შეჯამება ვერ წაიკითხა');
}

// დამატებები თითო-თითოდ. რომელიც დღეს ვერ წაიკითხა, გუშინდელი რჩება.
async function steamAddons(ids, before = []) {
  const out = [];
  for (const id of ids) {
    await sleep(400);
    let a = null;
    try { a = parseSteamAddon(await getJson(`https://store.steampowered.com/api/appdetails?appids=${id}&cc=us&l=english`), id); } catch { a = before.find((x) => x.id === id) ?? null; }
    if (a) out.push(a);
  }
  return out;
}

const games = fs.readdirSync(GAMES).filter((f) => f.endsWith('.md')).map((f) => {
  const m = /^storeUrl:\s*"?([^"\n]+)"?\s*$/m.exec(fs.readFileSync(path.join(GAMES, f), 'utf8'));
  return { slug: f.replace(/\.md$/, ''), url: m ? m[1] : '' };
});
const old = fs.existsSync(FILE) ? JSON.parse(fs.readFileSync(FILE, 'utf8')) : {};
const fresh = {};
let failed = 0;

// Steam Playtest: ერთი მოთხოვნა ყველა Steam-თამაშზე (50-50-ად). თუ ვერ წაიკითხა, გუშინდელი რჩება.
let playtests = null;
try {
  const ids = games.map((g) => steamAppId(g.url)).filter(Boolean);
  for (let i = 0; i < ids.length; i += 50) {
    const part = parseSteamPlaytests(await getJson(playtestsUrl(ids.slice(i, i + 50))));
    if (!part) throw new Error('პასუხში store_items არ არის');
    playtests = { ...(playtests || {}), ...part };
  }
  console.log(`Steam Playtest: უპასუხა ${Object.keys(playtests || {}).length} თამაშზე, ღიაა ${Object.values(playtests || {}).filter(Boolean).length}`);
} catch (err) {
  playtests = null;
  console.warn(`Steam Playtest: ვერ წაიკითხა (${err.message}); გუშინდელი რჩება`);
}

for (const g of games) {
  const steam = steamAppId(g.url), apple = appStoreId(g.url), play = googlePlayId(g.url);
  if (!steam && !apple && !play) continue;
  try {
    if (steam) {
      const reviews = await steamReviews(steam);
      let details = null;
      try {
        const json = await getJson(`https://store.steampowered.com/api/appdetails?appids=${steam}&cc=us&l=english`);
        details = parseSteamDetails(json, steam);
        const addons = details ? await steamAddons(steamAddonIds(json, steam), old[g.slug]?.addons) : [];
        if (addons.length) details.addons = addons;
      } catch { /* ფასი, პლატფორმა და დემო არასავალდებულოა: ქვემოთ გუშინდელი რჩება */ }
      // გაყიდვების შეფასებისთვის: რამდენი რევიუა Steam-ზე მყიდველებისგან. არასავალდებულოა.
      let bought = null;
      try { bought = (await steamReviews(steam, 'steam')).total; } catch { /* შეფასება მაშინ ყველა რევიუს დაეყრდნობა */ }
      fresh[g.slug] = { store: 'steam', ...reviews, ...(bought != null && bought <= reviews.total ? { bought } : {}), ...(details || carryDetails(old[g.slug])), checked: today };
      const playtest = playtestOf(playtests, steam, old[g.slug]);
      if (playtest) fresh[g.slug].playtest = playtest;
    } else if (play) {
      // Google Play-ს API არ აქვს: ვკითხულობთ აპის საჯარო გვერდს (robots.txt ნებას რთავს) და მის სტრუქტურირებულ მონაცემს.
      const res = await fetch(`https://play.google.com/store/apps/details?id=${play}&hl=en&gl=US`, { headers: { 'user-agent': 'Mozilla/5.0 (compatible; ggi-stats-reader)', 'accept-language': 'en' }, signal: AbortSignal.timeout(20000) });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const r = parseGooglePlay(await res.text());
      if (!r) throw new Error('გვერდზე მონაცემი ვერ მოიძებნა');
      fresh[g.slug] = { store: 'googleplay', ...r, checked: today };
    } else {
      const m = /apps\.apple\.com\/([a-z]{2})\//.exec(g.url);
      const r = parseAppStore(await getJson(`https://itunes.apple.com/lookup?id=${apple}&country=${m ? m[1] : 'us'}`));
      if (!r) throw new Error('აპი ვერ მოიძებნა');
      fresh[g.slug] = { store: 'appstore', ...r, checked: today };
    }
    console.log(`${g.slug}: ${JSON.stringify(fresh[g.slug])}`);
  } catch (err) {
    failed++;
    console.warn(`${g.slug}: ვერ წაიკითხა (${err.message})`);
  }
  await sleep(400);
}
const merged = mergeStats(old, fresh, games.map((g) => g.slug));
console.log(`\nწაკითხულია ${Object.keys(fresh).length}, ვერ წაიკითხა ${failed}, სულ ფაილში ${Object.keys(merged).length}`);
if (!DRY) fs.writeFileSync(FILE, JSON.stringify(merged, null, 2) + '\n');
