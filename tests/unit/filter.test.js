import { describe, it, expect } from 'vitest';
import { optionsFrom } from '../../src/lib/filter.js';
import { gameFacets, jobFacets, initials } from '../../src/lib/facets.js';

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
