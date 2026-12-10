// თამაშების გამოსვლის კალენდარი: Steam-იდან კითხულობს ყველაზე მოლოდინიან და ახლახან გამოსულ თამაშებს
// და წერს src/data/releases.json-ს. ეშვება კვირაში ერთხელ (.github/workflows/calendar.yml) ან ხელით:
//   node scripts/fetch-releases.mjs          წერს ფაილს
//   node scripts/fetch-releases.mjs --dry    მხოლოდ ბეჭდავს
// AI აქ არ არის: ყველა ველი Steam-ის მონაცემია (scripts/lib/releases.mjs).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { UPCOMING_URL, RECENT_URL, DETAILS_URL, appIds, releaseEntry, merge, validateReleases, inWindow } from './lib/releases.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(root, 'src', 'data', 'releases.json');
const dry = process.argv.includes('--dry');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const UPCOMING_PAGES = 3; // 150 ყველაზე მოლოდინიანი
const RECENT_PAGES = 2; // 100 გაყიდვების ლიდერი

async function getJson(url) {
  const res = await fetch(url, { headers: { 'user-agent': 'Mozilla/5.0 (compatible; ggi-calendar)', accept: 'application/json' }, signal: AbortSignal.timeout(20000) });
  if (res.status === 429) throw Object.assign(new Error('Steam-ის ლიმიტი (429)'), { limit: true });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

const ids = [];
for (const [make, pages] of [[UPCOMING_URL, UPCOMING_PAGES], [RECENT_URL, RECENT_PAGES]]) {
  for (let i = 0; i < pages; i++) {
    try { ids.push(...appIds(await getJson(make(i * 50)))); } catch (err) { console.log(`სია ვერ წაიკითხა: ${err.message}`); }
    await sleep(800);
  }
}
const unique = [...new Set(ids)];
console.log(`შესამოწმებელია ${unique.length} თამაში.`);

const fresh = [];
let skipped = 0;
for (const id of unique) {
  try {
    const e = releaseEntry(await getJson(DETAILS_URL(id)), id);
    if (e && inWindow(e)) fresh.push(e); else skipped++;
  } catch (err) {
    if (err.limit) { console.log(`${err.message}: ვჩერდები, დანარჩენი ძველი ფაილიდან რჩება.`); break; }
    console.log(`  ${id}: ${err.message}`);
  }
  await sleep(1600); // appdetails: დაახლოებით 200 მოთხოვნა 5 წუთში
}

let previous = [];
try { previous = JSON.parse(fs.readFileSync(OUT, 'utf8')); } catch { /* პირველი გაშვება */ }
const list = merge(previous, fresh);
const problems = validateReleases(list);
console.log(`კალენდარში: ${list.length} (ახალი სკანიდან ${fresh.length}, არ ერგება ${skipped}; გამოსული ${list.filter((e) => e.released).length}, მომავალი ${list.filter((e) => !e.released).length}).`);
if (problems.length) { console.log(`შეცდომა, ფაილი არ იწერება:\n  ${problems.join('\n  ')}`); process.exit(1); }
// ცარიელი სკანი (Steam არ პასუხობს) ძველ ფაილს არ შლის.
if (!fresh.length) { console.log('ახალი მონაცემი ვერ მოვიდა: ფაილი უცვლელია.'); process.exit(0); }
if (dry) { for (const e of list) console.log(`  ${e.date}${e.precision === 'month' ? ' (თვე)' : ''} ${e.released ? '✓' : '·'} ${e.name}`); process.exit(0); }
fs.writeFileSync(OUT, JSON.stringify(list, null, 1) + '\n');
console.log('ჩაიწერა src/data/releases.json');
