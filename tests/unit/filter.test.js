import { describe, it, expect } from 'vitest';
import { matches, parseState, toSearch, toggle, activeCount, optionsFrom } from '../../src/lib/filter.js';
import { gameFacets, studioFacets, jobFacets, initials } from '../../src/lib/facets.js';

const groups = [
  { key: 'price', options: [{ value: 'free' }, { value: 'paid' }] },
  { key: 'platform', options: [{ value: 'Windows' }, { value: 'Linux' }, { value: 'Nintendo Switch' }] },
];
const game = { price: ['free'], platform: ['Windows', 'Linux'], ai: [] };

describe('დამთხვევა', () => {
  it('ცარიელი ფილტრი ყველაფერს აჩვენებს', () => expect(matches(game, {})).toBe(true));
  it('ჯგუფის შიგნით „ან“', () => {
    expect(matches(game, { platform: ['Linux', 'Mac'] })).toBe(true);
    expect(matches(game, { platform: ['Mac'] })).toBe(false);
  });
  it('ჯგუფებს შორის „და“', () => {
    expect(matches(game, { price: ['free'], platform: ['Windows'] })).toBe(true);
    expect(matches(game, { price: ['paid'], platform: ['Windows'] })).toBe(false);
  });
  it('უცნობი მნიშვნელობის მქონე ჩანაწერი (მაგ. AI მიუთითებელი) არჩეულ ფილტრს არ ემთხვევა', () => {
    expect(matches(game, { ai: ['none'] })).toBe(false);
  });
  it('ცარიელი არჩევანი ჯგუფში არ ფილტრავს', () => expect(matches(game, { price: [] })).toBe(true));
});

describe('მისამართი ↔ არჩევანი', () => {
  it('კითხულობს მისამართს და აგდებს უცნობს', () => {
    expect(parseState('?price=free&platform=Windows,Hacked&x=1', groups)).toEqual({ price: ['free'], platform: ['Windows'] });
    expect(parseState('?price=<script>', groups)).toEqual({});
    expect(parseState('', groups)).toEqual({});
  });
  it('წერს მისამართს და უკან იმავეს კითხულობს (ჰარიანი მნიშვნელობაც)', () => {
    const state = { price: ['paid'], platform: ['Windows', 'Nintendo Switch'] };
    const s = toSearch(state);
    expect(s).toBe('?price=paid&platform=Windows,Nintendo+Switch');
    expect(parseState(s, groups)).toEqual(state);
    expect(toSearch({})).toBe('');
  });
  it('ჩართვა/გამორთვა ორიგინალს არ ცვლის და ცარიელ ჯგუფს შლის', () => {
    const a = {};
    const b = toggle(a, 'price', 'free');
    expect(a).toEqual({});
    expect(b).toEqual({ price: ['free'] });
    expect(toggle(b, 'price', 'paid')).toEqual({ price: ['free', 'paid'] });
    expect(toggle(b, 'price', 'free')).toEqual({});
    expect(activeCount({ price: ['free'], platform: ['Windows', 'Linux'] })).toBe(3);
  });
});

describe('ვარიანტები მონაცემებიდან', () => {
  const items = [{ facets: { genre: ['Horror'] } }, { facets: { genre: ['Horror'] } }, { facets: { genre: ['Shooter'] } }, { facets: {} }];
  it('ითვლის, ალაგებს ხშირიდან იშვიათისკენ, იყენებს ქართულ სახელებს', () => {
    expect(optionsFrom(items, 'genre', { Horror: 'ჰორორი' })).toEqual([
      { value: 'Horror', label: 'ჰორორი', count: 2 },
      { value: 'Shooter', label: 'Shooter', count: 1 },
    ]);
    expect(optionsFrom(items, 'nope')).toEqual([]);
  });
});

describe('თვისებები', () => {
  it('თამაში: ფასი, პლატფორმა, AI, დამალული ჯგუფები', () => {
    const f = gameFacets({ free: false, platforms: ['Windows'], status: 'released', genre: 'Horror', developer: 'X', ai: 'used' });
    expect(f).toEqual({ price: ['paid'], platform: ['Windows'], try: [], ai: ['used'], status: ['released'], genre: ['Horror'], developer: ['X'] });
    expect(gameFacets({ free: true, status: 'prototype' })).toMatchObject({ price: ['free'], platform: [], ai: [] });
  });
  it('სტუდია: ტიპი, თემები, ვაკანსია', () => {
    expect(studioFacets({ origin: 'foreign', kind: 'company', focus: ['აუთსორსი'], city: 'თბილისი', size: '51-200', platforms: [] }, 3))
      .toEqual({ origin: ['foreign'], kind: ['company'], focus: ['აუთსორსი'], hiring: ['yes'], city: ['თბილისი'], size: ['51-200'], platform: [] });
    expect(studioFacets({ origin: 'georgian' }, 0)).toMatchObject({ hiring: [], focus: [], city: [], kind: [] });
  });
  it('ვაკანსია', () => {
    expect(jobFacets({ studio: 'a', location: 'Tbilisi' }, { origin: 'foreign' })).toEqual({ studio: ['a'], origin: ['foreign'], location: ['Tbilisi'] });
  });
});

describe('სტუდიის ინიციალები (ლოგოს ნაცვლად)', () => {
  it('სახელის პირველი ორი ასო ან ციფრი, სიმბოლოების გარეშე', () => {
    expect(initials('Abelix Games')).toBe('AB');
    expect(initials('(OGD) one guy development')).toBe('OG');
    expect(initials('[ ] founder')).toBe('FO');
    expect(initials('f1zzi')).toBe('F1');
    expect(initials('ტიგა')).toBe('ტი');
    expect(initials('X')).toBe('X');
    expect(initials('')).toBe('');
    expect(initials(null)).toBe('');
  });
});
