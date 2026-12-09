// ვაკანსიების წყაროების კანდიდატები: agents/jobs/candidates/<studio>.json → შემოწმება → scripts/job-sources.json + სტუდიის careersUrl.
// AI-ს არ იყენებს. ვაკანსიებს მერე ყოველდღე scripts/fetch-jobs.mjs კითხულობს ამ წყაროებიდან.
//
//   node scripts/job-source-candidates.mjs todo                 რომელი სტუდიებია შესამოწმებელი
//   node scripts/job-source-candidates.mjs links <url> [regex]  გვერდის ბმულები (მისამართი და ტექსტი)
//   node scripts/job-source-candidates.mjs check [studio…]      ამოწმებს კანდიდატებს და აჩვენებს, რა ვაკანსიები იკითხება; შეცდომაზე exit 1
//   node scripts/job-source-candidates.mjs for-review [studio…] შემოწმებაგავლილი კანდიდატები, წაკითხული ვაკანსიები და კითხვები გადამმოწმებლისთვის
//   node scripts/job-source-candidates.mjs promote [studio…]    შემოწმება + დადებითი რევიუ (agents/jobs/reviews/) → წყაროები; კანდიდატი გადადის published/-ში
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { get } from './lib/page.mjs';
import { QUESTIONS, fingerprint, reviewProblems } from './lib/review.mjs';
import { isUrl } from './lib/candidates.mjs';
import { checkShape, checkPages, setCareersUrl, pageLinks, ownSite } from './lib/job-sources.mjs';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const STUDIOS = path.join(root, 'src/content/studios');
const SOURCES = path.join(root, 'scripts/job-sources.json');
const BOX = path.join(root, 'agents/jobs');
const CAND = path.join(BOX, 'candidates');
const DONE = path.join(BOX, 'published');
const REVIEWS = path.join(BOX, 'reviews');
const readReview = (slug) => { try { return JSON.parse(fs.readFileSync(path.join(REVIEWS, `${slug}.json`), 'utf8')); } catch { return null; } };
const CHECKED = path.join(BOX, 'checked.json');
const config = JSON.parse(fs.readFileSync(path.join(root, 'agents/config.json'), 'utf8'));
const RECHECK_DAYS = config.jobs.recheckDays;
const [cmd, ...only] = process.argv.slice(2);

const field = (fm, k) => { const v = fm.match(new RegExp(`^${k}:\\s*(.+?)\\s*$`, 'm'))?.[1]; try { return v && JSON.parse(v); } catch { return v; } };
const studios = new Map(fs.readdirSync(STUDIOS).filter((f) => f.endsWith('.md')).map((f) => {
  const fm = fs.readFileSync(path.join(STUDIOS, f), 'utf8').split(/^---$/m)[1] ?? '';
  const slug = f.replace(/\.md$/, '');
  return [slug, { slug, name: field(fm, 'name'), origin: field(fm, 'origin'), website: field(fm, 'website'), careersUrl: field(fm, 'careersUrl') }];
}));
const sources = JSON.parse(fs.readFileSync(SOURCES, 'utf8'));
const configured = [...new Set(sources.map((s) => s.studio))];
const checked = fs.existsSync(CHECKED) ? JSON.parse(fs.readFileSync(CHECKED, 'utf8')) : [];
const slugs = () => (fs.existsSync(CAND) ? fs.readdirSync(CAND).filter((f) => f.endsWith('.json')).map((f) => f.replace(/\.json$/, '')) : [])
  .filter((s) => !only.length || only.includes(s));

async function check(slug) {
  let c;
  try { c = JSON.parse(fs.readFileSync(path.join(CAND, `${slug}.json`), 'utf8')); } catch (err) { return { slug, problems: [`JSON ვერ წაიკითხა: ${err.message}`], jobs: [] }; }
  const studio = studios.get(slug);
  const problems = checkShape(c, studio, configured);
  if (problems.length) return { slug, c, problems, jobs: [], dropped: [] };
  const urls = [...new Set([c.careersUrl, c.foundVia, ...c.sources.map((s) => s.url)].filter(isUrl))];
  const pages = new Map(await Promise.all(urls.map(async (u) => [u, await get(u)])));
  return { slug, c, studio, ...checkPages(c, studio, pages) };
}

if (cmd === 'todo') {
  const fresh = new Set(checked.filter((x) => (Date.now() - Date.parse(x.date)) / 864e5 < RECHECK_DAYS).map((x) => x.studio));
  const all = [...studios.values()];
  console.log(JSON.stringify({
    config: config.jobs,
    // საიტი აქვთ, წყარო არა, და ბოლო ხანს (config.jobs.recheckDays) არ შეგვიმოწმებია.
    todo: all.filter((s) => ownSite(s.website) && !configured.includes(s.slug) && !fresh.has(s.slug)).map((s) => ({ studio: s.slug, name: s.name, origin: s.origin, website: s.website, careersUrl: s.careersUrl })),
    // საკუთარი საიტი არ უწერიათ (ან მხოლოდ პლატფორმის პროფილია): კუთვნილებას ვერ შევამოწმებთ, ამიტომ გამოტოვებულია.
    noWebsite: all.filter((s) => !ownSite(s.website)).map((s) => s.slug),
    hasSource: configured,
    checkedRecently: checked.filter((x) => fresh.has(x.studio)),
  }, null, 1));
} else if (cmd === 'links') {
  const [url, re] = only;
  if (!isUrl(url)) { console.log('გამოყენება: links <url> [regex]'); process.exit(1); }
  const page = await get(url);
  if (page.error) { console.log(`ვერ წაიკითხა: ${page.error}`); process.exitCode = 1; }
  const rx = re ? new RegExp(re, 'i') : null;
  const seen = new Set();
  const links = page.error ? [] : pageLinks(page.html, url);
  for (const l of links) {
    if ((rx && !rx.test(l.url) && !rx.test(l.text)) || seen.has(l.url + l.text)) continue;
    seen.add(l.url + l.text);
    console.log(`${l.url}\n    ${l.text || '(ტექსტის გარეშე)'}`);
  }
  if (!page.error && !links.length) console.log('გვერდზე ბმული არ არის (შეიძლება JavaScript-ით იხატება).');
  else if (!page.error && !seen.size) console.log(`გვერდზე ${links.length} ბმულია, ფილტრს არცერთი არ ემთხვევა.`);
} else if (cmd === 'check' || cmd === 'promote' || cmd === 'for-review') {
  const list = slugs();
  if (!list.length) { console.log('კანდიდატი არ არის.'); process.exit(0); }
  let bad = 0, waiting = 0;
  const today = new Date().toISOString().slice(0, 10);
  for (const slug of list) {
    const r = await check(slug);
    if (r.problems.length) { bad++; console.log(`✗ ${slug}\n${r.problems.map((x) => `    - ${x}`).join('\n')}`); continue; }
    if (cmd === 'for-review') { console.log(JSON.stringify({ slug, sha: fingerprint(r.c), questions: QUESTIONS.jobs, studio: r.studio, candidate: r.c, jobsRead: r.jobs.map((j) => ({ title: j.title, location: j.location, url: j.url })), filteredOutLocations: r.dropped }, null, 1)); continue; }
    console.log(`✓ ${slug}: ${r.c.sources.length ? `${r.jobs.length} ვაკანსია იკითხება` : 'მხოლოდ კარიერის ბმული, წყაროს გარეშე'}`);
    for (const j of r.jobs) console.log(`    · ${j.title}${j.location ? ` (${j.location})` : ''}\n      ${j.url}`);
    if (r.dropped.length) console.log(`    გაფილტრული ადგილები (match-ს არ ემთხვევა): ${r.dropped.join(' · ')}`);
    if (cmd === 'check') continue;
    const review = readReview(slug);
    const rp = reviewProblems('jobs', r.c, review);
    if (rp.length) { waiting++; console.log('⏸ ' + slug); console.log(`${rp.map((x) => `    - ${x}`).join('\n')}`); continue; }
    const file = path.join(STUDIOS, `${slug}.md`);
    fs.writeFileSync(file, setCareersUrl(fs.readFileSync(file, 'utf8'), r.c.careersUrl));
    sources.push(...r.c.sources.map(({ type, url, linkPattern, match }) => ({ studio: slug, type, url, ...(linkPattern ? { linkPattern } : {}), ...(match ? { match } : {}) })));
    fs.writeFileSync(SOURCES, JSON.stringify(sources, null, 2) + '\n');
    fs.mkdirSync(DONE, { recursive: true });
    fs.writeFileSync(path.join(DONE, `${slug}.json`), JSON.stringify({ ...r.c, checked: today, seenJobs: r.jobs.map((j) => ({ title: j.title, url: j.url })), review }, null, 2) + '\n');
    fs.rmSync(path.join(CAND, `${slug}.json`));
    fs.rmSync(path.join(REVIEWS, `${slug}.json`));
    // მხოლოდ ბმული დაემატა: 60 დღეში თავიდან ვნახავთ, იქნებ წყაროც გამოჩნდეს.
    if (!r.c.sources.length) { checked.push({ studio: slug, date: today, result: 'კარიერის გვერდი აქვს, ავტომატურად წასაკითხი წყარო ვერ მოიძებნა' }); fs.writeFileSync(CHECKED, JSON.stringify(checked, null, 2) + '\n'); }
  }
  if (cmd !== 'for-review') console.log(`\n${list.length - bad - waiting} გავიდა, ${bad} ჩავარდა${waiting ? `, ${waiting} რევიუს ელოდება ან რევიუმ არ გაატარა` : ''}.`);
  process.exit(bad && cmd === 'check' ? 1 : 0);
} else {
  console.log('გამოყენება: node scripts/job-source-candidates.mjs todo | links <url> [regex] | check [studio…] | for-review [studio…] | promote [studio…]');
  process.exit(1);
}
