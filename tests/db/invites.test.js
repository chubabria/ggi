// მოწვევების წესები ბაზაში: ვინ ითვლება მოწვეულად, როდის ირიცხება ქულა, რა ჩანს და ვის.
import { describe, it, expect, beforeEach } from 'vitest';
import { createDb, LONG } from './helpers.js';
import { POINTS } from '../../src/lib/levels.js';

let t, alice, bob, carol, mod;
const code = async (user) => (await t.admin('select invite_code from public.profiles where id = $1', [user])).rows[0].invite_code;
const accept = async (user, c) => (await t.as(user, 'select public.accept_invite($1) as r', [c])).rows[0].r;
const mine = async (user) => (await t.as(user, 'select * from public.my_invites()')).rows[0];
const points = async (user) => (await t.as(null, 'select points from public.profile_stats where id = $1', [user])).rows[0].points;
const review = (user, slug = 'hellven') =>
  t.as(user, 'insert into public.reviews (game_slug, rating, body) values ($1, 4, $2) returning id', [slug, LONG]).then((r) => r.rows[0].id);
const claim = async (user, slug = 'hellven') => {
  await t.as(user, 'insert into public.game_claims (game_slug, note) values ($1, $2)', [slug, 'მტკიცებულება']);
  await t.as(mod, 'select public.decide_claim($1, $2, true)', [user, slug]);
};
const board = async (period) => (await t.as(null, 'select username, points from public.leaderboard($1, 50)', [period])).rows.map((r) => [r.username, r.points]);
const rows = async () => (await t.admin('select invitee, inviter from public.invites order by created_at')).rows;

beforeEach(async () => {
  t = await createDb();
  [alice, bob, carol, mod] = await Promise.all([t.signUp({ name: 'Alice' }), t.signUp(), t.signUp(), t.signUp()]);
  for (const [id, name] of [[alice, 'alice'], [bob, 'bob'], [carol, 'carol'], [mod, 'mod_one']]) await t.admin('update public.profiles set username = $2 where id = $1', [id, name]);
  await t.admin(`update public.profiles set role = 'moderator' where id = $1`, [mod]);
});

describe('მოწვევის კოდი', () => {
  it('ყველა წევრს აქვს თავისი 10-სიმბოლოიანი კოდი; ახალსაც', async () => {
    const all = (await t.admin('select invite_code from public.profiles')).rows.map((r) => r.invite_code);
    expect(all).toHaveLength(4);
    expect(new Set(all).size).toBe(4);
    for (const c of all) expect(c).toMatch(/^[0-9a-f]{10}$/);
    expect(await code(await t.signUp())).toMatch(/^[0-9a-f]{10}$/);
  });

  it('კოდი საჯაროდ არ იკითხება და წევრი ვერ ცვლის', async () => {
    for (const who of [null, bob]) {
      await expect(t.as(who, 'select invite_code from public.profiles')).rejects.toThrow(/permission denied/);
      await expect(t.as(who, 'select * from public.profiles')).rejects.toThrow(/permission denied/);
    }
    await expect(t.as(alice, `update public.profiles set invite_code = 'aaaaaaaaaa' where id = $1`, [alice])).rejects.toThrow(/permission denied/);
    expect(Object.keys((await t.as(null, 'select * from public.profile_stats limit 1')).rows[0])).not.toContain('invite_code');
  });

  it('საკუთარ კოდს და შედეგს მხოლოდ თვითონ ხედავს; სტუმარი ვერ იძახებს', async () => {
    expect(await mine(alice)).toEqual({ code: await code(alice), invited: 0, active: 0, points: 0 });
    await expect(t.as(null, 'select * from public.my_invites()')).rejects.toThrow(/permission denied/);
  });

  it('მიგრაცია არსებულ წევრებს კოდს ურიგებს', async () => {
    const old = await createDb({ upTo: '004_leaderboard.sql' });
    const ids = [await old.signUp(), await old.signUp()];
    await expect(old.admin('select invite_code from public.profiles')).rejects.toThrow();
    const fs = await import('node:fs');
    await old.db.exec(fs.readFileSync(new URL('../../supabase/migrations/005_invites.sql', import.meta.url), 'utf8'));
    const codes = (await old.admin('select invite_code from public.profiles where id = any($1)', [ids])).rows.map((r) => r.invite_code);
    expect(codes).toHaveLength(2);
    expect(codes[0]).not.toBe(codes[1]);
    for (const c of codes) expect(c).toMatch(/^[0-9a-f]{10}$/);
  });
});

describe('მოწვევის მიღება', () => {
  it('ახალი წევრი ადასტურებს მომწვევს; ჩანაწერი ერთია', async () => {
    expect(await accept(bob, await code(alice))).toBe('ok');
    expect(await rows()).toEqual([{ invitee: bob, inviter: alice }]);
    expect(await mine(alice)).toMatchObject({ invited: 1, active: 0, points: 0 });
  });

  it('მეორე მომწვევი აღარ იწერება: პირველი რჩება', async () => {
    await accept(bob, await code(alice));
    expect(await accept(bob, await code(carol))).toBe('already');
    expect(await accept(bob, await code(alice))).toBe('already');
    expect(await rows()).toEqual([{ invitee: bob, inviter: alice }]);
  });

  it('საკუთარი ბმულით და ურთიერთმოწვევით ქულა არ კეთდება', async () => {
    expect(await accept(alice, await code(alice))).toBe('self');
    await accept(bob, await code(alice));
    expect(await accept(alice, await code(bob))).toBe('self'); // ბობი უკვე ალისის მოწვეულია
    expect(await rows()).toHaveLength(1);
  });

  it('7 დღეზე ძველ ანგარიშს ვერ „მოიწვევ“', async () => {
    await t.admin(`update public.profiles set created_at = now() - interval '7 days 1 minute' where id = $1`, [bob]);
    expect(await accept(bob, await code(alice))).toBe('old');
    await t.admin(`update public.profiles set created_at = now() - interval '6 days 23 hours' where id = $1`, [carol]);
    expect(await accept(carol, await code(alice))).toBe('ok');
    expect(await rows()).toEqual([{ invitee: carol, inviter: alice }]);
  });

  it('უცნობი ან გაფუჭებული კოდი არაფერს წერს', async () => {
    for (const bad of ['0000000000', 'ABCDEF1234', 'abc', '', null, `x'; drop table public.invites; --`, 'a'.repeat(11)]) {
      expect(await accept(bob, bad), String(bad)).toBe('unknown');
    }
    expect(await rows()).toEqual([]);
  });

  it('სტუმარი ვერ იღებს; ცხრილში პირდაპირ ვერავინ წერს და ვერ კითხულობს', async () => {
    await expect(t.as(null, 'select public.accept_invite($1)', [await code(alice)])).rejects.toThrow(/permission denied/);
    for (const who of [null, alice, mod]) {
      await expect(t.as(who, 'select * from public.invites')).rejects.toThrow(/permission denied/);
      await expect(t.as(who, 'insert into public.invites (invitee, inviter) values ($1, $2)', [bob, alice])).rejects.toThrow(/permission denied/);
    }
    await expect(t.as(alice, 'select public.active_since($1)', [bob])).rejects.toThrow(/permission denied/);
  });

  it('იგივე მოთხოვნის გამეორება ერთ ჩანაწერს ტოვებს', async () => {
    const c = await code(alice);
    const res = [await accept(bob, c), await accept(bob, c)];
    expect(res).toEqual(['ok', 'already']);
    expect(await rows()).toHaveLength(1);
  });
});

describe('მოწვევის ქულა', () => {
  beforeEach(async () => {
    await accept(bob, await code(alice));
  });

  it('რეგისტრაცია ქულას არ იძლევა; არც ყურება და კითხვა', async () => {
    await t.as(bob, `select public.log_activity('watch', 'v1')`);
    expect(await points(alice)).toBe(0);
    expect(await mine(alice)).toMatchObject({ invited: 1, active: 0, points: 0 });
  });

  it('პირველ გამოქვეყნებულ რევიუზე მომწვევს ქულა ერიცხება, ერთხელ', async () => {
    await review(bob);
    expect(await points(alice)).toBe(POINTS.invite);
    await review(bob, 'sunrise');
    expect(await points(alice)).toBe(POINTS.invite);
    expect(await mine(alice)).toEqual({ code: await code(alice), invited: 1, active: 1, points: POINTS.invite });
    expect(await points(bob)).toBe(2 * POINTS.review); // მოწვეულის საკუთარი ქულა არ იცვლება
  });

  it('დადასტურებული „მაქვს ეს თამაში“ რევიუს გარეშეც ითვლება; განუხილავი არა', async () => {
    await t.as(bob, 'insert into public.game_claims (game_slug, note) values ($1, $2)', ['hellven', 'x']);
    expect(await points(alice)).toBe(0);
    await t.as(mod, 'select public.decide_claim($1, $2, true)', [bob, 'hellven']);
    expect(await points(alice)).toBe(POINTS.invite);
    await t.as(mod, 'select public.decide_claim($1, $2, false)', [bob, 'hellven']);
    expect(await points(alice)).toBe(0);
  });

  it('დამალული რევიუ ქულას აუქმებს, დაბრუნებული აბრუნებს', async () => {
    const id = await review(bob);
    await t.as(mod, 'select public.moderate_review($1, true, $2)', [id, 'სპამი']);
    expect(await points(alice)).toBe(0);
    expect(await mine(alice)).toMatchObject({ invited: 1, active: 0, points: 0 });
    await t.as(mod, 'select public.moderate_review($1, false, null)', [id]);
    expect(await points(alice)).toBe(POINTS.invite);
  });

  it('რამდენიმე მოწვეული: ითვლება მხოლოდ ჩართულები', async () => {
    await accept(carol, await code(alice));
    const dave = await t.signUp();
    await accept(dave, await code(alice));
    await review(bob);
    await claim(carol);
    expect(await mine(alice)).toMatchObject({ invited: 3, active: 2, points: 2 * POINTS.invite });
    expect(await points(alice)).toBe(2 * POINTS.invite);
    expect(await mine(bob)).toMatchObject({ invited: 0, active: 0, points: 0 });
  });

  it('მოწვეულის ანგარიშის წაშლა ქულას აუქმებს; მომწვევის წაშლა მოწვეულს არ ეხება', async () => {
    await review(bob);
    await accept(carol, await code(alice));
    await t.as(bob, 'select public.delete_my_account()');
    expect(await points(alice)).toBe(0);
    await t.as(alice, 'select public.delete_my_account()');
    expect(await rows()).toEqual([]);
    expect((await t.admin('select count(*)::int as n from public.profiles where id = $1', [carol])).rows[0].n).toBe(1);
    expect(await accept(carol, await code(mod))).toBe('ok'); // მომწვევის გარეშე დარჩენილს ახლის მიღება შეუძლია
  });
});

describe('მოწვევა ლიდერბორდზე', () => {
  it('ყველა დროის სია პროფილის ქულას ემთხვევა მოწვევებთან ერთად', async () => {
    await accept(bob, await code(alice));
    await review(bob);
    expect(await board('all')).toEqual([['alice', POINTS.invite], ['bob', POINTS.review]]);
    const stats = (await t.as(null, 'select username, points from public.profile_stats where points > 0 order by points desc')).rows.map((r) => [r.username, r.points]);
    expect(await board('all')).toEqual(stats);
  });

  it('თვის სიაში ითვლება, როდის ჩაერთო მოწვეული და არა როდის დარეგისტრირდა', async () => {
    await accept(bob, await code(alice));
    await t.admin(`update public.invites set created_at = created_at - interval '40 days'`); // გასულ თვეს მოვიდა
    await review(bob);                                                                      // ამ თვეს ჩაერთო
    expect(await board('month')).toEqual([['alice', POINTS.invite], ['bob', POINTS.review]]);
    await t.admin(`update public.reviews set created_at = created_at - interval '40 days'`); // ჩართვაც გასულ თვეს
    expect(await board('month')).toEqual([]);
    expect(await board('all')).toEqual([['alice', POINTS.invite], ['bob', POINTS.review]]);
  });
});
