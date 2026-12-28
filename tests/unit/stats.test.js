import { describe, it, expect } from 'vitest';
import { steamAppId, appStoreId, googlePlayId, parseSteamReviews, parseSteamDetails, parseAppStore, parseGooglePlay, mergeStats, validateStats, carryDetails, steamAppUrl, DETAIL_KEYS, playtestsUrl, parseSteamPlaytests, playtestOf, PLAYTEST_MODES, steamAddonIds, parseSteamAddon, ADDONS_MAX } from '../../scripts/lib/stats.mjs';
import { ratingLabel, ratingTone, storeSummary, demoUrl, demoGames, steamPlaytest, steamPlaytestGames, PLAYTEST_MODE, addonsOf } from '../../src/lib/stats.js';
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

describe('დემო Steam-იდან', () => {
  const details = (demos) => ({ 10: { success: true, data: { is_free: false, demos } } });
  it('იღებს პირველი დემოს ნომერს; გამეორება და ცარიელი აღწერა არ უშლის', () => {
    expect(parseSteamDetails(details([{ appid: 3684420, description: '' }, { appid: 3684420, description: '' }]), '10').demo).toBe('3684420');
    expect(parseSteamDetails(details([{ appid: 1320480, description: 'The Way of Wrath Demo' }]), '10').demo).toBe('1320480');
  });
  it('დემოს გარეშე ან გაფუჭებულ სიაზე ველი არ ჩნდება', () => {
    for (const bad of [undefined, null, [], {}, 'yes', [{}], [{ appid: '123' }], [{ appid: -5 }], [{ appid: 1.5 }], [null], [{ appid: 0 }]]) {
      expect(parseSteamDetails(details(bad), '10'), JSON.stringify(bad)).not.toHaveProperty('demo');
    }
  });
  it('გაფუჭებულ ჩანაწერს ტოვებს და შემდეგ სწორს იღებს', () => {
    expect(parseSteamDetails(details([{ appid: 'javascript:alert(1)' }, { appid: 42 }]), '10').demo).toBe('42');
  });

  it('ბმული მხოლოდ ციფრებიანი ნომრიდან აეწყობა', () => {
    expect(steamAppUrl('3684420')).toBe('https://store.steampowered.com/app/3684420/');
    expect(steamAppUrl(42)).toBe('https://store.steampowered.com/app/42/');
    for (const bad of [null, undefined, '', '12a', '1/../x', ' 12', '12345678901', 'https://evil.example/']) expect(steamAppUrl(bad), String(bad)).toBeNull();
  });
  it('საიტის ბმული იგივეა და მხოლოდ Steam-ის თამაშზე', () => {
    expect(demoUrl({ store: 'steam', demo: '3684420' })).toBe(steamAppUrl('3684420'));
    for (const bad of [null, {}, { store: 'steam' }, { store: 'steam', demo: 3684420 }, { store: 'steam', demo: 'https://evil.example/' }, { store: 'steam', demo: '12"onclick="x' },
      { store: 'appstore', demo: '12' }, { demo: '12' }]) expect(demoUrl(bad), JSON.stringify(bad)).toBeNull();
  });

  it('შემოწმება იჭერს არასწორ დემოს', () => {
    const base = { store: 'steam', total: 1, positive: 1, percent: 100, checked: '2026-12-09' };
    expect(validateStats({ a: { ...base, demo: '3684420' } }, new Set(['a']))).toEqual([]);
    for (const demo of [3684420, 'abc', '', 'https://store.steampowered.com/app/1/', '1 2']) expect(validateStats({ a: { ...base, demo } }, new Set(['a'])), String(demo)).toHaveLength(1);
    expect(validateStats({ a: { store: 'appstore', total: 1, checked: '2026-12-09', demo: '12' } }, new Set(['a']))).toHaveLength(1);
  });

  it('თუ Steam დეტალებს დღეს არ გვაძლევს, გუშინდელი ფასი, კადრები და დემო რჩება', () => {
    const old = { store: 'steam', total: 5, positive: 4, percent: 80, bought: 3, price: '$4.99', free: false, basePrice: 4.99, platforms: ['Windows'], comingSoon: false,
      released: 'Nov 19, 2025', publisher: 'X', shots: [{ thumb: 'https://a/t.jpg', full: 'https://a/f.jpg' }], demo: '42', addons: [{ id: '43', name: 'OST', kind: 'music' }], checked: '2026-12-08' };
    const kept = carryDetails(old);
    expect(Object.keys(kept).sort()).toEqual([...DETAIL_KEYS].sort());
    expect(kept).toMatchObject({ demo: '42', price: '$4.99', free: false });
    // რევიუები და თარიღი ძველიდან არ გადმოდის: ისინი დღეს ცალკე წაიკითხა.
    for (const k of ['store', 'total', 'positive', 'percent', 'bought', 'checked']) expect(kept, k).not.toHaveProperty(k);
    expect(carryDetails({ store: 'steam', total: 1, checked: '2026-12-08' })).toEqual({});
    expect(carryDetails(undefined)).toEqual({});
    expect(carryDetails({ store: 'appstore', free: true })).toEqual({});
  });
  it('რაც parseSteamDetails-ს შეუძლია დააბრუნოს, ყველაფერი გადმოსატან სიაშია', () => {
    const full = parseSteamDetails({ 10: { success: true, data: { is_free: false, price_overview: { final_formatted: '$4.99', currency: 'USD', initial: 499 }, platforms: { windows: true },
      release_date: { coming_soon: false, date: 'Nov 19, 2025' }, publishers: ['X'], screenshots: [{ path_thumbnail: 'https://a/t.jpg', path_full: 'https://a/f.jpg' }], demos: [{ appid: 42 }] } } }, '10');
    // addons თითოს საკუთარი გვერდიდან იკითხება (steamAddonIds, parseSteamAddon) და იმავე ჩანაწერს ემატება.
    expect([...Object.keys(full), 'addons'].sort()).toEqual([...DETAIL_KEYS].sort());
  });

  const game = (id, name, status) => ({ id, data: { name, status } });
  it('დემოების სია: მხოლოდ დემოიანი თამაშები, ჯერ გამოუსვლელები, მერე სახელით', () => {
    const games = [game('r2', 'Zeta', 'released'), game('d1', 'Mother', 'in-development'), game('none', 'Alpha', 'released'), game('r1', 'Beta', 'released'), game('p1', 'Alpha Proto', 'prototype'), game('mob', 'Mobile', 'released')];
    const stats = { r2: { store: 'steam', demo: '2' }, d1: { store: 'steam', demo: '1' }, r1: { store: 'steam', demo: '3' }, p1: { store: 'steam', demo: '4' }, none: { store: 'steam' }, mob: { store: 'googleplay', demo: '9' } };
    const list = demoGames(games, (slug) => stats[slug] || null);
    expect(list.map((x) => x.game.id)).toEqual(['p1', 'd1', 'r1', 'r2']);
    expect(list[0].demo).toBe('https://store.steampowered.com/app/4/');
    expect(demoGames([], () => null)).toEqual([]);
  });

  it('ფილტრი „სცადე უფასოდ“: დემო და Steam Playtest მხოლოდ იმ თამაშზე, რომელსაც ნამდვილად აქვს', () => {
    const f = (stats) => gameFacets({ status: 'released' }, stats).try;
    expect(f({ store: 'steam', demo: '42' })).toEqual(['demo']);
    expect(f({ store: 'steam', playtest: 'request' })).toEqual(['playtest']);
    expect(f({ store: 'steam', demo: '42', playtest: 'open' })).toEqual(['demo', 'playtest']);
    expect(f({ store: 'steam' })).toEqual([]);
    expect(f(null)).toEqual([]);
    expect(f({ store: 'steam', demo: 'x', playtest: 'maybe' })).toEqual([]);
    expect(f({ store: 'googleplay', demo: '42', playtest: 'open' })).toEqual([]);
  });
});

describe('Steam Playtest', () => {
  const item = (appid, playtests, over = {}) => ({ item_type: 0, id: appid, appid, success: 1, name: 'X', related_items: playtests === undefined ? undefined : { playtests }, ...over });
  const answer = (...items) => ({ response: { store_items: items } });

  it('მოთხოვნა: ყველა თამაში ერთ მისამართში, რიცხვებად', () => {
    const u = new URL(playtestsUrl(['3713680', '969330']));
    expect(u.origin + u.pathname).toBe('https://api.steampowered.com/IStoreBrowseService/GetItems/v1');
    expect([...u.searchParams.keys()]).toEqual(['input_json']); // გასაღები ან სხვა პარამეტრი არ მიდის
    expect(JSON.parse(u.searchParams.get('input_json'))).toEqual({ ids: [{ appid: 3713680 }, { appid: 969330 }], context: { language: 'english', country_code: 'US' }, data_request: { include_basic_info: true } });
  });

  it('ყველასთვის ღია, მოთხოვნით და ტესტის გარეშე', () => {
    expect(parseSteamPlaytests(answer(
      item(3713680, [{ appid: 3787580, is_open: true }]),
      item(5219000, [{ appid: 5465080 }]),
      item(2500690, [{ appid: 1, is_open: false }]),
      item(969330, undefined),
      item(357280, []),
      item(77, [{ appid: 5 }, { appid: 6, is_open: 1 }]),
    ))).toEqual({ 3713680: 'open', 5219000: 'request', 2500690: 'request', 969330: null, 357280: null, 77: 'open' });
  });
  it('რაზეც Steam-მა ვერ უპასუხა, სიაში არ არის (იქ გუშინდელი დარჩება)', () => {
    const got = parseSteamPlaytests(answer(item(1, [{ appid: 2 }], { success: 2 }), item(3, [{ appid: 4 }], { success: 0 }), null, {}, item('9', [{ appid: 2 }]), item(-4, [{ appid: 2 }]), item(10, [{ appid: 2 }])));
    expect(got).toEqual({ 10: 'request' });
  });
  it('გაფუჭებული ჩანაწერი ტესტად არ ითვლება', () => {
    expect(parseSteamPlaytests(answer(item(1, [{ appid: 'x' }, null, {}, { appid: -1 }]), item(2, 'yes'), item(3, { appid: 5 })))).toEqual({ 1: null, 2: null, 3: null });
  });
  it('გაფუჭებულ პასუხზე null', () => {
    for (const bad of [null, undefined, {}, { response: {} }, { response: { store_items: 'x' } }, '<html>']) expect(parseSteamPlaytests(bad)).toBeNull();
    expect(parseSteamPlaytests(answer())).toEqual({});
  });

  it('დღევანდელი პასუხი ცვლის გუშინდელს; პასუხის გარეშე გუშინდელი რჩება', () => {
    const old = { store: 'steam', playtest: 'open' };
    expect(playtestOf({ 10: 'request' }, '10', old)).toBe('request');
    expect(playtestOf({ 10: null }, '10', old)).toBeNull(); // ტესტი დაიხურა
    expect(playtestOf({ 11: 'open' }, '10', old)).toBe('open'); // ამ თამაშზე პასუხი არ მოსულა
    expect(playtestOf(null, '10', old)).toBe('open'); // მოთხოვნა მთლიანად ჩავარდა
    expect(playtestOf(null, '10', undefined)).toBeNull();
    expect(playtestOf(null, '10', { store: 'steam', playtest: 'maybe' })).toBeNull();
    expect(playtestOf(null, '10', { store: 'appstore', playtest: 'open' })).toBeNull();
    expect(playtestOf({ toString: 'open' }, 'constructor', undefined)).toBeNull();
  });

  it('შემოწმება იჭერს არასწორ მნიშვნელობას', () => {
    const base = { store: 'steam', total: 0, positive: 0, percent: null, checked: '2026-12-09' };
    for (const playtest of PLAYTEST_MODES) expect(validateStats({ a: { ...base, playtest } }, new Set(['a']))).toEqual([]);
    for (const playtest of ['closed', true, 1, '', 'https://x']) expect(validateStats({ a: { ...base, playtest } }, new Set(['a'])), String(playtest)).toHaveLength(1);
    expect(validateStats({ a: { store: 'googleplay', total: 1, checked: '2026-12-09', playtest: 'open' } }, new Set(['a']))).toHaveLength(1);
  });

  it('საიტი: რეჟიმი მხოლოდ Steam-ის თამაშზე და მხოლოდ ცნობილი მნიშვნელობით; ყველა რეჟიმს წარწერა აქვს', () => {
    expect(steamPlaytest({ store: 'steam', playtest: 'open' })).toBe('open');
    expect(steamPlaytest({ store: 'steam', playtest: 'request' })).toBe('request');
    for (const bad of [null, {}, { store: 'steam' }, { store: 'steam', playtest: 'toString' }, { store: 'steam', playtest: true }, { store: 'appstore', playtest: 'open' }]) expect(steamPlaytest(bad), JSON.stringify(bad)).toBeNull();
    expect(Object.keys(PLAYTEST_MODE).sort()).toEqual([...PLAYTEST_MODES].sort());
  });

  it('სია: ჯერ ყველასთვის ღია, მერე მოთხოვნით, მერე სახელით', () => {
    const game = (id, name) => ({ id, data: { name, status: 'in-development' } });
    const stats = { a: { store: 'steam', playtest: 'request' }, b: { store: 'steam', playtest: 'open' }, c: { store: 'steam' }, d: { store: 'steam', playtest: 'open' }, e: { store: 'steam', playtest: 'request' } };
    const list = steamPlaytestGames([game('a', 'Zed'), game('b', 'Mid'), game('c', 'None'), game('d', 'Alpha'), game('e', 'Beta')], (slug) => stats[slug] || null);
    expect(list.map((x) => `${x.game.id}:${x.mode}`)).toEqual(['d:open', 'b:open', 'e:request', 'a:request']);
    expect(steamPlaytestGames([], () => null)).toEqual([]);
  });
});

// QA 3.1: Steam თარიღს ინგლისურად გვაწვდის; თამაშის გვერდზე ქართულად იწერება.
describe('გამოშვების თარიღი ქართულად', async () => {
  const { releasedLabel } = await import('../../src/lib/stats.js');
  it('Steam-ის ჩვეულებრივი ფორმა', () => {
    expect(releasedLabel('Nov 19, 2025')).toBe('19 ნოემბერი, 2025');
    expect(releasedLabel('May 1, 2026')).toBe('1 მაისი, 2026');
    expect(releasedLabel('Jan 05, 2024')).toBe('5 იანვარი, 2024');
  });
  it('სხვა ფორმები: დღე წინ, სრული თვე, მხოლოდ თვე და წელი', () => {
    expect(releasedLabel('19 Nov, 2025')).toBe('19 ნოემბერი, 2025');
    expect(releasedLabel('3 March 2027')).toBe('3 მარტი, 2027');
    expect(releasedLabel('December 6, 2025')).toBe('6 დეკემბერი, 2025');
    expect(releasedLabel('Sep. 9, 2026')).toBe('9 სექტემბერი, 2026');
    expect(releasedLabel('Oct 2026')).toBe('ოქტომბერი, 2026');
  });
  it('უცნობი ფორმა უცვლელად რჩება', () => {
    for (const s of ['Q1 2027', '2027', 'Coming soon', 'Foo 3, 2026', '']) expect(releasedLabel(s)).toBe(s);
    expect(releasedLabel(null)).toBe('');
    expect(releasedLabel(undefined)).toBe('');
  });
  it('კატალოგის ყველა თარიღი ითარგმნება', async () => {
    const stats = (await import('../../src/data/game-stats.json', { with: { type: 'json' } })).default;
    const dates = Object.values(stats).map((s) => s.released).filter(Boolean);
    expect(dates.length).toBeGreaterThan(5);
    for (const d of dates) expect(releasedLabel(d), d).toMatch(/^\d{1,2} [ა-ჿ]+, \d{4}$/);
  });
});

describe('დამატებები (DLC და საუნდტრეკი)', () => {
  const one = (o) => ({ 5: { success: true, data: { type: 'dlc', name: 'Kolkhi &amp; Co - Skins', is_free: false, price_overview: { final_formatted: '$2.99' }, release_date: { coming_soon: false, date: 'Jun 23, 2026' }, ...o } } });
  it('ნომრები თამაშის გვერდიდან: გამეორების გარეშე და ზღვრამდე', () => {
    expect(steamAddonIds({ 1: { success: true, data: { dlc: [5, 5, 'x', -1, 6] } } }, '1')).toEqual(['5', '6']);
    expect(steamAddonIds({ 1: { success: true, data: { dlc: Array.from({ length: 40 }, (_, i) => i + 1) } } }, '1')).toHaveLength(ADDONS_MAX);
    expect(steamAddonIds({ 1: { success: false } }, '1')).toEqual([]); expect(steamAddonIds(null, '1')).toEqual([]);
  });
  it('სახელი, სახე, ფასი და თარიღი დამატების გვერდიდან', () => {
    expect(parseSteamAddon(one(), '5')).toEqual({ id: '5', name: 'Kolkhi & Co - Skins', kind: 'dlc', price: '$2.99', released: 'Jun 23, 2026' });
    expect(parseSteamAddon(one({ name: 'Kolkhi OST' }), '5').kind).toBe('music'); expect(parseSteamAddon(one({ name: 'Lost Coast' }), '5').kind).toBe('dlc');
    expect(parseSteamAddon(one({ type: 'music', is_free: true, release_date: { coming_soon: true, date: 'Q1' } }), '5')).toEqual({ id: '5', name: 'Kolkhi & Co - Skins', kind: 'music', free: true, comingSoon: true });
    expect(parseSteamAddon(one({ type: 'game' }), '5')).toBe(null); expect(parseSteamAddon({ 5: { success: false } }, '5')).toBe(null);
  });
  it('გაფუჭებული სია შემოწმებას ვერ გადის', () => {
    const base = { store: 'steam', total: 1, checked: '2026-12-09' };
    const bad = (addons, o = {}) => validateStats({ a: { ...base, ...o, addons } }, new Set(['a'])).length;
    expect(bad([{ id: '5', name: 'X', kind: 'dlc' }])).toBe(0);
    for (const x of [[], 'x', [{ id: 'x', name: 'X', kind: 'dlc' }], [{ id: '5', name: '', kind: 'dlc' }], [{ id: '5', name: 'X', kind: 'game' }]]) expect(bad(x)).toBeGreaterThan(0);
  });
  it('თამაშის გვერდზე: თამაშის სახელი აღარ მეორდება, ბმული ნომრიდან იწყობა', () => {
    const s = { store: 'steam', addons: [{ id: '5', name: 'Kolkhi - Soundtrack', kind: 'music' }, { id: '6', name: 'Kolkhi', kind: 'dlc' }, { id: 'evil', name: 'X', kind: 'dlc' }] };
    expect(addonsOf(s, 'Kolkhi').map((a) => [a.name, a.url])).toEqual([['Soundtrack', 'https://store.steampowered.com/app/5/'], ['Kolkhi', 'https://store.steampowered.com/app/6/']]);
    expect(addonsOf(null)).toEqual([]); expect(addonsOf({ store: 'steam' })).toEqual([]);
  });
});
