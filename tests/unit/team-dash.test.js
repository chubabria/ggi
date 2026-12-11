import { describe, it, expect } from 'vitest';
import { niceMax, monthlyFlow, unsavedCount, unsavedText, usageRows } from '../../src/lib/team-dash.js';
import { SPEC, clean } from '../../src/lib/agent-settings.js';
import fileConfig from '../../agents/config.json';

const e = (o) => ({ id: 'x', date: '2026-12-10', type: 'income', amount: 10, currency: 'GEL', ...o });
const now = new Date('2026-12-15T12:00:00Z');

describe('ღერძის ზღვარი', () => {
  it('მრგვალი რიცხვია და უდიდეს სვეტს იტევს', () => {
    expect(niceMax(0)).toBe(4);
    expect(niceMax(3)).toBe(4);
    expect(niceMax(96)).toBe(100);
    expect(niceMax(101)).toBe(200);
    expect(niceMax(4500)).toBe(5000);
    expect(niceMax(30)).toBe(40);
  });
});

describe('შემოსავალი და ხარჯი თვეების მიხედვით', () => {
  it('ცარიელ ჟურნალზე ექვსი ნულოვანი თვეა, ბოლო მიმდინარე', () => {
    const f = monthlyFlow([], { now });
    expect(f.empty).toBe(true);
    expect(f.currency).toBe('GEL');
    expect(f.months.map((m) => m.name)).toEqual(['ივლ', 'აგვ', 'სექ', 'ოქტ', 'ნოე', 'დეკ']);
    expect(f.months.every((m) => m.income === 0 && m.expense === 0 && m.inPct === 0 && m.outPct === 0)).toBe(true);
  });

  it('წლის გადაბმას სწორად ითვლის', () => {
    const f = monthlyFlow([], { now: new Date('2027-02-03T00:00:00Z') });
    expect(f.months.map((m) => m.key)).toEqual(['2026-09', '2026-10', '2026-11', '2026-12', '2027-01', '2027-02']);
  });

  it('ჯამავს თვეში, ფანჯრის გარეთ და სხვა ვალუტას არ ითვლის, თეთრები არ იკარგება', () => {
    const f = monthlyFlow([
      e({ amount: 0.1 }), e({ amount: 0.2 }), e({ type: 'expense', amount: 34 }),
      e({ date: '2026-11-02', amount: 55 }),
      e({ date: '2026-01-01', amount: 999 }),
      e({ currency: 'USD', amount: 500 }),
    ], { now });
    const dec = f.months.at(-1);
    expect(f.currency).toBe('GEL');
    expect(dec.income).toBe(0.3);
    expect(dec.expense).toBe(34);
    expect(f.months.at(-2).income).toBe(55);
    expect(f.top).toBe(100);
    expect(dec.outPct).toBe(34);
    expect(dec.inPct).toBe(2); // პატარა თანხაც ჩანს
    expect(f.empty).toBe(false);
  });

  it('ვალუტას ირჩევს ჩანაწერების რაოდენობით, ან იღებს მითითებულს', () => {
    const l = [e({ currency: 'USD' }), e({ currency: 'USD' }), e({})];
    expect(monthlyFlow(l, { now }).currency).toBe('USD');
    expect(monthlyFlow(l, { now, currency: 'GEL' }).months.at(-1).income).toBe(10);
  });
});

describe('აგენტების შეუნახავი ცვლილებები', () => {
  const saved = clean(fileConfig).settings;
  const values = () => Object.fromEntries(SPEC.map((f) => {
    const v = f.path.split('.').reduce((o, k) => o?.[k], saved);
    return [f.path, f.kind === 'b' ? v === true : String(v)];
  }));
  const aliases = () => Object.entries(saved.watch.developerAliases || {}).map(([s, n]) => `${s}: ${n.join(', ')}`).join('\n');

  it('უცვლელ ფორმაზე ნულია', () => {
    expect(unsavedCount(saved, values(), aliases())).toBe(0);
    expect(unsavedText(0)).toBe('ცვლილება არ არის');
  });

  it('ითვლის შეცვლილ ჩამრთველს, რიცხვს და სახელების სიას', () => {
    const v = values();
    const b = SPEC.find((f) => f.kind === 'b');
    const n = SPEC.find((f) => f.kind !== 'b');
    v[b.path] = !v[b.path];
    v[n.path] = 'abc'; // არასწორიც ცვლილებაა
    expect(unsavedCount(saved, v, `${aliases()}\nnew-studio: Name`)).toBe(3);
    expect(unsavedText(3)).toBe('3 შეუნახავი ცვლილება');
  });

  it('ცარიელ სტრიქონებსა და ზედმეტ ჰარებს ცვლილებად არ თვლის', () => {
    expect(unsavedCount(saved, values(), `\n  ${aliases()}  \n`)).toBe(0);
  });

  it('სანამ შენახული არ ჩაიტვირთა, ნულია', () => expect(unsavedCount(null, values(), '')).toBe(0));
});

describe('რას იყენებენ წევრები: დეშბორდის მოკლე სია', () => {
  const r = (key, state, users = 0, d30 = 0) => ({ key, state, users, d30 });
  const rows = [r('a', 'used', 3, 1), r('b', 'unused'), r('c', 'used', 9, 2), r('d', 'stale', 4), r('e', 'used', 9, 5), r('f', 'used', 1, 1), r('g', 'used', 2, 1), r('h', 'stale', 1)];

  it('ჯერ ყველაზე გამოყენებული, მერე ორი მდგარი (ჯერ 30 დღეა არავის)', () => {
    expect(usageRows(rows).map((x) => x.key)).toEqual(['e', 'c', 'a', 'g', 'd', 'h']);
  });

  it('მდგარი თუ ცოტაა, ადგილს გამოყენებული ავსებს', () => {
    expect(usageRows(rows.filter((x) => x.state === 'used')).map((x) => x.key)).toEqual(['e', 'c', 'a', 'g', 'f']);
  });

  it('ცარიელზე ცარიელია', () => expect(usageRows(null)).toEqual([]));
});
