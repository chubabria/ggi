// ვაკანსიები: კითხულობს სტუდიების საკუთარ კარიერის გვერდებს (scripts/job-sources.json) და ანახლებს src/data/jobs.json-ს.
// AI-ს არ იყენებს და გასაღები არ სჭირდება.
//
// გაშვება:  node scripts/fetch-jobs.mjs         (წერს jobs.json-ს)
//           node scripts/fetch-jobs.mjs --dry   (მხოლოდ აჩვენებს, რა იპოვა)
//
// წყაროს ფორმატი:
//   { "studio": "<ფაილის სახელი src/content/studios/-დან>", "type": "jsonld" | "greenhouse" | "lever" | "links",
//     "url": "https://...", "linkPattern": "/careers/.+" (მხოლოდ links-ზე), "match": "Tbilisi|Georgia|თბილისი" (არასავალდებულო) }
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseSource, keepLocal, normalize, mergeJobs } from './lib/jobs.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const JOBS_FILE = path.join(here, '..', 'src', 'data', 'jobs.json');
const sources = JSON.parse(fs.readFileSync(path.join(here, 'job-sources.json'), 'utf8'));
const DRY = process.argv.includes('--dry');

const found = [];
const fetched = new Set();
const failed = new Set();

for (const src of sources) {
  try {
    const res = await fetch(src.url, { headers: { 'user-agent': 'ggi-jobs-reader', accept: 'text/html,application/json' }, signal: AbortSignal.timeout(20000) });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const jobs = normalize(src.studio, keepLocal(parseSource(src, await res.text()), src.match));
    console.log(`${src.studio}: ${jobs.length} ვაკანსია`);
    found.push(...jobs);
    fetched.add(src.studio);
  } catch (err) {
    console.warn(`${src.studio}: ვერ წაიკითხა (${err.message})`);
    failed.add(src.studio);
  }
}
// სტუდია, რომლის ერთი წყარო მაინც ჩავარდა, „ვერ წაკითხულად“ ითვლება: ძველ სიას არ ვშლით ნახევრად ნანახი შედეგით.
for (const s of failed) fetched.delete(s);

if (DRY) {
  for (const j of found) console.log(`- [${j.studio}] ${j.title}${j.location ? ` (${j.location})` : ''}\n  ${j.url}`);
  process.exit(0);
}

const old = JSON.parse(fs.readFileSync(JOBS_FILE, 'utf8'));
const next = mergeJobs(old, found, {
  today: new Date().toISOString().slice(0, 10),
  fetched: [...fetched], failed: [...failed], configured: sources.map((s) => s.studio),
});
fs.writeFileSync(JOBS_FILE, JSON.stringify(next, null, 2) + '\n');
console.log(`\nსულ ${next.length} ვაკანსია (იყო ${old.length}).`);
