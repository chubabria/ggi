// რეალური მონაცემთა ფაილების შემოწმება: ყოველი ცვლილება ჟურნალში, მიზნებში, რეკლამაში, თამაშებსა და სიახლეებში აქ გადის.
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import YAML from 'yaml';
import { validateLedger, validateGoals, validateAds } from '../../src/lib/validate.js';
import { validateStats } from '../../scripts/lib/stats.mjs';
import { notOwnSite } from '../../scripts/lib/candidates.mjs';
import { sniffImage, imageSize } from '../../src/lib/cards.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const json = (p) => JSON.parse(fs.readFileSync(path.join(root, p), 'utf8'));
const inPublic = (p) => p.startsWith('/') && !p.includes('..') && fs.existsSync(path.join(root, 'public', p));
const isUrl = (s) => /^https?:\/\/\S+$/.test(s || '');

function readCollection(dir) {
  const full = path.join(root, 'src', 'content', dir);
  return fs.readdirSync(full).filter((f) => f.endsWith('.md')).map((file) => {
    const raw = fs.readFileSync(path.join(full, file), 'utf8').replace(/\r\n/g, '\n');
    const m = raw.match(/^---\n([\s\S]*?)\n---\n?([\s\S]*)$/);
    return { file, slug: file.replace(/\.md$/, ''), data: m ? YAML.parse(m[1]) : null, body: m ? m[2].trim() : '' };
  });
}

const goals = json('src/data/goals.json');
const ledger = json('src/data/ledger.json');
const ads = json('src/data/ads.json');

describe('ფინანსური მონაცემები', () => {
  it('goals.json სწორია', () => expect(validateGoals(goals)).toEqual([]));
  it('ledger.json სწორია და ყველა დოკუმენტი ადგილზეა', () => {
    expect(validateLedger(ledger, goals, { fileExists: inPublic })).toEqual([]);
  });
  it('ads.json სწორია', () => expect(validateAds(ads, { fileExists: inPublic })).toEqual([]));
});

describe('თამაშების კატალოგი', () => {
  const games = readCollection('games');
  it('კატალოგი ცარიელი არ არის', () => expect(games.length).toBeGreaterThan(0));
  it.each(games.map((g) => [g.file, g]))('%s', (_f, g) => {
    expect(g.data, 'frontmatter ვერ წაიკითხა').toBeTruthy();
    // slug იგივე წესს უნდა აკმაყოფილებდეს, რასაც ბაზა ითხოვს რევიუსთვის (reviews.game_slug).
    expect(g.slug).toMatch(/^[a-z0-9-]{1,80}$/);
    for (const k of ['name', 'developer', 'genre', 'storeName', 'summary']) expect(g.data[k], k).toBeTruthy();
    expect(['released', 'in-development', 'prototype']).toContain(g.data.status);
    expect(isUrl(g.data.storeUrl), 'storeUrl').toBe(true);
    if (g.data.developerUrl) expect(isUrl(g.data.developerUrl), 'developerUrl').toBe(true);
    // სურათი: საკუთარი ფაილი public-ში ან მაღაზიის ყდის https მისამართი.
    expect(/^https:\/\//.test(g.data.image) || inPublic(g.data.image), `სურათი ვერ მოიძებნა: ${g.data.image}`).toBe(true);
  });
});

describe('ტექსტში HTML-ის კოდი არ რჩება', () => {
  // იმპორტს ერთხელ შემოჰყვა „Cubert&#039;s Clean Sweep“: საიტი ამას ასოებად ბეჭდავს, აპოსტროფად კი არა.
  it('კონტენტში და მონაცემებში &#039; / &amp; ტიპის ჩანაწერი არ არის', () => {
    const ENTITY = /&#\d+;|&#x[0-9a-f]+;|&(amp|quot|apos|lt|gt|nbsp|rsquo|lsquo|ndash|mdash);/i;
    const files = (dir, ext) => fs.readdirSync(path.join(root, dir), { recursive: true }).map(String).filter((f) => f.endsWith(ext)).map((f) => path.join(dir, f));
    const bad = [...files('src/content', '.md'), ...files('src/data', '.json')]
      .flatMap((f) => fs.readFileSync(path.join(root, f), 'utf8').split(/\r?\n/).map((line, i) => (ENTITY.test(line) ? `${f.replace(/\\/g, '/')}:${i + 1}` : null)).filter(Boolean));
    expect(bad).toEqual([]);
  });
});

describe('სიახლეები', () => {
  const news = readCollection('news');
  it.each(news.map((n) => [n.file, n]))('%s', (_f, n) => {
    expect(n.data, 'frontmatter ვერ წაიკითხა').toBeTruthy();
    expect(n.slug).toMatch(/^[a-z0-9-]+$/);
    expect(n.data.title).toBeTruthy();
    expect(Number.isNaN(new Date(n.data.date).getTime())).toBe(false);
    expect(n.body.length, 'ტექსტი ცარიელია').toBeGreaterThan(0);
    // AI-ით გადმოცემულ მასალას წყარო ყოველთვის უნდა ჰქონდეს.
    if (n.data.ai) {
      expect(n.data.sourceName, 'AI მასალას წყაროს სახელი აკლია').toBeTruthy();
      expect(isUrl(n.data.sourceUrl), 'AI მასალას წყაროს ბმული აკლია').toBe(true);
      // AI ამბავს ადამიანი არ კითხულობს: ტექსტში HTML ან Markdown-ის ბმული არ უნდა იყოს (გვერდზე ის შესრულდებოდა).
      expect(n.body, 'AI ამბის ტექსტში HTML ან ბმულია').not.toMatch(/[<>`]|\]\(|!\[/);
      expect(n.data.sourceUrl).toMatch(/^https:\/\//);
    }
  });
});

// ინგლისური ვერსია: titleEn / summaryEn frontmatter-ში, ტექსტი src/content/en/news/<იგივე სახელი>.md-ში (src/content.config.ts).
// გვერდი თარგმანის გარეშეც აიწყობა (ქართულს აჩვენებს), მაგრამ გამოქვეყნებულ ამბავს თარგმანი აუცილებლად უნდა ჰქონდეს.
describe('სიახლეები ინგლისურად', () => {
  const GEO = /[Ⴀ-ჿ]/;
  const news = readCollection('news');
  const enDir = path.join(root, 'src', 'content', 'en', 'news');
  const enFiles = fs.existsSync(enDir) ? fs.readdirSync(enDir) : [];
  const enBody = (file) => fs.readFileSync(path.join(enDir, file), 'utf8').replace(/\r\n/g, '\n').trim();
  it('ყოველ ინგლისურ ფაილს ქართული წყვილი აქვს (ობოლი ფაილი არ არის)', () => {
    const ka = new Set(news.map((n) => n.file));
    expect(enFiles.filter((f) => !f.endsWith('.md') || !ka.has(f))).toEqual([]);
  });
  it.each(news.filter((n) => n.data && !n.data.draft).map((n) => [n.file, n]))('%s', (file, n) => {
    for (const k of ['titleEn', 'summaryEn']) {
      expect(typeof n.data[k] === 'string' && n.data[k].trim(), `${k} აკლია`).toBeTruthy();
      expect(n.data[k], `${k}: ქართული ასო`).not.toMatch(GEO);
    }
    expect(n.data.titleEn.length, 'titleEn ზედმეტად გრძელია').toBeLessThanOrEqual(120);
    expect(enFiles, `src/content/en/news/${file} აკლია`).toContain(file);
    const body = enBody(file);
    expect(body.startsWith('---'), 'ინგლისურ ფაილს frontmatter არ სჭირდება (სათაური ქართულ ფაილშია)').toBe(false);
    expect(body.length, 'ინგლისური ტექსტი ცარიელია').toBeGreaterThan(80);
    expect(body, 'ინგლისურ ტექსტში ქართული ასოა').not.toMatch(GEO);
    expect(body, 'ინგლისურ ტექსტში HTML ან ბმულია').not.toMatch(/[<>`]|\]\(|!\[/);
    // GGI-ის საკუთარი ამბავი (AI-ის გადმოცემა არ არის) სრულად ითარგმნება: აბზაცების რაოდენობა ემთხვევა.
    // AI ამბავს ინგლისურად მოკლე სტატია აქვს (2-3 აბზაცი), სრული მასალა წყაროზეა.
    if (!n.data.ai) {
      const paras = (s) => s.split(/\n\s*\n/).filter((x) => x.trim()).length;
      expect(paras(body), 'ქართული ამბის თარგმანი სრული არ არის').toBe(paras(n.body));
    }
  });
});

describe('სიახლეების წყაროები', () => {
  const sources = json('scripts/news-sources.json');
  it('ყველა წყაროს აქვს სახელი და https მისამართი', () => {
    expect(sources.length).toBeGreaterThan(0);
    for (const s of sources) { expect(s.name).toBeTruthy(); expect(s.url).toMatch(/^https:\/\//); }
  });
  it('news-seen.json სტრიქონების მასივია', () => {
    const seen = json('scripts/news-seen.json');
    expect(Array.isArray(seen)).toBe(true);
    for (const u of seen) expect(typeof u).toBe('string');
  });
});

describe('სტუდიები და ვაკანსიები', () => {
  const studios = readCollection('studios');
  const games = readCollection('games');
  const ids = new Set(studios.map((s) => s.slug));
  const jobs = json('src/data/jobs.json');
  const sources = json('scripts/job-sources.json');

  it.each(studios.map((s) => [s.file, s]))('სტუდია %s', (_f, s) => {
    expect(s.data, 'frontmatter ვერ წაიკითხა').toBeTruthy();
    expect(s.slug).toMatch(/^[a-z0-9-]{1,80}$/);
    for (const k of ['name', 'summary', 'source']) expect(s.data[k], k).toBeTruthy();
    expect(['georgian', 'foreign']).toContain(s.data.origin);
    for (const k of ['website', 'careersUrl']) if (s.data[k]) expect(isUrl(s.data[k]), k).toBe(true);
    // website სტუდიის საკუთარი საიტია; მაღაზია, სოციალური ქსელი და ბმულების გვერდი links-ში იწერება.
    if (s.data.website) expect(notOwnSite(s.data.website), `website: ${s.data.website}`).toBe(false);
    if (s.data.logo) {
      // ლოგო ჩვენთან ინახება (სხვის სერვერზე არ მივუთითებთ), კვადრატულია და პატარა: ბარათზე 48, სტუდიის გვერდზე 120 პიქსელია.
      expect(s.data.logo).toBe(`/img/studios/${s.slug}.webp`);
      expect(inPublic(s.data.logo), `ლოგო ვერ მოიძებნა: ${s.data.logo}`).toBe(true);
      const bytes = fs.readFileSync(path.join(root, 'public', s.data.logo));
      expect(sniffImage(bytes)).toBe('webp');
      const size = imageSize(bytes);
      expect(size.width).toBe(size.height);
      expect(size.width).toBeGreaterThanOrEqual(120);
      expect(size.width).toBeLessThanOrEqual(256);
      expect(bytes.length).toBeLessThan(40000);
    }
    if (s.data.size) expect(['1-5', '6-20', '21-50', '51-200', '200+']).toContain(s.data.size);
  });

  it('ლოგოების საქაღალდეში ზედმეტი ფაილი არ დევს', () => {
    const files = fs.readdirSync(path.join(root, 'public/img/studios')).sort();
    expect(files).toEqual(studios.filter((s) => s.data.logo).map((s) => `${s.slug}.webp`).sort());
    expect(files.length).toBeGreaterThanOrEqual(28);
  });

  // ინგლისური ვერსია (ეტაპი 4A, წესი src/content.config.ts-ში): summaryEn და sourceEn ყველა სტუდიას,
  // ტექსტი (თუ ქართულ ფაილს აქვს) სარკისებურ ფაილში src/content/en/studios/<id>.md.
  const EN_DIR = path.join(root, 'src/content/en/studios');
  const enFiles = fs.existsSync(EN_DIR) ? fs.readdirSync(EN_DIR) : [];
  const enBody = (file) => fs.readFileSync(path.join(EN_DIR, file), 'utf8').replace(/\r\n/g, '\n').replace(/^---\n[\s\S]*?\n---\n?/, '').trim();
  // ქართული ასო ინგლისურ ტექსტში მხოლოდ სტუდიის სახელში შეიძლება იყოს (მაგ. „Xebas / ხებასი“).
  const GEO_LETTER = /[Ⴀ-ჿᲐ-Ჿⴀ-⴯]/;
  const georgianIn = (text, s) => GEO_LETTER.test(String(text).split(s.data.name).join(''));

  it.each(studios.map((s) => [s.file, s]))('სტუდია %s: ინგლისური ვერსია', (_f, s) => {
    for (const k of ['summaryEn', 'sourceEn']) {
      const v = s.data[k];
      expect(typeof v === 'string' && v.trim().length > 0, `${k} აკლია: ახალ სტუდიას ინგლისური ველიც სჭირდება (src/content.config.ts)`).toBe(true);
      expect(georgianIn(v, s), `${k}: ინგლისურ ტექსტში ქართული ასოა`).toBe(false);
    }
    if (s.body) expect(enFiles, `ქართულ ფაილს ტექსტი აქვს: ინგლისური თარგმანი src/content/en/studios/${s.file}-ში`).toContain(s.file);
  });

  it('src/content/en/studios: ყოველ ფაილს ქართული ორიგინალი აქვს, ტექსტი ინგლისურია', () => {
    for (const f of enFiles) {
      const ka = studios.find((s) => s.file === f);
      expect(ka, `${f}: ქართული ფაილი src/content/studios/-ში არ არის`).toBeTruthy();
      expect(ka.body, `${f}: ქართულ ფაილს ტექსტი არ აქვს, თარგმანი ზედმეტია`).toBeTruthy();
      expect(enBody(f), `${f}: ცარიელია`).toBeTruthy();
      expect(georgianIn(enBody(f), ka), `${f}: ინგლისურ ტექსტში ქართული ასოა`).toBe(false);
    }
  });

  it('თამაშის studio ველი არსებულ სტუდიაზე მიუთითებს', () => {
    for (const g of games) if (g.data.studio) expect(ids.has(g.data.studio), `${g.file}: სტუდია არ არსებობს: ${g.data.studio}`).toBe(true);
  });

  it('თამაშის AI ნიშანი მხოლოდ none ან used არის', () => {
    for (const g of games) if (g.data.ai != null) expect(['none', 'used'], g.file).toContain(g.data.ai);
  });

  it('ვაკანსიების წყაროები სწორია და არსებულ სტუდიებზე მიუთითებს', () => {
    for (const s of sources) {
      expect(ids.has(s.studio), `სტუდია არ არსებობს: ${s.studio}`).toBe(true);
      expect(['jsonld', 'greenhouse', 'lever', 'links']).toContain(s.type);
      expect(s.url).toMatch(/^https:\/\//);
      if (s.type === 'links') expect(() => new RegExp(s.linkPattern), 'linkPattern').not.toThrow(), expect(s.linkPattern).toBeTruthy();
      if (s.match) expect(() => new RegExp(s.match)).not.toThrow();
    }
  });

  it('jobs.json: ყოველ ვაკანსიას აქვს სათაური, http ბმული, თარიღი და არსებული სტუდია', () => {
    expect(new Set(jobs.map((j) => j.id)).size).toBe(jobs.length);
    for (const j of jobs) {
      expect(j.id).toMatch(/^[a-f0-9]{12}$/);
      expect(j.title).toBeTruthy();
      expect(isUrl(j.url), j.url).toBe(true);
      expect(j.firstSeen).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(ids.has(j.studio), `სტუდია არ არსებობს: ${j.studio}`).toBe(true);
    }
  });
});

describe('მაღაზიების სტატისტიკა', () => {
  it('game-stats.json სწორია და მხოლოდ არსებულ თამაშებს ეხება', () => {
    const slugs = new Set(readCollection('games').map((g) => g.slug));
    expect(validateStats(json('src/data/game-stats.json'), slugs)).toEqual([]);
  });
});

describe('ვიდეოები', () => {
  it('videos.json და ტესტის ნიმუში სწორია', async () => {
    const { validateVideos } = await import('../../src/lib/validate.js');
    const { youtubeId, VIDEO_KINDS } = await import('../../src/lib/video.js');
    const studios = fs.readdirSync(path.join(root, 'src/content/studios')).map((f) => f.replace(/\.md$/, ''));
    for (const file of ['src/data/videos.json', 'tests/e2e/fixtures/videos.json']) {
      expect(validateVideos(json(file), { youtubeId, kinds: Object.keys(VIDEO_KINDS), studios }), file).toEqual([]);
    }
  });
});

describe('გამომწერების შეტყობინებების მდგომარეობა', () => {
  it('notify-state.json: მხოლოდ არსებული სტუდიები და სწორი გასაღებები', () => {
    const state = json('scripts/notify-state.json');
    const studios = fs.readdirSync(path.join(root, 'src/content/studios')).map((f) => f.replace(/\.md$/, ''));
    expect(Object.keys(state)).toEqual(['studios']);
    for (const [slug, keys] of Object.entries(state.studios)) {
      expect(studios, slug).toContain(slug);
      expect(Array.isArray(keys), slug).toBe(true);
      for (const k of keys) expect(k, slug).toMatch(/^(game:[a-z0-9-]+|job:\S+|video:https?:\/\/\S+)$/);
    }
  });
});

describe('გამოსვლების კალენდარი (src/data/releases.json)', () => {
  it('ფაილი სწორია: უნიკალური თამაშები, თარიღი, https სურათი, Steam-ის ბმული', async () => {
    const { validateReleases } = await import('../../scripts/lib/releases.mjs');
    expect(validateReleases(json('src/data/releases.json'))).toEqual([]);
  });
});
