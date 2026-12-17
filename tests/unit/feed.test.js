import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import { strip, parseFeed, freshItems, newestFirst, slugify, draftFileName, draftMarkdown, englishBody } from '../../scripts/lib/feed.mjs';
import { Draft, SYSTEM, userMessage } from '../../scripts/lib/news-draft.mjs';

const fx = (name) => fs.readFileSync(new URL(`../fixtures/${name}`, import.meta.url), 'utf8');

describe('ტექსტის გასუფთავება', () => {
  it('აშორებს ტეგებს და ასწორებს სიმბოლოებს', () => {
    expect(strip('<p>A&nbsp;&amp;  B</p>\n<br/>it&#8217;s')).toBe('A & B it’s');
  });
  it('ცარიელზე ცარიელს აბრუნებს', () => { expect(strip()).toBe(''); expect(strip(null)).toBe(''); });
  it('დაშიფრული ტეგი ტეგად არ იქცევა', () => {
    expect(strip('&amp;lt;script&amp;gt;')).not.toContain('<script');
  });
});

describe('RSS', () => {
  const items = parseFeed(fx('rss.xml'), 'Src');
  it('უვარგის ჩანაწერებს ყრის (თარიღის, სათაურის გარეშე, არა-http ბმული)', () => {
    expect(items.map((i) => i.url)).toEqual(['https://example.com/a', 'https://example.com/b']);
  });
  it('სათაურსა და აღწერას ასუფთავებს', () => {
    expect(items[0].title).toBe('Studio & Publisher sign deal');
    expect(items[0].description).toContain('First paragraph.');
    expect(items[0].description).not.toMatch(/<|script>/);
    expect(items[0].source).toBe('Src');
    expect(items[0].date.toISOString()).toBe('2026-12-08T10:00:00.000Z');
  });
  it('ერთჩანაწერიანი არხიც იკითხება', () => {
    expect(parseFeed(fx('rss-single.xml'), 'S')).toHaveLength(1);
  });
  it('აღწერა 1500 სიმბოლოზე იჭრება', () => {
    const xml = `<rss><channel><item><title>T</title><link>https://e.com/x</link><description>${'a'.repeat(5000)}</description><pubDate>Tue, 08 Dec 2026 10:00:00 GMT</pubDate></item></channel></rss>`;
    expect(parseFeed(xml, 'S')[0].description).toHaveLength(1500);
  });
});

describe('Atom', () => {
  const items = parseFeed(fx('atom.xml'), 'Src');
  it('იღებს alternate ბმულს და არა self-ს', () => {
    expect(items.map((i) => i.url)).toEqual(['https://example.com/atom-1', 'https://example.com/atom-2']);
  });
  it('published-ს ანიჭებს უპირატესობას updated-ზე', () => {
    expect(items[1].date.toISOString()).toBe('2026-12-07T09:00:00.000Z');
  });
  it('summary/content ტექსტად გადმოაქვს', () => {
    expect(items[0].description).toBe('Summary text');
    expect(items[1].description).toBe('Body');
  });
});

describe('უვარგისი შემავალი', () => {
  it('ცარიელი ან უცხო XML ცარიელ სიას იძლევა', () => {
    expect(parseFeed('', 'S')).toEqual([]);
    expect(parseFeed('<html><body>404</body></html>', 'S')).toEqual([]);
  });
});

describe('ახალი ჩანაწერების შერჩევა', () => {
  const items = parseFeed(fx('rss.xml'), 'Src');
  const cutoff = Date.parse('2026-12-07T00:00:00Z');
  it('ძველს და უკვე ნანახს გამოტოვებს', () => {
    expect(freshItems(items, { seen: new Set(), cutoff })).toHaveLength(1);
    expect(freshItems(items, { seen: new Set(['https://example.com/a']), cutoff })).toHaveLength(0);
  });
  it('წყაროზე ლიმიტს იცავს', () => {
    expect(freshItems(items, { seen: new Set(), cutoff: 0, max: 1 })).toHaveLength(1);
  });
  it('ახლიდან ძველისკენ ალაგებს და ჭრის', () => {
    const out = newestFirst([...items].reverse(), 1);
    expect(out).toHaveLength(1);
    expect(out[0].url).toBe('https://example.com/a');
  });
});

describe('დრაფტის ფაილი', () => {
  const item = { source: 'Src "X"', url: 'https://example.com/a?x=1&y=2', title: 'Héllo, Wörld: GTA 6!', date: new Date('2026-12-08T10:00:00Z') };
  const d = { title: 'სათაური: "ციტატა"', summary: 'შეჯამება\nორ ხაზზე', body: '  ტექსტი.  ', tags: ['a', 'b', 'c', 'd'] };

  it('ფაილის სახელი უსაფრთხოა', () => {
    expect(draftFileName(item)).toBe('2026-12-08-hello-world-gta-6.md');
    expect(slugify('../../etc/passwd')).toBe('etc-passwd');
    expect(slugify('ქართული სათაური')).toBe('news');
    expect(slugify('a'.repeat(200))).toHaveLength(60);
    expect(slugify(`${'a'.repeat(59)} b`)).not.toMatch(/-$/);
  });

  it('ყოველთვის დრაფტია, AI-დ მონიშნული, წყაროთი', () => {
    const md = draftMarkdown(item, d);
    expect(md).toContain('\ndraft: true\n');
    expect(md).toContain('\nai: true\n');
    expect(md).toContain('sourceUrl: "https://example.com/a?x=1&y=2"');
    expect(md.endsWith('\nტექსტი.\n')).toBe(true);
  });

  it('ბრჭყალები და ახალი ხაზი frontmatter-ს ვერ ტეხს და თეგები 3-ზე იჭრება', () => {
    const md = draftMarkdown(item, { ...d, title: 'x"\ndraft: false\ny: "' });
    const front = md.split('---')[1];
    expect(front.match(/^draft:/gm)).toHaveLength(1);
    expect(front).toContain('draft: true');
    expect(md).toContain('tags: ["a","b","c"]');
  });
});

// scripts/fetch-news.mjs: ერთი API გამოძახება აბრუნებს ქართულ და ინგლისურ ვერსიას. API-ს ნაცვლად აქ მისი პასუხია.
describe('fetch-news: ქართული და ინგლისური ერთ პასუხში', () => {
  const item = { source: 'Eurogamer', url: 'https://example.com/a', title: 'Studio ships a demo', description: 'The demo is out on Steam.', date: new Date('2026-12-08T10:00:00Z') };
  const reply = {
    skip: false, title: 'სტუდიამ დემო გამოუშვა', summary: 'დემო Steam-ზეა.', body: 'სტუდიამ დემო Steam-ზე გამოუშვა.', tags: ['Steam'],
    titleEn: 'Studio releases a demo', summaryEn: 'The demo is on Steam.', bodyEn: 'The studio has released a demo on Steam.\n\nIt is available now.',
  };
  it('სქემა ინგლისურ ველებს ითხოვს', () => {
    expect(Draft.parse(reply)).toEqual(reply);
    for (const k of ['titleEn', 'summaryEn', 'bodyEn']) expect(Draft.safeParse({ ...reply, [k]: undefined }).success, k).toBe(false);
  });
  it('ინსტრუქცია ინგლისურ ვერსიას ითხოვს; წყარო მონაცემად გადაეცემა', () => {
    expect(SYSTEM).toMatch(/titleEn, summaryEn, bodyEn/);
    expect(SYSTEM).toMatch(/2–3 აბზაცი/);
    expect(userMessage(item)).toBe('წყარო: Eurogamer\nსათაური: Studio ships a demo\nაღწერა: The demo is out on Steam.');
  });
  it('დრაფტში titleEn და summaryEn, ინგლისური ტექსტი ცალკე ფაილში', () => {
    const md = draftMarkdown(item, reply);
    expect(md).toContain('titleEn: "Studio releases a demo"\nsummaryEn: "The demo is on Steam."');
    expect(md).toContain('draft: true');
    expect(md).not.toContain('It is available now.');
    expect(englishBody(reply)).toBe('The studio has released a demo on Steam.\n\nIt is available now.\n');
    expect(draftMarkdown(item, { ...reply, titleEn: '', summaryEn: undefined })).not.toMatch(/En:/);
  });
});
