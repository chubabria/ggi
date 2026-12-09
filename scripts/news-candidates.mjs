// სიახლეების აგენტის კოდი: არჩევს ამბებს წყაროებიდან და ამოწმებს აგენტის დაწერილ ქართულ ტექსტს.
// AI-ს არ იყენებს. თემები: world (მსოფლიო ამბები), release (გამოსვლები Steam-ზე), piracy (პირატობა და დაცვის გატეხვა).
//
//   node scripts/news-candidates.mjs scan         კითხულობს წყაროებს და წერს agents/news/findings.json-ს
//   node scripts/news-candidates.mjs check        ამოწმებს აგენტის ტექსტებს (agents/news/texts/)
//   node scripts/news-candidates.mjs for-review   ამბავი + ტექსტი + კითხვები გადამმოწმებლისთვის
//   node scripts/news-candidates.mjs apply        წერს src/content/news/-ში მხოლოდ იმას, რასაც დადებითი რევიუ აქვს
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseFeed } from './lib/feed.mjs';
import { topicOf, pick, RELEASES_URL, releaseAppIds, releaseFinding, checkNewsText, newsFileName, newsMarkdown } from './lib/news.mjs';
import { QUESTIONS, fingerprint, reviewProblems } from './lib/review.mjs';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const NEWS = path.join(root, 'src/content/news');
const BOX = path.join(root, 'agents/news');
const FINDINGS = path.join(BOX, 'findings.json');
const SEEN = path.join(BOX, 'seen.json');
const TITLES = path.join(BOX, 'titles.json'); // გამოქვეყნებული ამბების წყაროს სათაურები: იგივე ამბავი სხვა გამოცემიდან აღარ მოდის
const TEXTS = path.join(BOX, 'texts');
const REVIEWS = path.join(BOX, 'reviews');
const config = JSON.parse(fs.readFileSync(path.join(root, 'agents/config.json'), 'utf8')).news;
const sources = JSON.parse(fs.readFileSync(path.join(root, 'scripts/news-agent-sources.json'), 'utf8'));
const [cmd] = process.argv.slice(2);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const readJson = (f, fallback) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return fallback; } };
const list = (p) => p.map((x) => `    - ${x}`).join('\n');

async function get(url, accept) {
  const res = await fetch(url, { headers: { 'user-agent': 'ggi-news-reader', accept }, signal: AbortSignal.timeout(20000) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.text();
}

if (cmd === 'scan') {
  if (!config?.enabled) { console.log('სიახლეების აგენტი პარამეტრებში გამორთულია (news.enabled).'); process.exit(0); }
  const seen = readJson(SEEN, []);
  const unreadable = [];
  let items = [];
  if (config.world || config.piracy) {
    for (const src of sources) {
      try {
        const feed = parseFeed(await get(src.url, 'application/rss+xml, application/xml, text/xml'), src.name);
        items.push(...feed.map((it) => ({ ...it, topic: topicOf(it, src) })));
      } catch (err) { unreadable.push(`${src.name}: ${err.message}`); }
    }
  }
  const limits = { world: config.world ? config.maxWorld : 0, piracy: config.piracy ? config.maxPiracy : 0 };
  const published = readJson(TITLES, []);
  const findings = pick(items, { seen, cutoff: Date.now() - config.days * 864e5, limits, published });

  if (config.releases) {
    try {
      const ids = releaseAppIds(JSON.parse(await get(RELEASES_URL, 'application/json')))
        .filter((id) => !seen.includes(`n-rel-${id}`)).slice(0, 20);
      const found = [];
      for (const id of ids) {
        if (found.length >= config.maxReleases) break;
        await sleep(400);
        try {
          const f = releaseFinding(JSON.parse(await get(`https://store.steampowered.com/api/appdetails?appids=${id}&cc=us&l=english`, 'application/json')), id);
          if (f) found.push(f);
        } catch (err) { unreadable.push(`Steam ${id}: ${err.message}`); }
      }
      findings.push(...found.slice(0, config.maxReleases));
    } catch (err) { unreadable.push(`Steam-ის გამოსვლები: ${err.message}`); }
  }
  fs.mkdirSync(BOX, { recursive: true });
  fs.writeFileSync(FINDINGS, JSON.stringify({ date: new Date().toISOString().slice(0, 10), findings, unreadable }, null, 2) + '\n');
  const n = (t) => findings.filter((f) => f.topic === t).length;
  console.log(`მსოფლიო: ${n('world')} · გამოსვლები: ${n('release')} · პირატობა: ${n('piracy')} · ვერ წაიკითხა: ${unreadable.length}`);
  for (const f of findings) console.log(`  [${f.topic}] ${f.source}: ${f.title} [${f.id}]`);
  for (const u of unreadable) console.log(`  ვერ წაიკითხა: ${u}`);
} else if (cmd === 'check' || cmd === 'for-review' || cmd === 'apply') {
  const f = readJson(FINDINGS, null);
  if (!f) { console.log('ჯერ scan გაუშვი.'); process.exit(1); }
  const seen = readJson(SEEN, []);
  const taken = new Set(fs.readdirSync(NEWS));
  const titles = readJson(TITLES, []);
  let bad = 0, waiting = 0, done = 0;
  for (const it of f.findings) {
    const text = readJson(path.join(TEXTS, `${it.id}.json`), null);
    const problems = checkNewsText(it, text);
    if (problems.length) { bad++; console.log(`✗ ${it.id}\n${list(problems)}`); continue; }
    const bundle = { finding: it, text };
    if (cmd === 'check') { console.log(`✓ ${it.id}${text.skip ? ` (გამოტოვებულია: ${text.reason})` : ''}`); continue; }
    if (cmd === 'for-review') { if (!text.skip) console.log(JSON.stringify({ id: it.id, sha: fingerprint(bundle), questions: QUESTIONS.news, source: it, georgianText: text }, null, 1)); continue; }
    const mark = () => { seen.push(it.id); fs.rmSync(path.join(TEXTS, `${it.id}.json`), { force: true }); fs.rmSync(path.join(REVIEWS, `${it.id}.json`), { force: true }); };
    if (text.skip) { mark(); console.log(`– ${it.id}: გამოტოვებულია (${text.reason})`); continue; }
    const review = readJson(path.join(REVIEWS, `${it.id}.json`), null);
    // ამბავი, რომელსაც გადამმოწმებელმა უარი უთხრა, შემდეგ გაშვებაზე თავიდან არ უნდა მოვიდეს.
    if (review?.verdict === 'no' && review.sha === fingerprint(bundle)) { mark(); console.log(`– ${it.id}: რევიუმ უარი უთხრა (${review.reason})`); continue; }
    const rp = reviewProblems('news', bundle, review);
    if (rp.length) { waiting++; console.log(`⏸ ${it.id}\n${list(rp)}`); continue; }
    const file = newsFileName(it, taken); taken.add(file);
    fs.writeFileSync(path.join(NEWS, file), newsMarkdown(it, text));
    console.log(`✓ ${it.id} → src/content/news/${file} [${it.topic}]`);
    if (it.topic !== 'release') titles.push(it.title);
    mark(); done++;
  }
  if (cmd === 'apply') {
    fs.writeFileSync(SEEN, JSON.stringify(seen.slice(-3000), null, 0) + '\n');
    fs.writeFileSync(TITLES, JSON.stringify(titles.slice(-400), null, 1) + '\n');
    fs.rmSync(FINDINGS);
    console.log(`\nჩაიწერა ${done}, რევიუს გარეშე დარჩა ${waiting}, ტექსტის გარეშე ან შეცდომით ${bad}.`);
  } else if (cmd === 'check') process.exitCode = bad ? 1 : 0;
} else {
  console.log('გამოყენება: node scripts/news-candidates.mjs scan | check | for-review | apply');
  process.exitCode = 1;
}
