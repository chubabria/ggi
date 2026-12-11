import { describe, it, expect } from 'vitest';
import { tierOf, stockOf, gateProgress, TIER_COLORS, MONTH_COLOR, OPEN_COLOR } from '../../src/lib/reward-look.js';
import { LEVELS } from '../../src/lib/levels.js';

describe('დონის ფერი', () => {
  it('ფერი თითო დონეზე', () => expect(TIER_COLORS).toHaveLength(LEVELS.length));
  it('დონის ზღვარი → ნომერი, ფერი და სახელი', () => {
    expect(tierOf({ min_points: 25 })).toEqual({ n: 2, color: '#22C57A', name: 'მოთამაშე' });
    expect(tierOf({ min_points: 150 })).toEqual({ n: 4, color: '#A855F7', name: 'მცოდნე' });
    expect(tierOf({ min_points: 1200 })).toEqual({ n: 7, color: '#E5202E', name: 'ლეგენდა' });
  });
  it('ზღვარი დონეებს შორის: ქვედა დონე', () => expect(tierOf({ min_points: 100 }).n).toBe(3));
  it('დონის გარეშე: თვის პირობა ყვითელი, დანარჩენი ნაცრისფერი', () => {
    expect(tierOf({ min_points: 0, min_month: 10 })).toEqual({ n: 0, color: MONTH_COLOR, name: null });
    expect(tierOf({ min_points: 0, min_month: 0 })).toEqual({ n: 0, color: OPEN_COLOR, name: null });
    expect(tierOf({})).toEqual({ n: 0, color: OPEN_COLOR, name: null });
  });
});

describe('მარაგი', () => {
  it('დარჩენილი, პროცენტი და ტექსტი', () => {
    expect(stockOf({ quantity: 10, taken: 7 })).toEqual({ left: 3, total: 10, pct: 30, color: '#E5202E', text: '3 / 10', aria: 'დარჩა 3 / 10' });
  });
  it('ფერი ზღვრებით', () => {
    expect(stockOf({ quantity: 10, taken: 3 }).color).toBe('#F5C542'); // 70%
    expect(stockOf({ quantity: 10, taken: 2 }).color).toBe('#22C57A'); // 80%
    expect(stockOf({ quantity: 20, taken: 6 }).color).toBe('#F5C542'); // 70%
  });
  it('გადაჭარბება და ცარიელი მნიშვნელობები', () => {
    expect(stockOf({ quantity: 3, taken: 5 })).toMatchObject({ left: 0, pct: 0 });
    expect(stockOf({ quantity: 0, taken: 0 })).toMatchObject({ left: 0, total: 0, pct: 0 });
    expect(stockOf({ quantity: 5 })).toMatchObject({ left: 5, pct: 100 });
    expect(stockOf({ quantity: 4, taken: -2 })).toMatchObject({ left: 4, pct: 100 });
  });
});

describe('ჩაკეტილის ზოლი', () => {
  const me = { points: 112, month: 34, rank: 0 };
  it('დონე: რამდენი აქვს ზღვრიდან', () => {
    expect(gateProgress({ can: false, why: 'points', need: 38 }, { min_points: 150, min_month: 0 }, me))
      .toEqual({ have: 112, target: 150, pct: 75, text: '112 / 150 ქულა', aria: 'დონემდე 112 / 150 ქულა' });
  });
  it('თვე', () => {
    expect(gateProgress({ can: false, why: 'month', need: 16 }, { min_points: 0, min_month: 50 }, me))
      .toMatchObject({ have: 34, target: 50, pct: 68, text: '34 / 50 ქულა', aria: 'ამ თვეში 34 / 50 ქულა' });
  });
  it('სხვა მიზეზზე ზოლი არ არის', () => {
    expect(gateProgress({ can: false, why: 'login' }, { min_points: 75 }, null)).toBeNull();
    expect(gateProgress({ can: false, why: 'staff' }, { min_points: 75 }, me)).toBeNull();
    expect(gateProgress({ can: true, why: null }, { min_points: 75 }, me)).toBeNull();
    expect(gateProgress({ can: false, why: 'points' }, { min_points: 0 }, me)).toBeNull();
  });
});
