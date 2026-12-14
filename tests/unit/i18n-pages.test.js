// ეტაპი 2B: საჯარო გვერდების ბიბლიოთეკები ინგლისურად (ენა პარამეტრად გადაეცემა) და ქართული ნაგულისხმევი უცვლელია.
import { describe, it, expect } from 'vitest';
import ka from '../../src/i18n/ka.js';
import { locale } from '../../src/i18n/index.js';
import { KINDS as EVENT_KINDS, REPORT_NAMES, kindName, reportName, explain as explainEvent, dateRange } from '../../src/lib/events.js';
import { KINDS as POST_KINDS, ago, explain as explainPost } from '../../src/lib/posts.js';
import { LEVELS } from '../../src/lib/levels.js';
import { sumTiles, computeSummary } from '../../src/lib/finance-core.js';
import { shortMoney } from '../../src/lib/donation.js';
import { filterChips, countNoun, demoNote, matchText } from '../../src/lib/publisher-view.js';
import { publisherCard } from '../../src/lib/publisher-dom.js';
import { JOIN_T, ANSWER_T, MANAGE_T, tr } from '../../src/lib/publisher-texts.js';
import goals from '../../src/data/goals.json';

const EN = locale('en');
const GEO = /[Ⴀ-ჿ]/;

describe('ლექსიკონი ემთხვევა ბიბლიოთეკების ქართულ სიებს', () => {
  it('ივენთის ტიპები, ანგარიშის მდგომარეობები, პოსტის ტიპები, დონეები', () => {
    for (const [k, v] of Object.entries(EVENT_KINDS)) expect(ka[`ev.kind.${k}`]).toBe(v);
    for (const [k, v] of Object.entries(REPORT_NAMES)) expect(ka[`ev.report.${k}`]).toBe(v);
    for (const [k, v] of Object.entries(POST_KINDS)) expect(ka[`post.kind.${k}`]).toBe(v);
    LEVELS.forEach((l, i) => expect(ka[`level.${i + 1}`]).toBe(l.name));
  });
});

describe('ინგლისურად ქართული არ ჩანს', () => {
  it('ივენთები', () => {
    expect(kindName('jam', EN)).toBe('Game jam');
    expect(kindName('jam')).toBe('ჯემი');
    expect(reportName('open', EN)).toBe('Open report');
    expect(explainEvent({ message: 'not signed in' }, EN)).not.toMatch(GEO);
    expect(explainEvent({ message: '???' }, EN)).not.toMatch(GEO);
    expect(dateRange({ starts_on: '2026-12-20', ends_on: '2026-12-21' }, 'en')).not.toMatch(GEO);
  });
  it('კომენტარები', () => {
    const now = Date.parse('2026-12-14T12:00:00Z');
    expect(ago(now - 5 * 60e3, now, EN)).not.toMatch(GEO);
    expect(ago(now - 3 * 3600e3, now, EN)).not.toMatch(GEO);
    expect(explainPost({ message: 'whatever' }, EN)).not.toMatch(GEO);
  });
  it('ფინანსების ფილები', () => {
    expect(sumTiles(computeSummary([]), shortMoney, EN)[0]).toMatchObject({ label: 'Balance', sub: 'No entries yet' });
    const tiles = sumTiles(computeSummary([{ id: 'a', date: '2026-12-01', type: 'income', amount: 5, currency: 'USD', goal: 'site-upkeep' }]), shortMoney, EN);
    expect(tiles[0].label).toBe('Balance, dollars');
    for (const tile of tiles) expect(`${tile.label} ${tile.sub}`).not.toMatch(GEO);
  });
  it('გამომცემლები', () => {
    expect(filterChips({ genre: 'Puzzle', stage: 'demo' }, 'en').map((c) => c.aria)).toEqual(['Genre: Puzzle — remove', 'Stage: Demo — remove']);
    expect(countNoun(6, 'en')).toBe('of 6 publishers');
    expect(countNoun(6)).toBe('გამომცემელი 6-დან');
    expect(demoNote([{ is_demo: true }], 'en')).toMatch(/^All entries are demos/);
    expect(demoNote([{ is_demo: true }, {}], 'en')).toMatch(/Demo/);
    const m = { total: 2, publishers: 3, games: [{ slug: 'g1', count: 3 }] };
    expect(matchText(m, {}, 'en').lead).toBe('Your 1 game matches 3 publishers.');
    expect(matchText({ total: 1, publishers: 0, games: [] }, {}, 'en').lead).not.toMatch(GEO);
  });
  it('გამომცემლის ფორმების ტექსტი: ყველა გასაღები ორ ენაზე', () => {
    for (const dict of [JOIN_T, ANSWER_T, MANAGE_T]) {
      for (const [k, v] of Object.entries(dict)) {
        if (!Array.isArray(v)) continue; // MANAGE_T.done: ჩადგმული
        expect(v[1], k).toBeTruthy();
        if (!k.startsWith('genre.')) expect(v[1], k).not.toMatch(GEO);
      }
    }
    expect(tr(JOIN_T, 'en')('title')).toBe('Join as a publisher');
    expect(tr(JOIN_T, 'ka')('title')).toBe('დაემატე როგორც გამომცემელი');
  });
  it('მიზნების ინგლისური ტექსტი სრულია', () => {
    for (const g of goals) {
      for (const f of ['title', 'description', 'ifUnmet', 'surplus']) expect(g[`${f}En`], `${g.id}.${f}En`).toBeTruthy();
      expect(g.breakdownEn).toHaveLength(g.breakdown.length);
    }
  });
});

describe('ბარათი', () => {
  it('publisherCard: ეტიკეტები ენით, სახელი data-content-ით', () => {
    if (typeof document === 'undefined') return; // DOM მხოლოდ jsdom გარემოში
    const v = { name: 'Realfox', demo: true, genres: 'Puzzle', platforms: 'PC', stages: 'Demo', budget: 'x', hasBudget: true, offers: [], open: true, status: 'Open', how: 'Email', howAria: 'a' };
    const el = publisherCard(v, '#', 'en');
    expect(el.textContent).not.toMatch(GEO);
  });
});

describe('hrefLang: ბრაუზერში აწყობილი ბმული ინგლისური გვერდიდან', () => {
  const doc = (lang) => ({ documentElement: { lang } });
  it('ქართულ (უთარგმნელ) გვერდზე „ka“, ინგლისურზე და ქართული გვერდიდან არაფერი', async () => {
    const { hrefLang } = await import('../../src/i18n/client.js');
    expect(hrefLang('/profile/', doc('en'))).toBe('ka');
    expect(hrefLang('/ggi/login/', doc('en'))).toBe('ka');
    expect(hrefLang('/en/events/view/', doc('en'))).toBeNull();
    expect(hrefLang('/ggi/en/publishers/', doc('en'))).toBeNull();
    expect(hrefLang('/profile/', doc('ka'))).toBeNull();
  });
});
