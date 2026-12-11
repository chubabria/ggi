import { describe, it, expect } from 'vitest';
import { podium } from '../../src/lib/podium.js';
import { badgeCards } from '../../src/lib/badge-cards.js';
import { BADGES } from '../../src/lib/levels.js';

const r = (place, username) => ({ place, id: username, username, display_name: null, points: 10 });

describe('ლიდერბორდის კვარცხლბეკი', () => {
  it('პირველი სამი: პირველი შუა სვეტშია, მეორე მარცხნივ, მესამე მარჯვნივ', () => {
    const p = podium([r(1, 'a'), r(2, 'b'), r(3, 'c'), r(4, 'd')]);
    expect(p.map((x) => [x.username, x.place, x.column])).toEqual([['a', 1, 2], ['b', 2, 1], ['c', 3, 3]]);
  });

  it('ნაკლები წევრი: მხოლოდ რაც არის', () => {
    expect(podium([r(1, 'a')]).map((x) => x.column)).toEqual([2]);
    expect(podium([])).toEqual([]);
    expect(podium(null)).toEqual([]);
  });

  it('გაზიარებული ადგილი ნამდვილ ადგილს ინარჩუნებს და მეოთხე ადგილი არ შედის', () => {
    expect(podium([r(1, 'a'), r(1, 'b'), r(3, 'c'), r(4, 'd')]).map((x) => x.place)).toEqual([1, 1, 3]);
    expect(podium([r(1, 'a'), r(2, 'b'), r(2, 'c'), r(4, 'd')]).map((x) => x.username)).toEqual(['a', 'b', 'c']);
    expect(podium([r(1, 'a'), r(1, 'b'), r(1, 'c'), r(1, 'd')])).toHaveLength(3);
    expect(podium([r(1, 'a'), r(4, 'd')]).map((x) => x.username)).toEqual(['a']);
  });

  it('არასწორი სტრიქონები გამოტოვებულია', () => {
    expect(podium([null, { place: '1' }, r(2, 'b')]).map((x) => x.username)).toEqual(['b']);
  });
});

describe('პროფილის ბეჯების ბარათები', () => {
  const total = Object.keys(BADGES).length;

  it('ყველა ბეჯი ჩანს: მიღებული წინ, დაკეტილი უკან', () => {
    const { cards, got } = badgeCards([{ badge: 'tester' }, { badge: 'first_review' }]);
    expect(cards).toHaveLength(total);
    expect(got).toBe(2);
    expect(cards.slice(0, 2).every((c) => c.got)).toBe(true);
    expect(cards.slice(2).every((c) => !c.got)).toBe(true);
    expect(cards[0]).toMatchObject({ id: 'first_review', name: BADGES.first_review.name, text: BADGES.first_review.text });
  });

  it('უცნობი ბეჯი მიღებულად ჩანს თავისი კოდით', () => {
    const { cards, got, total: t } = badgeCards([{ badge: 'unknown_future_badge' }]);
    expect(got).toBe(1);
    expect(t).toBe(total + 1);
    expect(cards[0]).toEqual({ id: 'unknown_future_badge', name: 'unknown_future_badge', text: '', got: true });
  });

  it('ბეჯის გარეშე ან ცუდი პასუხით: ყველა დაკეტილია', () => {
    for (const v of [[], null, undefined, [null, { badge: 5 }]]) {
      const { cards, got } = badgeCards(v);
      expect(got).toBe(0);
      expect(cards.every((c) => !c.got)).toBe(true);
    }
  });

  it('ერთი ბეჯი ორჯერ ერთხელ ითვლება', () => {
    expect(badgeCards([{ badge: 'donor' }, { badge: 'donor' }]).got).toBe(1);
  });
});
