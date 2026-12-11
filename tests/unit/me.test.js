import { describe, it, expect } from 'vitest';
import { ME_KEY, cleanMe, readMe, writeMe, clearMe } from '../../src/lib/me.js';

const fake = (init = {}) => {
  const m = new Map(Object.entries(init));
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k), m };
};
const locked = { getItem() { throw new Error('denied'); }, setItem() { throw new Error('denied'); }, removeItem() { throw new Error('denied'); } };
const ME = { id: 'u1', name: 'ტესტერი', points: 30, team: true };

describe('ზედა ზოლის „ვინ ვარ“ (ბრაუზერში შენახული)', () => {
  it('ინახავს მხოლოდ იმას, რაც ზოლში ჩანს', () => {
    expect(cleanMe({ ...ME, email: 'a@b.c', token: 'x' })).toEqual(ME);
    expect(cleanMe({ id: 'u1', name: '  გრძელი  ', points: '12.9' })).toEqual({ id: 'u1', name: 'გრძელი', points: 12, team: false });
    expect(cleanMe({ id: 'u1', name: 'ა'.repeat(200), points: NaN }).name).toHaveLength(80);
    expect(cleanMe({ id: 'u1', name: 'x', points: null, team: 'yes' })).toEqual({ id: 'u1', name: 'x', points: 0, team: false });
  });

  it('არასწორი ფორმა null-ია', () => {
    for (const bad of [null, undefined, 'x', 5, [], {}, { id: 'u1' }, { name: 'x' }, { id: '', name: 'x' }, { id: 'u1', name: '   ' }, { id: 5, name: 'x' }, { id: 'u1', name: {} }]) {
      expect(cleanMe(bad), JSON.stringify(bad)).toBeNull();
    }
  });

  it('წერს, კითხულობს და შლის', () => {
    const s = fake();
    expect(writeMe(ME, s)).toEqual(ME);
    expect(JSON.parse(s.m.get(ME_KEY))).toEqual(ME);
    expect(readMe(s)).toEqual(ME);
    clearMe(s);
    expect(readMe(s)).toBeNull();
    expect(s.m.has(ME_KEY)).toBe(false);
  });

  it('არასწორის ჩაწერა ძველს შლის', () => {
    const s = fake({ [ME_KEY]: JSON.stringify(ME) });
    expect(writeMe({ id: 'u1' }, s)).toBeNull();
    expect(s.m.has(ME_KEY)).toBe(false);
  });

  it('გაფუჭებული ჩანაწერი და ჩაკეტილი საცავი შეცდომას არ აგდებს', () => {
    expect(readMe(fake({ [ME_KEY]: '{oops' }))).toBeNull();
    expect(readMe(fake({ [ME_KEY]: '"x"' }))).toBeNull();
    expect(readMe(locked)).toBeNull();
    expect(writeMe(ME, locked)).toBeNull();
    expect(() => clearMe(locked)).not.toThrow();
    expect(readMe(null)).toBeNull();
    expect(writeMe(ME, null)).toBeNull();
    expect(() => clearMe(null)).not.toThrow();
  });
});
