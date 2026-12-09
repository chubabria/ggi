// სტუდიების კანდიდატები: agents/studios/candidates/<slug>.json → შემოწმება → src/content/studios/<slug>.md.
// AI-ს არ იყენებს. თვითონ ხსნის ყველა წყაროს და ამოწმებს, რომ ციტატა მართლა იქ წერია.
//
//   node scripts/studio-candidates.mjs known            რა ვიცით უკვე (საიტზეა, რიგშია, უარყოფილია)
//   node scripts/studio-candidates.mjs text <url> [regex]   გვერდის ტექსტი ისე, როგორც შემმოწმებელი ხედავს (ციტატა აქედან გადმოიწერება)
//   node scripts/studio-candidates.mjs check [slug…]    ამოწმებს კანდიდატებს; შეცდომაზე exit 1
//   node scripts/studio-candidates.mjs promote [slug…]  შემოწმებაგავლილებს საიტის ფაილად წერს, კანდიდატი გადადის published/-ში
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { checkShape, checkEvidence, candidateUrls, toStudioFile, isUrl, pageText } from './lib/candidates.mjs';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const STUDIOS = path.join(root, 'src/content/studios');
const BOX = path.join(root, 'agents/studios');
const CAND = path.join(BOX, 'candidates');
const DONE = path.join(BOX, 'published');
const REJECTED = path.join(BOX, 'rejected.json');
const PENDING = path.join(BOX, 'pending.json');
const [cmd, ...only] = process.argv.slice(2);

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

async function get(url) {
  try {
    const headers = { 'user-agent': 'Mozilla/5.0 (compatible; ggi-studio-check)', accept: 'text/html,application/xhtml+xml,application/json;q=0.9,*/*;q=0.5', 'accept-language': 'en,ka;q=0.8' };
    // Steam-ის ასაკის კარიბჭე: მის გარეშე გვერდის ნაცვლად დაბადების თარიღის ფორმა მოდის.
    if (/(^|\.)steampowered\.com$/.test(new URL(url).hostname)) headers.cookie = 'birthtime=0; wants_mature_content=1; lastagecheckage=1-0-1990';
    const res = await fetch(url, { headers, redirect: 'follow', signal: AbortSignal.timeout(25000) });
    if (!res.ok) return { error: `HTTP ${res.status}` };
    return { html: (await res.text()).slice(0, 5_000_000) };
  } catch (err) { return { error: err.name === 'TimeoutError' ? 'დრო ამოიწურა' : (err.cause?.code ?? err.message) }; }
}

async function check(slug) {
  let c;
  try { c = JSON.parse(fs.readFileSync(path.join(CAND, `${slug}.json`), 'utf8')); } catch (err) { return { slug, problems: [`JSON ვერ წაიკითხა: ${err.message}`] }; }
  const problems = checkShape(slug, c, { existing, rejected });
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
  if (page.error) { console.log(`ვერ წაიკითხა: ${page.error}`); process.exit(1); }
  const text = pageText(page.html);
  if (!re) console.log(text.slice(0, 20000));
  else {
    const hits = [...text.matchAll(new RegExp(re, 'gi'))].slice(0, 15);
    if (!hits.length) console.log('დამთხვევა არ არის.');
    for (const m of hits) console.log(`…${text.slice(Math.max(0, m.index - 250), m.index + m[0].length + 250)}…\n`);
  }
} else if (cmd === 'check' || cmd === 'promote') {
  const list = slugs();
  if (!list.length) { console.log('კანდიდატი არ არის.'); process.exit(0); }
  let bad = 0;
  const today = new Date().toISOString().slice(0, 10);
  for (const slug of list) {
    const r = await check(slug);
    if (r.problems.length) { bad++; console.log(`✗ ${slug}\n${r.problems.map((x) => `    - ${x}`).join('\n')}`); continue; }
    if (cmd === 'check') { console.log(`✓ ${slug}`); continue; }
    fs.writeFileSync(path.join(STUDIOS, `${slug}.md`), toStudioFile(r.c, today));
    fs.mkdirSync(DONE, { recursive: true });
    fs.writeFileSync(path.join(DONE, `${slug}.json`), JSON.stringify({ ...r.c, checked: today }, null, 2) + '\n');
    fs.rmSync(path.join(CAND, `${slug}.json`));
    console.log(`✓ ${slug} → src/content/studios/${slug}.md`);
  }
  console.log(`\n${list.length - bad} გავიდა, ${bad} ჩავარდა.`);
  process.exit(bad && cmd === 'check' ? 1 : 0);
} else {
  console.log('გამოყენება: node scripts/studio-candidates.mjs known | text <url> [regex] | check [slug…] | promote [slug…]');
  process.exit(1);
}
