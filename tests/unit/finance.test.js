import { describe, it, expect } from 'vitest';
import { sortEntries, computeBalances, computeGoalProgress, openGoals } from '../../src/lib/finance-core.js';

const e = (o) => ({ id: 'x', date: '2026-12-10', type: 'income', amount: 10, currency: 'GEL', ...o });

describe('ნაშთი', () => {
  it('ცარიელი ჟურნალი ცარიელ ნაშთს იძლევა', () => expect(computeBalances([])).toEqual({}));

  it('შემოსავალს აკლდება ხარჯი, ვალუტები ცალ-ცალკე', () => {
    const b = computeBalances([
      e({ amount: 100 }), e({ type: 'expense', amount: 30 }),
      e({ currency: 'USD', amount: 20 }), e({ currency: 'USD', type: 'expense', amount: 25 }),
    ]);
    expect(b).toEqual({ GEL: 70, USD: -5 });
  });

  it('თეთრები არ იკარგება (0.1 + 0.2)', () => {
    expect(computeBalances([e({ amount: 0.1 }), e({ amount: 0.2 })])).toEqual({ GEL: 0.3 });
    const many = Array.from({ length: 1000 }, () => e({ amount: 0.01 }));
    expect(computeBalances(many).GEL).toBe(10);
  });

  it('შესწორების ჩანაწერი (უკუგატარება) ნაშთს ასწორებს', () => {
    const b = computeBalances([e({ id: 'a', amount: 500 }), e({ id: 'b', type: 'expense', amount: 450, corrects: 'a' })]);
    expect(b.GEL).toBe(50);
  });
});

describe('მიზნის შევსება', () => {
  const once = { id: 'event', type: 'one-off', target: 4000, currency: 'GEL' };
  const monthly = { id: 'upkeep', type: 'recurring', target: 20, currency: 'USD' };
  const now = new Date('2026-12-15T12:00:00Z');

  it('ჩანაწერების გარეშე ნულია', () => {
    expect(computeGoalProgress([], once, now)).toEqual({ raised: 0, pct: 0 });
  });

  it('ითვლის მხოლოდ ამ მიზნის შემოსავალს იმავე ვალუტაში', () => {
    const ledger = [
      e({ goal: 'event', amount: 1000 }),
      e({ goal: 'event', amount: 500, currency: 'USD' }), // სხვა ვალუტა
      e({ goal: 'upkeep', amount: 300 }),                 // სხვა მიზანი
      e({ goal: 'event', type: 'expense', amount: 200 }), // ხარჯი შეგროვებულს არ აკლდება
      e({ amount: 999 }),                                 // მიზნის გარეშე
    ];
    expect(computeGoalProgress(ledger, once, now)).toEqual({ raised: 1000, pct: 25 });
  });

  it('ერთჯერადი მიზანი ყველა თვეს ითვლის', () => {
    const ledger = [e({ goal: 'event', amount: 100, date: '2026-10-01' }), e({ goal: 'event', amount: 100, date: '2026-12-01' })];
    expect(computeGoalProgress(ledger, once, now).raised).toBe(200);
  });

  it('ყოველთვიური მიზანი მხოლოდ მიმდინარე თვეს ითვლის და ახალ თვეზე ნულდება', () => {
    const ledger = [
      e({ goal: 'upkeep', currency: 'USD', amount: 5, date: '2026-11-30' }),
      e({ goal: 'upkeep', currency: 'USD', amount: 8, date: '2026-12-01' }),
      e({ goal: 'upkeep', currency: 'USD', amount: 2, date: '2026-12-31' }),
    ];
    expect(computeGoalProgress(ledger, monthly, now)).toEqual({ raised: 10, pct: 50 });
    expect(computeGoalProgress(ledger, monthly, new Date('2027-01-01T00:00:00Z'))).toEqual({ raised: 0, pct: 0 });
  });

  it('პროცენტი 100-ს არ სცდება, თანხა კი სრულად ჩანს', () => {
    expect(computeGoalProgress([e({ goal: 'event', amount: 9000 })], once, now)).toEqual({ raised: 9000, pct: 100 });
  });

  it('ნულოვანი სამიზნე არ ტეხს გვერდს', () => {
    expect(computeGoalProgress([e({ goal: 'event' })], { ...once, target: 0 }, now).pct).toBe(0);
  });
});

describe('სია', () => {
  it('ჟურნალი ახლიდან ძველისკენ ლაგდება და ორიგინალს არ ცვლის', () => {
    const ledger = [e({ id: 'a', date: '2026-01-01' }), e({ id: 'b', date: '2026-03-01' }), e({ id: 'c', date: '2026-02-01' })];
    expect(sortEntries(ledger).map((x) => x.id)).toEqual(['b', 'c', 'a']);
    expect(ledger.map((x) => x.id)).toEqual(['a', 'b', 'c']);
  });
  it('დახურული მიზანი აქტიურებში არ ჩანს', () => {
    expect(openGoals([{ id: 'a' }, { id: 'b', closed: true }]).map((g) => g.id)).toEqual(['a']);
  });
});
