// ვაკანსიების გვერდის ფილტრი და დაჯგუფება (src/lib/job-board.js).
import { describe, it, expect } from 'vitest';
import { EMPTY, parseJobs, jobsSearch, matchJob, jobTiles, groupJobs, jobChips, clearKey } from '../../src/lib/job-board.js';

const STUDIOS = ['founder', 'g5', 'lutor'];
const ROWS = [
  { title: 'Game Designer', studio: 'founder', origin: 'georgian' },
  { title: 'Senior Unity Developer', studio: 'founder', origin: 'georgian' },
  { title: 'HR People Partner', studio: 'g5', origin: 'foreign' },
  { title: 'Product Manager', studio: 'g5', origin: 'foreign' },
  { title: 'Vice President of Product', studio: 'g5', origin: 'foreign' },
  { title: 'Unity Developer', studio: 'lutor', origin: 'georgian' },
];
const pick = (state) => ROWS.filter((r) => matchJob(r, { ...EMPTY, ...state })).map((r) => r.title);

describe('ვაკანსიები: მისამართი', () => {
  it('ცარიელი მისამართი ნაგულისხმევ მდგომარეობას იძლევა', () => {
    expect(parseJobs('', STUDIOS)).toEqual(EMPTY);
    expect(jobsSearch(EMPTY)).toBe('');
  });
  it('მდგომარეობა მისამართში იწერება და იქიდან იგივე იკითხება', () => {
    const state = { origin: 'foreign', studio: 'g5', q: 'product manager' };
    expect(jobsSearch(state)).toBe('?origin=foreign&studio=g5&q=product+manager');
    expect(parseJobs(jobsSearch(state), STUDIOS)).toEqual(state);
  });
  it('ძველი ბმული რამდენიმე მნიშვნელობით: პირველი ნაცნობი რჩება', () => {
    expect(parseJobs('?origin=georgian,foreign&studio=nobody,lutor,g5&location=Tbilisi', STUDIOS)).toEqual({ origin: 'georgian', studio: 'lutor', q: '' });
  });
  it('უცნობი მნიშვნელობა იგნორირდება; ძებნის ტექსტი მოკლდება', () => {
    expect(parseJobs('?origin=%3Cscript%3E&studio=nobody&foo=bar', STUDIOS)).toEqual(EMPTY);
    expect(parseJobs('?studio=g5')).toEqual(EMPTY); // სიის გარეშე არაფერია ნებადართული
    expect(parseJobs(`?q=${'a'.repeat(200)}`, STUDIOS).q).toHaveLength(60);
    expect(parseJobs('?q=%20unity%20', STUDIOS).q).toBe('unity');
    expect(jobsSearch({ ...EMPTY, q: '  ' })).toBe('');
  });
});

describe('ვაკანსიები: რა ჩანს', () => {
  it('წარმომავლობა, სტუდია და ძებნა ერთად მუშაობს', () => {
    expect(pick({})).toHaveLength(6);
    expect(pick({ origin: 'georgian' })).toEqual(['Game Designer', 'Senior Unity Developer', 'Unity Developer']);
    expect(pick({ origin: 'foreign' })).toHaveLength(3);
    expect(pick({ studio: 'lutor' })).toEqual(['Unity Developer']);
    expect(pick({ q: 'UNITY' })).toEqual(['Senior Unity Developer', 'Unity Developer']);
    expect(pick({ q: 'unity', studio: 'founder' })).toEqual(['Senior Unity Developer']);
    expect(pick({ q: 'founder' })).toEqual([]); // სტუდიის სახელში არ ეძებს
    expect(pick({ origin: 'foreign', studio: 'founder' })).toEqual([]);
    expect(matchJob({ title: null, studio: 'x', origin: 'georgian' }, { ...EMPTY, q: 'a' })).toBe(false);
  });
  it('ფილები: ვაკანსიები და სტუდიები', () => {
    expect(jobTiles(ROWS)).toEqual([
      { key: 'all', label: 'ღია ვაკანსია', n: 6, studios: 3 },
      { key: 'georgian', label: 'ქართულ სტუდიებში', n: 3, studios: 2 },
      { key: 'foreign', label: 'უცხოურ სტუდიებში', n: 3, studios: 1 },
    ]);
    expect(jobTiles([]).map((t) => [t.n, t.studios])).toEqual([[0, 0], [0, 0], [0, 0]]);
  });
  it('დაჯგუფება: მეტი ვაკანსია ზემოთ, ტოლზე საწყისი რიგი', () => {
    expect(groupJobs(ROWS).map((g) => [g.studio, g.rows.length])).toEqual([['g5', 3], ['founder', 2], ['lutor', 1]]);
    expect(groupJobs(ROWS.filter((r) => r.origin === 'georgian')).map((g) => g.studio)).toEqual(['founder', 'lutor']);
    expect(groupJobs([ROWS[5], ROWS[0]]).map((g) => g.studio)).toEqual(['lutor', 'founder']);
    expect(groupJobs([])).toEqual([]);
  });
  it('ჩიპები და მოხსნა', () => {
    expect(jobChips(EMPTY)).toEqual([]);
    const state = { origin: 'foreign', studio: 'g5', q: ' unity ' };
    expect(jobChips(state, { g5: 'G5 Entertainment' })).toEqual([
      { key: 'origin', label: 'უცხოური, საქართველოში' }, { key: 'studio', label: 'G5 Entertainment' }, { key: 'q', label: '„unity“' },
    ]);
    expect(jobChips({ ...EMPTY, studio: 'g5' })[0].label).toBe('g5'); // სახელის გარეშე slug
    expect(clearKey(state, 'origin')).toEqual({ ...state, origin: 'all' });
    expect(clearKey(state, 'studio')).toEqual({ ...state, studio: '' });
    expect(clearKey(state, 'q')).toEqual({ ...state, q: '' });
  });
});
