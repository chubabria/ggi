// სტუდიების კანდიდატები: agents/studios/candidates/<slug>.json → შემოწმება → src/content/studios/<slug>.md.
// AI-ს არ იყენებს. თვითონ ხსნის ყველა წყაროს და ამოწმებს, რომ ციტატა მართლა იქ წერია.
//
//   node scripts/studio-candidates.mjs known            რა ვიცით უკვე (საიტზეა, რიგშია, უარყოფილია) და რა სიტყვებს იცნობს საიტი (terms)
//   node scripts/studio-candidates.mjs text <url> [regex]   გვერდის ტექსტი ისე, როგორც შემმოწმებელი ხედავს (ციტატა აქედან გადმოიწერება)
//   node scripts/studio-candidates.mjs check [slug…]    ამოწმებს კანდიდატებს; შეცდომაზე exit 1
//   node scripts/studio-candidates.mjs for-review [slug…]  შემოწმებაგავლილი კანდიდატები და კითხვები გადამმოწმებლისთვის
//   node scripts/studio-candidates.mjs promote [slug…]  შემოწმება + დადებითი რევიუ (agents/studios/reviews/) → საიტის ფაილი; კანდიდატი გადადის published/-ში
//   node scripts/studio-candidates.mjs audit            უკვე გამოქვეყნებულების მტკიცებულებებს თავიდან ამოწმებს (წყარო ხომ არ გაქრა)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { get } from './lib/page.mjs';
import { QUESTIONS, fingerprint, reviewProblems } from './lib/review.mjs';
import { checkShape, checkEvidence, candidateUrls, toStudioFile, isUrl, pageText, siteTerms } from './lib/candidates.mjs';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const STUDIOS = path.join(root, 'src/content/studios');
const BOX = path.join(root, 'agents/studios');
const CAND = path.join(BOX, 'candidates');
const DONE = path.join(BOX, 'published');
const REVIEWS = path.join(BOX, 'reviews');
const readReview = (slug) => { try { return JSON.parse(fs.readFileSync(path.join(REVIEWS, `${slug}.json`), 'utf8')); } catch { return null; } };
const REJECTED = path.join(BOX, 'rejected.json');
const PENDING = path.join(BOX, 'pending.json');
const [cmd, ...only] = process.argv.slice(2);
// პარამეტრები, რომლებსაც ადამიანი ცვლის (მომავალში საიტის ადმინ-გვერდიდან). მტკიცებულების წესები აქ არ არის და ვერც გამოირთვება.
const config = JSON.parse(fs.readFileSync(path.join(root, 'agents/config.json'), 'utf8'));

const existing = fs.readdirSync(STUDIOS).filter((f) => f.endsWith('.md')).map((f) => {
  const fm = fs.readFileSync(path.join(STUDIOS, f), 'utf8').split(/^---$/m)[1] ?? '';
  let name = f;
  try { name = JSON.parse(fm.match(/^name:\s*(".*")\s*$/m)?.[1] ?? 'null') ?? f; } catch { /* სახელი ბრჭყალების გარეშეა */ name = fm.match(/^name:\s*(.+)$/m)?.[1]?.trim() ?? f; }
  return { slug: f.replace(/\.md$/, ''), name, urls: [...fm.matchAll(/https?:\/\/[^\s"']+/g)].map((m) => m[0]) };
});
const rejected = fs.existsSync(REJECTED) ? JSON.parse(fs.readFileSync(REJECTED, 'utf8')) : [];
const pending = fs.existsSync(PENDING) ? JSON.parse(fs.readFileSync(PENDING, 'utf8')) : [];
const slugs = () => (fs.existsSync(CAND) ? fs.readdirSync(CAND).filter((f) => f.endsWith('.json')).map((f) => f.replace(/\.json$/, '')) : [])
  .filter((s) => !only.length || only.includes(s));

async function check(slug) {
  let c;
  try { c = JSON.parse(fs.readFileSync(path.join(CAND, `${slug}.json`), 'utf8')); } catch (err) { return { slug, problems: [`JSON ვერ წაიკითხა: ${err.message}`] }; }
  const problems = checkShape(slug, c, { existing, rejected, include: config.studios.include });
  // ფორმა თუ გაფუჭებულია, ქსელში აღარ გავდივართ.
  if (!problems.length) {
    const urls = [...new Set([...c.evidence.map((e) => e.url), ...candidateUrls(c)].filter(isUrl))];
    const pages = new Map(await Promise.all(urls.map(async (u) => [u, await get(u)])));
    problems.push(...checkEvidence(c, pages));
  }
  return { slug, c, problems };
}

if (cmd === 'known') {
  console.log(JSON.stringify({
    config: config.studios,
    // თემა, ქალაქი და ქვეყანა ზუსტად ამ სიებიდან იწერება (src/lib/studio-terms.js).
    terms: siteTerms(),
    onSite: existing.map((s) => s.name),
    candidates: slugs(),
    // ნამდვილს ჰგავს, მაგრამ მტკიცებულება აკლია: ღირს თავიდან ცდა, ოღონდ უკვე ნაცადი ბმულების გარეშე.
    pending,
    rejected: rejected.map((r) => `${r.name}: ${r.reason}`),
  }, null, 1));
} else if (cmd === 'text') {
  const [url, re] = only;
  if (!isUrl(url)) { console.log('გამოყენება: text <url> [regex]'); process.exit(1); }
  const page = await get(url);
  if (page.error) console.log(`ვერ წაიკითხა: ${page.error}`);
  process.exitCode = page.error ? 1 : 0;
  const text = pageText(page.html ?? '');
  if (page.error) { /* არაფერია საჩვენებელი */ } else if (!re) console.log(text.slice(0, 20000));
  else {
    const hits = [...text.matchAll(new RegExp(re, 'gi'))].slice(0, 15);
    if (!hits.length) console.log('დამთხვევა არ არის.');
    for (const m of hits) console.log(`…${text.slice(Math.max(0, m.index - 250), m.index + m[0].length + 250)}…\n`);
  }
} else if (cmd === 'check' || cmd === 'promote' || cmd === 'for-review') {
  const list = slugs();
  if (!list.length) { console.log('კანდიდატი არ არის.'); process.exit(0); }
  let bad = 0, waiting = 0;
  const today = new Date().toISOString().slice(0, 10);
  for (const slug of list) {
    const r = await check(slug);
    if (r.problems.length) { bad++; console.log(`✗ ${slug}\n${r.problems.map((x) => `    - ${x}`).join('\n')}`); continue; }
    if (cmd === 'check') { console.log(`✓ ${slug}`); continue; }
    if (cmd === 'for-review') { console.log(JSON.stringify({ slug, sha: fingerprint(r.c), activeWithinYears: config.studios.activeWithinYears, questions: QUESTIONS.studios, candidate: r.c }, null, 1)); continue; }
    const review = readReview(slug);
    const rp = reviewProblems('studios', r.c, review);
    if (rp.length) { waiting++; console.log('⏸ ' + slug); console.log(`${rp.map((x) => `    - ${x}`).join('\n')}`); continue; }
    fs.writeFileSync(path.join(STUDIOS, `${slug}.md`), toStudioFile(r.c, today));
    fs.mkdirSync(DONE, { recursive: true });
    fs.writeFileSync(path.join(DONE, `${slug}.json`), JSON.stringify({ ...r.c, checked: today, review }, null, 2) + '\n');
    fs.rmSync(path.join(CAND, `${slug}.json`));
    fs.rmSync(path.join(REVIEWS, `${slug}.json`));
    console.log(`✓ ${slug} → src/content/studios/${slug}.md`);
  }
  if (cmd !== 'for-review') console.log(`\n${list.length - bad - waiting} გავიდა, ${bad} ჩავარდა${waiting ? `, ${waiting} რევიუს ელოდება ან რევიუმ არ გაატარა` : ''}.`);
  process.exit(bad && cmd === 'check' ? 1 : 0);
} else if (cmd === 'reject') {
  // გადამმოწმებლის უარი ერთ ნაბიჯად: კანდიდატი და რევიუ იშლება, მიზეზი იწერება pending-ში ან rejected-ში.
  const [slug, where, ...words] = only;
  const reason = words.join(' ').trim();
  const file = path.join(CAND, `${slug}.json`);
  if (!fs.existsSync(file) || !['--pending', '--rejected'].includes(where) || !reason) { console.log('გამოყენება: reject <slug> --pending|--rejected <მიზეზი>'); process.exit(1); }
  const c = JSON.parse(fs.readFileSync(file, 'utf8'));
  const date = new Date().toISOString().slice(0, 10);
  if (where === '--pending') {
    const rest = pending.filter((x) => x.name !== c.name);
    const old = pending.find((x) => x.name === c.name);
    rest.push({ name: c.name, missing: reason, tried: [...new Set([...(old?.tried ?? []), ...(c.evidence ?? []).map((e) => e.url)])], date });
    fs.writeFileSync(PENDING, JSON.stringify(rest, null, 2) + String.fromCharCode(10));
  } else {
    rejected.push({ name: c.name, reason, date });
    fs.writeFileSync(REJECTED, JSON.stringify(rejected, null, 2) + String.fromCharCode(10));
  }
  fs.rmSync(file);
  fs.rmSync(path.join(REVIEWS, `${slug}.json`), { force: true });
  console.log(`${c.name}: ${where === '--pending' ? 'რიგში (pending)' : 'უარყოფილია'} — ${reason}`);
} else if (cmd === 'audit') {
  const files = fs.existsSync(DONE) ? fs.readdirSync(DONE).filter((f) => f.endsWith('.json')) : [];
  let bad = 0;
  for (const f of files) {
    const c = JSON.parse(fs.readFileSync(path.join(DONE, f), 'utf8'));
    const urls = [...new Set([...c.evidence.map((e) => e.url), ...candidateUrls(c)].filter(isUrl))];
    const pages = new Map(await Promise.all(urls.map(async (u) => [u, await get(u)])));
    const problems = checkEvidence(c, pages);
    const name = f.slice(0, -5);
    if (!problems.length) { console.log(`✓ ${name}`); continue; }
    bad++;
    console.log(`✗ ${name} (შემოწმდა ${c.checked})`);
    console.log(`${problems.map((x) => `    - ${x}`).join('\n')}`);
  }
  console.log(`${files.length - bad} ისევ დასტურდება, ${bad}-ს წყარო შეეცვალა ან გაქრა.`);
} else {
  console.log('გამოყენება: node scripts/studio-candidates.mjs known | text <url> [regex] | check [slug…] | for-review [slug…] | promote [slug…] | reject <slug> --pending|--rejected <მიზეზი> | audit');
  process.exit(1);
}
