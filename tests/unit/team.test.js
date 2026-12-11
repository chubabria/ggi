import { describe, it, expect } from 'vitest';
import { NAV, VIEWS, WAITING, viewOf, ageText, oldest, waitingView, badgeText, OLD_AFTER } from '../../src/lib/team.js';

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
    expect(VIEWS.posts.kicker).toBe('/// კონტენტი');
    expect(VIEWS.rewards).toEqual({ title: 'ჯილდოები', kicker: '/// ხალხი', min: 2 });
    expect(VIEWS.log.kicker).toBe('/// სისტემა');
  });

  it('რიგის ყოველი ტიპი არსებულ ხედზე მიდის და იმავე როლს უჩანს', () => {
    for (const k of WAITING) {
      expect(VIEWS[k.view], k.id).toBeTruthy();
      expect(VIEWS[k.view].min, k.id).toBe(k.min);
      expect(NAV.find((i) => i.id === k.view).wait, k.id).toBe(k.id);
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
    expect(waitingView({}, {}, 2, NOW).rows.map((r) => r.id)).toEqual(['posts', 'claims', 'events', 'developers', 'cards', 'playtests']);
    expect(waitingView({}, {}, 1, NOW).rows.map((r) => r.id)).toEqual(['posts', 'claims', 'playtests']);
  });

  it('ჯამი, ზოლის სიგანე და უძველესი', () => {
    const v = waitingView({ posts: 2, claims: 4, events: 1, developers: 0, cards: 1, playtests: 0 },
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
