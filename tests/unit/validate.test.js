import { describe, it, expect } from 'vitest';
import { validateLedger, validateGoals, validateAds } from '../../src/lib/validate.js';

const goals = [{ id: 'event', type: 'one-off', title: 'ივენთი', target: 4000, currency: 'GEL', description: 'x' }];
const ok = { id: '2026-001', date: '2026-12-01', type: 'income', amount: 50, currency: 'GEL', party: 'ანონიმური', purpose: 'შემოწირულობა', goal: 'event' };
const opts = { today: '2026-12-08', fileExists: (p) => p === '/docs/ok.pdf' };
const led = (over, extra = []) => validateLedger([{ ...ok, ...over }, ...extra], goals, opts);

describe('ჟურნალის შემოწმება', () => {
  it('სწორი ჩანაწერი გადის', () => expect(led({})).toEqual([]));
  it('ცარიელი ჟურნალი გადის', () => expect(validateLedger([], goals, opts)).toEqual([]));

  it.each([
    ['გამეორებული id', {}, [{ ...ok }]],
    ['არასწორი თარიღი', { date: '2026-13-40' }],
    ['არარსებული დღე', { date: '2026-02-30' }],
    ['მომავლის თარიღი', { date: '2027-01-01' }],
    ['უცნობი ტიპი', { type: 'gift' }],
    ['უარყოფითი თანხა', { amount: -5 }],
    ['ნულოვანი თანხა', { amount: 0 }],
    ['თანხა სტრიქონად', { amount: '50' }],
    ['სამი ათწილადი', { amount: 1.005 }],
    ['უცნობი ვალუტა', { currency: 'BTC' }],
    ['ვისგან აკლია', { party: '' }],
    ['დანიშნულება აკლია', { purpose: undefined }],
    ['არარსებული მიზანი', { goal: 'nope' }],
    ['corrects არარსებულზე', { corrects: '1999-001' }],
    ['corrects საკუთარ თავზე', { corrects: '2026-001' }],
    ['დოკუმენტი არ არსებობს', { doc: '/docs/missing.pdf' }],
  ])('იჭერს: %s', (_n, over, extra) => {
    expect(led(over, extra).length).toBeGreaterThan(0);
  });

  it('არსებული დოკუმენტი და გარე ბმული გადის', () => {
    expect(led({ doc: '/docs/ok.pdf' })).toEqual([]);
    expect(led({ doc: 'https://example.com/r.pdf' })).toEqual([]);
  });
  it('სწორი შესწორება გადის', () => {
    expect(led({}, [{ ...ok, id: '2026-002', type: 'expense', corrects: '2026-001' }])).toEqual([]);
  });
});

describe('მიზნების შემოწმება', () => {
  it('სწორი მიზანი გადის', () => expect(validateGoals(goals)).toEqual([]));
  it.each([
    ['გამეორებული id', [goals[0], goals[0]]],
    ['ცუდი id', [{ ...goals[0], id: 'My Goal' }]],
    ['უცნობი ტიპი', [{ ...goals[0], type: 'weekly' }]],
    ['ნულოვანი სამიზნე', [{ ...goals[0], target: 0 }]],
    ['უცნობი ვალუტა', [{ ...goals[0], currency: 'RUB' }]],
    ['აღწერა აკლია', [{ ...goals[0], description: '' }]],
    ['ცუდი ვადა', [{ ...goals[0], deadline: 'მალე' }]],
  ])('იჭერს: %s', (_n, g) => expect(validateGoals(g).length).toBeGreaterThan(0));
});

describe('რეკლამის შემოწმება', () => {
  const ad = { position: 'top', sponsor: 'კომპანია', title: 'ტექსტი', href: 'https://example.com' };
  it('სწორი რეკლამა გადის', () => expect(validateAds([ad], opts)).toEqual([]));
  it.each([
    ['უცნობი პოზიცია', { position: 'popup' }],
    ['სპონსორი აკლია', { sponsor: '' }],
    ['javascript: ბმული', { href: 'javascript:alert(1)' }],
    ['სურათი არ არსებობს', { image: '/img/ads/none.jpg' }],
    ['from გვიანია until-ზე', { from: '2027-02-01', until: '2027-01-01' }],
  ])('იჭერს: %s', (_n, over) => expect(validateAds([{ ...ad, ...over }], opts).length).toBeGreaterThan(0));
});
