// თამაშების კატალოგის ფილტრი, ძებნა და დალაგება (src/lib/catalog.js).
import { describe, it, expect } from 'vitest';
import { PAGE, SORTS, EMPTY, parseCatalog, catalogSearch, matchGame, sortGames, tileCounts, chipsOf, clearKey, clearAll, listFilters, allTileOn } from '../../src/lib/catalog.js';

const OPTIONS = { platform: ['Windows', 'Android', 'Linux'], genre: ['RPG', 'Horror', 'Hack and Slash'], developer: ['Anti-Gaming Studio', 'ტიგა', 'A, B Games'] };
const row = (over) => ({ name: 'Game', developer: 'Studio', status: 'released', free: false, try: false, platforms: ['Windows'], genre: 'RPG', reviews: 0, ...over });
const ROWS = [
  row({ name: 'Zeta', developer: 'Anti-Gaming Studio', reviews: 12 }),
  row({ name: 'alpha', developer: 'ტიგა', status: 'prototype', free: true, genre: 'Horror', platforms: ['Android'] }),
  row({ name: 'Beta', developer: 'ტიგა', status: 'in-development', try: true, reviews: 400, platforms: ['Windows', 'Linux'] }),
  row({ name: 'ქართული თამაში', developer: 'A, B Games', free: true, reviews: 5 }),
  row({ name: '2048 GE', developer: 'Anti-Gaming Studio', status: 'in-development', free: null }),
];
const names = (list) => list.map((r) => r.name);
const pick = (state) => names(ROWS.filter((r) => matchGame(r, { ...EMPTY, ...state })));

describe('კატალოგი: მისამართი', () => {
  it('ცარიელი მისამართი ნაგულისხმევ მდგომარეობას იძლევა', () => {
    expect(parseCatalog('', OPTIONS)).toEqual(EMPTY);
    expect(catalogSearch(EMPTY)).toBe('');
    expect(PAGE).toBe(12);
    expect(Object.keys(SORTS)).toEqual(['def', 'pop', 'az']);
  });
  it('მდგომარეობა მისამართში იწერება და იქიდან იგივე იკითხება', () => {
    const state = { status: 'upcoming', free: true, try: true, q: 'hell ven', platform: 'Windows', genre: 'Hack and Slash', developer: 'ტიგა', sort: 'pop' };
    const search = catalogSearch(state);
    expect(search.startsWith('?status=upcoming&price=free&try=1&platform=Windows&genre=Hack+and+Slash&developer=')).toBe(true);
    expect(search.endsWith('&q=hell+ven&sort=pop')).toBe(true);
    expect(parseCatalog(search, OPTIONS)).toEqual(state);
  });
  it('ძველი ბმულები მუშაობს', () => {
    expect(parseCatalog('?status=prototype', OPTIONS).status).toBe('upcoming');
    expect(parseCatalog('?status=in-development,released', OPTIONS).status).toBe('upcoming');
    expect(parseCatalog('?status=released', OPTIONS).status).toBe('released');
    expect(parseCatalog('?price=free', OPTIONS).free).toBe(true);
    expect(parseCatalog('?price=paid', OPTIONS).free).toBe(false);
    expect(parseCatalog('?try=demo', OPTIONS).try).toBe(true);
    expect(parseCatalog('?try=playtest,demo', OPTIONS).try).toBe(true);
    expect(parseCatalog('?platform=Linux,Windows&genre=Horror', OPTIONS)).toMatchObject({ platform: 'Linux', genre: 'Horror' });
  });
  it('უცნობი მნიშვნელობა იგნორირდება', () => {
    expect(parseCatalog('?status=x&price=%3Cscript%3E&try=no&platform=DOS&genre=&developer=nobody&sort=rand&foo=bar', OPTIONS)).toEqual(EMPTY);
    expect(parseCatalog('?platform=Windows')).toMatchObject({ platform: '' }); // სიის გარეშე არაფერია ნებადართული
  });
  it('მძიმიანი სახელი მთლიანად ემთხვევა; საძიებო ტექსტი მოკლდება', () => {
    expect(parseCatalog(`?developer=${encodeURIComponent('A, B Games')}`, OPTIONS).developer).toBe('A, B Games');
    expect(parseCatalog(`?q=${'a'.repeat(200)}`, OPTIONS).q).toHaveLength(60);
    expect(parseCatalog('?q=%20%20hell%20', OPTIONS).q).toBe('hell');
    expect(catalogSearch({ ...EMPTY, q: '   ' })).toBe('');
  });
});

describe('კატალოგი: რა ჩანს', () => {
  it('ფილები: სტატუსი, უფასო, სცადე', () => {
    expect(pick({})).toHaveLength(5);
    expect(pick({ status: 'released' })).toEqual(['Zeta', 'ქართული თამაში']);
    expect(pick({ status: 'upcoming' })).toEqual(['alpha', 'Beta', '2048 GE']); // მზადდება + პროტოტიპი
    expect(pick({ free: true })).toEqual(['alpha', 'ქართული თამაში']); // უცნობი ფასი უფასოდ არ ითვლება
    expect(pick({ try: true })).toEqual(['Beta']);
  });
  it('სიები და მათი კომბინაცია', () => {
    expect(pick({ platform: 'Linux' })).toEqual(['Beta']);
    expect(pick({ genre: 'Horror' })).toEqual(['alpha']);
    expect(pick({ developer: 'ტიგა' })).toEqual(['alpha', 'Beta']);
    expect(pick({ developer: 'ტიგა', status: 'upcoming', platform: 'Windows' })).toEqual(['Beta']);
    expect(pick({ status: 'released', try: true })).toEqual([]);
  });
  it('ძებნა სახელსა და დეველოპერში, რეგისტრის გარეშე', () => {
    expect(pick({ q: 'ALPHA' })).toEqual(['alpha']);
    expect(pick({ q: ' anti-gaming ' })).toEqual(['Zeta', '2048 GE']);
    expect(pick({ q: 'ქართ' })).toEqual(['ქართული თამაში']);
    expect(pick({ q: 'ტიგა', free: true })).toEqual(['alpha']);
    expect(pick({ q: 'არარსებული' })).toEqual([]);
    expect(matchGame({ name: null, developer: undefined, status: 'released' }, { ...EMPTY, q: 'x' })).toBe(false);
  });
});

describe('კატალოგი: დალაგება', () => {
  it('ნაგულისხმევი: გამოშვებული, მზადდება, პროტოტიპი; შიგნით ანბანით', () => {
    expect(names(sortGames(ROWS))).toEqual(['ქართული თამაში', 'Zeta', '2048 GE', 'Beta', 'alpha']);
    expect(names(sortGames(ROWS, 'def'))).toEqual(names(sortGames(ROWS)));
  });
  it('პოპულარული: რევიუების რაოდენობით; ტოლზე ნაგულისხმევი რიგი', () => {
    expect(names(sortGames(ROWS, 'pop'))).toEqual(['Beta', 'Zeta', 'ქართული თამაში', '2048 GE', 'alpha']);
  });
  it('ანბანით: ციფრი, ქართული, ლათინური; რეგისტრი არ მოქმედებს', () => {
    expect(names(sortGames(ROWS, 'az'))).toEqual(['2048 GE', 'ქართული თამაში', 'alpha', 'Beta', 'Zeta']);
  });
  it('საწყის სიას არ ცვლის', () => {
    const before = names(ROWS);
    sortGames(ROWS, 'az');
    expect(names(ROWS)).toEqual(before);
  });
});

describe('კატალოგი: ფილები და ჩიპები', () => {
  it('ფილების რიცხვები', () => {
    expect(tileCounts(ROWS)).toEqual({ all: 5, developers: 3, released: 2, upcoming: 3, dev: 2, proto: 1, free: 2, try: 1 });
    expect(tileCounts([])).toEqual({ all: 0, developers: 0, released: 0, upcoming: 0, dev: 0, proto: 0, free: 0, try: 0 });
  });
  it('ჩიპები ჩართული ფილტრების რიგით', () => {
    expect(chipsOf(EMPTY)).toEqual([]);
    expect(chipsOf({ ...EMPTY, sort: 'az' })).toEqual([]); // დალაგება ფილტრი არ არის
    expect(chipsOf({ status: 'released', free: true, try: true, q: ' hell ', platform: 'Windows', genre: 'RPG', developer: 'ტიგა', sort: 'def' })).toEqual([
      { key: 'status', label: 'გამოშვებულია' }, { key: 'free', label: 'უფასო' }, { key: 'try', label: 'სცადე უფასოდ' },
      { key: 'platform', label: 'Windows' }, { key: 'genre', label: 'RPG' }, { key: 'developer', label: 'ტიგა' }, { key: 'q', label: '„hell“' },
    ]);
    expect(chipsOf({ ...EMPTY, status: 'upcoming' })[0].label).toBe('მზადდება');
  });
  it('ჩიპი თავის ფილტრს ხსნის; „გასუფთავება“ ყველას, დალაგების გარდა', () => {
    const state = { ...EMPTY, status: 'released', free: true, q: 'x', genre: 'RPG', sort: 'pop' };
    expect(clearKey(state, 'status')).toEqual({ ...state, status: 'all' });
    expect(clearKey(state, 'free')).toEqual({ ...state, free: false });
    expect(clearKey(state, 'q')).toEqual({ ...state, q: '' });
    expect(clearAll(state)).toEqual({ ...EMPTY, sort: 'pop' });
  });
  it('„ყველა“ ფილა და ტელეფონის ფილტრების რიცხვი', () => {
    expect(allTileOn(EMPTY)).toBe(true);
    expect(allTileOn({ ...EMPTY, genre: 'RPG', q: 'x' })).toBe(true);
    expect(allTileOn({ ...EMPTY, free: true })).toBe(false);
    expect(allTileOn({ ...EMPTY, status: 'upcoming' })).toBe(false);
    expect(listFilters(EMPTY)).toBe(0);
    expect(listFilters({ ...EMPTY, platform: 'Windows', developer: 'ტიგა', free: true, q: 'x' })).toBe(2);
  });
});
