import { describe, it, expect } from 'vitest';
import { pointSources } from '../../src/lib/point-sources.js';

const keys = (rows) => rows.map((r) => [r.key, r.pts]);

describe('საიდან მოვიდა ქულები', () => {
  it('სხვისი პროფილი: საჯარო წყაროები ცალკე, დანარჩენი „სხვა“', () => {
    const rows = pointSources({ total: 80, reviews: 10, helpful: 10, awards: 5 });
    expect(keys(rows)).toEqual([['reviews', 50], ['helpful', 30], ['awards', 5]]); // 85 > 80: დარჩენილი არ არის
    expect(keys(pointSources({ total: 100, reviews: 2, helpful: 1, awards: 0 }))).toEqual([['other', 87], ['reviews', 10], ['helpful', 3]]);
  });

  it('საკუთარი პროფილი: ყველა წყარო ცნობილია, დარჩენილი პოსტების მოწონებებია', () => {
    const rows = pointSources({ total: 120, reviews: 6, helpful: 14, awards: 0, activity: 3, claims: 1, invites: 1, tests: 1 });
    expect(keys(rows)).toEqual([['helpful', 42], ['reviews', 30], ['tests', 15], ['claims', 15], ['likes', 5], ['invites', 10], ['activity', 3]].sort((a, b) => b[1] - a[1]));
    const likes = rows.find((r) => r.key === 'likes');
    expect(likes).toMatchObject({ label: 'მოწონებები პოსტებზე', how: '5 × 1', text: '+5' });
    expect(rows[0].width).toBe(100);
    expect(rows.find((r) => r.key === 'activity').width).toBe(7);
  });

  it('ერთი პირადი წყარო ვერ წავიკითხეთ: დარჩენილი „სხვა“-ა და არა მოწონებები', () => {
    const rows = pointSources({ total: 50, reviews: 2, helpful: 0, awards: 0, activity: 4, claims: null, invites: 0, tests: 0 });
    expect(keys(rows)).toEqual([['other', 36], ['reviews', 10], ['activity', 4]]);
  });

  it('ჯარიმა მინუსით ჩანს; ნულოვანი წყარო არ ჩანს; ზოლი მინიმუმ 3%', () => {
    const rows = pointSources({ total: 1000, reviews: 200, helpful: 0, awards: -10, activity: 0, claims: 0, invites: 0, tests: 0 });
    expect(rows.map((r) => [r.key, r.text, r.width])).toEqual([['reviews', '+1000', 100], ['likes', '+10', 3], ['awards', '−10', 3]]);
  });

  it('ქულა არ არის: ცარიელი სია', () => {
    expect(pointSources({ total: 0, reviews: 0, helpful: 0, awards: 0 })).toEqual([]);
    expect(pointSources({})).toEqual([]);
  });
});
