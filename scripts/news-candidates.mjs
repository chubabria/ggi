// სიახლეების აგენტის კოდი: არჩევს ამბებს წყაროებიდან და ამოწმებს აგენტის დაწერილ ქართულ ტექსტს.
// AI-ს არ იყენებს. თემები: world (მსოფლიო ამბები), release (გამოსვლები Steam-ზე), piracy (პირატობა და დაცვის გატეხვა).
//
//   node scripts/news-candidates.mjs scan         კითხულობს წყაროებს და წერს agents/news/findings.json-ს
//   node scripts/news-candidates.mjs check        ამოწმებს აგენტის ტექსტებს (agents/news/texts/)
//   node scripts/news-candidates.mjs for-review   ამბავი + ტექსტი + კითხვები გადამმოწმებლისთვის
//   node scripts/news-candidates.mjs apply        წერს src/content/news/-ში (და ინგლისურ ტექსტს src/content/en/news/-ში)
//                                                მხოლოდ იმას, რასაც დადებითი რევიუ აქვს
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseFeed, feedImages } from './lib/feed.mjs';
import { topicOf, pick, RELEASES_URL, releaseAppIds, releaseFinding, checkNewsText, newsFileName, pickReadable, newsMarkdown, englishBody, ogImage, safeImage, withImage, withoutImage, articleText, STORE_SEARCH, storeMatch, newsId } from './lib/news.mjs';
import { QUESTIONS, fingerprint, reviewProblems } from './lib/review.mjs';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const NEWS = path.join(root, 'src/content/news');
const NEWS_EN = path.join(root, 'src/content/en/news'); // ინგლისური ტექსტი, იგივე ფაილის სახელით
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

async function articlePage(url) {
  if (!safeImage(url)) return '';
  try {
    const res = await fetch(url, { headers: { 'user-agent': 'Mozilla/5.0 (compatible; ggi-news-reader)', accept: 'text/html' }, signal: AbortSignal.timeout(15000) });
    return res.ok ? await res.text() : '';
  } catch { return ''; }
}
// თამაშის ბმული: აგენტი მხოლოდ სახელს ასახელებს (წყაროდან), ბმულს კოდი პოულობს Steam-ზე ზუსტი დამთხვევით.
async function gameLink(name) {
  if (!name) return null;
  try { return storeMatch(JSON.parse(await get(STORE_SEARCH(name), 'application/json')), name); } catch { return null; }
}
// სურათი არასავალდებულოა: თუ გვერდი არ იხსნება ან სურათი არ აქვს, ამბავი უსურათოდ გამოდის.
async function articleImage(url) {
  try {
    const res = await fetch(url, { headers: { 'user-agent': 'Mozilla/5.0 (compatible; ggi-news-reader)', accept: 'text/html' }, signal: AbortSignal.timeout(15000) });
    return res.ok ? ogImage(await res.text()) : undefined;
  } catch { return undefined; }
}
// ფიდებში ჩადებული სურათები: ბმული → სურათი. სარეზერვოა, როცა სტატიის გვერდი ბოტებს არ ეხსნება.
async function allFeedImages() {
  const out = new Map();
  for (const src of sources) {
    try { for (const [k, v] of feedImages(await get(src.url, 'application/rss+xml, application/xml, text/xml'))) out.set(k, v); } catch { /* სურათი არასავალდებულოა */ }
  }
  return out;
}
const steamHeader = async (id) => safeImage(JSON.parse(await get(`https://store.steampowered.com/api/appdetails?appids=${id}&cc=us&l=english`, 'application/json'))?.[id]?.data?.header_image);

// სურათი მართლა იტვირთება სხვა საიტიდან? ზოგი გამოცემა მისამართს იძლევა, მაგრამ გარე საიტს სურათს არ აჩვენებს (403).
// ამოწმებს ისე, როგორც ბრაუზერი ჩვენი გვერდიდან მოითხოვს: Referer-ის გარეშე.
async function imageLoads(url) {
  try {
    const res = await fetch(url, { headers: { 'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36', accept: 'image/avif,image/webp,image/*,*/*;q=0.8' }, signal: AbortSignal.timeout(15000) });
    const ok = res.ok && /^image\//.test(res.headers.get('content-type') ?? '');
    await res.body?.cancel();
    return ok;
  } catch { return false; }
}
async function firstLoading(candidates) {
  for (const u of candidates) if (u && await imageLoads(u)) return u;
  return undefined;
}

if (cmd === 'images') {
  // გამოქვეყნებული AI ამბები: ვისაც სურათი არ აქვს, ემატება წყაროდან; ვისი სურათიც აღარ იტვირთება, იხსნება (ბარათი თემის ფერით ჩანს).
  let added = 0, removed = 0;
  const fromFeeds = await allFeedImages();
  for (const file of fs.readdirSync(NEWS).filter((f) => f.endsWith('.md'))) {
    let md = fs.readFileSync(path.join(NEWS, file), 'utf8');
    const src = /^sourceUrl:\s*"([^"]+)"/m.exec(md)?.[1];
    if (!src || !/^ai:\s*true/m.test(md)) continue;
    const has = /^image:\s*"([^"]+)"/m.exec(md)?.[1];
    if (has) {
      if (await imageLoads(has)) continue;
      md = withoutImage(md); removed++;
      console.log(`✗ ${file}: სურათი აღარ იტვირთება, მოიხსნა`);
    }
    const app = /^https:\/\/store\.steampowered\.com\/app\/(\d+)\//.exec(src)?.[1];
    let image;
    try { image = await firstLoading(app ? [await steamHeader(app)] : [await articleImage(src), safeImage(fromFeeds.get(src))].filter((u) => u !== has)); } catch { image = undefined; }
    const next = withImage(md, image);
    if (next !== md) { added++; console.log(`✓ ${file}`); }
    fs.writeFileSync(path.join(NEWS, file), next);
    await sleep(300);
  }
  console.log(`\nსურათი დაემატა ${added} ამბავს, მოიხსნა ${removed}.`);
} else if (cmd === 'refresh') {
  // გამოქვეყნებული AI ამბები, რომელთა ტექსტი მოკლეა: სტატია თავიდან იკითხება და ამბავი რიგში ბრუნდება, რომ აგენტმა ვრცლად დაწეროს.
  if (readJson(FINDINGS, null)) { console.log('findings.json უკვე არსებობს: ჯერ ის დაასრულე (check, რევიუ, apply).'); process.exit(1); }
  const findings = [];
  for (const file of fs.readdirSync(NEWS).filter((x) => x.endsWith('.md'))) {
    const md = fs.readFileSync(path.join(NEWS, file), 'utf8').split(String.fromCharCode(13)).join('');
    const head = md.split('---')[1] ?? ''; const body = md.split('---').slice(2).join('---').trim();
    const val = (k) => { const m = new RegExp('^' + k + ': (.*)$', 'm').exec(head)?.[1]; if (!m) return undefined; try { return JSON.parse(m); } catch { return m; } };
    if (val('ai') !== true || !val('sourceUrl') || val('topic') === 'release' || body.length >= 600) continue;
    const page = await articlePage(val('sourceUrl'));
    const text = articleText(page);
    if (text.length < 1500) { console.log(`– ${file}: სტატია ვერ წაიკითხა ან მოკლეა, რჩება როგორც არის`); continue; }
    const title = /<title[^>]*>([^<]*)<\/title>/i.exec(page)?.[1]?.replace(/\s+/g, ' ').trim() || val('title');
    findings.push({ id: newsId(val('sourceUrl')), kind: 'news', topic: val('topic'), source: val('sourceName'), game: '', title, text, url: val('sourceUrl'), date: new Date(val('date')).toISOString(), image: val('image'), replaces: file });
    console.log(`↻ ${file}`);
    await sleep(400);
  }
  if (!findings.length) { console.log('გასაახლებელი ამბავი არ არის.'); process.exit(0); }
  fs.writeFileSync(FINDINGS, JSON.stringify({ date: new Date().toISOString().slice(0, 10), findings, unreadable: [] }, null, 2) + String.fromCharCode(10));
  console.log(`\nთავიდან დასაწერია ${findings.length} ამბავი: news-scout (scan-ის გარეშე, პირდაპირ findings.json-დან) და reviewer.`);
} else if (cmd === 'scan') {
  if (!config?.enabled) { console.log('სიახლეების აგენტი პარამეტრებში გამორთულია (news.enabled).'); process.exit(0); }
  // მეორე ცდის ამბები ელოდება: წყაროებს თავიდან არ ვკითხულობთ, რომ ისინი არ დაიკარგოს.
  const waitingRetry = (readJson(FINDINGS, null)?.findings ?? []).filter((x) => x.retry);
  if (waitingRetry.length) {
    console.log(`მეორე ცდა: ${waitingRetry.length} ამბავი. დაწერე თავიდან, უარის მიზეზის გათვალისწინებით:`);
    for (const x of waitingRetry) console.log(`  [${x.topic}] ${x.title} [${x.id}]\n    უარის მიზეზი: ${x.retry.reason}`);
    process.exit(0);
  }
  const seen = readJson(SEEN, []);
  const unreadable = [];
  let items = [];
  const feedImage = new Map();
  if (config.world || config.piracy) {
    for (const src of sources) {
      try {
        const xmlText = await get(src.url, 'application/rss+xml, application/xml, text/xml');
        const feed = parseFeed(xmlText, src.name);
        items.push(...feed.map((it) => ({ ...it, topic: topicOf(it, src) })));
        for (const [k, v] of feedImages(xmlText)) feedImage.set(k, v);
      } catch (err) { unreadable.push(`${src.name}: ${err.message}`); }
    }
  }
  const limits = { world: config.world ? config.maxWorld : 0, piracy: config.piracy ? config.maxPiracy : 0 };
  const published = readJson(TITLES, []);
  // სტატიის გვერდი ერთხელ იხსნება: იქიდან მოდის ამბის ტექსტი და სურათი. რაც არ იკითხება, გამოტოვებულია.
  const pages = new Map();
  const { findings, thin } = await pickReadable(items, { seen, cutoff: Date.now() - config.days * 864e5, limits, published }, async (f) => {
    const page = await articlePage(f.url); pages.set(f.id, page); await sleep(300);
    return articleText(page);
  });
  for (const f of thin) unreadable.push(`${f.source}: სტატია არ იკითხება, ამბავი გამოტოვებულია (${f.title.slice(0, 70)})`);
  for (const f of findings) f.image = await firstLoading([ogImage(pages.get(f.id)), safeImage(feedImage.get(f.url))]);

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
  const retry = [];
  let bad = 0, waiting = 0, done = 0;
  for (const it of f.findings) {
    const text = readJson(path.join(TEXTS, `${it.id}.json`), null);
    const problems = checkNewsText(it, text);
    if (problems.length) { bad++; console.log(`✗ ${it.id}\n${list(problems)}`); continue; }
    const bundle = { finding: it, text };
    if (cmd === 'check') { console.log(`✓ ${it.id}${text.skip ? ` (გამოტოვებულია: ${text.reason})` : ''}`); continue; }
    if (cmd === 'for-review') { if (!text.skip) console.log(JSON.stringify({ id: it.id, sha: fingerprint(bundle), questions: QUESTIONS.news, source: { ...it, retry: undefined }, georgianText: text }, null, 1)); continue; }
    const mark = () => { seen.push(it.id); fs.rmSync(path.join(TEXTS, `${it.id}.json`), { force: true }); fs.rmSync(path.join(REVIEWS, `${it.id}.json`), { force: true }); };
    if (text.skip) { mark(); console.log(`– ${it.id}: გამოტოვებულია (${text.reason})`); continue; }
    const review = readJson(path.join(REVIEWS, `${it.id}.json`), null);
    // ამბავი, რომელსაც გადამმოწმებელმა უარი უთხრა, შემდეგ გაშვებაზე თავიდან არ უნდა მოვიდეს.
    if (review?.verdict === 'no' && review.sha === fingerprint(bundle)) {
      // პირველი უარი: აგენტს ერთი მეორე ცდა აქვს, უარის მიზეზით ხელში. მეორე უარი საბოლოოა.
      if (!it.retry) {
        retry.push({ ...it, retry: { reason: String(review.reason || 'მიზეზი არ წერია').slice(0, 500) } });
        fs.rmSync(path.join(TEXTS, `${it.id}.json`), { force: true }); fs.rmSync(path.join(REVIEWS, `${it.id}.json`), { force: true });
        console.log(`↻ ${it.id}: რევიუმ უარი უთხრა, მეორე ცდა (${review.reason})`);
      } else { mark(); console.log(`– ${it.id}: რევიუმ მეორედაც უარი უთხრა (${review.reason})`); }
      continue;
    }
    const rp = reviewProblems('news', bundle, review);
    if (rp.length) { waiting++; console.log(`⏸ ${it.id}\n${list(rp)}`); continue; }
    // replaces: უკვე გამოქვეყნებული მოკლე ამბავი, რომელიც თავიდან იწერება (refresh): ფაილი იგივე რჩება.
    const file = it.replaces ?? newsFileName(it, taken); taken.add(file);
    fs.writeFileSync(path.join(NEWS, file), newsMarkdown({ ...it, gameLink: await gameLink(text.game) }, text));
    fs.mkdirSync(NEWS_EN, { recursive: true });
    fs.writeFileSync(path.join(NEWS_EN, file), englishBody(text));
    console.log(`✓ ${it.id} → src/content/news/${file} [${it.topic}]`);
    if (it.topic !== 'release' && !it.replaces) titles.push(it.title);
    mark(); done++;
  }
  if (cmd === 'apply') {
    fs.writeFileSync(SEEN, JSON.stringify(seen.slice(-3000), null, 0) + '\n');
    fs.writeFileSync(TITLES, JSON.stringify(titles.slice(-400), null, 1) + '\n');
    if (retry.length) fs.writeFileSync(FINDINGS, JSON.stringify({ date: f.date, findings: retry, unreadable: [] }, null, 2) + '\n');
    else fs.rmSync(FINDINGS);
    console.log(`\nჩაიწერა ${done}, რევიუს გარეშე დარჩა ${waiting}, ტექსტის გარეშე ან შეცდომით ${bad}.`);
    if (retry.length) console.log(`მეორე ცდა სჭირდება ${retry.length} ამბავს: კიდევ ერთხელ news-scout (ის მათ თავიდან დაწერს) და reviewer.`);
  } else if (cmd === 'check') process.exitCode = bad ? 1 : 0;
} else {
  console.log('გამოყენება: node scripts/news-candidates.mjs scan | check | for-review | apply | images | refresh');
  process.exitCode = 1;
}
