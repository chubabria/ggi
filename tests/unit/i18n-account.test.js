// ეტაპი 3A: ანგარიშის გვერდების ბიბლიოთეკები ინგლისურად (loc ბოლო არგუმენტად) და ქართული ნაგულისხმევი უცვლელია.
import { describe, it, expect } from 'vitest';
import ka from '../../src/i18n/ka.js';
import { locale } from '../../src/i18n/index.js';
import { KINDS, KIND_HINTS, kindName, kindHint, postArgs, editArgs, commentArgs } from '../../src/lib/posts.js';
import { publishChecks, previewRow, kindAll, PREVIEW_EMPTY } from '../../src/lib/post-side.js';
import { KIND_NAMES, KIND_HELP, requirements, gateText, answer, kindName as rewardKind } from '../../src/lib/rewards.js';
import { gateProgress, stockOf } from '../../src/lib/reward-look.js';
import { pointSources } from '../../src/lib/point-sources.js';
import { badgeCards } from '../../src/lib/badge-cards.js';
import { BADGES, LEVELS } from '../../src/lib/levels.js';
import { noticeView, whenText } from '../../src/lib/notices.js';
import { otpMessage } from '../../src/lib/auth-errors.js';
import { safeNext, afterLogin, authRedirect, nextFrom } from '../../src/lib/return-to.js';

const EN = locale('en');
const GEO = /[Ⴀ-ჿ]/;
const now = Date.parse('2026-12-11T10:00:00Z');

describe('ლექსიკონი ემთხვევა ბიბლიოთეკების ქართულ სიებს', () => {
  it('პოსტის კატეგორიები და მინიშნებები, ჯილდოს ტიპები, ბეჯები, დონეები', () => {
    for (const [k, v] of Object.entries(KINDS)) expect(ka[`post.kind.${k}`]).toBe(v);
    for (const [k, v] of Object.entries(KIND_HINTS)) expect(ka[`post.hint.${k}`]).toBe(v);
    for (const [k, v] of Object.entries(KIND_NAMES)) expect(ka[`rw.kind.${k}`]).toBe(v);
    for (const [k, v] of Object.entries(KIND_HELP)) expect(ka[`rw.help.${k}`]).toBe(v);
    for (const [id, b] of Object.entries(BADGES)) {
      expect(ka[`badge.${id}.name`]).toBe(b.name);
      expect(ka[`badge.${id}.text`]).toBe(b.text);
    }
    LEVELS.forEach((l, i) => expect(ka[`level.${i + 1}`]).toBe(l.name));
  });
});

describe('პოსტები ინგლისურად', () => {
  it('კატეგორია, შეცდომები, შემოწმება, წინასწარი ხედი', () => {
    expect(kindName('devlog', EN)).toBe('Devlog');
    expect(kindName('weird', EN)).toBe('Post');
    expect(kindHint('team', EN)).not.toMatch(GEO);
    expect(postArgs({ kind: 'nope', title: 'x', body: 'y' }, EN).error).toBe('Choose a category.');
    expect(postArgs({ kind: 'talk', title: 'abc', body: 'y'.repeat(50) }, EN).error).toMatch(/^The title must be 5 to 120/);
    expect(editArgs('bad', { kind: 'talk', title: 'Hello world', body: 'y'.repeat(50) }, EN).error).toBe('Post not found.');
    expect(commentArgs('bad', 'hi', null, null, EN).error).not.toMatch(GEO);
    for (const c of publishChecks({ kind: 'talk', title: 'Hi', body: '' }, EN)) {
      expect(c.label).not.toMatch(GEO);
      expect(c.note).not.toMatch(GEO);
    }
    const row = previewRow({}, new Date(now), EN);
    expect([row.title, row.excerpt, row.display_name].join(' ')).not.toMatch(GEO);
    expect(kindAll('question', EN)).toBe('All questions');
    expect(kindAll('x', EN)).toBe('All posts');
  });
  it('ქართული უცვლელია', () => {
    expect(postArgs({ kind: 'nope', title: 'x', body: 'y' }).error).toBe('აირჩიე კატეგორია.');
    expect(kindAll('question')).toBe('ყველა კითხვა');
    expect(PREVIEW_EMPTY.title).toBe('შენი სათაური აქ გამოჩნდება');
    expect(publishChecks({ kind: 'talk', title: 'Hi', body: '' })[0]).toMatchObject({ label: 'კატეგორია', note: 'განხილვა' });
  });
});

describe('ჯილდოები და ქულები ინგლისურად', () => {
  it('პირობები, ბარიერი, პასუხი, მარაგი, ქულების წყაროები, ბეჯები', () => {
    expect(requirements({ min_points: LEVELS[2].min, min_month: 20 }, EN)).toEqual([`Level “${EN.t('level.3')}” or higher (${LEVELS[2].min} points)`, 'At least 20 points this month']);
    expect(requirements({}, EN)).toEqual(['All members']);
    for (const why of ['staff', 'points', 'month']) expect(gateText({ why, need: 5 }, EN)).not.toMatch(GEO);
    for (const code of ['ok', 'already', 'closed', 'gone', 'staff', 'points', 'month', 'unknown', 'xyz']) {
      expect(answer('claim', code, EN).text).not.toMatch(GEO);
      expect(answer('raffle', code, EN).text).not.toMatch(GEO);
    }
    expect(rewardKind('raffle', EN)).toBe('Giveaway');
    const gp = gateProgress({ why: 'month', need: 5 }, { min_month: 20 }, { points: 0, month: 15 }, EN);
    if (gp) expect(`${gp.text} ${gp.aria}`).not.toMatch(GEO);
    expect(stockOf({ quantity: 5, taken: 2 }, EN).aria).not.toMatch(GEO);
    const rows = pointSources({ total: 50, reviews: 2, helpful: 1, awards: 5, activity: 3, claims: 1, invites: 0, tests: 1 }, EN);
    for (const r of rows) expect(`${r.label} ${r.how}`).not.toMatch(GEO);
    const cards = badgeCards([{ badge: 'tester' }], undefined, EN);
    for (const c of cards.cards) expect(`${c.name} ${c.text}`).not.toMatch(GEO);
    expect(cards.cards.map((c) => c.name)).toEqual(expect.arrayContaining(['First review', 'Tester', 'Contributor', 'Guide', 'Supporter', 'Founding member']));
  });
  it('ქართული უცვლელია', () => {
    expect(requirements({})).toEqual(['ყველა წევრისთვის']);
    expect(badgeCards([]).cards[0].name).toBe(Object.values(BADGES)[0].name);
  });
});

describe('შეტყობინებები ინგლისურად', () => {
  const games = { 'demo-game': 'დემო თამაში' };
  const all = [
    { kind: 'pitch_answer', data: { game: 'demo-game', publisher: 'Quietfox', answer: 'interested' } },
    { kind: 'pitch_answer', data: { game: 'demo-game', publisher: 'Quietfox', answer: 'more_info' } },
    { kind: 'pitch_answer', data: { game: 'demo-game', publisher: 'Quietfox', answer: 'declined', reason: 'too_early' } },
    { kind: 'pitch_answer', data: { game: 'demo-game', answer: 'declined' } },
    { kind: 'pitch_approved', data: { game: 'demo-game', count: 3 } },
    { kind: 'pitch_approved', data: { game: 'demo-game' } },
    { kind: 'pitch_sent', data: { game: 'demo-game', count: 1 } },
    { kind: 'pitch_returned', data: { game: 'demo-game' } },
    { kind: 'pitch_returned', data: { game: 'demo-game', note: 'დაამატე ტრეილერი' } },
    { kind: 'review_hidden', data: { game: 'demo-game', reason: 'სპამი' } },
    { kind: 'review_hidden', data: { game: 'demo-game' } },
    { kind: 'review_restored', data: { game: 'demo-game' } },
    { kind: 'something_new', data: {} },
  ];
  it('ყველა ტიპი: ქართული მხოლოდ მონიშნულ ნაწილში (თამაშის სახელი, გუნდის ტექსტი)', () => {
    for (const n of all) {
      const v = noticeView({ id: 1, created_at: '2026-12-11T07:40:00Z', ...n }, { games, now, loc: EN });
      const plain = [...v.titleParts, ...v.textParts].filter((p) => p.text != null).map((p) => p.text).join('');
      expect(plain, n.kind).not.toMatch(GEO);
      expect(v.title).toBe(v.titleParts.map((p) => p.text ?? p.content).join(''));
      expect(v.when).not.toMatch(GEO);
    }
  });
  it('ბმული და ფერი ენაზე არ არის დამოკიდებული; ქართულ გვერდზე ტექსტი ძველია', () => {
    const n = { id: 5, kind: 'review_hidden', data: { game: 'demo-game', reason: 'სპამი' }, created_at: '2026-12-11T07:40:00Z', read_at: null };
    const en = noticeView(n, { games, now, loc: EN });
    const kaView = noticeView(n, { games, now });
    expect(en).toMatchObject({ href: kaView.href, tone: kaView.tone, unread: true });
    expect(en.textParts).toEqual([{ text: 'Reason: ' }, { content: 'სპამი' }]);
    expect(kaView.titleParts).toBeUndefined();
    expect(whenText('2026-12-11T07:40:00Z', now, EN)).toBe('Today, 11:40');
  });
});

describe('შესვლა: ბმული იმავე ენის გვერდზე ბრუნდება', () => {
  it('next, შესვლის შემდეგ, Supabase-ის redirect', () => {
    expect(safeNext('/en/games/x/')).toBe('/en/games/x/');
    expect(safeNext('/en/login/')).toBeNull();
    expect(nextFrom('?next=%2Fen%2Fposts%2F', '')).toBe('/en/posts/');
    expect(afterLogin('', '/ggi', 'en')).toBe('/ggi/en/profile/');
    expect(afterLogin('')).toBe('/profile/');
    expect(authRedirect('https://x.ge', '', '/en/games/a/', 'en')).toBe('https://x.ge/en/login/?next=%2Fen%2Fgames%2Fa%2F');
    expect(authRedirect('https://x.ge', '', null, 'en')).toBe('https://x.ge/en/profile/');
    expect(authRedirect('https://x.ge', '', null)).toBe('https://x.ge/profile/');
    expect(otpMessage(null, EN)).not.toMatch(GEO);
    expect(otpMessage({ status: 429 }, EN)).not.toMatch(GEO);
  });
});
