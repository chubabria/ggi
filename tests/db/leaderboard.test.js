// ლიდერბორდის წესები ბაზაში: ვინ ხვდება სიაში, როგორ ითვლება თვე, რა ჩანს საჯაროდ.
import { describe, it, expect, beforeEach } from 'vitest';
import { createDb, LONG } from './helpers.js';
import { POINTS } from '../../src/lib/levels.js';

let t, alice, bob, carol, mod, admin;
const name = (id, username) => t.admin('update public.profiles set username = $2 where id = $1', [id, username]);
const review = (user, slug = 'hellven') =>
  t.as(user, 'insert into public.reviews (game_slug, rating, body) values ($1, 4, $2) returning id', [slug, LONG]).then((r) => r.rows[0].id);
const vote = (user, id) => t.as(user, 'insert into public.review_votes (review_id) values ($1)', [id]);
const act = (user, kind, ref) => t.as(user, 'select public.log_activity($1, $2)', [kind, ref]);
const award = (user, n) => t.as(admin, 'select public.award_points($1, $2, $3)', [user, n, 'მიზეზი']);
const claim = async (user, slug = 'hellven') => {
  await t.as(user, 'insert into public.game_claims (game_slug, note) values ($1, $2)', [slug, 'მტკიცებულება']);
  await t.as(mod, 'select public.decide_claim($1, $2, true)', [user, slug]);
};
const board = async (period = 'all', lim = 50, as = null) =>
  (await t.as(as, 'select * from public.leaderboard($1, $2)', [period, lim])).rows;
const short = (rows) => rows.map((r) => [r.place, r.username, r.points]);
// ყველაფერი, რაც წევრს აქვს, გასულ თვეში გადადის.
const lastMonth = async (user) => {
  for (const sql of [
    `update public.reviews set created_at = created_at - interval '40 days' where user_id = $1`,
    `update public.review_votes v set created_at = v.created_at - interval '40 days' from public.reviews r where r.id = v.review_id and r.user_id = $1`,
    `update public.point_awards set created_at = created_at - interval '40 days' where user_id = $1`,
    `update public.activity set created_at = created_at - interval '40 days', day = day - 40 where user_id = $1`,
    `update public.game_claims set decided_at = decided_at - interval '40 days' where user_id = $1`,
  ]) await t.admin(sql, [user]);
};

beforeEach(async () => {
  t = await createDb();
  [alice, bob, carol, mod, admin] = await Promise.all([t.signUp({ name: 'Alice' }), t.signUp(), t.signUp(), t.signUp(), t.signUp()]);
  await Promise.all([name(alice, 'alice'), name(bob, 'bob'), name(carol, 'carol'), name(mod, 'mod_one'), name(admin, 'admin_one')]);
  await t.admin(`update public.profiles set role = 'moderator' where id = $1`, [mod]);
  await t.admin(`update public.profiles set role = 'admin' where id = $1`, [admin]);
});

describe('ყველა დროის სია', () => {
  it('ცარიელია, სანამ ვინმე ქულას მიიღებს', async () => {
    expect(await board()).toEqual([]);
    expect(await board('month')).toEqual([]);
  });

  it('ითვლის ყველა წყაროს და ემთხვევა პროფილზე ნაჩვენებ ქულას', async () => {
    const id = await review(alice);                   // 5
    await vote(bob, id); await vote(carol, id);       // 2 × 3
    await act(alice, 'watch', 'v1');                  // 2
    await claim(alice);                               // 15
    await award(alice, 40);                           // 40
    await act(bob, 'read', 'n1');                     // 1
    await award(carol, 7);
    const rows = await board();
    expect(short(rows)).toEqual([
      [1, 'alice', POINTS.review + 2 * POINTS.helpful + POINTS.watch + POINTS.claim + 40],
      [2, 'carol', 7],
      [3, 'bob', POINTS.read],
    ]);
    const stats = (await t.as(null, 'select id, points from public.profile_stats where points > 0')).rows;
    expect(Object.fromEntries(rows.map((r) => [r.id, r.points]))).toEqual(Object.fromEntries(stats.map((r) => [r.id, r.points])));
  });

  it('აბრუნებს მხოლოდ ადგილს, სახელს და ქულას: არაფერს პირადს', async () => {
    await act(alice, 'watch', 'secret-video');
    const [row] = await board();
    expect(row).toEqual({ place: 1, id: alice, username: 'alice', display_name: 'Alice', points: POINTS.watch });
  });

  it('თანაბარი ქულა ერთ ადგილს იყოფს; შემდეგი ადგილი გამოტოვებულია; ტოლები ანბანით', async () => {
    await award(carol, 10); await award(alice, 10); await award(bob, 3);
    expect(short(await board())).toEqual([[1, 'alice', 10], [1, 'carol', 10], [3, 'bob', 3]]);
  });

  it('დამალული რევიუ და მისი „სასარგებლოა“ არ ითვლება; უარყოფილი და განუხილავი განაცხადიც', async () => {
    const id = await review(alice);
    await vote(bob, id);
    await t.as(mod, 'select public.moderate_review($1, true, $2)', [id, 'სპამი']);
    await t.as(bob, 'insert into public.game_claims (game_slug, note) values ($1, $2)', ['hellven', 'x']);
    expect(await board()).toEqual([]);
    await t.as(mod, 'select public.decide_claim($1, $2, false)', [bob, 'hellven']);
    expect(await board()).toEqual([]);
  });

  it('ნული ან უარყოფითი ჯამი სიაში არ ხვდება', async () => {
    await award(alice, 5); await award(alice, -5);
    await award(bob, -3);
    expect(await board()).toEqual([]);
  });

  it('წაშლილი ანგარიში სიიდან ქრება', async () => {
    await award(alice, 5); await award(bob, 3);
    await t.as(alice, 'select public.delete_my_account()');
    expect(short(await board())).toEqual([[1, 'bob', 3]]);
  });
});

describe('თვის სია', () => {
  it('ითვლის მხოლოდ იმას, რაც ამ თვეში მოხდა', async () => {
    const id = await review(alice);
    await vote(bob, id);
    await act(alice, 'watch', 'v1');
    await claim(alice);
    await award(alice, 40);
    const total = POINTS.review + POINTS.helpful + POINTS.watch + POINTS.claim + 40;
    expect(short(await board('month'))).toEqual([[1, 'alice', total]]);
    await lastMonth(alice);
    expect(await board('month')).toEqual([]);
    expect(short(await board('all'))).toEqual([[1, 'alice', total]]);
  });

  it('ძველ რევიუზე ამ თვეში მიღებული „სასარგებლოა“ ითვლება, თვითონ რევიუ არა', async () => {
    const id = await review(alice);
    await lastMonth(alice);
    await vote(bob, id);
    expect(short(await board('month'))).toEqual([[1, 'alice', POINTS.helpful]]);
    expect(short(await board('all'))).toEqual([[1, 'alice', POINTS.review + POINTS.helpful]]);
  });

  it('თვის რიგი ყველა დროის რიგისგან დამოუკიდებელია', async () => {
    await award(alice, 100);
    await lastMonth(alice);
    await award(bob, 10);
    await award(alice, 2);
    expect(short(await board('month'))).toEqual([[1, 'bob', 10], [2, 'alice', 2]]);
    expect(short(await board('all'))).toEqual([[1, 'alice', 102], [2, 'bob', 10]]);
  });

  it('თვე თბილისის დროით იწყება', async () => {
    const { rows } = await t.admin(`select (date_trunc('month', now() at time zone 'Asia/Tbilisi') at time zone 'Asia/Tbilisi') as s,
      extract(day from (date_trunc('month', now() at time zone 'Asia/Tbilisi'))) as d,
      extract(hour from ((date_trunc('month', now() at time zone 'Asia/Tbilisi') at time zone 'Asia/Tbilisi') at time zone 'utc')) as utc_hour`);
    expect(Number(rows[0].d)).toBe(1);
    expect(Number(rows[0].utc_hour)).toBe(20); // თბილისის 00:00 = UTC 20:00 წინა დღეს
    await award(alice, 5);
    await t.admin(`update public.point_awards set created_at = $1::timestamptz - interval '1 second'`, [rows[0].s]);
    expect(await board('month')).toEqual([]);
    await t.admin(`update public.point_awards set created_at = $1::timestamptz`, [rows[0].s]);
    expect(short(await board('month'))).toEqual([[1, 'alice', 5]]);
  });
});

describe('ზღვრები და უფლებები', () => {
  it('სიის სიგრძე 1–100; ნაგულისხმევად 50', async () => {
    const ids = [];
    for (let i = 0; i < 4; i++) ids.push(await t.signUp());
    await award(alice, 9); await award(bob, 8); await award(carol, 7);
    for (const [i, id] of ids.entries()) await award(id, i + 1);
    expect(await board('all', 3)).toHaveLength(3);
    expect(await board('all', 0)).toHaveLength(1);
    expect(await board('all', -5)).toHaveLength(1);
    expect(await board('all', 100000)).toHaveLength(7);
    expect(await board('all', null)).toHaveLength(7);
    expect((await t.as(null, 'select * from public.leaderboard()')).rows).toHaveLength(7);
    expect(short(await board('all', 2))).toEqual([[1, 'alice', 9], [2, 'bob', 8]]);
  });

  it('უცნობი პერიოდი უარყოფილია', async () => {
    for (const bad of ['week', '', 'ALL', null, `all'; drop table public.profiles; --`]) {
      await expect(board(bad)).rejects.toThrow(/bad period/);
    }
    expect((await t.admin('select count(*)::int as n from public.profiles')).rows[0].n).toBe(5);
  });

  it('სიას სტუმარიც ხედავს; სრულ რიგს პირდაპირ ვერავინ კითხულობს', async () => {
    await award(alice, 5);
    expect(short(await board('all', 50, null))).toEqual([[1, 'alice', 5]]);
    expect(short(await board('all', 50, bob))).toEqual([[1, 'alice', 5]]);
    for (const who of [null, alice, admin]) {
      await expect(t.as(who, `select * from public.ranking('all')`)).rejects.toThrow(/permission denied/);
    }
  });

  it('ჩემი ადგილი: მხოლოდ შესულ წევრს, სიის მიღმაც; ქულის გარეშე ცარიელია', async () => {
    await award(alice, 9); await award(bob, 8); await award(carol, 7);
    const mine = async (user, period = 'all') => (await t.as(user, 'select * from public.my_place($1)', [period])).rows;
    expect(await mine(carol)).toEqual([{ place: 3, points: 7, members: 3 }]);
    expect(await board('all', 2)).toHaveLength(2); // სიაში არ არის, ადგილი მაინც იცის
    expect(await mine(mod)).toEqual([]);
    await lastMonth(carol);
    expect(await mine(carol, 'month')).toEqual([]);
    expect(await mine(alice, 'month')).toEqual([{ place: 1, points: 9, members: 2 }]);
    await expect(t.as(null, `select * from public.my_place('all')`)).rejects.toThrow(/permission denied/);
    await expect(mine(alice, 'year')).rejects.toThrow(/bad period/);
  });

  it('ფუნქციები არაფერს ცვლის', async () => {
    await award(alice, 5);
    const before = (await t.admin('select count(*)::int as n from public.point_awards')).rows[0].n;
    await board(); await board('month');
    await t.as(alice, `select * from public.my_place('all')`);
    expect((await t.admin('select count(*)::int as n from public.point_awards')).rows[0].n).toBe(before);
  });
});
