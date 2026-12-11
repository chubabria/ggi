import { describe, it, expect } from 'vitest';
import { NAV, VIEWS, WAITING, viewOf, ageText, oldest, waitingView, badgeText, OLD_AFTER, queueKind, queueHash, sortQueue, queueChips, waitText } from '../../src/lib/team.js';

const NOW = Date.parse('2026-12-11T12:00:00Z');
const ago = (ms) => new Date(NOW - ms).toISOString();
const H = 3600e3;
const D = 24 * H;

describe('გუნდის მენიუ და ხედები', () => {
  it('ყოველ პუნქტს აქვს სახელი და როლი; id არ მეორდება', () => {
    const items = NAV.filter((i) => !i.group);
    expect(new Set(items.map((i) => i.id)).size).toBe(items.length);
    for (const i of items) {
      expect(i.label, i.id).toBeTruthy();
      expect([1, 2], i.id).toContain(i.min);
    }
  });

  it('ყოველ ჯგუფში არის პუნქტი, რომელიც მოდერატორსაც უჩანს (ცარიელი სათაური არ რჩება)', () => {
    let group = null;
    const seen = {};
    for (const i of NAV) {
      if (i.group) { group = i.group; seen[group] = false; continue; }
      if (group && i.min === 1) seen[group] = true;
    }
    expect(Object.keys(seen)).toEqual(['კონტენტი', 'ხალხი', 'სისტემა']);
    expect(Object.values(seen).every(Boolean)).toBe(true);
  });

  it('ხედი არის ყველა პუნქტი, გარდა ცალკე გვერდისა; ზედა წარწერა ჯგუფის სახელია', () => {
    expect(Object.keys(VIEWS)).toEqual(NAV.filter((i) => i.id && !i.href).map((i) => i.id));
    expect(VIEWS.analytics).toBeUndefined();
    expect(VIEWS.dashboard).toEqual({ title: 'დეშბორდი', kicker: '/// გუნდის გვერდი', min: 1 });
    expect(VIEWS.queue).toEqual({ title: 'რიგი', kicker: '/// მოდერაცია', min: 1 });
    expect(VIEWS.claims).toBeUndefined(); // „მაქვს ეს თამაში“ მხოლოდ რიგშია
    expect(VIEWS.posts.kicker).toBe('/// კონტენტი');
    expect(VIEWS.rewards).toEqual({ title: 'ჯილდოები', kicker: '/// ხალხი', min: 2 });
    expect(VIEWS.log.kicker).toBe('/// სისტემა');
  });

  it('რიცხვი მენიუში მხოლოდ „რიგს“ აქვს; რიგის ტიპებს სახელი, ფერი და როლი აქვს', () => {
    expect(NAV.filter((i) => i.wait).map((i) => [i.id, i.wait])).toEqual([['queue', 'all']]);
    expect(new Set(WAITING.map((k) => k.id)).size).toBe(WAITING.length);
    expect(new Set(WAITING.map((k) => k.color)).size).toBe(WAITING.length);
    for (const k of WAITING) {
      expect(k.name, k.id).toBeTruthy();
      expect(k.color, k.id).toMatch(/^#[0-9a-f]{6}$/);
      expect([1, 2], k.id).toContain(k.min);
    }
  });

  it('მისამართიდან ხედი: უცნობი და დახურული დეშბორდზე ბრუნდება', () => {
    expect(viewOf('#rewards', 2)).toBe('rewards');
    expect(viewOf('rewards', 2)).toBe('rewards');
    expect(viewOf('#rewards', 1)).toBe('dashboard');
    expect(viewOf('#reviews', 1)).toBe('reviews');
    expect(viewOf('', 2)).toBe('dashboard');
    expect(viewOf(undefined)).toBe('dashboard');
    expect(viewOf('#analytics', 2)).toBe('dashboard');
    expect(viewOf('#queue', 1)).toBe('queue');
    expect(viewOf('#queue/claims', 1)).toBe('queue');
    expect(viewOf('#queue/nope', 1)).toBe('queue');
    expect(viewOf('#rewards/x', 1)).toBe('dashboard');
    for (const bad of ['#nope', '#__proto__', '#constructor', '#toString', '#<script>']) expect(viewOf(bad, 2), bad).toBe('dashboard');
  });
});

describe('რამდენი ხანია ელოდება', () => {
  it('წუთი, საათი, დღე', () => {
    expect(ageText(ago(20e3), NOW)).toBe('ახლახან');
    expect(ageText(ago(5 * 60e3), NOW)).toBe('5 წთ');
    expect(ageText(ago(59 * 60e3 + 59e3), NOW)).toBe('59 წთ');
    expect(ageText(ago(20 * H), NOW)).toBe('20 სთ');
    expect(ageText(ago(4 * D + 3 * H), NOW)).toBe('4 დღე');
  });
  it('მომავლის თარიღი „ახლახან“-ია; არასწორი ცარიელია', () => {
    expect(ageText(new Date(NOW + H).toISOString(), NOW)).toBe('ახლახან');
    for (const bad of [null, undefined, '', 'გუშინ']) expect(ageText(bad, NOW)).toBe('');
  });
  it('უძველესი თარიღი', () => {
    expect(oldest([ago(H), ago(3 * D), ago(2 * H)])).toBe(ago(3 * D));
    expect(oldest([null, 'x', ago(H)])).toBe(ago(H));
    expect(oldest([])).toBeNull();
    expect(oldest(null)).toBeNull();
  });
});

describe('ელოდება შენს გადაწყვეტილებას', () => {
  it('ადმინი ხედავს ყველა ტიპს, მოდერატორი მხოლოდ თავისას', () => {
    expect(waitingView({}, {}, 2, NOW).rows.map((r) => r.id)).toEqual(['posts', 'claims', 'events', 'developers', 'cards', 'playtests', 'publishers', 'pitches']);
    expect(waitingView({}, {}, 1, NOW).rows.map((r) => r.id)).toEqual(['posts', 'claims', 'playtests']);
  });

  it('ჯამი, ზოლის სიგანე და უძველესი', () => {
    const v = waitingView({ posts: 2, claims: 4, events: 1, developers: 0, cards: 1, playtests: 0, publishers: 0, pitches: 0 },
      { posts: ago(2 * D), claims: ago(20 * H), events: ago(5 * H), cards: ago(6 * H) }, 2, NOW);
    expect(v.total).toBe(8);
    expect(v.loaded).toBe(true);
    expect(v.oldest).toBe('2 დღე');
    expect(v.oldestOld).toBe(true);
    expect(v.rows.map((r) => [r.id, r.n, r.w, r.age, r.old])).toEqual([
      ['posts', 2, 50, '2 დღე', true],
      ['claims', 4, 100, '20 სთ', false],
      ['events', 1, 25, '5 სთ', false],
      ['developers', 0, 0, '', false],
      ['cards', 1, 25, '6 სთ', false],
      ['playtests', 0, 0, '', false],
      ['publishers', 0, 0, '', false],
      ['pitches', 0, 0, '', false],
    ]);
  });

  it('მოდერატორის ჯამში ადმინის ტიპები არ ითვლება', () => {
    const v = waitingView({ posts: 1, events: 5, cards: 3, claims: 0, playtests: 2 }, { events: ago(9 * D) }, 1, NOW);
    expect(v.total).toBe(3);
    expect(v.oldest).toBe('');
  });

  it('რაც ჯერ არ ჩატვირთულა, ცნობილი არ არის; ცარიელ ტიპს ძველი თარიღი არ მიეწერება', () => {
    const v = waitingView({ posts: 0, claims: 1 }, { posts: ago(30 * D), claims: ago(H) }, 1, NOW);
    expect(v.loaded).toBe(false);
    expect(v.rows.find((r) => r.id === 'playtests')).toMatchObject({ known: false, n: 0 });
    expect(v.rows.find((r) => r.id === 'posts')).toMatchObject({ known: true, n: 0, age: '', old: false });
    expect(v.oldest).toBe('1 სთ');
    expect(v.oldestOld).toBe(false);
  });

  it('ვერ ჩატვირთული სია (null) ნული არ არის: რიცხვი უცნობია, მაგრამ ჩატვირთვა დასრულებულია', () => {
    const v = waitingView({ posts: 2, claims: null, playtests: 0 }, { posts: ago(H) }, 1, NOW);
    expect(v.loaded).toBe(true);
    expect(v.failed).toBe(true);
    expect(v.total).toBe(2);
    expect(v.rows.find((r) => r.id === 'claims')).toMatchObject({ known: false, failed: true, n: 0, w: 0 });
    expect(waitingView({ posts: 1, claims: 0, playtests: 0 }, {}, 1, NOW).failed).toBe(false);
  });

  it('უცნაური რიცხვები ნულად ითვლება', () => {
    const v = waitingView({ posts: -3, claims: 2.5, playtests: '7' }, {}, 1, NOW);
    expect(v.total).toBe(0);
    expect(v.loaded).toBe(false);
  });

  it('ზუსტად ორი დღე უკვე ძველია', () => {
    expect(waitingView({ posts: 1 }, { posts: ago(OLD_AFTER) }, 1, NOW).rows[0].old).toBe(true);
    expect(waitingView({ posts: 1 }, { posts: ago(OLD_AFTER - 1000) }, 1, NOW).rows[0].old).toBe(false);
  });

  it('მენიუს რიცხვი', () => {
    expect([0, 1, 99, 100, -1, undefined, 2.5].map(badgeText)).toEqual(['', '1', '99', '99+', '', '', '']);
  });
});

describe('რიგი', () => {
  const item = (key, kind, back) => ({ key, kind, at: back == null ? null : ago(back) });

  it('ტიპი მისამართიდან: უცნობი და ამ როლისთვის დახურული „ყველა“-ა', () => {
    expect(queueKind('#queue/claims', 1)).toBe('claims');
    expect(queueKind('#queue/cards', 2)).toBe('cards');
    expect(queueKind('#queue/cards', 1)).toBe('all');
    expect(queueKind('#queue', 2)).toBe('all');
    expect(queueKind('#queue/', 2)).toBe('all');
    expect(queueKind('#posts/claims', 2)).toBe('all');
    expect(queueKind('', 2)).toBe('all');
    for (const bad of ['#queue/__proto__', '#queue/all', '#queue/<b>', '#queue/claims/x/y']) expect(['all', 'claims'], bad).toContain(queueKind(bad, 2));
    expect(queueKind('#queue/__proto__', 2)).toBe('all');
  });

  it('მისამართი ტიპიდან', () => {
    expect(queueHash('all')).toBe('#queue');
    expect(queueHash()).toBe('#queue');
    expect(queueHash('claims')).toBe('#queue/claims');
    for (const k of WAITING) expect(queueKind(queueHash(k.id), 2)).toBe(k.id);
  });

  it('ჯერ ყველაზე ძველი; უთარიღო ბოლოშია; ტოლებში რიგი არ იცვლება', () => {
    const list = [item('a', 'posts', H), item('b', 'claims', 4 * D), item('c', 'cards', null), item('d', 'events', 2 * D), item('e', 'posts', H), { key: 'f', kind: 'posts', at: 'x' }];
    expect(sortQueue(list).map((i) => i.key)).toEqual(['b', 'd', 'a', 'e', 'c', 'f']);
    expect(list.map((i) => i.key)).toEqual(['a', 'b', 'c', 'd', 'e', 'f']); // საწყისი სია არ იცვლება
    expect(sortQueue(null)).toEqual([]);
  });

  it('ფილტრის ღილაკები: ამ როლის ტიპები თავისი რიცხვით', () => {
    const list = [item('a', 'posts', H), item('b', 'claims', H), item('c', 'claims', H), item('d', 'cards', H), item('e', 'nope', H)];
    const admin = queueChips(list, 2, 'claims');
    expect(admin.map((c) => [c.id, c.n, c.pressed])).toEqual([
      ['all', 4, false], ['posts', 1, false], ['claims', 2, true], ['events', 0, false], ['developers', 0, false], ['cards', 1, false], ['playtests', 0, false], ['publishers', 0, false], ['pitches', 0, false]]);
    expect(admin[0].label).toBe('ყველა');
    expect(admin[2].label).toBe('„მაქვს ეს თამაში“');
    const mod = queueChips(list, 1);
    expect(mod.map((c) => [c.id, c.n, c.pressed])).toEqual([['all', 3, true], ['posts', 1, false], ['claims', 2, false], ['playtests', 0, false]]);
    expect(queueChips(null, 1)[0]).toMatchObject({ n: 0, pressed: true });
  });

  it('ბარათის წარწერა: რამდენი ხანია ელოდება', () => {
    expect(waitText(ago(4 * D), NOW)).toEqual({ text: 'ელოდება 4 დღე', old: true });
    expect(waitText(ago(20 * H), NOW)).toEqual({ text: 'ელოდება 20 სთ', old: false });
    expect(waitText(ago(5 * 60e3), NOW)).toEqual({ text: 'ელოდება 5 წთ', old: false });
    expect(waitText(ago(10e3), NOW)).toEqual({ text: 'ახლახან შემოვიდა', old: false });
    expect(waitText(ago(OLD_AFTER), NOW).old).toBe(true);
    expect(waitText(null, NOW)).toEqual({ text: '', old: false });
    expect(waitText('x', NOW)).toEqual({ text: '', old: false });
  });
});
