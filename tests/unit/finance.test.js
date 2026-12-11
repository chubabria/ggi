import { describe, it, expect } from 'vitest';
import { sortEntries, computeBalances, computeGoalProgress, computeSummary, sumTiles, journalRows, openGoals } from '../../src/lib/finance-core.js';
import { shortMoney } from '../../src/lib/donation.js';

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

describe('ფინანსების გვერდის ჯამები', () => {
  // იგივე ნიმუში, რაც დიზაინის დაფაზეა: 700 ₾ შემოვიდა, 35 ₾ დაიხარჯა, $9 შემოვიდა.
  const ledger = [
    e({ id: 'r1', amount: 100, purpose: 'რეკლამა', doc: '/docs/r1.pdf' }),
    e({ id: 'r2', amount: 50, goal: 'event' }),
    e({ id: 'r3', amount: 550, goal: 'event', corrects: 'r2', doc: '/docs/r3.pdf' }),
    e({ id: 'r4', amount: 4, currency: 'USD', goal: 'upkeep', doc: '/docs/r4.pdf' }),
    e({ id: 'r5', type: 'expense', amount: 35, goal: 'upkeep', doc: '/docs/r5.pdf' }),
    e({ id: 'r6', amount: 5, currency: 'USD', goal: 'upkeep', doc: '/docs/r6.pdf' }),
  ];

  it('ცარიელი ჟურნალი', () => {
    expect(computeSummary([])).toEqual({ currencies: [], entries: 0, donations: 0, withDoc: 0 });
    expect(sumTiles(computeSummary([]), shortMoney)).toEqual([{ key: 'balance', tone: 'plain', label: 'ნაშთი', value: '0 ₾', sub: 'ჩანაწერი ჯერ არ არის' }]);
  });

  it('ვალუტების მიხედვით: შემოვიდა, დაიხარჯა, ნაშთი; ლარი პირველია', () => {
    const s = computeSummary([...ledger].reverse());
    expect(s.currencies).toEqual([
      { currency: 'GEL', income: 700, expense: 35, balance: 665 },
      { currency: 'USD', income: 9, expense: 0, balance: 9 },
    ]);
    expect(s.entries).toBe(6);
    expect(s.withDoc).toBe(5);
  });

  it('შემოწირულობა არის შემოსავალი, რომელიც მიზანს ეკუთვნის: რეკლამა და ხარჯი არ ითვლება', () => {
    expect(computeSummary(ledger).donations).toBe(4);
    expect(computeSummary([e({ purpose: 'რეკლამა' }), e({ type: 'expense', goal: 'event' })]).donations).toBe(0);
  });

  it('ნაშთი ყოველთვის უდრის computeBalances-ს; თეთრები არ იკარგება', () => {
    const odd = [...ledger, e({ amount: 0.1 }), e({ amount: 0.2 }), e({ currency: 'EUR', type: 'expense', amount: 12.34 })];
    const s = computeSummary(odd);
    expect(Object.fromEntries(s.currencies.map((c) => [c.currency, c.balance]))).toEqual(computeBalances(odd));
    expect(s.currencies.map((c) => c.currency)).toEqual(['GEL', 'USD', 'EUR']);
    expect(s.currencies[0].income).toBe(700.3);
  });

  it('უცნობი ვალუტა ბოლოშია, ანბანით', () => {
    const s = computeSummary([e({ currency: 'ZAR' }), e({ currency: 'CHF' }), e({ currency: 'EUR' })]);
    expect(s.currencies.map((c) => c.currency)).toEqual(['EUR', 'CHF', 'ZAR']);
  });

  it('ფილები: ნაშთი ყოველ ვალუტაზე, მერე შემოწირულობა და დოკუმენტი', () => {
    expect(sumTiles(computeSummary(ledger), shortMoney)).toEqual([
      { key: 'GEL', tone: 'good', label: 'ნაშთი, ლარი', value: '665 ₾', sub: 'შემოვიდა 700 ₾ · დაიხარჯა 35 ₾' },
      { key: 'USD', tone: 'good', label: 'ნაშთი, დოლარი', value: '$9', sub: 'შემოვიდა $9 · დაიხარჯა $0' },
      { key: 'donations', tone: 'plain', label: 'შემოწირულობა', value: '4', sub: 'ჩანაწერი ჟურნალში' },
      { key: 'docs', tone: 'plain', label: 'დოკუმენტი', value: '5 / 6', sub: 'ჩანაწერს ახლავს დოკუმენტი' },
    ]);
  });

  it('უარყოფითი ნაშთი წითელია და მინუსი ნიშნის წინ დგას', () => {
    const tiles = sumTiles(computeSummary([e({ currency: 'USD', amount: 20 }), e({ currency: 'USD', type: 'expense', amount: 25.5 }), e({ currency: 'CHF', type: 'expense', amount: 3 })]), shortMoney);
    expect(tiles[0]).toMatchObject({ key: 'USD', tone: 'bad', value: '−$5.5', sub: 'შემოვიდა $20 · დაიხარჯა $25.5' });
    expect(tiles[1]).toMatchObject({ key: 'CHF', tone: 'bad', label: 'ნაშთი, CHF', value: '−3 CHF' });
  });
});

describe('ჟურნალის რიგები', () => {
  const titles = { event: 'კვარტლური ივენთი' };
  it('თანხას ნიშანი აქვს; მიზანი სახელით ჩანს', () => {
    const rows = journalRows([
      e({ id: 'a', amount: 5, currency: 'USD', goal: 'event', doc: '/docs/a.pdf' }),
      e({ id: 'b', type: 'expense', amount: 35.5, party: 'მომწოდებელი', purpose: 'დომენი' }),
    ], titles, shortMoney);
    expect(rows[0]).toEqual({ id: 'a', date: '2026-12-10', party: undefined, purpose: undefined, corrects: null, note: null, goal: 'კვარტლური ივენთი', income: true, amount: '+$5', doc: '/docs/a.pdf' });
    expect(rows[1]).toMatchObject({ id: 'b', party: 'მომწოდებელი', purpose: 'დომენი', goal: null, income: false, amount: '−35.5 ₾', doc: null });
  });
  it('შესწორება და შენიშვნა რიგს მიჰყვება; უცნობი მიზანი id-ით ჩანს', () => {
    const [r] = journalRows([e({ id: 'c', corrects: 'a', note: 'თანხა შეცდომით ჩაიწერა', goal: 'gone' })], titles, shortMoney);
    expect(r).toMatchObject({ corrects: 'a', note: 'თანხა შეცდომით ჩაიწერა', goal: 'gone' });
  });
  it('რიგის თანმიმდევრობას არ ცვლის და ცარიელ ჟურნალზე ცარიელია', () => {
    expect(journalRows([e({ id: 'x' }), e({ id: 'y' })], {}, shortMoney).map((r) => r.id)).toEqual(['x', 'y']);
    expect(journalRows([], {}, shortMoney)).toEqual([]);
  });
});
