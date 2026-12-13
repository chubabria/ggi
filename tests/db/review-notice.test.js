// რევიუს ავტორის შეტყობინება, როცა გუნდი რევიუს მალავს ან აბრუნებს (supabase/migrations/022_review_hidden_notice.sql).
import { describe, it, expect, beforeEach } from 'vitest';
import { createDb, LONG } from './helpers.js';

let t, alice, bob, mod;
const review = (user, slug = 'hellven') =>
  t.as(user, 'insert into public.reviews (game_slug, rating, body) values ($1, 4, $2) returning id', [slug, LONG]).then((r) => r.rows[0].id);
const notes = async (user) => (await t.as(user, 'select kind, data, read_at from public.my_notifications(50)')).rows;
const hide = (who, id, why = 'სპამი') => t.as(who, 'select public.moderate_review($1, true, $2)', [id, why]);
const restore = (who, id) => t.as(who, 'select public.moderate_review($1, false)', [id]);

beforeEach(async () => {
  t = await createDb();
  alice = await t.signUp({ name: 'Alice' });
  bob = await t.signUp({ name: 'Bob' });
  mod = await t.signUp({ name: 'Mod' });
  await t.admin(`update public.profiles set role = 'moderator' where id = $1`, [mod]);
});

describe('რევიუს დამალვის შეტყობინება', () => {
  it('დამალვაზე ავტორს მოდის შეტყობინება მიზეზით, დაბრუნებაზე — „ისევ ჩანს“', async () => {
    const id = await review(alice, 'sunrise');
    await hide(mod, id, '  სპამი  ');
    expect(await notes(alice)).toEqual([{ kind: 'review_hidden', data: { review: id, game: 'sunrise', reason: 'სპამი' }, read_at: null }]);
    expect((await t.as(alice, 'select public.unread_notifications() n')).rows[0].n).toBe(1);
    await restore(mod, id);
    expect((await notes(alice)).map((n) => [n.kind, n.data])).toEqual([
      ['review_restored', { review: id, game: 'sunrise' }],
      ['review_hidden', { review: id, game: 'sunrise', reason: 'სპამი' }],
    ]);
    expect(await notes(bob)).toEqual([]); // სხვა ვერ ხედავს
    expect(await notes(mod)).toEqual([]);
  });

  it('ჟურნალი უცვლელია', async () => {
    const id = await review(alice);
    await hide(mod, id);
    await restore(mod, id);
    const log = (await t.admin(`select action, target_user, target_review, detail from public.mod_log where action like 'review_%' order by id`)).rows;
    expect(log).toEqual([
      { action: 'review_hide', target_user: alice, target_review: id, detail: { reason: 'სპამი' } },
      { action: 'review_restore', target_user: alice, target_review: id, detail: {} },
    ]);
  });

  it('სტატუსი თუ არ შეიცვალა, მეორე შეტყობინება არ იწერება', async () => {
    const id = await review(alice);
    await restore(mod, id); // უკვე ჩანს
    expect(await notes(alice)).toEqual([]);
    await hide(mod, id);
    await hide(mod, id, 'კიდევ სპამი');
    expect((await notes(alice)).map((n) => n.kind)).toEqual(['review_hidden']);
  });

  it('მოდერატორი საკუთარ რევიუს რომ მალავს, შეტყობინება არ იწერება', async () => {
    const id = await review(mod);
    await hide(mod, id);
    expect((await t.admin('select status from public.reviews where id = $1', [id])).rows[0].status).toBe('hidden');
    await restore(mod, id);
    expect(await notes(mod)).toEqual([]);
  });

  it('ავტორის მიერ წაშლა და შეცდომით დასრულებული მცდელობა არაფერს წერს', async () => {
    const id = await review(alice);
    await expect(t.as(bob, 'select public.moderate_review($1, true, $2)', [id, 'არ მომწონს'])).rejects.toThrow(/forbidden/);
    await expect(t.as(mod, 'select public.moderate_review($1, true, $2)', [id, 'x'])).rejects.toThrow(/reason required/);
    await expect(t.as(mod, 'select public.moderate_review(gen_random_uuid(), true, $1)', ['სპამი'])).rejects.toThrow(/not found/);
    await t.as(alice, 'delete from public.reviews where id = $1', [id]);
    expect(await notes(alice)).toEqual([]);
    expect((await t.admin('select count(*)::int n from public.notifications')).rows[0].n).toBe(0);
  });

  it('ფუნქცია ისევ security definer-ია ცარიელი search_path-ით და სტუმარს არ ეძლევა', async () => {
    const { rows } = await t.admin(`select p.prosecdef, p.proconfig from pg_proc p where p.proname = 'moderate_review'`);
    expect(rows).toEqual([{ prosecdef: true, proconfig: ['search_path=""'] }]);
    const id = await review(alice);
    await expect(t.as(null, 'select public.moderate_review($1, true, $2)', [id, 'სპამი'])).rejects.toThrow(/permission denied/);
  });

  it('ასეთი შეტყობინება მეილის რიგში არ ხვდება', async () => {
    const id = await review(alice);
    await t.admin(`update auth.users set email = 'a@example.test' where id = $1`, [alice]);
    await hide(mod, id);
    const { rows } = await t.admin('select * from public.digest_notifications()');
    expect(rows).toEqual([]);
  });
});
