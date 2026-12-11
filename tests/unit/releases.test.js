import { describe, it, expect } from 'vitest';
import { parseSteamDate, appIds, releaseEntry, inWindow, merge, validateReleases, MAX_ITEMS } from '../../scripts/lib/releases.mjs';

const now = new Date('2026-12-10T08:00:00Z');
const app = (over = {}) => ({ 10: { success: true, data: { type: 'game', name: 'Deeper Still', header_image: 'https://shared.akamai.steamstatic.com/h.jpg', release_date: { coming_soon: true, date: 'Jan 15, 2027' },
  developers: ['Kolkhi'], genres: [{ description: 'Action' }, { description: 'RPG' }], platforms: { windows: true, linux: true }, price_overview: { final_formatted: '$19.99' }, ...over } } });

describe('Steam-ის თარიღი', () => {
  it('ზუსტი დღე ორივე ფორმით', () => {
    expect(parseSteamDate('Dec 12, 2026')).toEqual({ date: '2026-12-12', precision: 'day' });
    expect(parseSteamDate('12 Dec, 2026')).toEqual({ date: '2026-12-12', precision: 'day' });
    expect(parseSteamDate('March 3, 2027')).toEqual({ date: '2027-03-03', precision: 'day' });
  });
  it('მხოლოდ თვე', () => expect(parseSteamDate('March 2027')).toEqual({ date: '2027-03-01', precision: 'month' }));
  it('რაც კალენდარში არ ჯდება', () => {
    for (const s of ['Q1 2027', '2027', 'Coming soon', 'To be announced', '', null, 'Feb 30, 2027', 'Foo 3, 2027', '<b>Dec 1, 2026</b>']) expect(parseSteamDate(s), String(s)).toBe(null);
  });
});

describe('ჩანაწერი', () => {
  it('ველები მხოლოდ Steam-ის მონაცემებიდან', () => {
    expect(releaseEntry(app(), '10')).toEqual({ id: '10', name: 'Deeper Still', date: '2027-01-15', precision: 'day', released: false, genres: ['Action', 'RPG'],
      platforms: ['Windows', 'Linux'], developer: 'Kolkhi', price: '$19.99', image: 'https://shared.akamai.steamstatic.com/h.jpg', url: 'https://store.steampowered.com/app/10/' });
    expect(releaseEntry(app({ is_free: true, release_date: { coming_soon: false, date: 'Dec 1, 2026' } }), '10')).toMatchObject({ released: true, price: 'უფასო', date: '2026-12-01' });
  });
  it('არ გვერგება: DLC, დემო, თარიღის ან სურათის გარეშე, http სურათი', () => {
    for (const o of [{ type: 'dlc' }, { name: 'Deeper Still Demo' }, { release_date: { coming_soon: true, date: 'Coming soon' } }, { header_image: '' }, { header_image: 'http://cdn.example/h.jpg' }]) expect(releaseEntry(app(o), '10')).toBe(null);
    expect(releaseEntry({ 10: { success: false } }, '10')).toBe(null);
    // ზრდასრულთა შიგთავსი და უცხო სერვერის სურათი კალენდარში არ ხვდება.
    for (const o of [{ content_descriptors: { ids: [1, 5] } }, { content_descriptors: { ids: [3] } }, { required_age: '18' }, { header_image: 'https://cdn.example/h.jpg' }]) expect(releaseEntry(app(o), '10')).toBe(null);
    expect(releaseEntry(app({ content_descriptors: { ids: [2, 5] }, required_age: 0 }), '10')).not.toBe(null);
  });
  it('ძებნიდან აპების ნომრები', () => expect(appIds({ items: [{ logo: 'https://x/steam/apps/10/c.jpg' }, { logo: 'https://x/steam/apps/10/d.jpg' }, { logo: 'bad' }] })).toEqual(['10']));
});

describe('ფანჯარა და შერწყმა', () => {
  const e = (id, date, over = {}) => ({ id, name: `G${id}`, date, precision: 'day', released: false, genres: [], platforms: [], developer: null, price: null, image: 'https://shared.akamai.steamstatic.com/h.jpg', url: `https://store.steampowered.com/app/${id}/`, ...over });
  it('ბოლო 30 დღე და მომავალი 240 დღე', () => {
    expect(inWindow(e('1', '2026-12-01', { released: true }), now)).toBe(true);
    expect(inWindow(e('1', '2026-10-01', { released: true }), now)).toBe(false);
    expect(inWindow(e('1', '2027-06-01'), now)).toBe(true);
    expect(inWindow(e('1', '2028-01-01'), now)).toBe(false);
    expect(inWindow(e('1', '2026-12-01', { precision: 'month' }), now)).toBe(true);
    expect(inWindow(e('1', '2026-11-01', { precision: 'month' }), now)).toBe(false);
  });
  it('ახალი ჩანაწერი ძველს ცვლის; გასული თარიღის „მალე“ იშლება; დალაგებულია', () => {
    const out = merge([e('1', '2027-02-01'), e('2', '2026-12-05'), e('3', '2027-01-10')], [e('1', '2027-03-01'), e('4', '2026-12-08', { released: true })], now);
    expect(out.map((x) => x.id)).toEqual(['4', '3', '1']);
    expect(out.find((x) => x.id === '1').date).toBe('2027-03-01');
    expect(validateReleases(out)).toEqual([]);
  });
  it('შემოწმება იჭერს ცუდ ჩანაწერს', () => {
    expect(validateReleases([e('1', '2027-02-01'), e('1', '2027-02-02')]).join()).toMatch(/მეორდება/);
    expect(validateReleases([e('1', '2027-02-01', { image: 'http://x/y.jpg' })]).join()).toMatch(/სურათი/);
    expect(validateReleases([e('1', '2027-02-01', { url: 'https://evil.example/' })]).join()).toMatch(/ბმული/);
    expect(validateReleases([e('1', '2027-02-01', { name: '<script>' })]).join()).toMatch(/სახელი/);
    expect(validateReleases(Array.from({ length: MAX_ITEMS + 1 }, (_x, i) => e(String(i + 1), '2027-02-01'))).join()).toMatch(/ბევრია/);
    expect(validateReleases('x')).toEqual(['სია არ არის']);
  });
});
