// ადმინის სტატისტიკა ბაზიდან: ვინ ხედავს, რა ითვლება და რომ პასუხში მხოლოდ ჯამებია.
// წესები: supabase/migrations/012_staff_stats.sql.
import { describe, it, expect, beforeEach } from 'vitest';
import { randomUUID } from 'node:crypto';
import { createDb, LONG } from './helpers.js';
import { FEATURES } from '../../src/lib/insights.js';

let t, alice, bob, carol, dave, mod, admin, boss;
const stats = async (user) => (await t.as(user, 'select public.staff_stats() as r')).rows[0].r;
const feature = (s, key) => s.features.find((f) => f.key === key);
const call = async (user, fn, params = []) => (await t.as(user, `select public.${fn}(${params.map((_, i) => `$${i + 1}`).join(', ')}) as r`, params)).rows[0].r;

beforeEach(async () => {
  t = await createDb();
  [alice, bob, carol, dave, mod, admin, boss] = await Promise.all([1, 2, 3, 4, 5, 6, 7].map(() => t.signUp()));
  await t.admin(`update public.profiles set role = 'moderator' where id = $1`, [mod]);
  await t.admin(`update public.profiles set role = 'admin' where id = $1`, [admin]);
  await t.admin(`update public.profiles set role = 'super_admin' where id = $1`, [boss]);
});

describe('ვინ ხედავს', () => {
  it('მხოლოდ ადმინი და მთავარი ადმინი', async () => {
    await expect(stats(null)).rejects.toThrow(/permission denied/);
    for (const who of [alice, mod]) await expect(stats(who)).rejects.toThrow(/forbidden/);
    for (const who of [admin, boss]) expect((await stats(who)).members.total).toBe(7);
  });
});

describe('ცარიელი საიტი', () => {
  it('ყველა ფიჩერი სიაშია ნულებით, იმავე გასაღებებით და რიგით, რაც გვერდზე', async () => {
    const s = await stats(admin);
    expect(s.features.map((f) => f.key)).toEqual(Object.keys(FEATURES));
    for (const f of s.features) {
      expect(f, f.key).toMatchObject({ total: 0, d30: 0, d7: 0, users: 0, last: null });
      expect(f.group, f.key).toBe(FEATURES[f.key].group);
    }
    expect(s.members).toEqual({ total: 7, new_7: 7, new_30: 7, profile: 0, browsed: 0, reacted: 0, wrote: 0, any: 0, active_30: 0 });
    expect(s.weeks).toHaveLength(12);
    expect(s.weeks.at(-1)).toMatchObject({ signups: 7, active: 0 });
    expect(s.weeks.slice(0, -1).every((w) => w.signups === 0 && w.active === 0)).toBe(true);
    expect(s.weeks.map((w) => w.week)).toEqual([...s.weeks.map((w) => w.week)].sort());
  });
});

describe('რა ითვლება', () => {
  beforeEach(async () => {
    // ალისა წერს: პოსტი, ორი კომენტარი (ერთი სურათით), რევიუ. ბობი მხოლოდ რეაგირებს. კაროლი მხოლოდ ათვალიერებს. დეივი არაფერს.
    const pid = await call(alice, 'create_post', ['talk', 'როგორ დავიწყო Godot-ით?', LONG, null]);
    const media = `${randomUUID()}.png`;
    await t.as(alice, 'insert into storage.objects (bucket_id, name) values ($1, $2)', ['comment-media', media]);
    await call(alice, 'add_comment', [pid, 'პირველი კომენტარი', null, null]);
    const cid = await call(alice, 'add_comment', [pid, '', null, media]);
    await t.admin(`insert into public.reviews (game_slug, user_id, rating, body) values ('hellven', $1, 5, $2)`, [alice, LONG]);
    await call(bob, 'like_post', [pid, true]);
    await call(bob, 'vote_comment', [cid, 1]);
    await t.admin(`insert into public.studio_follows (user_id, studio_slug) values ($1, 'fantastic-studio')`, [bob]);
    await t.admin(`insert into public.activity (user_id, kind, ref, points, day) values ($1, 'visit', 'd1', 1, current_date), ($1, 'read', 'n1', 1, current_date), ($2, 'store', 'hellven', 1, current_date)`, [carol, alice]);
    await t.admin(`update public.profiles set display_name = 'ალისა' where id = $1`, [alice]);
    await t.admin(`update public.profiles set bio = 'ვაკეთებ თამაშებს' where id = $1`, [carol]);
    await t.admin(`update public.profiles set display_name = '   ' where id = $1`, [dave]);
  });

  it('წევრების გზა: პროფილი, დათვალიერება, რეაგირება, წერა', async () => {
    const s = await stats(admin);
    expect(s.members).toMatchObject({ total: 7, profile: 2, browsed: 2, reacted: 1, wrote: 1, any: 3, active_30: 3 });
  });

  it('ფიჩერები: რაოდენობა, უნიკალური წევრები და ბოლო გამოყენება', async () => {
    const s = await stats(admin);
    expect(feature(s, 'posts')).toMatchObject({ total: 1, d30: 1, d7: 1, users: 1, group: 'write' });
    expect(feature(s, 'post_comments')).toMatchObject({ total: 2, users: 1 });
    expect(feature(s, 'comment_media')).toMatchObject({ total: 1, users: 1 });
    expect(feature(s, 'reviews')).toMatchObject({ total: 1, users: 1 });
    expect(feature(s, 'post_likes')).toMatchObject({ total: 1, users: 1, group: 'react' });
    expect(feature(s, 'comment_votes')).toMatchObject({ total: 1, users: 1 });
    expect(feature(s, 'follows')).toMatchObject({ total: 1, users: 1 });
    expect(feature(s, 'activity_visit')).toMatchObject({ total: 1, users: 1, group: 'browse' });
    expect(feature(s, 'activity_store')).toMatchObject({ total: 1, users: 1 });
    for (const key of ['event_comments', 'events', 'event_reports', 'playtest_reports', 'review_votes', 'claims', 'reward_entries', 'invites', 'flags', 'activity_watch']) {
      expect(feature(s, key), key).toMatchObject({ total: 0, users: 0, last: null });
    }
    expect(Date.parse(feature(s, 'posts').last)).toBeGreaterThan(Date.now() - 60000);
  });

  it('ძველი მოქმედება ჯამში რჩება, ბოლო 7 და 30 დღეში არა; კვირებში თავის კვირაზე ჯდება', async () => {
    await t.admin(`update public.posts set created_at = now() - interval '10 days'`);
    await t.admin(`update public.reviews set created_at = now() - interval '45 days'`);
    await t.admin(`update public.profiles set created_at = now() - interval '45 days' where id = $1`, [dave]);
    const s = await stats(admin);
    expect(feature(s, 'posts')).toMatchObject({ total: 1, d30: 1, d7: 0 });
    expect(feature(s, 'reviews')).toMatchObject({ total: 1, d30: 0, d7: 0 });
    expect(s.members).toMatchObject({ total: 7, new_7: 6, new_30: 6 });
    expect(s.weeks.reduce((n, w) => n + w.signups, 0)).toBe(7);
    expect(s.weeks.at(-1).signups).toBe(6);
  });

  it('წაშლილი კომენტარი (ცარიელი ადგილი) და უავტორო სტრიქონი წევრებში არ ითვლება', async () => {
    const pid = (await t.admin('select id from public.posts limit 1')).rows[0].id;
    const parent = await call(bob, 'add_comment', [pid, 'ბობის კომენტარი', null, null]);
    await call(alice, 'add_comment', [pid, 'პასუხი ბობს', parent, null]);
    expect((await stats(admin)).members).toMatchObject({ wrote: 2 });
    // ბობი შლის: პასუხი აქვს, ამიტომ ცარიელი ადგილი რჩება
    expect(await call(bob, 'delete_comment', [parent])).toBe(true);
    const s = await stats(admin);
    expect(feature(s, 'post_comments')).toMatchObject({ total: 3, users: 1 });
    expect(s.members).toMatchObject({ wrote: 1, reacted: 1 });
  });

  it('პასუხში მხოლოდ ჯამებია: არც ერთი წევრის ნომერი, სახელი ან ტექსტი', async () => {
    const text = JSON.stringify(await stats(admin));
    for (const id of [alice, bob, carol, dave, mod, admin, boss]) expect(text).not.toContain(id);
    for (const leak of ['ალისა', 'ვაკეთებ თამაშებს', 'Godot', 'hellven', 'fantastic-studio', 'user_']) expect(text, leak).not.toContain(leak);
    expect(Object.keys(await stats(admin)).sort()).toEqual(['features', 'members', 'weeks']);
  });
});
