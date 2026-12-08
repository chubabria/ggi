import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import { KIND_NAMES, KIND_HELP, phase, left, requirements, gate, gateText, answer, parseCodes, codesError, LEVEL_OPTIONS, closesAt, rewardArgs } from '../../src/lib/rewards.js';
import { LEVELS } from '../../src/lib/levels.js';

const reward = (over = {}) => ({ kind: 'claim', status: 'open', quantity: 3, taken: 0, min_points: 0, min_month: 0, closes_at: null, ...over });
const NOW = Date.parse('2026-12-08T12:00:00Z');

describe('მდგომარეობა', () => {
  it('ღია, ვადაგასული, დასრულებული, გაუქმებული', () => {
    expect(phase(reward(), NOW)).toBe('open');
    expect(phase(reward({ closes_at: '2026-12-09T00:00:00Z' }), NOW)).toBe('open');
    expect(phase(reward({ closes_at: '2026-12-08T12:00:00Z' }), NOW)).toBe('expired');
    expect(phase(reward({ status: 'done' }), NOW)).toBe('done');
    expect(phase(reward({ status: 'cancelled', closes_at: '2020-01-01T00:00:00Z' }), NOW)).toBe('cancelled');
  });
  it('დარჩენილი რაოდენობა უარყოფითი არ ხდება', () => {
    expect(left(reward({ taken: 1 }))).toBe(2);
    expect(left(reward({ taken: 5 }))).toBe(0);
    expect(left({})).toBe(0);
  });
});

describe('პირობები', () => {
  it('ზღვრის გარეშე ყველა წევრისთვისაა', () => {
    expect(requirements(reward())).toEqual(['ყველა წევრისთვის']);
  });
  it('დონის ზღვარი სახელით ჩანს, სხვა რიცხვი ქულით', () => {
    expect(requirements(reward({ min_points: 75 }))).toEqual(['დონე „მიმომხილველი“ ან მაღალი (75 ქულა)']);
    expect(requirements(reward({ min_points: 100 }))).toEqual(['მინიმუმ 100 ქულა']);
    expect(requirements(reward({ min_points: 25, min_month: 10 }))).toEqual(['დონე „მოთამაშე“ ან მაღალი (25 ქულა)', 'ამ თვეში მინიმუმ 10 ქულა']);
  });
  it('ყველა ტიპს აქვს სახელი და ახსნა', () => {
    expect(Object.keys(KIND_NAMES)).toEqual(['claim', 'raffle']);
    for (const k of Object.keys(KIND_NAMES)) expect(KIND_HELP[k]).toBeTruthy();
  });
});

describe('ვის შეუძლია', () => {
  const r = reward({ min_points: 75, min_month: 10 });
  it('სტუმარს ჯერ შესვლა სჭირდება', () => {
    expect(gate(r, null)).toEqual({ can: false, why: 'login', need: 0 });
  });
  it('ადმინი ვერ იღებს, მოდერატორი იღებს', () => {
    expect(gate(reward(), { points: 999, month: 999, rank: 2 }).why).toBe('staff');
    expect(gate(reward(), { points: 0, month: 0, rank: 3 }).why).toBe('staff');
    expect(gate(reward(), { points: 0, month: 0, rank: 1 })).toEqual({ can: true, why: null, need: 0 });
  });
  it('ჯერ დონე მოწმდება, მერე თვის ქულა; ჩანს, რამდენი აკლია', () => {
    expect(gate(r, { points: 60, month: 0, rank: 0 })).toEqual({ can: false, why: 'points', need: 15 });
    expect(gate(r, { points: 75, month: 4, rank: 0 })).toEqual({ can: false, why: 'month', need: 6 });
    expect(gate(r, { points: 75, month: 10, rank: 0 })).toEqual({ can: true, why: null, need: 0 });
    expect(gate(r, { rank: 0 })).toEqual({ can: false, why: 'points', need: 75 });
  });
  it('ახსნა წევრის ენაზეა', () => {
    expect(gateText({ why: 'points', need: 15 })).toBe('გაკლია 15 ქულა საჭირო დონემდე.');
    expect(gateText({ why: 'month', need: 6 })).toBe('ამ თვეში გაკლია კიდევ 6 ქულა.');
    expect(gateText({ why: 'staff' })).toContain('შენ მართავ');
    expect(gateText({ why: null })).toBe('');
  });
});

describe('ბაზის პასუხი', () => {
  it('წარმატება ტიპის მიხედვით', () => {
    expect(answer('claim', 'ok')).toEqual({ ok: true, text: 'მიღებულია. ნახე ზემოთ, „ჩემი ჯილდოები“.' });
    expect(answer('raffle', 'ok')).toEqual({ ok: true, text: 'ჩაწერილი ხარ. წარმატებები!' });
  });
  it('ყველა უარს აქვს თავისი ტექსტი; უცნობი პასუხი ზოგადი შეცდომაა', () => {
    const texts = ['already', 'closed', 'gone', 'staff', 'points', 'month', 'unknown'].map((c) => answer('claim', c));
    expect(texts.every((a) => a.ok === false && a.text.length > 10)).toBe(true);
    expect(new Set(texts.map((a) => a.text)).size).toBe(7);
    for (const odd of ['claim', 'raffle', 'toString', '', null, undefined, 42]) expect(answer('claim', odd)).toEqual({ ok: false, text: 'ვერ მოხერხდა. სცადე ცოტა ხანში.' });
  });
  it('ბაზის ყველა შესაძლო პასუხი დაფარულია', () => {
    const sql = fs.readFileSync(new URL('../../supabase/migrations/006_rewards.sql', import.meta.url), 'utf8');
    const returned = new Set([...sql.matchAll(/return '([a-z]+)'/g)].map((m) => m[1]));
    for (const code of returned) {
      const a = answer('claim', code);
      expect(a.text, code).not.toBe('ვერ მოხერხდა. სცადე ცოტა ხანში.');
    }
    expect(returned.size).toBeGreaterThanOrEqual(8);
  });
});

describe('გასაღებების ჩასმა', () => {
  it('თითო ხაზზე ერთი; ცარიელი და გამეორებული იყრება', () => {
    expect(parseCodes(' AAAA-1 \r\nBBBB-2\n\n   \nAAAA-1\n')).toEqual(['AAAA-1', 'BBBB-2']);
    expect(parseCodes('')).toEqual([]);
    expect(parseCodes(null)).toEqual([]);
  });
  it('შეცდომები: ცარიელი, გრძელი, ზედმეტი', () => {
    expect(codesError([], 5)).toContain('მინიმუმ ერთი');
    expect(codesError(['x'.repeat(201)], 5)).toContain('ძალიან გრძელია');
    expect(codesError(['a', 'b', 'c'], 2)).toBe('ზედმეტია: ამ ჯილდოზე კიდევ 2 გასაღების ადგილია.');
    expect(codesError(['a'], -3)).toBe('ზედმეტია: ამ ჯილდოზე კიდევ 0 გასაღების ადგილია.');
    expect(codesError(['a', 'b'], 2)).toBeNull();
  });
});

describe('ახალი ჯილდოს ფორმა', () => {
  const form = (over = {}) => ({ title: ' Hellven-ის გასაღები ', sponsor: ' Studio X ', description: ' სრული თამაში ', note: ' გააქტიურე Steam-ში ', kind: 'raffle', quantity: '3', min_points: '75', min_month: '10', closes: '2026-12-31', ...over });

  it('სწორი ფორმა ბაზის არგუმენტებად იქცევა', () => {
    expect(rewardArgs(form(), NOW)).toEqual({ args: {
      p_title: 'Hellven-ის გასაღები', p_description: 'სრული თამაში', p_sponsor: 'Studio X', p_kind: 'raffle', p_quantity: 3,
      p_min_points: 75, p_min_month: 10, p_winner_note: 'გააქტიურე Steam-ში', p_closes_at: '2026-12-31T23:59:59+04:00',
    } });
  });
  it('არასავალდებულო ველები ცარიელი შეიძლება იყოს', () => {
    const { args } = rewardArgs(form({ sponsor: '', description: '', min_points: '', min_month: '', closes: '' }), NOW);
    expect(args).toMatchObject({ p_sponsor: '', p_description: '', p_min_points: 0, p_min_month: 0, p_closes_at: null });
  });
  it('შეცდომები ფორმაშივე ჩანს', () => {
    const bad = [{ title: 'ab' }, { title: 'x'.repeat(81) }, { kind: 'shop' }, { kind: 'toString' }, { quantity: '0' }, { quantity: '2.5' }, { quantity: '501' }, { quantity: '' },
      { sponsor: 'x' }, { description: 'x'.repeat(601) }, { note: 'x'.repeat(401) }, { note: '' }, { note: ' a ' }, { min_points: '100' }, { min_month: '-1' }, { min_month: '1.5' }, { closes: '2026-12-01' }, { closes: 'ხვალ' }];
    for (const over of bad) {
      const res = rewardArgs(form(over), NOW);
      expect(res.args, JSON.stringify(over).slice(0, 40)).toBeUndefined();
      expect(res.error.length).toBeGreaterThan(8);
    }
  });
  it('ვადა იმ დღის ბოლოა თბილისის დროით', () => {
    expect(closesAt('2026-12-08')).toBe('2026-12-08T23:59:59+04:00');
    expect(closesAt('')).toBeNull();
    expect(rewardArgs(form({ closes: '2026-12-08' }), NOW).args.p_closes_at).toBe('2026-12-08T23:59:59+04:00'); // დღესვე, საღამომდე
  });
  it('დონეების სია levels.js-იდან მოდის', () => {
    expect(LEVEL_OPTIONS).toHaveLength(LEVELS.length);
    expect(LEVEL_OPTIONS[0]).toEqual({ value: 0, label: 'ყველა წევრი' });
    expect(LEVEL_OPTIONS[2]).toEqual({ value: 75, label: 'მიმომხილველი (75 ქულიდან)' });
  });
});
