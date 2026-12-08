import { describe, it, expect } from 'vitest';
import { validCode, refFromSearch, withoutRef, withRef, inviteLink, storeRef, storedRef, clearRef, captureRef } from '../../src/lib/invite.js';

const CODE = '0a1b2c3d4e';
const OTHER = 'ffffffffff';
const fakeStore = (init = {}) => {
  const m = new Map(Object.entries(init));
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k), size: () => m.size };
};
const DAY = 864e5;

describe('კოდის ფორმა', () => {
  it('10 სიმბოლო: ციფრები და a–f', () => {
    expect(validCode(CODE)).toBe(true);
    for (const bad of ['', 'abc', 'ABCDEF1234', '0a1b2c3d4', '0a1b2c3d4e5', '0a1b2c3d4g', '<script>12', null, undefined, 1234567890, ['0a1b2c3d4e']]) {
      expect(validCode(bad), String(bad)).toBe(false);
    }
  });
});

describe('კოდი მისამართიდან', () => {
  it('კითხულობს ?ref=-ს სხვა პარამეტრებს შორის', () => {
    expect(refFromSearch(`?ref=${CODE}`)).toBe(CODE);
    expect(refFromSearch(`?genre=RPG&ref=${CODE}&x=1`)).toBe(CODE);
  });
  it('არასწორი ან არარსებული კოდი null-ია', () => {
    for (const s of ['', '?', '?ref=', '?ref=hello', `?ref=${CODE}x`, '?ref=%3Cscript%3E', `?REF=${CODE}`, undefined, null]) expect(refFromSearch(s), String(s)).toBeNull();
  });
});

describe('მისამართის გაწმენდა და კოდის დამატება', () => {
  it('ref ქრება, დანარჩენი რჩება', () => {
    expect(withoutRef(`https://ggi.ge/ggi/?ref=${CODE}`)).toBe('/ggi/');
    expect(withoutRef(`https://ggi.ge/games/?genre=RPG&ref=${CODE}#top`)).toBe('/games/?genre=RPG#top');
    expect(withoutRef(`https://ggi.ge/profile/?ref=${CODE}#access_token=abc&type=magiclink`)).toBe('/profile/#access_token=abc&type=magiclink');
    expect(withoutRef('https://ggi.ge/news/')).toBe('/news/');
  });
  it('კოდს ამატებს შესვლის შემდეგ დასაბრუნებელ მისამართს; არასწორს არა', () => {
    expect(withRef('https://ggi.ge/ggi/profile/', CODE)).toBe(`https://ggi.ge/ggi/profile/?ref=${CODE}`);
    expect(withRef('https://ggi.ge/studios/x/?subscribe=1', CODE)).toBe(`https://ggi.ge/studios/x/?subscribe=1&ref=${CODE}`);
    expect(withRef('https://ggi.ge/profile/', 'nope')).toBe('https://ggi.ge/profile/');
    expect(withRef('https://ggi.ge/profile/', null)).toBe('https://ggi.ge/profile/');
  });
  it('მოსაწვევი ბმული მთავარ გვერდზე მიდის', () => {
    expect(inviteLink('https://chubabria.github.io/ggi/', CODE)).toBe(`https://chubabria.github.io/ggi/?ref=${CODE}`);
  });
});

describe('დამახსოვრება', () => {
  it('ინახავს და აბრუნებს; გასუფთავება შლის', () => {
    const s = fakeStore();
    expect(storedRef(s)).toBeNull();
    expect(storeRef(CODE, s, 1000)).toBe(true);
    expect(storedRef(s, 2000)).toBe(CODE);
    clearRef(s);
    expect(storedRef(s)).toBeNull();
  });
  it('არასწორ კოდს არ ინახავს', () => {
    const s = fakeStore();
    expect(storeRef('<script>', s)).toBe(false);
    expect(s.size()).toBe(0);
  });
  it('30 დღის შემდეგ ვადა გასდის და ჩანაწერი იშლება', () => {
    const s = fakeStore();
    storeRef(CODE, s, 0);
    expect(storedRef(s, 30 * DAY - 1)).toBe(CODE);
    expect(storedRef(s, 30 * DAY)).toBeNull();
    expect(s.size()).toBe(0);
  });
  it('გაფუჭებული ჩანაწერი null-ია და იშლება', () => {
    for (const raw of ['not json', '{"c":"hello","t":1}', '{"c":"0a1b2c3d4e"}', '{"c":"0a1b2c3d4e","t":99999999999999}', '[]', '"x"']) {
      const s = fakeStore({ 'ggi-ref': raw });
      expect(storedRef(s, 5000), raw).toBeNull();
    }
    expect(storedRef(fakeStore({ 'ggi-ref': 'null' }))).toBeNull();
  });
  it('მეხსიერების გარეშე (პირადი რეჟიმი) არ ტყდება', () => {
    const broken = { getItem() { throw new Error('denied'); }, setItem() { throw new Error('denied'); }, removeItem() { throw new Error('denied'); } };
    expect(storeRef(CODE, broken)).toBe(false);
    expect(storedRef(broken)).toBeNull();
    expect(() => clearRef(broken)).not.toThrow();
  });
});

describe('გვერდის ჩატვირთვა ბმულით', () => {
  const page = (href) => {
    const u = new URL(href);
    const calls = [];
    return { loc: { search: u.search, href }, hist: { state: { k: 1 }, replaceState: (...a) => calls.push(a) }, calls };
  };
  it('იმახსოვრებს კოდს და მისამართს ასუფთავებს', () => {
    const s = fakeStore();
    const p = page(`https://ggi.ge/ggi/?ref=${CODE}`);
    expect(captureRef(p.loc, p.hist, s)).toBe(CODE);
    expect(storedRef(s)).toBe(CODE);
    expect(p.calls).toEqual([[{ k: 1 }, '', '/ggi/']]);
  });
  it('პირველი მომწვევი რჩება, მაგრამ მისამართი მაინც სუფთავდება', () => {
    const s = fakeStore();
    storeRef(CODE, s);
    const p = page(`https://ggi.ge/games/?ref=${OTHER}`);
    captureRef(p.loc, p.hist, s);
    expect(storedRef(s)).toBe(CODE);
    expect(p.calls[0][2]).toBe('/games/');
  });
  it('არასწორ კოდს არ ინახავს, მისამართს მაინც ასუფთავებს', () => {
    const s = fakeStore();
    const p = page('https://ggi.ge/?ref=%3Cimg%20src%3Dx%3E&q=1');
    expect(captureRef(p.loc, p.hist, s)).toBeNull();
    expect(s.size()).toBe(0);
    expect(p.calls[0][2]).toBe('/?q=1');
  });
  it('ბმულის გარეშე არაფერს ეხება', () => {
    const s = fakeStore();
    const p = page('https://ggi.ge/games/?genre=RPG');
    expect(captureRef(p.loc, p.hist, s)).toBeNull();
    expect(p.calls).toEqual([]);
  });
});
