// AI სიახლეები: კითხულობს RSS წყაროებს და ყოველ ახალ ამბავზე ამზადებს მოკლე ქართულ გადმოცემას და ინგლისურ ვერსიას
// (ერთი API გამოძახება; სქემა და ინსტრუქცია: scripts/lib/news-draft.mjs).
// შედეგი იწერება src/content/news/-ში draft: true-თი, ინგლისური ტექსტი src/content/en/news/-ში იმავე სახელით.
// საიტზე გამოჩნდება მხოლოდ მას შემდეგ, რაც ადამიანი წაიკითხავს და draft-ს false-ად შეცვლის.
//
// გაშვება:  node scripts/fetch-news.mjs          (საჭიროა ANTHROPIC_API_KEY)
//           node scripts/fetch-news.mjs --dry    (მხოლოდ აჩვენებს, რა მოიძებნა; AI-ს არ იძახებს)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import Anthropic from '@anthropic-ai/sdk';
import { betaZodOutputFormat } from '@anthropic-ai/sdk/helpers/beta/zod';
import { parseFeed, freshItems, newestFirst, draftFileName, draftMarkdown, englishBody } from './lib/feed.mjs';
import { Draft, SYSTEM, userMessage } from './lib/news-draft.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const NEWS_DIR = path.join(here, '..', 'src', 'content', 'news');
const NEWS_EN_DIR = path.join(here, '..', 'src', 'content', 'en', 'news');
const SEEN_FILE = path.join(here, 'news-seen.json');
const sources = JSON.parse(fs.readFileSync(path.join(here, 'news-sources.json'), 'utf8'));

const DRY = process.argv.includes('--dry');
const MODEL = process.env.NEWS_MODEL || 'claude-opus-5-5';
const MAX_PER_RUN = Number(process.env.NEWS_MAX_PER_RUN || 6);
const MAX_AGE_HOURS = Number(process.env.NEWS_MAX_AGE_HOURS || 36);

async function readFeed(src) {
  const res = await fetch(src.url, { headers: { 'user-agent': 'ggi-news-reader' }, signal: AbortSignal.timeout(20000) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return parseFeed(await res.text(), src.name);
}

// ── ახალი ჩანაწერების შეგროვება ────────────────────────────────────────────
const seen = new Set(fs.existsSync(SEEN_FILE) ? JSON.parse(fs.readFileSync(SEEN_FILE, 'utf8')) : []);
const cutoff = Date.now() - MAX_AGE_HOURS * 3600 * 1000;
let fresh = [];
for (const src of sources) {
  try {
    const items = await readFeed(src);
    const add = freshItems(items, { seen, cutoff, max: Infinity });
    console.log(`${src.name}: ${items.length} ჩანაწერი, ახალი ${add.length}`);
    fresh.push(...add.slice(0, src.max ?? 3));
  } catch (err) {
    console.warn(`${src.name}: ვერ წაიკითხა (${err.message})`);
  }
}
fresh = newestFirst(fresh, MAX_PER_RUN);

if (DRY) {
  for (const it of fresh) console.log(`- [${it.source}] ${it.title}\n  ${it.url}`);
  console.log(`\nსულ დასამუშავებელი: ${fresh.length} (AI არ გამოძახებულა)`);
  process.exit(0);
}
if (!fresh.length) { console.log('ახალი ამბავი არ არის.'); process.exit(0); }

// ── გადმოცემა ──────────────────────────────────────────────────────────────
const client = new Anthropic();
let written = 0;

for (const it of fresh) {
  try {
    const res = await client.beta.messages.parse({
      model: MODEL,
      max_tokens: 4000,
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      system: SYSTEM,
      messages: [{ role: 'user', content: userMessage(it) }],
      output_config: { effort: 'low', format: betaZodOutputFormat(Draft) },
    });

    seen.add(it.url);
    const d = res.parsed_output;
    if (res.stop_reason === 'refusal' || !d) { console.log(`გამოტოვებულია (პასუხი არ არის): ${it.title}`); continue; }
    if (d.skip) { console.log(`გამოტოვებულია (არ ერგება): ${it.title}`); continue; }

    const file = path.join(NEWS_DIR, draftFileName(it));
    fs.writeFileSync(file, draftMarkdown(it, d));
    const en = englishBody(d);
    if (en) { fs.mkdirSync(NEWS_EN_DIR, { recursive: true }); fs.writeFileSync(path.join(NEWS_EN_DIR, draftFileName(it)), en); }
    written += 1;
    console.log(`დრაფტი: ${path.basename(file)}`);
  } catch (err) {
    if (err instanceof Anthropic.AuthenticationError) { console.error('ANTHROPIC_API_KEY არასწორია ან არ არის.'); process.exit(1); }
    if (err instanceof Anthropic.RateLimitError) { console.warn('ლიმიტი ამოიწურა, დანარჩენი შემდეგ გაშვებაზე.'); break; }
    if (err instanceof Anthropic.APIError) { console.warn(`API შეცდომა ${err.status}: ${it.title}`); continue; }
    throw err;
  }
}

fs.writeFileSync(SEEN_FILE, JSON.stringify([...seen].slice(-800), null, 0) + '\n');
console.log(`\nდაიწერა ${written} დრაფტი. გამოსაქვეყნებლად ფაილში შეცვალე draft: true → draft: false.`);
