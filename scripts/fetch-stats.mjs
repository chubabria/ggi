// თამაშების სტატისტიკა მაღაზიებიდან: Steam (რევიუების რაოდენობა და დადებითების წილი, ფასი, პლატფორმები)
// და App Store (შეფასება და შემფასებელთა რაოდენობა). წერს src/data/game-stats.json-ს.
// იყენებს მაღაზიების საჯარო მისამართებს; გასაღები არ სჭირდება. Google Play-სა და itch.io-ს ასეთი მისამართი არ აქვთ.
//
// გაშვება:  node scripts/fetch-stats.mjs         (წერს ფაილს)
//           node scripts/fetch-stats.mjs --dry   (მხოლოდ აჩვენებს)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { steamAppId, appStoreId, parseSteamReviews, parseSteamDetails, parseAppStore, mergeStats } from './lib/stats.mjs';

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
async function steamReviews(id) {
  const q = 'json=1&language=all&purchase_type=all&num_per_page=0';
  let last;
  for (const p of ['appreviews', 'ajaxappreviews']) {
    try { const r = parseSteamReviews(await getJson(`https://store.steampowered.com/${p}/${id}?${q}`)); if (r) return r; } catch (e) { last = e; }
  }
  throw last || new Error('რევიუების შეჯამება ვერ წაიკითხა');
}

const games = fs.readdirSync(GAMES).filter((f) => f.endsWith('.md')).map((f) => {
  const m = /^storeUrl:\s*"?([^"\n]+)"?\s*$/m.exec(fs.readFileSync(path.join(GAMES, f), 'utf8'));
  return { slug: f.replace(/\.md$/, ''), url: m ? m[1] : '' };
});
const fresh = {};
let failed = 0;
for (const g of games) {
  const steam = steamAppId(g.url), apple = appStoreId(g.url);
  if (!steam && !apple) continue;
  try {
    if (steam) {
      const reviews = await steamReviews(steam);
      let details = null;
      try { details = parseSteamDetails(await getJson(`https://store.steampowered.com/api/appdetails?appids=${steam}&cc=us&l=english&filters=basic,price_overview,platforms,release_date`), steam); } catch { /* ფასი და პლატფორმა არასავალდებულოა */ }
      fresh[g.slug] = { store: 'steam', ...reviews, ...(details || {}), checked: today };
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
const old = fs.existsSync(FILE) ? JSON.parse(fs.readFileSync(FILE, 'utf8')) : {};
const merged = mergeStats(old, fresh, games.map((g) => g.slug));
console.log(`\nწაკითხულია ${Object.keys(fresh).length}, ვერ წაიკითხა ${failed}, სულ ფაილში ${Object.keys(merged).length}`);
if (!DRY) fs.writeFileSync(FILE, JSON.stringify(merged, null, 2) + '\n');
