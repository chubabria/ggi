// სიახლეების გვერდების წარმოდგენა: თემა, ქვედა ხაზი, გამოსვლის მოკლე ხაზი, საკითხავი დრო, მეზობელი ამბები.
import { describe, it, expect } from 'vitest';
import { TOPICS, topicOf, metaLine, recentReleases, readMinutes, neighbours, whenLabel, HOME_NEWS, HOME_GAMES } from '../../src/lib/news-view.js';
import { kaParts } from '../../src/lib/ka.js';

describe('kaParts: დღე და საათი საქართველოს დროით', () => {
  it('საღამოს UTC უკვე მეორე დღეა', () => {
    expect(kaParts('2026-12-09T20:40:11.851Z')).toEqual({ key: '2026-12-10', day: '10 დეკემბერი', time: '00:40' });
    expect(kaParts('2026-12-08T14:19:00Z')).toEqual({ key: '2026-12-08', day: '8 დეკემბერი', time: '18:19' });
    expect(kaParts(new Date('2026-12-31T21:05:00Z'))).toEqual({ key: '2027-01-01', day: '1 იანვარი', time: '01:05' });
  });
  it('მხოლოდ დღეს საათი არ აქვს; ცუდი მნიშვნელობა ცარიელია', () => {
    expect(kaParts('2026-12-09')).toEqual({ key: '2026-12-09', day: '9 დეკემბერი', time: '' });
    for (const bad of ['', 'გუშინ', undefined, NaN]) expect(kaParts(bad)).toEqual({ key: '', day: '', time: '' });
  });
});

describe('თემა', () => {
  it('ოთხი თემაა, თითოს სახელი, ჩანართის სახელი და ორი ფერი აქვს', () => {
    expect(Object.keys(TOPICS)).toEqual(['georgia', 'world', 'release', 'piracy']);
    for (const t of Object.values(TOPICS)) {
      expect(t.label && t.tab).toBeTruthy();
      expect(t.color).toMatch(/^#[0-9A-F]{6}$/);
      expect(t.ink).toMatch(/^#[0-9A-F]{6}$/);
    }
    expect(TOPICS.release.label).toBe('გამოსვლა');
    expect(TOPICS.release.tab).toBe('გამოსვლები');
  });
  it('უცნობი თემა ქართულად ითვლება (როგორც სქემაში)', () => {
    expect(topicOf('world')).toBe(TOPICS.world);
    expect(topicOf('toString')).toBe(TOPICS.georgia);
    expect(topicOf(undefined)).toBe(TOPICS.georgia);
  });
});

describe('ამბის ქვედა ხაზი', () => {
  it('წყარო, საათი და AI ნიშანი', () => {
    expect(metaLine({ sourceName: 'Eurogamer', date: '2026-12-09T20:19:10Z', ai: true })).toBe('· Eurogamer · 00:19 · AI გადმოცემა');
  });
  it('საკუთარ ამბავს წყარო და AI ნიშანი არ აქვს', () => {
    expect(metaLine({ date: '2026-12-08T10:00:00Z', ai: false })).toBe('· 14:00');
    expect(metaLine({ sourceName: 'X', date: '2026-12-08', ai: false })).toBe('');
    expect(metaLine()).toBe('');
  });
});

describe('ახალი გამოსვლები კალენდრიდან', () => {
  const list = [
    { id: '1', name: 'Old', date: '2026-12-01', released: true, price: '$6.39', image: 'https://x.test/a.jpg', url: 'https://store.steampowered.com/app/1/' },
    { id: '2', name: 'Soon', date: '2026-12-20', released: false, url: 'https://store.steampowered.com/app/2/' },
    { id: '3', name: 'New B', date: '2026-12-09', released: true, url: 'https://store.steampowered.com/app/3/' },
    { id: '4', name: 'New A', date: '2026-12-09', released: true, price: 'უფასო', url: 'https://store.steampowered.com/app/4/' },
    { id: '5', name: 'Month only', date: '2026-12', released: true },
    null,
  ];
  it('მხოლოდ გამოსულები, ახლიდან ძველისკენ; ტოლ თარიღზე სახელით', () => {
    expect(recentReleases(list).map((r) => r.id)).toEqual(['4', '3', '1']);
  });
  it('ხაზში თარიღი და ფასია; ფასის გარეშე მხოლოდ თარიღი', () => {
    const [a, b, c] = recentReleases(list);
    expect(a).toEqual({ id: '4', name: 'New A', url: 'https://store.steampowered.com/app/4/', image: '', sub: '9 დეკემბერი · უფასო' });
    expect(b.sub).toBe('9 დეკემბერი');
    expect(c.sub).toBe('1 დეკემბერი · $6.39');
    expect(c.image).toBe('https://x.test/a.jpg');
  });
  it('ლიმიტი და ცარიელი შეყვანა', () => {
    expect(recentReleases(list, 2)).toHaveLength(2);
    expect(recentReleases(null)).toEqual([]);
    expect(recentReleases([])).toEqual([]);
  });
});

describe('როდის გამოქვეყნდა (მთავარი გვერდი)', () => {
  const p = kaParts(new Date('2026-12-09T17:51:00Z')); // საქართველოში 9 დეკემბერი, 21:51
  it('დღეს: მხოლოდ საათი', () => expect(whenLabel(p, '2026-12-09')).toBe('21:51'));
  it('გუშინ: „გუშინ“ და საათი', () => expect(whenLabel(p, '2026-12-10')).toBe('გუშინ, 21:51'));
  it('უფრო ადრე: დღე და საათი', () => expect(whenLabel(p, '2026-12-12')).toBe('9 დეკემბერი, 21:51'));
  it('თვის და წლის საზღვარზეც გუშინია', () => {
    expect(whenLabel(kaParts(new Date('2026-12-31T10:00:00Z')), '2027-01-01')).toBe('გუშინ, 14:00');
    expect(whenLabel(kaParts(new Date('2027-02-28T10:00:00Z')), '2027-03-01')).toBe('გუშინ, 14:00');
  });
  it('UTC-ით წინა დღე, საქართველოში დღევანდელი: დღევანდელად ითვლება', () => {
    expect(whenLabel(kaParts(new Date('2026-12-09T20:19:00Z')), '2026-12-10')).toBe('00:19');
  });
  it('მომავლის თარიღი ან უცნობი დღე: სრული თარიღი, „გუშინ“ არასდროს', () => {
    expect(whenLabel(p, '2026-12-08')).toBe('9 დეკემბერი, 21:51');
    expect(whenLabel(p, '')).toBe('9 დეკემბერი, 21:51');
    expect(whenLabel(p, 'ხვალ')).toBe('9 დეკემბერი, 21:51');
  });
  it('მხოლოდ თარიღი (საათის გარეშე)', () => {
    const d = kaParts('2026-12-09');
    expect(whenLabel(d, '2026-12-09')).toBe('9 დეკემბერი');
    expect(whenLabel(d, '2026-12-10')).toBe('გუშინ');
  });
  it('ცარიელი შეყვანა არ ტყდება', () => {
    expect(whenLabel(null, '2026-12-10')).toBe('');
    expect(whenLabel(undefined)).toBe('');
  });
  it('მთავარზე ხუთი ამბავი და ოთხი თამაშია', () => { expect(HOME_NEWS).toBe(5); expect(HOME_GAMES).toBe(4); });
});

describe('საკითხავი დრო', () => {
  it('წუთში 200 სიტყვა, არანაკლებ ერთი წუთისა', () => {
    expect(readMinutes('')).toBe(1);
    expect(readMinutes('ერთი ორი სამი')).toBe(1);
    expect(readMinutes(Array(500).fill('სიტყვა').join(' '))).toBe(3);
  });
});

describe('მეზობელი ამბები', () => {
  const posts = [{ id: 'r1', data: { topic: 'release' } }, { id: 'w1', data: { topic: 'world' } }, { id: 'p1', data: { topic: 'piracy' } }];
  it('უფრო ახალი წინაა, უფრო ძველი შემდეგ', () => {
    expect(neighbours(posts, 'w1')).toEqual({ newer: posts[0], older: posts[2] });
    expect(neighbours(posts, 'r1')).toEqual({ newer: null, older: posts[1] });
    expect(neighbours(posts, 'p1')).toEqual({ newer: posts[1], older: null });
    expect(neighbours(posts, 'არ-არის')).toEqual({ newer: null, older: null });
  });
});
