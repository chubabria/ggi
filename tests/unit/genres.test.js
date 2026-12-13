// ჟანრის წარწერა (src/lib/genres.js), კატალოგის ჟანრის ჩიპი და თამაშის გვერდის ფასის ტექსტი (src/lib/facets.js).
import { describe, it, expect } from 'vitest';
import { GENRE_KA, genreLabel, genreLabels, sortGenres } from '../../src/lib/genres.js';
import { GENRES } from '../../src/lib/cards.js';
import { GENRE_CODES } from '../../src/lib/publishers.js';
import { EMPTY, chipsOf, parseCatalog, catalogSearch } from '../../src/lib/catalog.js';
import { show } from '../../src/lib/cards.js';
import { priceText } from '../../src/lib/facets.js';

describe('ჟანრის წარწერა', () => {
  it('თარგმნილია მხოლოდ შეთანხმებული რვა; დანარჩენი ინგლისურად რჩება', () => {
    expect(GENRE_KA).toEqual({
      Adventure: 'სათავგადასავლო', Educational: 'საგანმანათლებლო', Horror: 'საშინელება', Puzzle: 'თავსატეხი',
      Racing: 'რბოლა', Simulation: 'სიმულაცია', Sports: 'სპორტული', Survival: 'გადარჩენა',
    });
    for (const g of ['Action', 'Casual', 'Indie', 'Arcade', 'Platformer', 'RPG', 'Stealth', 'Shooter', 'Hack and Slash']) expect(genreLabel(g)).toBe(g);
    expect(genreLabel('Puzzle')).toBe('თავსატეხი');
  });
  it('ცხრილის ყველა გასაღები ნამდვილი ჟანრის კოდია (შეცდომით დაწერილი არ არის)', () => {
    for (const k of Object.keys(GENRE_KA)) {
      expect(GENRES).toContain(k);
      expect(GENRE_CODES).toContain(k);
    }
  });
  it('ინგლისურ ვერსიაზე და უცნაურ მნიშვნელობაზე', () => {
    expect(genreLabel('Puzzle', 'en')).toBe('Puzzle');
    expect(genreLabel('')).toBe('');
    expect(genreLabel(null)).toBe('');
    expect(genreLabel('toString')).toBe('toString'); // პროტოტიპის სახელი თარგმანად არ ითვლება
    expect(genreLabels(['Puzzle', 'RPG'])).toEqual(['თავსატეხი', 'RPG']);
    expect(genreLabels(['Puzzle', 'RPG'], 'en')).toEqual(['Puzzle', 'RPG']);
    expect(genreLabels(null)).toEqual([]);
  });
  it('სია ნაჩვენები სახელით ლაგდება: ჯერ ქართული, მერე ლათინური', () => {
    const list = ['Action', 'Simulation', 'RPG', 'Adventure', 'Puzzle', 'Casual'];
    expect(sortGenres(list)).toEqual(['Puzzle', 'Adventure', 'Simulation', 'Action', 'Casual', 'RPG']);
    expect(sortGenres(list, 'en')).toEqual(['Action', 'Adventure', 'Casual', 'Puzzle', 'RPG', 'Simulation']);
    expect(list[0]).toBe('Action'); // თავდაპირველი სია არ იცვლება
  });
  it('ბარათის შესწორების სხვაობაში ჟანრი ქართულად ჩანს', () => {
    expect(show({ genre: 'Puzzle' }, 'genre')).toBe('თავსატეხი');
    expect(show({ genre: 'Action' }, 'genre')).toBe('Action');
    expect(show({}, 'genre')).toBe('');
  });
});

describe('კატალოგი: ჟანრი მისამართში ინგლისურად, ჩიპზე ქართულად', () => {
  const OPTIONS = { platform: [], genre: ['Puzzle', 'RPG'], developer: [] };
  it('ძველი ბმული ?genre=Puzzle მუშაობს და ასევე იწერება', () => {
    const state = parseCatalog('?genre=Puzzle', OPTIONS);
    expect(state.genre).toBe('Puzzle');
    expect(catalogSearch(state)).toBe('?genre=Puzzle');
    expect(parseCatalog('?genre=%E1%83%97%E1%83%90%E1%83%95%E1%83%A1%E1%83%90%E1%83%A2%E1%83%94%E1%83%AE%E1%83%98', OPTIONS).genre).toBe(''); // ქართული სახელი კოდი არ არის
  });
  it('ჩიპი', () => {
    expect(chipsOf({ ...EMPTY, genre: 'Puzzle' })).toEqual([{ key: 'genre', label: 'თავსატეხი' }]);
    expect(chipsOf({ ...EMPTY, genre: 'RPG' })).toEqual([{ key: 'genre', label: 'RPG' }]);
  });
});

describe('ფასის ტექსტი თამაშის გვერდზე', () => {
  it('უფასო, მაღაზიის ფასი, გამოშვებული ფასით უცნობი, გამოუსვლელი ფასის გარეშე', () => {
    expect(priceText({ free: true, price: '$5', released: true })).toBe('უფასო');
    expect(priceText({ free: false, price: '$6.39', released: true })).toBe('$6.39');
    expect(priceText({ free: false, price: '$6.39', released: false })).toBe('$6.39'); // წინასწარი შეკვეთის ფასი
    expect(priceText({ free: false, price: '', released: true })).toBe('ფასიანი');
    expect(priceText({ free: false, price: null, released: false })).toBe('ფასი ჯერ არ არის');
    expect(priceText({ free: undefined, price: '  ', released: false })).toBe('ფასი ჯერ არ არის');
  });
});
