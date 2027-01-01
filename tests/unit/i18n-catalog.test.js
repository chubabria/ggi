// ეტაპი 2A: კატალოგის ბიბლიოთეკები ინგლისურად (ფილტრის ჩიპები, ფასი, ვაკანსიების ფილები, დრო, სტუდიის ტერმინები).
// ქართულზე შედეგი იგივე რჩება, რაც თარგმანამდე იყო.
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import YAML from 'yaml';
import { locale } from '../../src/i18n/index.js';
import { chipsOf, EMPTY } from '../../src/lib/catalog.js';
import { priceText } from '../../src/lib/facets.js';
import { jobTiles, jobChips } from '../../src/lib/job-board.js';
import { ago } from '../../src/lib/posts.js';
import { STUDIO_TERMS, studioTerm, sourceText } from '../../src/lib/studio-terms.js';
import { COUNTRY_CODES } from '../../src/lib/publisher-view.js';
import { countryName } from '../../src/lib/publishers.js';

const EN = locale('en');
const KA = locale('ka');
const GEO = /[Ⴀ-ჿ]/;
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const studios = fs.readdirSync(path.join(root, 'src/content/studios')).filter((f) => f.endsWith('.md'))
  .map((f) => YAML.parse(fs.readFileSync(path.join(root, 'src/content/studios', f), 'utf8').replace(/\r\n/g, '\n').match(/^---\n([\s\S]*?)\n---/)[1]));

describe('თამაშების კატალოგი', () => {
  it('ჩიპები ინგლისურად; ქართულად როგორც ადრე', () => {
    const state = { ...EMPTY, status: 'released', free: true, try: true, q: 'hell', genre: 'Puzzle' };
    expect(chipsOf(state, EN).map((c) => c.label)).toEqual(['Released', 'Free', 'Try for free', 'Puzzle', '“hell”']);
    expect(chipsOf(state, KA).map((c) => c.label)).toEqual(chipsOf(state).map((c) => c.label));
    expect(chipsOf(state, KA)[0].label).toBe('გამოშვებულია');
  });
  it('ფასი', () => {
    expect(priceText({ free: true }, EN)).toBe('Free');
    expect(priceText({ free: false, price: '', released: false }, EN)).toBe('No price yet');
    expect(priceText({ free: true })).toBe('უფასო');
  });
});

describe('ვაკანსიები', () => {
  const rows = [{ origin: 'georgian', studio: 'a' }, { origin: 'foreign', studio: 'b' }];
  it('ფილები და ჩიპები ინგლისურად', () => {
    expect(jobTiles(rows, EN).map((x) => x.label)).toEqual(['Open jobs', 'At Georgian studios', 'At foreign studios']);
    expect(jobTiles(rows).map((x) => x.label)).toEqual(['ღია ვაკანსია', 'ქართულ სტუდიებში', 'უცხოურ სტუდიებში']);
    expect(jobChips({ origin: 'foreign', studio: '', q: 'unity' }, {}, EN).map((c) => c.label)).toEqual(['Foreign, based in Georgia', '“unity”']);
  });
});

describe('დრო', () => {
  const now = Date.parse('2026-12-10T12:00:00Z');
  it('„წინ“ ინგლისურად, მრავლობითით', () => {
    expect(ago(now - 30e3, now, EN)).toBe('Just now');
    expect(ago(now - 60e3, now, EN)).toBe('1 minute ago');
    expect(ago(now - 5 * 3600e3, now, EN)).toBe('5 hours ago');
    expect(ago(now - 5 * 3600e3, now)).toBe('5 საათის წინ');
  });
});

describe('სტუდიის ტერმინები', () => {
  it('ყველა თემას, ქალაქს და ქვეყანას, რაც სტუდიების ფაილებშია, ინგლისური სახელი აქვს', () => {
    const missing = [];
    for (const s of studios) {
      for (const f of s.focus || []) if (GEO.test(f) && !Object.hasOwn(STUDIO_TERMS.focus, f)) missing.push(`focus: ${f}`);
      if (s.city && GEO.test(s.city) && !Object.hasOwn(STUDIO_TERMS.city, s.city)) missing.push(`city: ${s.city}`);
      if (s.hqCountry && GEO.test(s.hqCountry) && !Object.hasOwn(STUDIO_TERMS.country, s.hqCountry)) missing.push(`country: ${s.hqCountry}`);
    }
    expect(missing).toEqual([]);
  });
  it('გამომცემლის ფორმის ყველა ქვეყანა სტუდიასაც შეიძლება ჰქონდეს, იმავე დაწერილობით', () => {
    // დიდი ბრიტანეთი სტუდიის ფაილებში უკვე ასე წერია; საქართველო უცხოური სტუდიის ქვეყანა ვერ იქნება.
    const names = COUNTRY_CODES.filter((c) => c !== 'GE').map((c) => (c === 'GB' ? 'დიდი ბრიტანეთი' : countryName(c)));
    expect(names.filter((n) => !Object.hasOwn(STUDIO_TERMS.country, n))).toEqual([]);
  });
  it('თარგმანი ინგლისურად, ქართულზე ორიგინალი', () => {
    expect(studioTerm('city', 'თბილისი', EN)).toBe('Tbilisi');
    expect(studioTerm('focus', 'თანადეველოპმენტი', EN)).toBe('Co-development');
    expect(studioTerm('city', 'თბილისი', KA)).toBe('თბილისი');
    expect(studioTerm('city', 'Yerevan', EN)).toBe('Yerevan');
    for (const [kind, map] of Object.entries(STUDIO_TERMS)) {
      for (const v of Object.keys(map)) expect(studioTerm(kind, v, EN), v).not.toMatch(GEO);
    }
  });
  it('წყარო: ცნობილი ფრაზები ითარგმნება, უცნობი ქართული = null (გვერდი ორიგინალს აჩვენებს)', () => {
    expect(sourceText('GGC-ის საჯარო ბაზა (myggc.ge); დამატებით საჯარო წყაროები: itch.io', EN)).toBe('GGC public database (myggc.ge); additional public sources: itch.io');
    expect(sourceText('რაღაც სხვა', EN)).toBeNull();
    expect(sourceText('რაღაც სხვა', KA)).toBe('რაღაც სხვა');
    const left = studios.map((s) => s.source).filter((x) => x && sourceText(x, EN) === null);
    expect(left).toEqual([]);
  });
});
