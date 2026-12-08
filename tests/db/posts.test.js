// პოსტებისა და კომენტარების წესები ბაზაში: ვინ წერს, ვინ ხედავს, ვინ მალავს და როდის ირიცხება ქულა.
import { describe, it, expect, beforeEach } from 'vitest';
import fs from 'node:fs';
import { createDb, LONG } from './helpers.js';
import { POINTS } from '../../src/lib/levels.js';

let t, alice, bob, carol, mod, admin;
const call = async (user, fn, params = []) => (await t.as(user, `select public.${fn}(${params.map((_, i) => `$${i + 1}`).join(', ')}) as r`, params)).rows[0].r;
const TITLE = 'როგორ დავიწყო Godot-ით?';
const post = (user, over = {}) => {
  const p = { kind: 'talk', title: TITLE, body: LONG, game: null, ...over };
  return call(user, 'create_post', [p.kind, p.title, p.body, p.game]);
};
const edit = (user, pid, over = {}) => {
  const p = { kind: 'talk', title: TITLE, body: LONG, game: null, ...over };
  return call(user, 'edit_post', [pid, p.kind, p.title, p.body, p.game]);
};
const comment = (user, pid, body = 'კარგი კითხვაა.') => call(user, 'add_comment', [pid, body]);
const like = (user, pid, on = true) => call(user, 'like_post', [pid, on]);
const flag = (user, { post: p = null, comment: c = null }, reason = 'სპამია') => call(user, 'flag_content', [p, c, reason]);
const feed = async (user = null, f = {}) =>
  (await t.as(user, 'select * from public.post_feed($1, $2, $3, $4, $5)', [f.kind ?? null, f.game ?? null, f.author ?? null, f.before ?? null, f.limit ?? 20])).rows;
const get = async (pid, user = null) => (await t.as(user, 'select * from public.post_get($1)', [pid])).rows[0];
const comments = async (pid, user = null) => (await t.as(user, 'select * from public.comment_list($1)', [pid])).rows;
const queue = async (user = mod) => (await t.as(user, 'select * from public.staff_content()')).rows;
const log = async (action) => (await t.admin('select action, actor_id, target_user, detail from public.mod_log where action = $1 order by id', [action])).rows;
const points = async (user) => (await t.admin('select points from public.profile_stats where id = $1', [user])).rows[0].points;
const board = async (period = 'all') => (await t.as(null, 'select username, points from public.leaderboard($1, 50)', [period])).rows;
const count = async (table) => Number((await t.admin(`select count(*) as n from public.${table}`)).rows[0].n);
const crowd = (n) => Promise.all(Array.from({ length: n }, () => t.signUp()));

beforeEach(async () => {
  t = await createDb();
  [alice, bob, carol, mod, admin] = await Promise.all([t.signUp({ name: 'Alice A' }), t.signUp(), t.signUp(), t.signUp(), t.signUp()]);
  for (const [id, name] of [[alice, 'alice'], [bob, 'bob'], [carol, 'carol'], [mod, 'mod_one'], [admin, 'admin_one']]) await t.admin('update public.profiles set username = $2 where id = $1', [id, name]);
  await t.admin(`update public.profiles set role = 'moderator' where id = $1`, [mod]);
  await t.admin(`update public.profiles set role = 'admin' where id = $1`, [admin]);
});

describe('უფლებები', () => {
  it('ცხრილებს პირდაპირ ვერავინ კითხულობს და ვერ წერს, გუნდიც კი', async () => {
    const pid = await post(alice);
    const cid = await comment(bob, pid);
    await like(bob, pid);
    await flag(carol, { post: pid });
    for (const who of [null, alice, mod, admin]) {
      for (const table of ['posts', 'post_comments', 'post_likes', 'content_flags']) {
        await expect(t.as(who, `select * from public.${table}`), table).rejects.toThrow(/permission denied/);
        await expect(t.as(who, `delete from public.${table}`), table).rejects.toThrow(/permission denied/);
      }
      await expect(t.as(who, `update public.posts set status = 'published', title = 'გატეხილი სათაური'`)).rejects.toThrow(/permission denied/);
      await expect(t.as(who, `update public.post_comments set body = 'სხვა ტექსტი' where id = $1`, [cid])).rejects.toThrow(/permission denied/);
      await expect(t.as(who, 'insert into public.posts (user_id, kind, title, body) values ($1, $2, $3, $4)', [bob, 'talk', TITLE, LONG])).rejects.toThrow(/permission denied/);
      await expect(t.as(who, 'insert into public.post_likes (post_id, user_id) values ($1, $2)', [pid, carol])).rejects.toThrow(/permission denied/);
    }
  });

  it('სტუმარი კითხულობს, მაგრამ ვერაფერს წერს', async () => {
    const pid = await post(alice);
    const cid = await comment(bob, pid);
    expect(await feed(null)).toHaveLength(1);
    expect(await get(pid, null)).toMatchObject({ title: TITLE, liked: false, mine: false, flagged: false });
    expect(await comments(pid, null)).toHaveLength(1);
    await expect(post(null)).rejects.toThrow(/permission denied/);
    await expect(edit(null, pid)).rejects.toThrow(/permission denied/);
    await expect(call(null, 'delete_post', [pid])).rejects.toThrow(/permission denied/);
    await expect(comment(null, pid)).rejects.toThrow(/permission denied/);
    await expect(call(null, 'delete_comment', [cid])).rejects.toThrow(/permission denied/);
    await expect(like(null, pid)).rejects.toThrow(/permission denied/);
    await expect(flag(null, { post: pid })).rejects.toThrow(/permission denied/);
    await expect(call(null, 'moderate_post', [pid, true, 'სპამი'])).rejects.toThrow(/permission denied/);
    await expect(call(null, 'moderate_comment', [cid, true, 'სპამი'])).rejects.toThrow(/permission denied/);
    await expect(call(null, 'dismiss_flags', [pid, null])).rejects.toThrow(/permission denied/);
    await expect(t.as(null, 'select * from public.staff_content()')).rejects.toThrow(/permission denied/);
  });

  it('წევრი ვერ მალავს, ვერ აბრუნებს და გუნდის რიგს ვერ ხედავს', async () => {
    const pid = await post(alice);
    const cid = await comment(bob, pid);
    await flag(carol, { post: pid });
    for (const who of [alice, bob]) {
      await expect(call(who, 'moderate_post', [pid, true, 'სპამი'])).rejects.toThrow(/forbidden/);
      await expect(call(who, 'moderate_comment', [cid, true, 'სპამი'])).rejects.toThrow(/forbidden/);
      await expect(call(who, 'dismiss_flags', [pid, null])).rejects.toThrow(/forbidden/);
      await expect(t.as(who, 'select * from public.staff_content()')).rejects.toThrow(/forbidden/);
    }
    expect((await get(pid)).status).toBe('published');
    expect(await queue(mod)).toHaveLength(1);
    expect(await queue(admin)).toHaveLength(1);
  });

  it('შიდა დამხმარე ფუნქციას საიტიდან ვერავინ იძახებს', async () => {
    for (const who of [null, alice, admin]) {
      await expect(t.as(who, `select public.post_visible('hidden', $1)`, [alice])).rejects.toThrow(/permission denied/);
    }
  });
});

describe('პოსტის დაწერა', () => {
  it('წევრი აქვეყნებს; პოსტი მაშინვე ჩანს ლენტაში და საკუთარ გვერდზე', async () => {
    const pid = await post(alice, { kind: 'devlog', game: 'hellven' });
    expect(await feed()).toEqual([expect.objectContaining({
      id: pid, kind: 'devlog', title: TITLE, excerpt: LONG, game_slug: 'hellven', username: 'alice', display_name: 'Alice A',
      edited: false, comments: 0, likes: 0, liked: false,
    })]);
    expect(await get(pid, alice)).toMatchObject({ body: LONG, status: 'published', hidden_reason: null, edited_at: null, mine: true });
    expect(await get(pid, bob)).toMatchObject({ mine: false });
  });

  it('სია და პოსტი ავტორის შიდა ნომერს არ აჩვენებს', async () => {
    const pid = await post(alice);
    await comment(bob, pid);
    for (const row of [(await feed())[0], await get(pid), (await comments(pid))[0], (await queue())[0] ?? {}]) {
      expect(Object.keys(row)).not.toContain('user_id');
      expect(JSON.stringify(row)).not.toContain(alice);
      expect(JSON.stringify(row)).not.toContain(bob);
    }
  });

  it('ტექსტი იჭრება; ცარიელი თამაში ცარიელად რჩება; ლენტაში მხოლოდ დასაწყისი ჩანს', async () => {
    const long = 'ა'.repeat(900);
    const pid = await post(alice, { title: `  ${TITLE}  `, body: `\n\n${long}  \n`, game: '  ' });
    expect(await get(pid)).toMatchObject({ title: TITLE, body: long, game_slug: null });
    expect((await feed())[0].excerpt).toBe('ა'.repeat(300));
  });

  it('არასწორი მონაცემი არ ინახება', async () => {
    const bad = [
      { kind: 'news' }, { kind: '' }, { kind: null }, { kind: 'Talk' },
      { title: 'მოკ' }, { title: '' }, { title: null }, { title: '    ა    ' }, { title: 'ა'.repeat(121) }, { title: 'ორი\nხაზი სათაურში' },
      { body: 'მოკლე' }, { body: null }, { body: ' '.repeat(60) }, { body: '\n'.repeat(60) }, { body: `\n\t ${'ა'.repeat(29)} \r\n` }, { body: 'ა'.repeat(8001) },
      { game: 'Hellven' }, { game: 'a b' }, { game: '../x' }, { game: 'a'.repeat(81) },
    ];
    for (const over of bad) await expect(post(alice, over), JSON.stringify(over).slice(0, 60)).rejects.toThrow(/bad post/);
    expect(await count('posts')).toBe(0);
  });

  it('ზღვრული სიგრძეები გადის', async () => {
    await post(alice, { title: 'ხუთი!', body: 'ა'.repeat(30) });
    await post(alice, { title: 'ა'.repeat(120), body: 'ა'.repeat(8000), game: 'a'.repeat(80) });
    expect(await count('posts')).toBe(2);
  });

  it('დღეში მაქსიმუმ 5 პოსტი; ძველი პოსტები ლიმიტში არ ითვლება', async () => {
    for (let i = 0; i < 5; i++) await post(alice, { title: `პოსტი ნომერი ${i}` });
    await expect(post(alice)).rejects.toThrow(/too many posts/);
    await post(bob);
    await t.admin(`update public.posts set created_at = created_at - interval '25 hours' where user_id = $1`, [alice]);
    await post(alice);
    expect(await count('posts')).toBe(7);
  });
});

describe('შესწორება და წაშლა', () => {
  it('ავტორი ასწორებს; ჩანს, რომ შესწორებულია; მოწონებები და კომენტარები რჩება', async () => {
    const pid = await post(alice);
    await like(bob, pid);
    await comment(bob, pid);
    await edit(alice, pid, { kind: 'question', title: 'ახალი სათაური აქ', body: `${LONG} დამატება.`, game: 'hellven' });
    const p = await get(pid);
    expect(p).toMatchObject({ kind: 'question', title: 'ახალი სათაური აქ', body: `${LONG} დამატება.`, game_slug: 'hellven', likes: 1, comments: 1 });
    expect(p.edited_at).not.toBeNull();
    expect((await feed())[0].edited).toBe(true);
  });

  it('სხვის პოსტს ვერავინ ასწორებს და ვერ შლის, გუნდიც კი', async () => {
    const pid = await post(alice);
    for (const who of [bob, mod, admin]) {
      await expect(edit(who, pid, { title: 'გატეხილი სათაური' })).rejects.toThrow(/not found/);
      expect(await call(who, 'delete_post', [pid])).toBe(false);
    }
    expect(await get(pid)).toMatchObject({ title: TITLE, edited_at: null });
  });

  it('შესწორებაც იგივე წესებს ემორჩილება', async () => {
    const pid = await post(alice);
    for (const over of [{ kind: 'news' }, { title: 'მოკ' }, { body: 'მოკლე' }, { game: 'A B' }]) await expect(edit(alice, pid, over)).rejects.toThrow(/bad post/);
    await expect(edit(alice, '00000000-0000-0000-0000-000000000000')).rejects.toThrow(/not found/);
  });

  it('ავტორი შლის: კომენტარები, მოწონებები და შეტყობინებები მასთან ერთად იშლება', async () => {
    const pid = await post(alice);
    const cid = await comment(bob, pid);
    await like(bob, pid);
    await flag(carol, { post: pid });
    await flag(carol, { comment: cid });
    expect(await call(alice, 'delete_post', [pid])).toBe(true);
    for (const table of ['posts', 'post_comments', 'post_likes', 'content_flags']) expect(await count(table), table).toBe(0);
    expect(await get(pid, alice)).toBeUndefined();
    expect(await call(alice, 'delete_post', [pid])).toBe(false);
  });
});

describe('ლენტა', () => {
  it('ახლიდან ძველისკენ; ფილტრავს კატეგორიით, თამაშით და ავტორით', async () => {
    const a = await post(alice, { kind: 'talk', title: 'პირველი პოსტი' });
    const b = await post(bob, { kind: 'devlog', title: 'მეორე პოსტი', game: 'hellven' });
    const c = await post(alice, { kind: 'team', title: 'მესამე პოსტი', game: 'hellven' });
    await t.admin(`update public.posts set created_at = now() - interval '2 hours' where id = $1`, [a]);
    await t.admin(`update public.posts set created_at = now() - interval '1 hour' where id = $1`, [b]);
    const ids = async (f) => (await feed(null, f)).map((r) => r.id);
    expect(await ids({})).toEqual([c, b, a]);
    expect(await ids({ kind: 'devlog' })).toEqual([b]);
    expect(await ids({ game: 'hellven' })).toEqual([c, b]);
    expect(await ids({ author: 'alice' })).toEqual([c, a]);
    expect(await ids({ author: 'alice', game: 'hellven', kind: 'team' })).toEqual([c]);
    expect(await ids({ author: 'nobody' })).toEqual([]);
    expect(await ids({ kind: 'question' })).toEqual([]);
  });

  it('გვერდებად იყოფა: შემდეგი გვერდი წინას ბოლო პოსტის დროიდან იწყება', async () => {
    const made = [];
    for (let i = 0; i < 5; i++) made.push(await post(i % 2 ? alice : bob, { title: `პოსტი ნომერი ${i}` }));
    for (let i = 0; i < 5; i++) await t.admin(`update public.posts set created_at = now() - make_interval(mins => $2) where id = $1`, [made[i], 50 - i * 10]);
    const first = await feed(null, { limit: 2 });
    expect(first.map((r) => r.id)).toEqual([made[4], made[3]]);
    const second = await feed(null, { limit: 2, before: first[1].created_at });
    expect(second.map((r) => r.id)).toEqual([made[2], made[1]]);
    const third = await feed(null, { limit: 2, before: second[1].created_at });
    expect(third.map((r) => r.id)).toEqual([made[0]]);
  });

  it('ერთ ჯერზე მაქსიმუმ 50; უაზრო ლიმიტი არ არღვევს', async () => {
    const users = await crowd(12);
    for (const u of users) for (let i = 0; i < 5; i++) await post(u, { title: `პოსტი ნომერი ${i}` });
    expect(await feed(null, { limit: 1000 })).toHaveLength(50);
    expect(await feed(null, { limit: 0 })).toHaveLength(1);
    expect(await feed(null, { limit: -5 })).toHaveLength(1);
    expect((await t.as(null, 'select * from public.post_feed()')).rows).toHaveLength(20);
  });

  it('წევრს უჩანს, რომელი მოიწონა', async () => {
    const pid = await post(alice);
    await like(bob, pid);
    expect((await feed(bob))[0]).toMatchObject({ likes: 1, liked: true });
    expect((await feed(carol))[0]).toMatchObject({ likes: 1, liked: false });
    expect((await feed(null))[0]).toMatchObject({ likes: 1, liked: false });
  });
});

describe('კომენტარები', () => {
  it('წევრი წერს; ჩანს ძველიდან ახლისკენ; პოსტზე ითვლება', async () => {
    const pid = await post(alice);
    const one = await comment(bob, pid, '  პირველი კომენტარი  ');
    const two = await comment(alice, pid, 'მეორე კომენტარი');
    await t.admin(`update public.post_comments set created_at = now() - interval '1 hour' where id = $1`, [one]);
    expect(await comments(pid, bob)).toEqual([
      expect.objectContaining({ id: one, body: 'პირველი კომენტარი', username: 'bob', status: 'published', hidden_reason: null, mine: true, flagged: false }),
      expect.objectContaining({ id: two, body: 'მეორე კომენტარი', username: 'alice', mine: false }),
    ]);
    expect((await get(pid)).comments).toBe(2);
    expect((await feed())[0].comments).toBe(2);
  });

  it('ძალიან მოკლე, ძალიან გრძელი ან ცარიელი არ ინახება', async () => {
    const pid = await post(alice);
    for (const body of ['', 'ა', '   ა   ', '\n\n\n\n', null, 'ა'.repeat(2001)]) await expect(comment(bob, pid, body)).rejects.toThrow(/bad comment/);
    await comment(bob, pid, 'კი');
    await comment(bob, pid, 'ა'.repeat(2000));
    expect(await count('post_comments')).toBe(2);
  });

  it('არარსებულ ან დამალულ პოსტზე კომენტარი არ იწერება', async () => {
    const pid = await post(alice);
    await call(mod, 'moderate_post', [pid, true, 'სპამი']);
    await expect(comment(bob, pid)).rejects.toThrow(/not found/);
    await expect(comment(alice, pid)).rejects.toThrow(/not found/);
    await expect(comment(bob, '00000000-0000-0000-0000-000000000000')).rejects.toThrow(/not found/);
  });

  it('დღეში მაქსიმუმ 50 კომენტარი', async () => {
    const pid = await post(alice);
    await t.admin(`insert into public.post_comments (post_id, user_id, body) select $1, $2, 'კომენტარი ' || g from generate_series(1, 50) g`, [pid, bob]);
    await expect(comment(bob, pid)).rejects.toThrow(/too many comments/);
    await comment(carol, pid);
    await t.admin(`update public.post_comments set created_at = created_at - interval '25 hours' where user_id = $1`, [bob]);
    await comment(bob, pid);
  });

  it('ავტორი შლის საკუთარ კომენტარს; სხვისას ვერავინ, პოსტის ავტორიც კი', async () => {
    const pid = await post(alice);
    const cid = await comment(bob, pid);
    for (const who of [alice, carol, mod, admin]) expect(await call(who, 'delete_comment', [cid])).toBe(false);
    expect(await comments(pid)).toHaveLength(1);
    expect(await call(bob, 'delete_comment', [cid])).toBe(true);
    expect(await comments(pid)).toEqual([]);
    expect((await get(pid)).comments).toBe(0);
  });
});

describe('„მომწონს“', () => {
  it('წევრი იწონებს და ხსნის; ორჯერ მოწონება ერთხელ ითვლება', async () => {
    const pid = await post(alice);
    expect(await like(bob, pid)).toBe(1);
    expect(await like(bob, pid)).toBe(1);
    expect(await like(carol, pid)).toBe(2);
    expect(await get(pid, bob)).toMatchObject({ likes: 2, liked: true });
    expect(await like(bob, pid, false)).toBe(1);
    expect(await like(bob, pid, false)).toBe(1);
    expect(await get(pid, bob)).toMatchObject({ likes: 1, liked: false });
  });

  it('საკუთარ პოსტს ვერ მოიწონებ; დამალულს და არარსებულს ვერავინ', async () => {
    const pid = await post(alice);
    await expect(like(alice, pid)).rejects.toThrow(/not yourself/);
    await expect(like(bob, pid, null)).rejects.toThrow(/bad like/);
    await call(mod, 'moderate_post', [pid, true, 'სპამი']);
    await expect(like(bob, pid)).rejects.toThrow(/not found/);
    await expect(like(bob, '00000000-0000-0000-0000-000000000000')).rejects.toThrow(/not found/);
    expect(await count('post_likes')).toBe(0);
  });
});

describe('ქულები', () => {
  it('გამოქვეყნებაზე და კომენტარზე ქულა არ არის; ავტორს ემატება ყოველ მოწონებაზე', async () => {
    const pid = await post(alice);
    await comment(alice, pid);
    await comment(bob, pid);
    expect(await points(alice)).toBe(0);
    expect(await points(bob)).toBe(0);
    await like(bob, pid);
    await like(carol, pid);
    expect(await points(alice)).toBe(2 * POINTS.like);
    expect(await points(bob)).toBe(0);
    await like(bob, pid, false);
    expect(await points(alice)).toBe(POINTS.like);
  });

  it('ერთ პოსტზე მაქსიმუმ 20 ქულა; მეორე პოსტი ცალკე ითვლება', async () => {
    expect([POINTS.like, POINTS.likeCap]).toEqual([1, 20]);
    const fans = await crowd(POINTS.likeCap + 5);
    const first = await post(alice, { title: 'პირველი პოსტი' });
    const second = await post(alice, { title: 'მეორე პოსტი' });
    for (const f of fans) await like(f, first);
    expect((await get(first)).likes).toBe(POINTS.likeCap + 5);
    expect(await points(alice)).toBe(POINTS.likeCap);
    for (const f of fans.slice(0, 3)) await like(f, second);
    expect(await points(alice)).toBe(POINTS.likeCap + 3);
    expect(await board()).toEqual([{ username: 'alice', points: POINTS.likeCap + 3 }]);
    expect(await board('month')).toEqual([{ username: 'alice', points: POINTS.likeCap + 3 }]);
  });

  it('დამალული ან წაშლილი პოსტის მოწონებები აღარ ითვლება; დაბრუნებისას ბრუნდება', async () => {
    const pid = await post(alice);
    await like(bob, pid);
    await call(mod, 'moderate_post', [pid, true, 'სპამი']);
    expect(await points(alice)).toBe(0);
    expect(await board()).toEqual([]);
    await call(mod, 'moderate_post', [pid, false, null]);
    expect(await points(alice)).toBe(1);
    await call(alice, 'delete_post', [pid]);
    expect(await points(alice)).toBe(0);
  });

  it('თვის სიაში ითვლება ამ თვეში მიღებული მოწონება; ლიდერბორდი და პროფილი ემთხვევა', async () => {
    const pid = await post(alice);
    await like(bob, pid);
    await like(carol, pid);
    await t.admin(`update public.post_likes set created_at = created_at - interval '40 days' where user_id = $1`, [bob]);
    expect(await board('month')).toEqual([{ username: 'alice', points: 1 }]);
    expect(await board('all')).toEqual([{ username: 'alice', points: 2 }]);
    expect(await points(alice)).toBe(2);
  });

  it('ძველი წყაროები ისევ ითვლება', async () => {
    const rid = (await t.as(alice, 'insert into public.reviews (game_slug, rating, body) values ($1, 4, $2) returning id', ['hellven', LONG])).rows[0].id;
    await t.as(bob, 'insert into public.review_votes (review_id) values ($1)', [rid]);
    await t.as(alice, 'select public.log_activity($1, $2)', ['watch', 'v1']);
    const pid = await post(alice);
    await like(bob, pid);
    const want = POINTS.review + POINTS.helpful + POINTS.watch + POINTS.like;
    expect(await points(alice)).toBe(want);
    expect(await board()).toEqual([{ username: 'alice', points: want }]);
  });
});

describe('„შეატყობინე“', () => {
  it('წევრი ატყობინებს პოსტზე ან კომენტარზე; მეორედ იგივეზე აღარ ითვლება', async () => {
    const pid = await post(alice);
    const cid = await comment(alice, pid);
    expect(await flag(bob, { post: pid }, '  რეკლამაა  ')).toBe('ok');
    expect(await flag(bob, { post: pid }, 'კიდევ ერთხელ')).toBe('already');
    expect(await flag(bob, { comment: cid })).toBe('ok');
    expect(await flag(bob, { comment: cid })).toBe('already');
    expect(await flag(carol, { post: pid }, 'სპამი')).toBe('ok');
    expect(await count('content_flags')).toBe(3);
    expect(await get(pid, bob)).toMatchObject({ flagged: true });
    expect(await get(pid, alice)).toMatchObject({ flagged: false });
    expect((await comments(pid, bob))[0].flagged).toBe(true);
    expect((await comments(pid, carol))[0].flagged).toBe(false);
  });

  it('საკუთარზე, არარსებულზე, დამალულზე ან მიზეზის გარეშე არ იგზავნება', async () => {
    const pid = await post(alice);
    const cid = await comment(bob, pid);
    await expect(flag(alice, { post: pid })).rejects.toThrow(/not yourself/);
    await expect(flag(bob, { comment: cid })).rejects.toThrow(/not yourself/);
    for (const reason of ['', 'ა', '  აა  ', null, 'ა'.repeat(301)]) await expect(flag(bob, { post: pid }, reason)).rejects.toThrow(/reason required/);
    await expect(flag(bob, {})).rejects.toThrow(/bad flag/);
    await expect(flag(carol, { post: pid, comment: cid })).rejects.toThrow(/bad flag/);
    await expect(flag(bob, { post: '00000000-0000-0000-0000-000000000000' })).rejects.toThrow(/not found/);
    await call(mod, 'moderate_comment', [cid, true, 'შეურაცხყოფა']);
    await expect(flag(carol, { comment: cid })).rejects.toThrow(/not found/);
    await call(mod, 'moderate_post', [pid, true, 'სპამი']);
    await expect(flag(carol, { post: pid })).rejects.toThrow(/not found/);
    expect(await count('content_flags')).toBe(0);
  });

  it('დღეში მაქსიმუმ 20 შეტყობინება', async () => {
    const authors = await crowd(5);
    const ids = [];
    for (const a of authors) for (let i = 0; i < 5; i++) ids.push(await post(a, { title: `პოსტი ნომერი ${i}` }));
    for (const pid of ids.slice(0, 20)) await flag(bob, { post: pid });
    await expect(flag(bob, { post: ids[20] })).rejects.toThrow(/too many flags/);
    expect(await flag(bob, { post: ids[0] })).toBe('already');
    expect(await flag(carol, { post: ids[20] })).toBe('ok');
  });

  it('ვინ შეატყობინა, გუნდის გარდა არავინ იცის; ავტორი შეტყობინებებს ვერ ხედავს', async () => {
    const pid = await post(alice);
    await flag(bob, { post: pid }, 'რეკლამაა');
    const seen = JSON.stringify([await get(pid, alice), await feed(alice), await comments(pid, alice)]);
    expect(seen).not.toContain('რეკლამაა');
    expect(seen).not.toContain(bob);
    const row = (await queue())[0];
    expect(row.reasons).toEqual(['რეკლამაა']);
    expect(JSON.stringify(row)).not.toContain(bob);
    expect(JSON.stringify(row)).not.toContain('"bob"');
  });
});

describe('გუნდი: დამალვა და დაბრუნება', () => {
  it('მოდერატორი მალავს მიზეზით: პოსტი ქრება ლენტიდან, ავტორი ხედავს მიზეზს, ჟურნალში იწერება', async () => {
    const pid = await post(alice);
    await comment(bob, pid);
    await call(mod, 'moderate_post', [pid, true, '  რეკლამა, წესების მე-3 პუნქტი  ']);
    expect(await feed()).toEqual([]);
    expect(await feed(alice, { author: 'alice' })).toEqual([]);
    for (const who of [null, bob]) {
      expect(await get(pid, who)).toBeUndefined();
      expect(await comments(pid, who)).toEqual([]);
    }
    for (const who of [alice, mod, admin]) {
      expect(await get(pid, who)).toMatchObject({ status: 'hidden', hidden_reason: 'რეკლამა, წესების მე-3 პუნქტი' });
      expect(await comments(pid, who)).toHaveLength(1);
    }
    expect(await log('post_hide')).toEqual([{ action: 'post_hide', actor_id: mod, target_user: alice, detail: { post: pid, title: TITLE, reason: 'რეკლამა, წესების მე-3 პუნქტი' } }]);
  });

  it('აბრუნებს: პოსტი ისევ ჩანს, მიზეზი იშლება, ჟურნალში იწერება', async () => {
    const pid = await post(alice);
    await call(mod, 'moderate_post', [pid, true, 'სპამი']);
    await call(admin, 'moderate_post', [pid, false, null]);
    expect(await get(pid, null)).toMatchObject({ status: 'published', hidden_reason: null });
    expect(await feed()).toHaveLength(1);
    expect(await log('post_restore')).toEqual([{ action: 'post_restore', actor_id: admin, target_user: alice, detail: { post: pid, title: TITLE } }]);
  });

  it('დამალვას მიზეზი სჭირდება; არარსებული პოსტი შეცდომაა', async () => {
    const pid = await post(alice);
    for (const reason of [null, '', '  ა ', 'ა'.repeat(301)]) await expect(call(mod, 'moderate_post', [pid, true, reason])).rejects.toThrow(/reason required/);
    await expect(call(mod, 'moderate_post', [pid, null, 'სპამი'])).rejects.toThrow(/bad request/);
    await expect(call(mod, 'moderate_post', ['00000000-0000-0000-0000-000000000000', true, 'სპამი'])).rejects.toThrow(/not found/);
    expect((await get(pid)).status).toBe('published');
    expect(await log('post_hide')).toEqual([]);
  });

  it('დამალული პოსტი შესწორებით არ ბრუნდება; ავტორს მისი წაშლა შეუძლია', async () => {
    const pid = await post(alice);
    await call(mod, 'moderate_post', [pid, true, 'სპამი']);
    await edit(alice, pid, { title: 'გასწორებული სათაური' });
    expect(await get(pid, alice)).toMatchObject({ status: 'hidden', title: 'გასწორებული სათაური' });
    expect(await feed()).toEqual([]);
    expect(await call(alice, 'delete_post', [pid])).toBe(true);
  });

  it('გუნდის წევრი საკუთარ დამალულ ნაწერს ვერ აბრუნებს', async () => {
    const pid = await post(mod);
    const other = await post(alice);
    const cid = await comment(mod, other);
    await call(admin, 'moderate_post', [pid, true, 'სპამი']);
    await call(admin, 'moderate_comment', [cid, true, 'სპამი']);
    await expect(call(mod, 'moderate_post', [pid, false, null])).rejects.toThrow(/not yourself/);
    await expect(call(mod, 'moderate_comment', [cid, false, null])).rejects.toThrow(/not yourself/);
    await call(admin, 'moderate_post', [pid, false, null]);
    expect((await get(pid)).status).toBe('published');
  });

  it('კომენტარის დამალვა: სხვებს აღარ უჩანს, ავტორი ხედავს მიზეზს, რაოდენობა კლებულობს', async () => {
    const pid = await post(alice);
    const cid = await comment(bob, pid);
    await comment(carol, pid);
    await expect(call(mod, 'moderate_comment', [cid, true, ''])).rejects.toThrow(/reason required/);
    await expect(call(mod, 'moderate_comment', ['00000000-0000-0000-0000-000000000000', true, 'სპამი'])).rejects.toThrow(/not found/);
    await call(mod, 'moderate_comment', [cid, true, 'შეურაცხყოფა']);
    for (const who of [null, alice, carol]) expect((await comments(pid, who)).map((c) => c.username)).toEqual(['carol']);
    for (const who of [bob, mod]) {
      expect((await comments(pid, who)).find((c) => c.id === cid)).toMatchObject({ status: 'hidden', hidden_reason: 'შეურაცხყოფა' });
    }
    expect((await get(pid)).comments).toBe(1);
    expect(await log('comment_hide')).toEqual([{ action: 'comment_hide', actor_id: mod, target_user: bob, detail: { post: pid, comment: cid, reason: 'შეურაცხყოფა' } }]);
    await call(mod, 'moderate_comment', [cid, false, null]);
    expect(await comments(pid, null)).toHaveLength(2);
    expect(await log('comment_restore')).toEqual([{ action: 'comment_restore', actor_id: mod, target_user: bob, detail: { post: pid, comment: cid } }]);
  });
});

describe('გუნდის რიგი', () => {
  it('აჩვენებს ნაწერებს, რომლებზეც შეტყობინებაა, მიზეზებთან ერთად; სუფთა ნაწერი არ ჩანს', async () => {
    const pid = await post(alice);
    const clean = await post(bob, { title: 'სუფთა პოსტი აქ' });
    const cid = await comment(carol, pid, 'ცუდი კომენტარი');
    await comment(bob, clean);
    await flag(bob, { post: pid }, 'რეკლამაა');
    await flag(carol, { post: pid }, 'სპამია');
    await flag(bob, { comment: cid }, 'შეურაცხყოფაა');
    const rows = await queue();
    expect(rows).toHaveLength(2);
    expect(rows.find((r) => r.kind === 'post')).toMatchObject({
      post_id: pid, comment_id: null, title: TITLE, excerpt: LONG, username: 'alice', status: 'published', flags: 2, reasons: ['რეკლამაა', 'სპამია'],
    });
    expect(rows.find((r) => r.kind === 'comment')).toMatchObject({
      post_id: pid, comment_id: cid, title: TITLE, excerpt: 'ცუდი კომენტარი', username: 'carol', status: 'published', flags: 1, reasons: ['შეურაცხყოფაა'],
    });
  });

  it('დამალვა შეტყობინებებს ხურავს; დამალული რიგში რჩება დასაბრუნებლად, შეტყობინებიანების შემდეგ', async () => {
    const pid = await post(alice);
    const other = await post(bob, { title: 'მეორე პოსტი აქ' });
    await flag(carol, { post: pid });
    await flag(carol, { post: other });
    await call(mod, 'moderate_post', [pid, true, 'სპამი']);
    expect(await count('content_flags')).toBe(1);
    const rows = await queue();
    expect(rows.map((r) => [r.post_id, r.status, r.flags])).toEqual([[other, 'published', 1], [pid, 'hidden', 0]]);
    expect(rows[1]).toMatchObject({ hidden_reason: 'სპამი', reasons: null });
    await call(mod, 'moderate_post', [pid, false, null]);
    expect((await queue()).map((r) => r.post_id)).toEqual([other]);
  });

  it('„რჩება“: შეტყობინებები იშლება, ნაწერი რჩება, ჟურნალში იწერება', async () => {
    const pid = await post(alice);
    const cid = await comment(bob, pid);
    await flag(bob, { post: pid });
    await flag(carol, { post: pid });
    await flag(carol, { comment: cid });
    expect(await call(mod, 'dismiss_flags', [pid, null])).toBe(2);
    expect(await call(mod, 'dismiss_flags', [null, cid])).toBe(1);
    expect(await queue()).toEqual([]);
    expect((await get(pid)).status).toBe('published');
    expect(await log('flags_dismiss')).toEqual([
      { action: 'flags_dismiss', actor_id: mod, target_user: null, detail: { post: pid, count: 2 } },
      { action: 'flags_dismiss', actor_id: mod, target_user: null, detail: { comment: cid, count: 1 } },
    ]);
    await expect(call(mod, 'dismiss_flags', [pid, null])).rejects.toThrow(/not found/);
    await expect(call(mod, 'dismiss_flags', [null, null])).rejects.toThrow(/bad flag/);
    await expect(call(mod, 'dismiss_flags', [pid, cid])).rejects.toThrow(/bad flag/);
    // დახურვის შემდეგ იგივე წევრს შეუძლია ხელახლა შეატყობინოს, თუ ნაწერი შეიცვალა.
    expect(await flag(bob, { post: pid })).toBe('ok');
  });
});

describe('ანგარიშის წაშლა', () => {
  it('წევრის პოსტები, კომენტარები, მოწონებები და შეტყობინებები მასთან ერთად იშლება', async () => {
    const mine = await post(alice);
    const theirs = await post(bob, { title: 'ბობის პოსტი აქ' });
    await comment(bob, mine);
    await comment(alice, theirs);
    await like(alice, theirs);
    await like(carol, mine);
    await flag(alice, { post: theirs });
    await t.as(alice, 'select public.delete_my_account()');
    expect((await feed()).map((r) => r.id)).toEqual([theirs]);
    expect(await get(theirs)).toMatchObject({ comments: 0, likes: 0 });
    expect(await count('post_comments')).toBe(0);
    expect(await count('post_likes')).toBe(0);
    expect(await count('content_flags')).toBe(0);
    expect(await points(bob)).toBe(0);
  });
});

describe('ძველი ბაზა', () => {
  it('007-მდე პოსტების ფუნქციები არ არსებობს; 008 მათ ამატებს ძველი მონაცემის დაუზიანებლად', async () => {
    const old = await createDb({ upTo: '007_playtests.sql' });
    await expect(old.as(null, 'select * from public.post_feed()')).rejects.toThrow(/does not exist/);
    // ნამდვილ ბაზაზე 008 ეშვება მაშინ, როცა წევრებს უკვე აქვთ ქულები: ისინი არ უნდა შეიცვალოს.
    const [ann, ben] = [await old.signUp(), await old.signUp()];
    await old.admin('update public.profiles set username = $2 where id = $1', [ann, 'ann']);
    const rid = (await old.as(ann, 'insert into public.reviews (game_slug, rating, body) values ($1, 4, $2) returning id', ['hellven', LONG])).rows[0].id;
    await old.as(ben, 'insert into public.review_votes (review_id) values ($1)', [rid]);
    await old.as(ann, 'select public.log_activity($1, $2)', ['watch', 'v1']);
    const before = (await old.as(null, 'select username, points from public.leaderboard($1, 50)', ['all'])).rows;
    expect(before).toEqual([{ username: 'ann', points: POINTS.review + POINTS.helpful + POINTS.watch }]);
    await old.db.exec(fs.readFileSync(new URL('../../supabase/migrations/008_posts.sql', import.meta.url), 'utf8'));
    expect((await old.as(null, 'select username, points from public.leaderboard($1, 50)', ['all'])).rows).toEqual(before);
    expect((await old.admin('select points from public.profile_stats where id = $1', [ann])).rows[0].points).toBe(before[0].points);
    expect((await old.as(null, 'select * from public.post_feed()')).rows).toEqual([]);
  });
});
