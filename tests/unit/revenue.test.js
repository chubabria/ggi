import { describe, it, expect } from 'vitest';
import { estimate, round2, usd, span, MODEL, NET_SHARE } from '../../src/lib/revenue.js';
import { parseSteamDetails, validateStats } from '../../scripts/lib/stats.mjs';

const steam = (x = {}) => ({ store: 'steam', total: 158, positive: 106, percent: 67, bought: 142, basePrice: 9.99, price: '$4.99', free: false, comingSoon: false, checked: '2026-12-08', ...x });

describe('დამრგვალება ორ მნიშვნელოვან ციფრამდე', () => {
  it('ამრგვალებს', () => {
    expect(round2(7123)).toBe(7100);
    expect(round2(2840)).toBe(2800);
    expect(round2(56743.2)).toBe(57000);
    expect(round2(995)).toBe(1000);
    expect(round2(47)).toBe(47);
    expect(round2(4.6)).toBe(5);
  });
  it('ნული და უაზრო მნიშვნელობა ნულია', () => {
    for (const bad of [0, -5, NaN, undefined, null]) expect(round2(bad)).toBe(0);
  });
});

describe('გაყიდვებისა და შემოსავლის შეფასება', () => {
  it('ითვლის Steam-ზე მყიდველების რევიუებიდან და სრული ფასიდან, არა ფასდაკლებულიდან', () => {
    const e = estimate(steam());
    expect(e.reviews).toBe(142);
    expect(e.price).toBe(9.99);
    expect(e.buyersOnly).toBe(true);
    expect(e.copies).toEqual({ low: 2800, mid: 4300, high: 7100 });      // 142 × 20 / 30 / 50
    expect(e.gross).toEqual({ low: 14000, mid: 28000, high: 57000 });     // ასლები × 9.99 × 0.5 / 0.65 / 0.8
    expect(e.net).toEqual({ low: 8900, mid: 17000, high: 36000 });        // × 0.9 × 0.7
  });
  it('დიაპაზონი ყოველთვის ზრდადია და წმინდა შემოსავალი გადახდილზე ნაკლებია', () => {
    for (const reviews of [10, 37, 142, 804, 25000]) {
      const e = estimate(steam({ bought: reviews, total: reviews }));
      for (const k of ['copies', 'gross', 'net']) expect(e[k].low <= e[k].mid && e[k].mid <= e[k].high, `${k} ${reviews}`).toBe(true);
      for (const k of ['low', 'mid', 'high']) expect(e.net[k]).toBeLessThan(e.gross[k]);
    }
  });
  it('გასაღებით გააქტიურებულთა რევიუები არ ითვლება: 601 რევიუდან მხოლოდ 135 მყიდველია', () => {
    const e = estimate(steam({ total: 601, bought: 135, basePrice: 4.99 }));
    expect(e.reviews).toBe(135);
    expect(e.copies.high).toBe(6800);
  });
  it('მყიდველების რიცხვის გარეშე ყველა რევიუს ეყრდნობა და ამას აღნიშნავს', () => {
    const e = estimate(steam({ bought: undefined }));
    expect(e.reviews).toBe(158);
    expect(e.buyersOnly).toBe(false);
  });
  it('სრული ფასის გარეშე ძველ ჩანაწერში ფასის წარწერას კითხულობს', () => {
    expect(estimate(steam({ basePrice: undefined, price: '$4.99' })).price).toBe(4.99);
    expect(estimate(steam({ basePrice: undefined, price: '4,99€' }))).toBeNull();
    expect(estimate(steam({ basePrice: undefined, price: undefined }))).toBeNull();
  });
  it('ცოტა რევიუზე არ ითვლის; 50-ზე ნაკლებზე ამბობს, რომ უხეშია', () => {
    expect(estimate(steam({ bought: MODEL.minReviews - 1 }))).toBeNull();
    expect(estimate(steam({ bought: MODEL.minReviews })).shaky).toBe(true);
    expect(estimate(steam({ bought: MODEL.shakyBelow - 1 })).shaky).toBe(true);
    expect(estimate(steam({ bought: MODEL.shakyBelow })).shaky).toBe(false);
  });
  it('უფასო, გამოუსვლელ და არა-Steam თამაშზე შეფასება არ არსებობს', () => {
    expect(estimate(steam({ free: true }))).toBeNull();
    expect(estimate(steam({ comingSoon: true }))).toBeNull();
    expect(estimate({ store: 'googleplay', total: 5000, rating: 4.5, free: true })).toBeNull();
    expect(estimate({ store: 'appstore', total: 5000, rating: 4.5, price: '$2.99', free: false })).toBeNull();
    for (const bad of [null, undefined, {}, { store: 'steam' }, steam({ bought: '142' , total: '158' })]) expect(estimate(bad)).toBeNull();
  });
  it('დაშვებები გონივრულ ფარგლებშია', () => {
    expect(MODEL.perReview.low).toBeLessThan(MODEL.perReview.mid);
    expect(MODEL.perReview.mid).toBeLessThan(MODEL.perReview.high);
    expect(MODEL.paid.high).toBeLessThanOrEqual(1);
    expect(NET_SHARE).toBeCloseTo(0.63, 5);
  });
});

describe('წარწერები', () => {
  it('თანხა და დიაპაზონი', () => {
    expect(usd(14000)).toBe('$14 000');
    expect(usd(640)).toBe('$640');
    expect(span({ low: 2800, high: 7100 })).toBe('2 800 – 7 100');
    expect(span({ low: 14000, high: 57000 }, usd)).toBe('$14 000 – $57 000');
  });
});

describe('მონაცემები შეფასებისთვის', () => {
  it('Steam-ის პასუხიდან იღებს სრულ ფასს, როცა ფასდაკლებაა', () => {
    const json = { 10: { success: true, data: { is_free: false, price_overview: { currency: 'USD', initial: 499, final: 49, final_formatted: '$0.49' } } } };
    expect(parseSteamDetails(json, '10')).toEqual({ free: false, price: '$0.49', basePrice: 4.99 });
  });
  it('სხვა ვალუტაში ან გაფუჭებულ ფასზე სრულ ფასს არ წერს', () => {
    const d = (po) => parseSteamDetails({ 10: { success: true, data: { price_overview: { final_formatted: 'x', ...po } } } }, '10');
    expect(d({ currency: 'EUR', initial: 499 }).basePrice).toBeUndefined();
    expect(d({ currency: 'USD', initial: 0 }).basePrice).toBeUndefined();
    expect(d({ currency: 'USD', initial: '499' }).basePrice).toBeUndefined();
    expect(d({ currency: 'USD' }).basePrice).toBeUndefined();
  });
  it('შემოწმება იჭერს არასწორ bought-სა და basePrice-ს', () => {
    const ok = { a: { store: 'steam', total: 10, positive: 8, percent: 80, bought: 9, basePrice: 4.99, checked: '2026-12-08' } };
    expect(validateStats(ok, new Set(['a']))).toEqual([]);
    expect(validateStats({ a: { ...ok.a, bought: 11 } }, new Set(['a'])).join()).toMatch(/bought/);
    expect(validateStats({ a: { ...ok.a, bought: 2.5 } }, new Set(['a'])).join()).toMatch(/bought/);
    expect(validateStats({ a: { ...ok.a, basePrice: 0 } }, new Set(['a'])).join()).toMatch(/basePrice/);
    expect(validateStats({ a: { ...ok.a, basePrice: '4.99' } }, new Set(['a'])).join()).toMatch(/basePrice/);
  });
});
