import { describe, it, expect } from 'vitest';
import { steamAppId, appStoreId, googlePlayId, parseSteamReviews, parseSteamDetails, parseAppStore, parseGooglePlay, mergeStats, validateStats } from '../../scripts/lib/stats.mjs';
import { ratingLabel, ratingTone, storeSummary } from '../../src/lib/stats.js';
import { gameFacets } from '../../src/lib/facets.js';

describe('მაღაზიის იდენტიფიკატორი ბმულიდან', () => {
  it('Steam', () => {
    expect(steamAppId('https://store.steampowered.com/app/4487100/')).toBe('4487100');
    expect(steamAppId('https://store.steampowered.com/app/3713680/Plague_Doctor/?curator_clanid=1')).toBe('3713680');
    expect(steamAppId('https://store.steampowered.com/curator/45607140')).toBeNull();
    expect(steamAppId('https://evil.example/store.steampowered.com/app/1/')).toBeNull();
    expect(steamAppId(undefined)).toBeNull();
  });
  it('App Store', () => {
    expect(appStoreId('https://apps.apple.com/us/app/escape-vortex/id1349113594')).toBe('1349113594');
    expect(appStoreId('https://play.google.com/store/apps/details?id=com.x')).toBeNull();
  });
});

describe('Steam-ის რევიუები', () => {
  it('ითვლის პროცენტს დადებითი/უარყოფითიდან', () => {
    expect(parseSteamReviews({ success: 1, query_summary: { total_positive: 703, total_negative: 101, total_reviews: 804 } }))
      .toEqual({ total: 804, positive: 703, percent: 87 });
  });
  it('რევიუების გარეშე პროცენტი არ არსებობს', () => {
    expect(parseSteamReviews({ success: 1, query_summary: { total_positive: 0, total_negative: 0 } })).toEqual({ total: 0, positive: 0, percent: null });
  });
  it('გაფუჭებულ პასუხზე null', () => {
    for (const bad of [null, {}, { success: 0 }, { success: 1 }, { success: 1, query_summary: { total_positive: -1, total_negative: 2 } }, { success: 1, query_summary: { total_positive: '5', total_negative: 1 } }]) {
      expect(parseSteamReviews(bad)).toBeNull();
    }
  });
});

describe('Steam-ის ფასი და პლატფორმები', () => {
  it('ფასიანი თამაში', () => {
    const json = { 10: { success: true, data: { is_free: false, price_overview: { final_formatted: '$4.99' }, platforms: { windows: true, mac: false, linux: true }, release_date: { coming_soon: false } } } };
    expect(parseSteamDetails(json, '10')).toEqual({ free: false, price: '$4.99', platforms: ['Windows', 'Linux'], comingSoon: false });
  });
  it('უფასო თამაში', () => {
    expect(parseSteamDetails({ 10: { success: true, data: { is_free: true, platforms: { windows: true } } } }, '10')).toEqual({ free: true, platforms: ['Windows'] });
  });
  it('გამოუსვლელ თამაშს ფასი უცნობი აქვს (free ველი არ ჩნდება)', () => {
    const r = parseSteamDetails({ 10: { success: true, data: { is_free: false, platforms: { windows: true }, release_date: { coming_soon: true } } } }, '10');
    expect(r).toEqual({ platforms: ['Windows'], comingSoon: true });
  });
  it('წარუმატებელ პასუხზე null', () => {
    expect(parseSteamDetails({ 10: { success: false } }, '10')).toBeNull();
    expect(parseSteamDetails({}, '10')).toBeNull();
    expect(parseSteamDetails(null, '10')).toBeNull();
  });
});

describe('App Store', () => {
  it('შეფასება და რაოდენობა', () => {
    expect(parseAppStore({ results: [{ averageUserRating: 4.4567, userRatingCount: 2075, price: 0, formattedPrice: 'Free' }] })).toEqual({ total: 2075, rating: 4.5, free: true });
  });
  it('ფასიანი აპი', () => {
    expect(parseAppStore({ results: [{ userRatingCount: 0, price: 1.99, formattedPrice: '$1.99' }] })).toEqual({ total: 0, free: false, price: '$1.99' });
  });
  it('ვერ მოიძებნა', () => {
    expect(parseAppStore({ results: [] })).toBeNull();
    expect(parseAppStore(null)).toBeNull();
  });
});

describe('შერწყმა', () => {
  const old = { a: { store: 'steam', total: 1, checked: '2026-01-01' }, gone: { store: 'steam', total: 9, checked: '2026-01-01' } };
  it('ახალი ცვლის ძველს, ვერ წაკითხული რჩება, წაშლილი თამაში ქრება', () => {
    const merged = mergeStats(old, { b: { store: 'steam', total: 5, checked: '2026-02-01' } }, ['b', 'a', 'c']);
    expect(Object.keys(merged)).toEqual(['a', 'b']);
    expect(merged.a.total).toBe(1);
    expect(mergeStats(old, { a: { store: 'steam', total: 2, checked: '2026-02-01' } }, ['a']).a.total).toBe(2);
  });
});

describe('შემოწმება', () => {
  const ok = { a: { store: 'steam', total: 10, positive: 9, percent: 90, checked: '2026-12-08' } };
  it('სწორი ფაილი', () => expect(validateStats(ok, new Set(['a']))).toEqual([]));
  it('იჭერს შეცდომებს', () => {
    expect(validateStats(ok, new Set(['x']))).toHaveLength(1);
    expect(validateStats({ a: { store: 'gog', checked: 'გუშინ', total: -1, percent: 140, rating: 7 } }, new Set(['a']))).toHaveLength(5);
    expect(validateStats({ a: { store: 'steam', checked: '2026-12-08', total: 1, positive: 3 } }, new Set(['a']))).toHaveLength(1);
    expect(validateStats([], new Set())).toHaveLength(1);
  });
});

describe('წარწერა საიტზე', () => {
  it('Steam', () => {
    expect(ratingLabel({ store: 'steam', total: 4660, positive: 3935, percent: 84 })).toBe('Steam: 84% დადებითი · 4 660 რევიუ');
    expect(ratingTone({ store: 'steam', total: 4660, percent: 84 })).toBe('good');
    expect(ratingTone({ store: 'steam', total: 50, percent: 55 })).toBe('mid');
    expect(ratingTone({ store: 'steam', total: 50, percent: 20 })).toBe('bad');
  });
  it('App Store', () => {
    expect(ratingLabel({ store: 'appstore', total: 2075, rating: 4.5 })).toBe('App Store: 4.5 / 5 · 2 075 შეფასება');
    expect(ratingTone({ store: 'appstore', total: 2075, rating: 4.5 })).toBe('good');
  });
  it('რევიუების გარეშე წარწერა არ ჩანს; ცოტა რევიუზე ფერი ნეიტრალურია', () => {
    expect(ratingLabel({ store: 'steam', total: 0, percent: null })).toBeNull();
    expect(ratingLabel(null)).toBeNull();
    expect(ratingTone({ store: 'steam', total: 3, percent: 100 })).toBe('');
  });
});

describe('ფილტრი მაღაზიის მონაცემებით', () => {
  it('მაღაზიის ფასი და პლატფორმა ხელით ჩაწერილს ცვლის', () => {
    const f = gameFacets({ free: false, priceUnknown: true, platforms: ['Windows'], status: 'released' }, { free: true, platforms: ['Windows', 'Linux'] });
    expect(f.price).toEqual(['free']);
    expect(f.platform).toEqual(['Windows', 'Linux']);
  });
  it('მონაცემის გარეშე რჩება ხელით ჩაწერილი', () => {
    expect(gameFacets({ free: true, platforms: ['Android'], status: 'released' }, null)).toMatchObject({ price: ['free'], platform: ['Android'] });
    expect(gameFacets({ priceUnknown: true, status: 'released' }, { platforms: [] })).toMatchObject({ price: [], platform: [] });
  });
});

describe('Google Play', () => {
  const page = (ld) => `<html><script type="application/ld+json" nonce="x">${JSON.stringify(ld)}</script><script type="application/ld+json">{broken</script></html>`;
  it('იდენტიფიკატორი ბმულიდან', () => {
    expect(googlePlayId('https://play.google.com/store/apps/details?id=com.merge.builder.puzzle2048')).toBe('com.merge.builder.puzzle2048');
    expect(googlePlayId('https://play.google.com/store/apps/details?id=a%26b')).toBeNull();
    expect(googlePlayId('https://evil.example/store/apps/details?id=com.x')).toBeNull();
    expect(googlePlayId('არა-ბმული')).toBeNull();
  });
  it('შეფასება და რაოდენობა სტრუქტურირებული მონაცემიდან', () => {
    const ld = { '@type': 'SoftwareApplication', aggregateRating: { ratingValue: '4.3721', ratingCount: '4665' }, offers: [{ price: '0', priceCurrency: 'USD' }] };
    expect(parseGooglePlay(page(ld))).toEqual({ total: 4665, rating: 4.4, free: true });
  });
  it('შეფასების გარეშე აპი', () => {
    expect(parseGooglePlay(page({ '@type': 'SoftwareApplication', offers: [{ price: '0', priceCurrency: 'USD' }] }))).toEqual({ total: 0, free: true });
  });
  it('ფასიანი აპი', () => {
    expect(parseGooglePlay(page({ '@type': 'SoftwareApplication', offers: [{ price: '2.99', priceCurrency: 'USD' }] }))).toEqual({ total: 0, free: false, price: '$2.99' });
  });
  it('სხვა გვერდი ან გაფუჭებული მონაცემი', () => {
    expect(parseGooglePlay('<html>captcha</html>')).toBeNull();
    expect(parseGooglePlay(page({ '@type': 'Organization' }))).toBeNull();
    expect(parseGooglePlay(null)).toBeNull();
  });
  it('წარწერა', () => {
    expect(ratingLabel({ store: 'googleplay', total: 4665, rating: 4.4 })).toBe('Google Play: 4.4 / 5 · 4 665 შეფასება');
  });
});

describe('Steam-ის დამატებითი ველები', () => {
  it('გამომცემელი, თარიღი და მხოლოდ https სკრინშოტები (მაქს. 3)', () => {
    const shot = (n, proto = 'https') => ({ path_thumbnail: `${proto}://cdn.example/t${n}.jpg`, path_full: `${proto}://cdn.example/f${n}.jpg` });
    const json = { 7: { success: true, data: { publishers: ['Pub'], release_date: { coming_soon: false, date: 'Jun 23, 2026' }, screenshots: [shot(1), shot(2, 'http'), shot(3), shot(4), shot(5)] } } };
    const r = parseSteamDetails(json, '7');
    expect(r.publisher).toBe('Pub');
    expect(r.released).toBe('Jun 23, 2026');
    expect(r.shots.map((x) => x.thumb)).toEqual(['https://cdn.example/t1.jpg', 'https://cdn.example/t3.jpg', 'https://cdn.example/t4.jpg']);
  });
  it('გამოუსვლელ თამაშს გამოშვების თარიღი არ ეწერება', () => {
    expect(parseSteamDetails({ 7: { success: true, data: { release_date: { coming_soon: true, date: 'Coming soon' } } } }, '7').released).toBeUndefined();
  });
  it('შემოწმება იჭერს არა-https სკრინშოტს', () => {
    expect(validateStats({ a: { store: 'steam', checked: '2026-12-08', shots: [{ thumb: 'http://x/t.jpg', full: 'https://x/f.jpg' }] } }, new Set(['a']))).toHaveLength(1);
  });
});

describe('თამაშის გვერდის შეჯამება', () => {
  it('Steam', () => {
    expect(storeSummary({ store: 'steam', total: 3, positive: 2, percent: 67 })).toEqual({ short: '67% დადებითი · 3 რევიუ', big: '67%', bigNote: 'დადებითი · სულ 3 რევიუ', fill: 67, aria: '2 დადებითი, 1 უარყოფითი' });
  });
  it('შეფასება 5-დან', () => {
    expect(storeSummary({ store: 'googleplay', total: 4665, rating: 4.4 })).toMatchObject({ short: '4.4 / 5 · 4 665 შეფასება', big: '4.4', fill: 88 });
  });
  it('რევიუების გარეშე ბლოკი არ ჩანს', () => {
    expect(storeSummary({ store: 'steam', total: 0, percent: null })).toBeNull();
    expect(storeSummary({ store: 'googleplay', total: 0 })).toBeNull();
    expect(storeSummary(null)).toBeNull();
  });
});
