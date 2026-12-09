import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import { threadArgs, editCommentArgs, voteValue, buildTree, countLive, countReplies, isGone, SORTS, MAX_INDENT } from '../../src/lib/posts.js';
import { KINDS, KIND_HINTS, LIMITS, PAGE, isPostId, kindName, postArgs, editArgs, commentArgs, flagArgs, reasonText, explain, flagAnswer, readFilters, filterQuery, feedArgs, segments, ago, queueParts } from '../../src/lib/posts.js';
import { POINTS } from '../../src/lib/levels.js';
import { ACTION_NAMES, describeLog, logSubject } from '../../src/lib/roles.js';

const SQL = fs.readFileSync(new URL('../../supabase/migrations/008_posts.sql', import.meta.url), 'utf8');
const PID = '99999999-9999-4999-8999-999999999999';
const CID = '88888888-8888-4888-8888-888888888888';
const BODY = 'ვიწყებ პირველ თამაშს და ვერ ვირჩევ ძრავას. რას მირჩევთ?';
const form = (over = {}) => ({ kind: 'question', title: 'Godot თუ Unity დამწყებისთვის?', body: BODY, game: '', ...over });

describe('კატეგორიები', () => {
  it('ოთხი კატეგორია, თითოს აქვს სახელი და მინიშნება; გასაღებები იგივეა ბაზაში', () => {
    expect(Object.keys(KINDS)).toEqual(['talk', 'question', 'devlog', 'team']);
    expect(Object.keys(KIND_HINTS)).toEqual(Object.keys(KINDS));
    for (const k of Object.keys(KINDS)) { expect(KINDS[k]).toBeTruthy(); expect(KIND_HINTS[k]).toBeTruthy(); }
    const list = Object.keys(KINDS).map((k) => `'${k}'`).join(', ');
    expect(SQL).toContain(`check (kind in (${list}))`);
    expect(SQL.split(`p_kind not in (${list})`)).toHaveLength(3);
  });

  it('უცნობი კატეგორია უბრალოდ „პოსტია“', () => {
    expect(kindName('devlog')).toBe('დევლოგი');
    for (const odd of ['news', '', null, undefined, 'constructor', '__proto__']) expect(kindName(odd)).toBe('პოსტი');
  });
});

describe('ლიმიტები იგივეა, რაც ბაზაში', () => {
  it('სიგრძეები', () => {
    expect(SQL).toContain(`char_length(title) between ${LIMITS.title[0]} and ${LIMITS.title[1]}`);
    expect(SQL).toContain(`char_length(body) between ${LIMITS.body[0]} and ${LIMITS.body[1]})`);
    expect(SQL).toContain(`char_length(body) between ${LIMITS.comment[0]} and ${LIMITS.comment[1]})`);
    expect(SQL).toContain(`char_length(reason) between ${LIMITS.reason[0]} and ${LIMITS.reason[1]})`);
    expect(SQL.split(`char_length(ttl) not between ${LIMITS.title[0]} and ${LIMITS.title[1]}`)).toHaveLength(3);
    expect(SQL.split(`char_length(bod) not between ${LIMITS.body[0]} and ${LIMITS.body[1]}`)).toHaveLength(3);
    expect(SQL).toContain(`char_length(bod) not between ${LIMITS.comment[0]} and ${LIMITS.comment[1]}`);
    expect(SQL).toContain(`char_length(why) not between ${LIMITS.reason[0]} and ${LIMITS.reason[1]}`);
  });

  it('დღიური ლიმიტები და გვერდის ზომა', () => {
    expect(SQL).toContain(`from public.posts p where p.user_id = me and p.created_at > now() - interval '24 hours') >= ${LIMITS.perDay} then`);
    expect(SQL).toContain(`from public.post_comments c where c.user_id = me and c.created_at > now() - interval '24 hours') >= ${LIMITS.commentsPerDay} then`);
    expect(SQL).toContain(`p_limit integer default ${PAGE})`);
    expect(SQL).toContain(`coalesce(p_limit, ${PAGE})`);
  });

  it('ქულა იგივეა, რაც ბაზაში (პროფილი და ლიდერბორდი)', () => {
    expect([POINTS.like, POINTS.likeCap]).toEqual([1, 20]);
    expect(SQL.split(`sum(least(x.n, ${POINTS.likeCap}))`)).toHaveLength(3);
    // ძველი წყაროები ახალ ფუნქციებშიც იგივე რიცხვებით რჩება.
    expect(SQL).toContain(`+ ${POINTS.test} * (select count(*) from public.playtest_reports t where t.user_id = uid and t.status = 'useful')`);
    expect(SQL).toContain(`+ ${POINTS.claim} * (select count(*) from public.game_claims c where c.user_id = uid and c.status = 'approved')`);
    expect(SQL).toContain(`+ ${POINTS.invite} * (select count(*) from public.invites i`);
    expect(SQL).toContain(`select r.user_id as uid, ${POINTS.review} * count(*) as n from public.reviews r`);
    expect(SQL).toContain(`select r.user_id, ${POINTS.helpful} * count(*) from public.review_votes v`);
    expect(SQL).toContain(`select c.user_id, ${POINTS.claim} * count(*) from public.game_claims c`);
    expect(SQL).toContain(`select i.inviter, ${POINTS.invite} * count(*) from public.invites i`);
    expect(SQL).toContain(`select t.user_id, ${POINTS.test} * count(*) from public.playtest_reports t`);
  });
});

describe('პოსტის ფორმა', () => {
  it('სწორი ფორმა → ბაზის არგუმენტები; ტექსტი იჭრება; ცარიელი თამაში null-ია', () => {
    expect(postArgs(form({ title: '  Godot თუ Unity დამწყებისთვის?  ', body: `\n${BODY}\n\n` }))).toEqual({
      args: { p_kind: 'question', p_title: 'Godot თუ Unity დამწყებისთვის?', p_body: BODY, p_game: null },
    });
    expect(postArgs(form({ kind: 'devlog', game: 'hellven' })).args).toMatchObject({ p_kind: 'devlog', p_game: 'hellven' });
  });

  it('შიდა ახალი ხაზები ტექსტში რჩება', () => {
    const body = `პირველი აბზაცი აქ არის.\n\nმეორე აბზაცი აქ არის.`;
    expect(postArgs(form({ body })).args.p_body).toBe(body);
  });

  it('არასწორ ფორმას ბაზაში არ ვაგზავნით', () => {
    const bad = [
      [{ kind: '' }, /კატეგორია/], [{ kind: 'news' }, /კატეგორია/], [{ kind: 'constructor' }, /კატეგორია/], [{ kind: null }, /კატეგორია/],
      [{ title: '' }, /სათაური/], [{ title: 'მოკ' }, /სათაური/], [{ title: 'ა'.repeat(121) }, /სათაური/], [{ title: 'ორი\nხაზი სათაურში' }, /ერთ ხაზზე/],
      [{ body: '' }, /მოკლეა/], [{ body: 'მოკლე ტექსტი' }, /მოკლეა/], [{ body: ' '.repeat(100) }, /მოკლეა/], [{ body: 'ა'.repeat(8001) }, /გრძელია/],
      [{ game: 'Hellven' }, /თამაში/], [{ game: '../x' }, /თამაში/],
    ];
    for (const [over, want] of bad) {
      const res = postArgs(form(over));
      expect(res.args, JSON.stringify(over).slice(0, 50)).toBeUndefined();
      expect(res.error).toMatch(want);
    }
    for (const odd of [null, undefined, {}]) expect(postArgs(odd).error).toBeTruthy();
  });

  it('სიგრძეს ითვლის, როგორც ბაზა: ემოჯი ერთი სიმბოლოა', () => {
    expect(postArgs(form({ title: '🎮'.repeat(120) })).args).toBeTruthy();
    expect(postArgs(form({ title: '🎮'.repeat(121) })).error).toMatch(/სათაური/);
    expect(postArgs(form({ body: '🎮'.repeat(30) })).args).toBeTruthy();
    expect(postArgs(form({ body: '🎮'.repeat(29) })).error).toMatch(/მოკლეა/);
  });

  it('შესწორებას პოსტის ნომერი სჭირდება', () => {
    expect(editArgs(PID, form())).toEqual({ args: { pid: PID, p_kind: 'question', p_title: 'Godot თუ Unity დამწყებისთვის?', p_body: BODY, p_game: null } });
    expect(editArgs(PID, form({ title: '' })).error).toMatch(/სათაური/);
    for (const odd of ['', 'abc', null, undefined, `${PID}x`, PID.replace('9', 'G'), 'AAAAAAAA-AAAA-4AAA-8AAA-AAAAAAAAAAAA']) expect(editArgs(odd, form()).error).toMatch(/ვერ მოიძებნა/);
  });
});

describe('კომენტარი და შეტყობინება', () => {
  it('კომენტარი იჭრება და მოწმდება', () => {
    expect(commentArgs(PID, '  კარგი კითხვაა.  ')).toEqual({ args: { pid: PID, p_body: 'კარგი კითხვაა.', p_parent: null } });
    expect(commentArgs(PID, 'კი').args).toBeTruthy();
    for (const empty of ['', '   ', 'ა', null, undefined]) expect(commentArgs(PID, empty).error).toMatch(/ცარიელია/);
    expect(commentArgs(PID, 'ა'.repeat(2001)).error).toMatch(/გრძელია/);
    expect(commentArgs('x', 'კარგი კითხვაა.').error).toMatch(/ვერ მოიძებნა/);
  });

  it('შეტყობინება: ან პოსტი, ან კომენტარი, და მიზეზი', () => {
    expect(flagArgs({ post: PID }, '  რეკლამაა  ')).toEqual({ args: { p_post: PID, p_comment: null, p_reason: 'რეკლამაა' } });
    expect(flagArgs({ comment: CID }, 'შეურაცხყოფაა')).toEqual({ args: { p_post: null, p_comment: CID, p_reason: 'შეურაცხყოფაა' } });
    for (const odd of [{}, null, undefined, { post: PID, comment: CID }, { post: 'x' }, { comment: '' }]) expect(flagArgs(odd, 'რეკლამაა').error).toBeTruthy();
    for (const why of ['', 'ა', '  აა ', null, 'ა'.repeat(301)]) expect(flagArgs({ post: PID }, why).error).toMatch(/მიზეზი/);
  });

  it('ბაზის პასუხი წევრის ენაზე', () => {
    expect(flagAnswer('ok')).toEqual({ ok: true, text: 'გმადლობთ. გუნდი ნახავს.' });
    expect(flagAnswer('already').ok).toBe(true);
    for (const odd of ['', null, undefined, 'toString']) expect(flagAnswer(odd).ok).toBe(false);
  });

  it('დამალვის მიზეზი (გუნდი)', () => {
    expect(reasonText('  სპამი  ')).toEqual({ reason: 'სპამი' });
    for (const why of ['', 'ა', null, 'ა'.repeat(301)]) expect(reasonText(why).error).toMatch(/მიზეზი/);
  });
});

describe('ბაზის შეცდომები', () => {
  it('ბაზის ყველა შეცდომას აქვს გასაგები ტექსტი', () => {
    const raised = new Set([...SQL.matchAll(/raise exception '([^']+)'/g)].map((m) => m[1]));
    expect([...raised].sort()).toEqual(['bad comment', 'bad flag', 'bad like', 'bad period', 'bad post', 'bad request', 'forbidden', 'not found', 'not signed in', 'not yourself', 'reason required', 'too many comments', 'too many flags', 'too many posts']);
    const generic = explain({ message: 'something else' });
    // ეს ოთხი მხოლოდ გატეხილი მოთხოვნისას ჩნდება: საერთო ტექსტი საკმარისია.
    const internal = new Set(['bad flag', 'bad like', 'bad period', 'bad request']);
    for (const code of raised) {
      if (internal.has(code)) expect(explain({ message: code }), code).toBe(generic);
      else expect(explain({ message: code }), code).not.toBe(generic);
    }
    expect(explain({ message: 'too many posts' })).toContain(String(LIMITS.perDay));
    for (const odd of [null, undefined, {}, 'x']) expect(explain(odd)).toBe(generic);
  });
});

describe('ლენტის ფილტრები', () => {
  it('მისამართიდან კითხულობს მხოლოდ სწორ მნიშვნელობებს', () => {
    expect(readFilters('?kind=devlog&game=hellven&u=alice_1')).toEqual({ kind: 'devlog', game: 'hellven', author: 'alice_1' });
    expect(readFilters('')).toEqual({ kind: null, game: null, author: null });
    expect(readFilters('?kind=news&game=A%20B&u=x')).toEqual({ kind: null, game: null, author: null });
    expect(readFilters('?kind=constructor&game=../x&u=<script>')).toEqual({ kind: null, game: null, author: null });
    for (const odd of [null, undefined]) expect(readFilters(odd)).toEqual({ kind: null, game: null, author: null });
  });

  it('ფილტრებიდან აწყობს მისამართს და ბაზის არგუმენტებს', () => {
    expect(filterQuery({ kind: 'team', game: 'hellven', author: 'alice' })).toBe('?kind=team&game=hellven&u=alice');
    expect(filterQuery({ kind: null, game: null, author: null })).toBe('');
    expect(filterQuery(null)).toBe('');
    expect(readFilters(filterQuery({ kind: 'talk', game: 'they', author: 'bob' }))).toEqual({ kind: 'talk', game: 'they', author: 'bob' });
    expect(feedArgs({ kind: 'talk', game: null, author: 'bob' })).toEqual({ p_kind: 'talk', p_game: null, p_author: 'bob', p_before: null, p_limit: PAGE });
    expect(feedArgs(null, '2026-12-01T10:00:00Z', 5)).toEqual({ p_kind: null, p_game: null, p_author: null, p_before: '2026-12-01T10:00:00Z', p_limit: 5 });
  });

  it('პოსტის ნომერი მხოლოდ uuid-ია', () => {
    expect(isPostId(PID)).toBe(true);
    for (const odd of ['', 'abc', null, undefined, 42, `${PID} `, `${PID}'--`, '../../x']) expect(isPostId(odd)).toBe(false);
  });
});

describe('ტექსტში ბმულები', () => {
  it('უბრალო ტექსტი ერთ ნაწილად რჩება', () => {
    expect(segments('გამარჯობა, მეგობრებო.')).toEqual([{ text: 'გამარჯობა, მეგობრებო.' }]);
    expect(segments('')).toEqual([]);
    for (const odd of [null, undefined]) expect(segments(odd)).toEqual([]);
  });

  it('http(s) მისამართი ბმულად გამოიყოფა; ბოლო სასვენი ნიშანი ბმულში არ შედის', () => {
    expect(segments('ნახე https://example.com/demo, მაგარია!')).toEqual([
      { text: 'ნახე ' }, { text: 'https://example.com/demo', href: 'https://example.com/demo' }, { text: ', მაგარია!' },
    ]);
    expect(segments('(იხ. http://example.org/a?b=1&c=2).')).toEqual([
      { text: '(იხ. ' }, { text: 'http://example.org/a?b=1&c=2', href: 'http://example.org/a?b=1&c=2' }, { text: ').' },
    ]);
    expect(segments('https://a.example/x\nhttps://b.example/y')).toEqual([
      { text: 'https://a.example/x', href: 'https://a.example/x' }, { text: '\n' }, { text: 'https://b.example/y', href: 'https://b.example/y' },
    ]);
  });

  it('ფრჩხილი ბმულის ნაწილია, თუ ბმულშივე გაიხსნა', () => {
    const wiki = 'https://ka.wikipedia.org/wiki/თამაში_(2020)';
    expect(segments(`ნახე ${wiki}.`)).toEqual([{ text: 'ნახე ' }, { text: wiki, href: wiki }, { text: '.' }]);
  });

  it('სხვა პროტოკოლი და გატეხილი მისამართი ტექსტად რჩება', () => {
    const texts = ['javascript:alert(1)', 'data:text/html,<script>alert(1)</script>', 'ftp://example.com/file', 'file:///etc/passwd', 'www.example.com', 'https://', 'https://localhost/x', 'https://[bad', `https://example.com/${'a'.repeat(600)}`];
    for (const t of texts) {
      const parts = segments(`ტექსტი ${t} ბოლო`);
      expect(parts.some((p) => p.href), t).toBe(false);
      expect(parts.map((p) => p.text).join('')).toBe(`ტექსტი ${t} ბოლო`);
    }
  });

  it('ბმული ბრჭყალზე და ტეგზე წყდება; ტექსტი არასდროს იკარგება', () => {
    const body = 'ა https://example.com/x"onmouseover="alert(1) ბ <a href="https://evil.example/y">გ</a> https://ok.example/z';
    const parts = segments(body);
    expect(parts.map((p) => p.text).join('')).toBe(body);
    expect(parts.filter((p) => p.href).map((p) => p.href)).toEqual(['https://example.com/x', 'https://evil.example/y', 'https://ok.example/z']);
    for (const p of parts.filter((x) => x.href)) expect(p.href).toMatch(/^https?:\/\/[^\s<>"'`]+$/);
  });
});

describe('დრო', () => {
  const NOW = Date.parse('2026-12-08T12:00:00Z');
  it('ახალს ამბობს სიტყვებით, კვირაზე ძველს თარიღს უტოვებს', () => {
    expect(ago('2026-12-08T11:59:40Z', NOW)).toBe('ახლახან');
    expect(ago('2026-12-08T11:55:00Z', NOW)).toBe('5 წუთის წინ');
    expect(ago('2026-12-08T09:00:00Z', NOW)).toBe('3 საათის წინ');
    expect(ago('2026-12-07T11:00:00Z', NOW)).toBe('გუშინ');
    expect(ago('2026-12-05T11:00:00Z', NOW)).toBe('3 დღის წინ');
    expect(ago('2026-12-01T11:00:00Z', NOW)).toBeNull();
    // საათი ოდნავ წინ რომ იყოს (სხვა მოწყობილობის დრო), მაინც „ახლახან“.
    expect(ago('2026-12-08T12:00:30Z', NOW)).toBe('ახლახან');
    for (const odd of ['x', undefined, {}]) expect(ago(odd, NOW)).toBeNull();
  });
});

describe('გუნდის რიგი და ჟურნალი', () => {
  it('რიგი იყოფა: გადასაწყვეტი და დამალული', () => {
    const rows = [{ kind: 'post', status: 'published', flags: 2 }, { kind: 'comment', status: 'hidden', flags: 0 }, { kind: 'post', status: 'hidden', flags: 0 }];
    expect(queueParts(rows)).toEqual({ flagged: [rows[0]], hidden: [rows[1], rows[2]] });
    for (const odd of [null, undefined, 'x']) expect(queueParts(odd)).toEqual({ flagged: [], hidden: [] });
  });

  it('ბაზის ყველა ჩანაწერს ჟურნალში აქვს სახელი', () => {
    const logged = new Set([...SQL.matchAll(/'((?:post|comment)_(?:hide|restore)|flags_dismiss)'/g)].map((m) => m[1]));
    expect([...logged].sort()).toEqual(['comment_hide', 'comment_restore', 'flags_dismiss', 'post_hide', 'post_restore']);
    for (const a of logged) expect(ACTION_NAMES[a], a).toBeTruthy();
  });

  it('ჩანაწერი იკითხება: რა დაიმალა და რატომ', () => {
    expect(describeLog({ action: 'post_hide', detail: { post: PID, title: 'სათაური', reason: 'სპამი' } })).toBe(' — „სათაური“ — მიზეზი: სპამი');
    expect(describeLog({ action: 'post_restore', detail: { post: PID, title: 'სათაური' } })).toBe(' — „სათაური“');
    expect(describeLog({ action: 'comment_hide', detail: { reason: 'შეურაცხყოფა' } })).toBe(' — მიზეზი: შეურაცხყოფა');
    expect(describeLog({ action: 'comment_restore', detail: {} })).toBe('');
    expect(describeLog({ action: 'flags_dismiss', detail: { post: PID, count: 2 } })).toBe(' — 2 შეტყობინება, ნაწერი რჩება');
    expect(logSubject({ action: 'flags_dismiss', detail: { post: PID, count: 2 } })).toBe('პოსტზე');
    expect(logSubject({ action: 'flags_dismiss', detail: { comment: CID, count: 1 } })).toBe('კომენტარზე');
    for (const person of ['post_hide', 'post_restore', 'comment_hide', 'comment_restore']) expect(logSubject({ action: person, detail: {} })).toBeNull();
  });
});

describe('კომენტარების ხე', () => {
  const THREADS = fs.readFileSync(new URL('../../supabase/migrations/010_comment_threads.sql', import.meta.url), 'utf8');
  const id = (n) => `${String(n).padStart(8, '0')}-0000-4000-8000-000000000000`;
  const c = (n, over = {}) => ({ id: id(n), parent_id: null, body: `კომენტარი ${n}`, username: 'gamer', status: 'published', score: 0, created_at: `2026-12-01T10:${String(n).padStart(2, '0')}:00Z`, ...over });
  const shape = (nodes) => nodes.map((n) => (n.replies.length ? [Number(n.id.slice(0, 8)), shape(n.replies)] : Number(n.id.slice(0, 8))));

  it('პასუხი: მშობელი არასავალდებულოა, მაგრამ თუ არის, ნომერი უნდა იყოს', () => {
    expect(commentArgs(PID, 'პასუხი', CID)).toEqual({ args: { pid: PID, p_body: 'პასუხი', p_parent: CID } });
    expect(threadArgs('eid', PID, '  კითხვა მაქვს  ')).toEqual({ args: { eid: PID, p_body: 'კითხვა მაქვს', p_parent: null } });
    expect(threadArgs('eid', PID, 'პასუხი', CID).args.p_parent).toBe(CID);
    for (const odd of ['x', '', 0, {}, `${CID}x`]) expect(commentArgs(PID, 'პასუხი', odd).error, String(odd)).toMatch(/ვერ მოიძებნა/);
    expect(threadArgs('eid', 'x', 'კითხვა მაქვს').error).toMatch(/ვერ მოიძებნა/);
    expect(threadArgs('eid', PID, '').error).toMatch(/ცარიელია/);
  });

  it('შესწორება იგივე სიგრძეებს ამოწმებს', () => {
    expect(editCommentArgs(CID, '  ახალი ტექსტი  ')).toEqual({ args: { cid: CID, p_body: 'ახალი ტექსტი' } });
    for (const empty of ['', ' ა ', null]) expect(editCommentArgs(CID, empty).error).toMatch(/ცარიელია/);
    expect(editCommentArgs(CID, 'ა'.repeat(2001)).error).toMatch(/გრძელია/);
    expect(editCommentArgs('x', 'ახალი ტექსტი').error).toMatch(/ვერ მოიძებნა/);
  });

  it('ხმა: იმავე ღილაკზე მეორედ დაჭერა ხსნის, მეორეზე დაჭერა ცვლის', () => {
    expect(voteValue(0, 1)).toBe(1);
    expect(voteValue(0, -1)).toBe(-1);
    expect(voteValue(1, 1)).toBe(0);
    expect(voteValue(-1, -1)).toBe(0);
    expect(voteValue(1, -1)).toBe(-1);
    expect(voteValue(-1, 1)).toBe(1);
    expect(voteValue(undefined, 1)).toBe(1);
    expect(THREADS).toContain('p_value not in (-1, 0, 1)');
  });

  it('სიიდან აწყობს ხეს: პასუხი მშობლის ქვეშ, ნებისმიერ სიღრმეზე', () => {
    const rows = [c(1), c(2, { parent_id: id(1) }), c(3, { parent_id: id(2) }), c(4), c(5, { parent_id: id(1) })];
    expect(shape(buildTree(rows, 'old'))).toEqual([[1, [[2, [3]], 5]], 4]);
    expect(buildTree(rows, 'old')[0].replies[0].replies[0].body).toBe('კომენტარი 3');
    expect(rows[0].replies).toBeUndefined(); // გადაცემულ სიას არ ცვლის
  });

  it('დალაგება: საუკეთესო (ჯამით, მერე ძველი), ახალი, ძველი; ყველა საფეხურზე', () => {
    const rows = [c(1, { score: 1 }), c(2, { score: 5 }), c(3), c(4, { parent_id: id(2), score: -2 }), c(5, { parent_id: id(2), score: 3 }), c(6, { score: 5 })];
    expect(shape(buildTree(rows, 'best'))).toEqual([[2, [5, 4]], 6, 1, 3]);
    expect(shape(buildTree(rows, 'new'))).toEqual([6, 3, [2, [5, 4]], 1]);
    expect(shape(buildTree(rows, 'old'))).toEqual([1, [2, [4, 5]], 3, 6]);
    expect(shape(buildTree(rows))).toEqual(shape(buildTree(rows, 'best')));
    expect(shape(buildTree(rows, 'toString'))).toEqual(shape(buildTree(rows, 'best')));
    expect(Object.keys(SORTS)).toEqual(['best', 'new', 'old']);
  });

  it('ცარიელი ადგილი (წაშლილი ან დამალული) ჩანს მხოლოდ მაშინ, როცა ქვეშ ცოცხალი პასუხია', () => {
    const gone = (n, over = {}) => c(n, { status: 'deleted', body: null, username: null, ...over });
    expect(isGone(gone(1))).toBe(true);
    expect(isGone(c(1, { status: 'hidden', body: null }))).toBe(true);
    expect(isGone(c(1, { status: 'hidden' }))).toBe(false); // ავტორი და გუნდი დამალულის ტექსტს ხედავს
    expect(isGone(c(1))).toBe(false);
    expect(shape(buildTree([gone(1), c(2, { parent_id: id(1) }), gone(3), c(4)], 'old'))).toEqual([[1, [2]], 4]);
    // ცარიელი ადგილების ჯაჭვი ცოცხალი პასუხის გარეშე მთლიანად ქრება.
    expect(shape(buildTree([gone(1), gone(2, { parent_id: id(1) }), c(3)], 'old'))).toEqual([3]);
    expect(shape(buildTree([gone(1), gone(2, { parent_id: id(1) }), c(3, { parent_id: id(2) })], 'old'))).toEqual([[1, [[2, [3]]]]]);
  });

  it('უმშობლო პასუხი ზედა საფეხურზე ჩნდება; გატეხილი სტრიქონი იგნორირდება; წრე გვერდს არ აჭედებს', () => {
    expect(shape(buildTree([c(1, { parent_id: id(99) }), c(2)], 'old'))).toEqual([1, 2]);
    expect(shape(buildTree([c(1, { parent_id: id(1) })], 'old'))).toEqual([1]);
    expect(buildTree([{ id: 'x' }, null, undefined, c(1)], 'old')).toHaveLength(1);
    expect(buildTree([c(1, { parent_id: id(2) }), c(2, { parent_id: id(1) }), c(3)], 'old').map((n) => n.id)).toEqual([id(3)]);
    for (const odd of [null, undefined, 'x', {}]) expect(buildTree(odd)).toEqual([]);
  });

  it('ითვლის ცოცხალ კომენტარებს და პასუხებს', () => {
    const rows = [c(1), c(2, { parent_id: id(1) }), c(3, { parent_id: id(2), status: 'deleted', body: null }), c(4, { parent_id: id(3) }), c(5, { status: 'hidden' })];
    expect(countLive(rows)).toBe(3);
    expect(countLive(null)).toBe(0);
    const [top] = buildTree(rows, 'old');
    expect(countReplies(top)).toBe(2);
    expect(countReplies(top.replies[0].replies[0])).toBe(1);
    expect(countReplies(null)).toBe(0);
    expect(MAX_INDENT).toBeGreaterThanOrEqual(2);
  });

  it('010-ის ყველა შეცდომას აქვს გასაგები ტექსტი; სიგრძე იგივეა', () => {
    const raised = new Set([...THREADS.matchAll(/raise exception '([^']+)'/g)].map((m) => m[1]));
    expect([...raised].sort()).toEqual(['bad comment', 'bad request', 'bad vote', 'forbidden', 'not found', 'not signed in', 'not yourself', 'reason required', 'too many comments']);
    const generic = explain({ message: 'something else' });
    for (const code of raised) if (code !== 'bad request') expect(explain({ message: code }), code).not.toBe(generic);
    expect(THREADS).toContain(`char_length(bod) not between ${LIMITS.comment[0]} and ${LIMITS.comment[1]}`);
    expect(THREADS).toContain(`>= ${LIMITS.commentsPerDay} then`);
  });
});
