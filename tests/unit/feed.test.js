import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import { strip, parseFeed, freshItems, newestFirst, slugify, draftFileName, draftMarkdown } from '../../scripts/lib/feed.mjs';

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
