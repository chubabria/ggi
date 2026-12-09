// მთავარი გვერდის სლაიდების წესები ბაზაში (017_home_slides.sql): ვინ ამატებს, რა ჩანს სტუმრისთვის,
// როგორ ლაგდება რიგი და როდის ქრება სლაიდი თავისით.
import { describe, it, expect, beforeEach } from 'vitest';
import { randomUUID } from 'node:crypto';
import { createDb, LONG } from './helpers.js';

let t, alice, mod, admin;
const call = async (user, fn, params = []) => (await t.as(user, `select public.${fn}(${params.map((_, i) => `$${i + 1}`).join(', ')}) as r`, params)).rows[0].r;
const day = (off = 0) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Tbilisi' }).format(new Date(Date.now() + off * 864e5));
const event = async (title = 'GGI ზამთრის ჯემი', publish = true) => {
  const eid = await call(alice, 'submit_event', ['jam', title, 'GGI', day(10), day(11), 'თბილისი', LONG, null, false]);
  if (publish) await call(admin, 'decide_event', [eid, 'published', null]);
  return eid;
};
const post = (title = 'პირველი თამაშის გაკვეთილები') => call(alice, 'create_post', ['devlog', title, LONG, null]);
const add = (user, kind, ref, label = null) => call(user, 'add_slide', [kind, ref, label]);
const list = async (user = null) => (await t.as(user, 'select * from public.home_slide_list()')).rows;
const staff = async (user = admin) => (await t.as(user, 'select * from public.staff_slides()')).rows;
const refs = async () => (await list()).map((s) => s.ref);
const log = async () => (await t.admin(`select action, actor_id, target_user, detail from public.mod_log where action like 'slide_%' order by id`)).rows;

beforeEach(async () => {
  t = await createDb();
  [alice, mod, admin] = await Promise.all([t.signUp({ name: 'Alice A' }), t.signUp(), t.signUp()]);
  for (const [id, username] of [[alice, 'alice'], [mod, 'mod_one'], [admin, 'admin_one']]) await t.admin('update public.profiles set username = $2 where id = $1', [id, username]);
  await t.admin(`update public.profiles set role = 'moderator' where id = $1`, [mod]);
  await t.admin(`update public.profiles set role = 'admin' where id = $1`, [admin]);
});

describe('უფლებები', () => {
  it('ცხრილს პირდაპირ ვერავინ კითხულობს; მართვა მხოლოდ ადმინს შეუძლია', async () => {
    const sid = await add(admin, 'game', 'hellven', 'Hellven');
    for (const who of [null, alice, mod, admin]) {
      await expect(t.as(who, 'select * from public.home_slides')).rejects.toThrow(/permission denied/);
      await expect(t.as(who, `select public.slide_data('game', 'hellven')`)).rejects.toThrow(/permission denied/);
    }
    for (const [fn, params] of [['add_slide', ['game', 'they', 'THEY']], ['move_slide', [sid, true]], ['remove_slide', [sid]]]) {
      await expect(call(null, fn, params), fn).rejects.toThrow(/permission denied/);
      await expect(call(alice, fn, params), fn).rejects.toThrow(/forbidden/);
      await expect(call(mod, fn, params), fn).rejects.toThrow(/forbidden/);
    }
    await expect(t.as(null, 'select * from public.staff_slides()')).rejects.toThrow(/permission denied/);
    await expect(staff(alice)).rejects.toThrow(/forbidden/);
    await expect(staff(mod)).rejects.toThrow(/forbidden/);
    expect(await refs()).toEqual(['hellven']);
  });
});

describe('დამატება', () => {
  it('სიახლე და თამაში მისამართით; სტუმარი ხედავს რიგით, მონაცემის გარეშე', async () => {
    await add(admin, 'game', 'hellven', '  Hellven ');
    await add(admin, 'news', '2026-12-08-ggi-mzaddeba', 'GGI მზადდება');
    expect(await list()).toMatchObject([{ kind: 'game', ref: 'hellven', data: null }, { kind: 'news', ref: '2026-12-08-ggi-mzaddeba', data: null }]);
    expect(await list(alice)).toHaveLength(2);
    expect(await staff()).toMatchObject([{ kind: 'game', ref: 'hellven', label: 'Hellven', live: true }, { kind: 'news', label: 'GGI მზადდება', live: true }]);
    expect(await log()).toEqual([
      { action: 'slide_add', actor_id: admin, target_user: null, detail: { kind: 'game', ref: 'hellven', label: 'Hellven' } },
      { action: 'slide_add', actor_id: admin, target_user: null, detail: { kind: 'news', ref: '2026-12-08-ggi-mzaddeba', label: 'GGI მზადდება' } },
    ]);
  });

  it('ივენთი და პოსტი ნომრით: სათაურსა და მონაცემებს ბაზა თვითონ იღებს', async () => {
    const eid = await event();
    const pid = await post();
    await t.admin(`update public.events set ticket_url = 'https://tkt.ge/event/12345', ticket_price = '25 ₾-დან' where id = $1`, [eid]);
    await add(admin, 'event', eid, 'ეს სახელი არ გამოიყენება');
    await add(admin, 'post', pid);
    const [e, p] = await list();
    expect(e).toMatchObject({ kind: 'event', ref: eid, data: { title: 'GGI ზამთრის ჯემი', kind: 'jam', starts_on: day(10), ends_on: day(11), place: 'თბილისი', cover: null, ticket_url: 'https://tkt.ge/event/12345', ticket_price: '25 ₾-დან' } });
    expect(e.data.text).toBe(LONG.slice(0, 260));
    expect(p).toMatchObject({ kind: 'post', ref: pid, data: { title: 'პირველი თამაშის გაკვეთილები', kind: 'devlog', username: 'alice', display_name: 'Alice A' } });
    expect((await staff()).map((s) => s.label)).toEqual(['GGI ზამთრის ჯემი', 'პირველი თამაშის გაკვეთილები']);
  });

  it.each([
    ['უცნობი ტიპი', 'video', 'abc', 'სახელი', /bad slide/],
    ['ცარიელი ტიპი', null, 'abc', 'სახელი', /bad slide/],
    ['მისამართი დიდი ასოებით', 'game', 'Hellven', 'Hellven', /bad slide/],
    ['მისამართი წერტილებით', 'news', 'a..b', 'სახელი', /bad slide/],
    ['თამაში სახელის გარეშე', 'game', 'hellven', ' ', /bad slide/],
    ['სახელი ხაზის გადატანით', 'game', 'hellven', 'Hell\nven', /bad slide/],
    ['ივენთი ნომრის ნაცვლად ტექსტით', 'event', 'hellven', null, /bad slide/],
    ['არარსებული პოსტი', 'post', randomUUID(), null, /not found/],
    ['არარსებული ივენთი', 'event', randomUUID(), null, /not found/],
  ])('არასწორი: %s', async (_n, kind, ref, label, error) => {
    await expect(add(admin, kind, ref, label)).rejects.toThrow(error);
    expect(await list()).toEqual([]);
  });

  it('გამოუქვეყნებელი ივენთი და დამალული პოსტი არ ემატება; ერთი რამ ორჯერ არ ემატება; მაქსიმუმ 8', async () => {
    const pending = await event('განსახილველი ივენთი', false);
    await expect(add(admin, 'event', pending)).rejects.toThrow(/not found/);
    const pid = await post();
    await call(mod, 'moderate_post', [pid, true, 'რეკლამაა']);
    await expect(add(admin, 'post', pid)).rejects.toThrow(/not found/);
    await add(admin, 'game', 'hellven', 'Hellven');
    await expect(add(admin, 'game', 'hellven', 'Hellven')).rejects.toThrow(/already added/);
    await add(admin, 'news', 'hellven', 'სიახლე იმავე მისამართით'); // სხვა ტიპია
    for (let i = 0; i < 6; i++) await add(admin, 'game', `game-${i}`, `თამაში ${i}`);
    await expect(add(admin, 'game', 'one-more', 'კიდევ ერთი')).rejects.toThrow(/too many slides/);
    expect(await list()).toHaveLength(8);
  });
});

describe('რა ჩანს', () => {
  it('დამალული ან წაშლილი პოსტი და ივენთი სლაიდიდან თავისით ქრება და დაბრუნებისას ბრუნდება', async () => {
    const eid = await event();
    const pid = await post();
    await add(admin, 'event', eid);
    await add(admin, 'post', pid);
    await add(admin, 'game', 'hellven', 'Hellven');
    await call(admin, 'decide_event', [eid, 'hidden', 'დუბლიკატია']);
    await call(mod, 'moderate_post', [pid, true, 'რეკლამაა']);
    expect(await refs()).toEqual(['hellven']);
    expect((await staff()).map((s) => s.live)).toEqual([false, false, true]);
    await call(admin, 'decide_event', [eid, 'published', null]);
    expect(await refs()).toEqual([eid, 'hellven']);
    await call(mod, 'moderate_post', [pid, false, null]);
    expect(await refs()).toEqual([eid, pid, 'hellven']);
    await call(alice, 'delete_post', [pid]);
    expect(await refs()).toEqual([eid, 'hellven']);
    expect((await staff())[1]).toMatchObject({ kind: 'post', ref: pid, label: 'პირველი თამაშის გაკვეთილები', live: false });
  });
});

describe('რიგი და მოხსნა', () => {
  it('ადმინი სლაიდს ზემოთ და ქვემოთ სწევს; კიდეზე არაფერი იცვლება', async () => {
    await add(admin, 'game', 'aaa', 'AAA');
    const b = await add(admin, 'game', 'bbb', 'BBB');
    const c = await add(admin, 'game', 'ccc', 'CCC');
    await call(admin, 'move_slide', [c, true]);
    expect(await refs()).toEqual(['aaa', 'ccc', 'bbb']);
    await call(admin, 'move_slide', [c, true]);
    expect(await refs()).toEqual(['ccc', 'aaa', 'bbb']);
    await call(admin, 'move_slide', [c, true]); // უკვე პირველია
    expect(await refs()).toEqual(['ccc', 'aaa', 'bbb']);
    await call(admin, 'move_slide', [c, false]);
    await call(admin, 'move_slide', [b, false]); // უკვე ბოლოა
    expect(await refs()).toEqual(['aaa', 'ccc', 'bbb']);
    await expect(call(admin, 'move_slide', [randomUUID(), true])).rejects.toThrow(/not found/);
  });

  it('მოხსნის შემდეგ რიგი ისევ სწორად ლაგდება; მოხსნა ჟურნალში იწერება', async () => {
    const a = await add(admin, 'game', 'aaa', 'AAA');
    const b = await add(admin, 'game', 'bbb', 'BBB');
    await add(admin, 'game', 'ccc', 'CCC');
    const d = await add(admin, 'game', 'ddd', 'DDD');
    await call(admin, 'remove_slide', [b]);
    await expect(call(admin, 'remove_slide', [b])).rejects.toThrow(/not found/);
    expect(await refs()).toEqual(['aaa', 'ccc', 'ddd']);
    await call(admin, 'move_slide', [d, true]);
    expect(await refs()).toEqual(['aaa', 'ddd', 'ccc']);
    await call(admin, 'move_slide', [a, false]);
    expect(await refs()).toEqual(['ddd', 'aaa', 'ccc']);
    await add(admin, 'game', 'eee', 'EEE'); // ახალი ბოლოში
    expect(await refs()).toEqual(['ddd', 'aaa', 'ccc', 'eee']);
    expect((await log()).at(-2)).toEqual({ action: 'slide_remove', actor_id: admin, target_user: null, detail: { kind: 'game', ref: 'bbb', label: 'BBB' } });
  });
});
