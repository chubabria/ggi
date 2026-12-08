// „გატესტე თამაში“-ს წესები ბაზაში: ვინ ხსნის ტესტს, ვინ ხედავს ბმულს და ანგარიშს, როდის ირიცხება ქულა.
import { describe, it, expect, beforeEach } from 'vitest';
import { createDb } from './helpers.js';

let t, alice, bob, carol, mod, admin;
const call = async (user, fn, params = []) => (await t.as(user, `select public.${fn}(${params.map((_, i) => `$${i + 1}`).join(', ')}) as r`, params)).rows[0].r;
const list = async (user = null) => (await t.as(user, 'select * from public.playtest_list()')).rows;
const one = async (id, user = null) => (await list(user)).find((r) => r.id === id);
const mine = async (user) => (await t.as(user, 'select * from public.my_reports()')).rows;
const staffTests = async (user = mod) => (await t.as(user, 'select * from public.staff_playtests()')).rows;
const staffReports = async (pid, user = mod) => (await t.as(user, 'select * from public.staff_reports($1)', [pid])).rows;
const log = async (action) => (await t.admin('select action, actor_id, target_user, detail from public.mod_log where action = $1 order by id', [action])).rows;
const points = async (user) => (await t.admin('select points from public.profile_stats where id = $1', [user])).rows[0].points;
const badges = async (user) => (await t.admin('select badge from public.user_badges where user_id = $1 order by badge', [user])).rows.map((r) => r.badge);

const URL1 = 'https://studio.itch.io/hellven-playtest';
const FOCUS = 'შეამოწმე პირველი სამი დონე: მართვა და სირთულე.';
const open = (over = {}, by = admin) => {
  const p = { game: 'hellven', url: URL1, focus: FOCUS, platforms: 'Windows', closes: null, ...over };
  return call(by, 'open_playtest', [p.game, p.url, p.focus, p.platforms, p.closes]);
};
const PROBLEMS = 'მეორე დონეზე პერსონაჟი კედელში იჭედება, თუ ხტუნვისას მარცხნივ მიდიხარ.';
const report = (user, pid, over = {}) => {
  const r = { device: 'Windows 11, GTX 1060', minutes: 40, liked: 'ატმოსფერო', problems: PROBLEMS, ideas: '', ...over };
  return call(user, 'submit_report', [pid, r.device, r.minutes, r.liked, r.problems, r.ideas]);
};
const reportId = async (pid, user) => (await t.admin('select id from public.playtest_reports where playtest_id = $1 and user_id = $2', [pid, user])).rows[0].id;
const decide = async (pid, user, verdict, by = mod) => call(by, 'decide_report', [await reportId(pid, user), verdict]);
const future = (days = 1) => new Date(Date.now() + days * 864e5).toISOString();

beforeEach(async () => {
  t = await createDb();
  [alice, bob, carol, mod, admin] = await Promise.all([t.signUp(), t.signUp(), t.signUp(), t.signUp(), t.signUp()]);
  for (const [id, name] of [[alice, 'alice'], [bob, 'bob'], [carol, 'carol'], [mod, 'mod_one'], [admin, 'admin_one']]) await t.admin('update public.profiles set username = $2 where id = $1', [id, name]);
  await t.admin(`update public.profiles set role = 'moderator' where id = $1`, [mod]);
  await t.admin(`update public.profiles set role = 'admin' where id = $1`, [admin]);
});

describe('უფლებები', () => {
  it('ცხრილებს პირდაპირ ვერავინ კითხულობს და ვერ წერს, გუნდიც კი', async () => {
    const pid = await open();
    await report(alice, pid);
    for (const who of [null, alice, mod, admin]) {
      for (const table of ['playtests', 'playtest_reports']) {
        await expect(t.as(who, `select * from public.${table}`), table).rejects.toThrow(/permission denied/);
      }
      await expect(t.as(who, `update public.playtest_reports set status = 'useful'`)).rejects.toThrow(/permission denied/);
      await expect(t.as(who, `update public.playtests set build_url = 'https://evil.example/x'`)).rejects.toThrow(/permission denied/);
      await expect(t.as(who, `insert into public.playtest_reports (playtest_id, user_id, device, problems) values ($1, $2, 'PC', $3)`, [pid, bob, PROBLEMS])).rejects.toThrow(/permission denied/);
      await expect(t.as(who, 'delete from public.playtest_reports')).rejects.toThrow(/permission denied/);
    }
  });

  it('სტუმარი ხედავს სიას, მაგრამ ვერაფერს აგზავნის და ვერაფერს მართავს', async () => {
    const pid = await open();
    expect(await list(null)).toHaveLength(1);
    await expect(report(null, pid)).rejects.toThrow(/permission denied/);
    await expect(call(null, 'withdraw_report', [pid])).rejects.toThrow(/permission denied/);
    await expect(open({ game: 'other' }, null)).rejects.toThrow(/permission denied/);
    await expect(call(null, 'close_playtest', [pid])).rejects.toThrow(/permission denied/);
    await expect(call(null, 'edit_playtest', [pid, URL1, FOCUS, '', null])).rejects.toThrow(/permission denied/);
    await expect(call(null, 'decide_report', [pid, 'useful'])).rejects.toThrow(/permission denied/);
    for (const fn of ['my_reports()', 'staff_playtests()']) await expect(t.as(null, `select * from public.${fn}`), fn).rejects.toThrow(/permission denied/);
    await expect(t.as(null, 'select * from public.staff_reports($1)', [pid])).rejects.toThrow(/permission denied/);
  });

  it('ტესტს ხსნის, ასწორებს და ხურავს მხოლოდ ადმინი; წევრი და მოდერატორი ვერა', async () => {
    const pid = await open();
    for (const who of [alice, mod]) {
      await expect(open({ game: 'other' }, who)).rejects.toThrow(/forbidden/);
      await expect(call(who, 'edit_playtest', [pid, 'https://evil.example/build', FOCUS, '', null])).rejects.toThrow(/forbidden/);
      await expect(call(who, 'close_playtest', [pid])).rejects.toThrow(/forbidden/);
    }
    expect(await one(pid, alice)).toMatchObject({ status: 'open', build_url: URL1 });
  });

  it('ანგარიშებს გუნდის სიაში ხედავს მოდერატორი და ზემოთ; წევრი ვერა', async () => {
    const pid = await open();
    await report(alice, pid);
    await expect(t.as(bob, 'select * from public.staff_reports($1)', [pid])).rejects.toThrow(/forbidden/);
    await expect(t.as(bob, 'select * from public.staff_playtests()')).rejects.toThrow(/forbidden/);
    await expect(call(bob, 'decide_report', [await reportId(pid, alice), 'useful'])).rejects.toThrow(/forbidden/);
    expect(await staffReports(pid, mod)).toHaveLength(1);
    expect(await staffReports(pid, admin)).toHaveLength(1);
  });

  it('შიდა დამხმარე ფუნქციას საიტიდან ვერავინ იძახებს', async () => {
    for (const who of [null, alice, admin]) {
      await expect(t.as(who, `select public.playtest_is_open('open', null)`)).rejects.toThrow(/permission denied/);
    }
  });
});

describe('ტესტის გახსნა', () => {
  it('ადმინი ხსნის; ჟურნალში იწერება; სტუმარს ბმული არ უჩანს, წევრს უჩანს', async () => {
    const pid = await open({ closes: future(7) });
    const guest = await one(pid, null);
    expect(guest).toMatchObject({ game_slug: 'hellven', focus: FOCUS, platforms: 'Windows', status: 'open', reports: 0, build_url: null, mine: null, closed_at: null });
    expect(Object.keys(guest)).not.toContain('created_by');
    expect((await one(pid, alice)).build_url).toBe(URL1);
    expect(await log('playtest_open')).toEqual([{ action: 'playtest_open', actor_id: admin, target_user: null, detail: { playtest: pid, game: 'hellven' } }]);
  });

  it('ტექსტი იჭრება; ცარიელი პლატფორმა ცარიელ სტრიქონად რჩება', async () => {
    const pid = await open({ url: `  ${URL1}  `, focus: `  ${FOCUS}  `, platforms: null });
    expect(await one(pid, alice)).toMatchObject({ build_url: URL1, focus: FOCUS, platforms: '' });
  });

  it('არასწორი მონაცემი არ ინახება', async () => {
    const bad = [{ game: 'Hellven' }, { game: '' }, { game: null }, { game: 'a b' }, { game: '../x' },
      { url: 'http://studio.itch.io/x' }, { url: 'javascript:alert(1)' }, { url: 'https://' }, { url: null }, { url: 'https://a.b/"onmouseover="x' }, { url: 'https://a.b/ x' }, { url: `https://a.b/${'x'.repeat(300)}` }, { url: 'https://a.b/<script>' },
      { focus: 'მოკლე' }, { focus: null }, { focus: 'x'.repeat(601) }, { focus: '          ' },
      { platforms: 'x'.repeat(81) }, { closes: new Date(Date.now() - 1000).toISOString() }];
    for (const over of bad) await expect(open(over), JSON.stringify(over).slice(0, 50)).rejects.toThrow(/bad playtest/);
    expect(await list()).toEqual([]);
    expect(await log('playtest_open')).toEqual([]);
  });

  it('ერთ თამაშს ერთდროულად ერთი ღია ტესტი აქვს; დახურვის შემდეგ ახალი იხსნება', async () => {
    const first = await open();
    await expect(open()).rejects.toThrow(/already open/);
    expect(await open({ game: 'sunrise' })).toMatch(/^[0-9a-f-]{36}$/);
    await call(admin, 'close_playtest', [first]);
    const second = await open();
    expect(second).not.toBe(first);
    expect((await list()).filter((x) => x.game_slug === 'hellven').map((x) => x.status)).toEqual(['open', 'closed']);
  });

  it('ვადაგასული, ხელით დაუხურავი ტესტი ახლის გახსნას არ უშლის', async () => {
    const first = await open({ closes: future(1) });
    await t.admin(`update public.playtests set closes_at = now() - interval '1 hour' where id = $1`, [first]);
    expect((await one(first)).status).toBe('closed');
    const second = await open();
    expect((await one(second)).status).toBe('open');
    expect((await t.admin('select status, closed_at = closes_at as same from public.playtests where id = $1', [first])).rows[0]).toEqual({ status: 'closed', same: true });
  });
});

describe('შესწორება და დახურვა', () => {
  it('ადმინი ასწორებს ღია ტესტს; ჟურნალში იწერება', async () => {
    const pid = await open();
    const until = future(3);
    await call(admin, 'edit_playtest', [pid, 'https://store.steampowered.com/app/1/', 'ახალი ვერსია: შეამოწმე შენახვა და ჩატვირთვა.', 'Windows, Linux', until]);
    const x = await one(pid, alice);
    expect(x).toMatchObject({ build_url: 'https://store.steampowered.com/app/1/', focus: 'ახალი ვერსია: შეამოწმე შენახვა და ჩატვირთვა.', platforms: 'Windows, Linux', status: 'open' });
    expect(new Date(x.closes_at).toISOString()).toBe(until);
    expect((await log('playtest_edit')).map((e) => e.detail)).toEqual([{ playtest: pid, game: 'hellven' }]);
  });

  it('არასწორი შესწორება არ ინახება; უცნობი ან დახურული ტესტი არ სწორდება', async () => {
    const pid = await open();
    for (const [url, focus] of [['http://x.y/z', FOCUS], [URL1, 'მოკლე'], [null, FOCUS], [URL1, null]]) {
      await expect(call(admin, 'edit_playtest', [pid, url, focus, '', null])).rejects.toThrow(/bad playtest/);
    }
    await expect(call(admin, 'edit_playtest', [pid, URL1, FOCUS, '', new Date(Date.now() - 1000).toISOString()])).rejects.toThrow(/bad playtest/);
    await expect(call(admin, 'edit_playtest', ['00000000-0000-4000-8000-000000000000', URL1, FOCUS, '', null])).rejects.toThrow(/not found/);
    await call(admin, 'close_playtest', [pid]);
    await expect(call(admin, 'edit_playtest', [pid, URL1, FOCUS, '', null])).rejects.toThrow(/already closed/);
    expect((await staffTests())[0].build_url).toBe(URL1);
  });

  it('დახურვის შემდეგ ახალი ანგარიში არ მიიღება, ბმული იმალება, გაგზავნილი ანგარიშები რჩება', async () => {
    const pid = await open();
    await report(alice, pid);
    await call(admin, 'close_playtest', [pid]);
    const x = await one(pid, bob);
    expect(x).toMatchObject({ status: 'closed', build_url: null, reports: 1 });
    expect(x.closed_at).not.toBeNull();
    expect(await report(bob, pid)).toBe('closed');
    expect(await report(alice, pid, { liked: 'შევცვალე' })).toBe('closed');
    expect(await staffReports(pid)).toHaveLength(1);
    await expect(call(admin, 'close_playtest', [pid])).rejects.toThrow(/already closed/);
    await expect(call(admin, 'close_playtest', ['00000000-0000-4000-8000-000000000000'])).rejects.toThrow(/not found/);
    expect((await log('playtest_close')).map((e) => e.detail)).toEqual([{ playtest: pid, game: 'hellven' }]);
  });

  it('ვადის გასვლა დახურვას უდრის: ანგარიში არ მიიღება და ბმული იმალება', async () => {
    const pid = await open({ closes: future(1) });
    await t.admin(`update public.playtests set closes_at = now() - interval '1 minute' where id = $1`, [pid]);
    expect(await one(pid, alice)).toMatchObject({ status: 'closed', build_url: null });
    expect(await report(alice, pid)).toBe('closed');
    expect((await staffTests())[0]).toMatchObject({ status: 'closed' });
  });

  it('დახურული ტესტი სიაში 180 დღე ჩანს, მერე ქრება; გუნდის სიაში რჩება', async () => {
    const pid = await open();
    await call(admin, 'close_playtest', [pid]);
    await t.admin(`update public.playtests set closed_at = now() - interval '179 days' where id = $1`, [pid]);
    expect(await list()).toHaveLength(1);
    await t.admin(`update public.playtests set closed_at = now() - interval '181 days' where id = $1`, [pid]);
    expect(await list()).toEqual([]);
    expect(await staffTests()).toHaveLength(1);
  });
});

describe('ანგარიშის გაგზავნა', () => {
  it('წევრი აგზავნის; ტექსტი იჭრება; ჩანს მხოლოდ მას და გუნდს', async () => {
    const pid = await open();
    expect(await report(alice, pid, { device: '  Steam Deck  ', liked: '  ატმოსფერო ', ideas: ' მეტი შენახვის წერტილი ' })).toBe('ok');
    expect(await mine(alice)).toMatchObject([{ playtest_id: pid, game_slug: 'hellven', device: 'Steam Deck', minutes: 40, liked: 'ატმოსფერო', problems: PROBLEMS, ideas: 'მეტი შენახვის წერტილი', status: 'new' }]);
    expect(await mine(bob)).toEqual([]);
    expect(await one(pid, alice)).toMatchObject({ reports: 1, mine: 'new' });
    expect(await one(pid, bob)).toMatchObject({ reports: 1, mine: null });
    expect(await one(pid, null)).toMatchObject({ reports: 1, mine: null });
    expect(await staffReports(pid)).toMatchObject([{ user_id: alice, username: 'alice', device: 'Steam Deck', problems: PROBLEMS, status: 'new' }]);
    expect(await points(alice)).toBe(0); // გაგზავნაზე ქულა არ ირიცხება
    expect(await badges(alice)).toEqual([]);
  });

  it('დრო არასავალდებულოა', async () => {
    const pid = await open();
    expect(await report(alice, pid, { minutes: null })).toBe('ok');
    expect((await mine(alice))[0].minutes).toBeNull();
  });

  it('ცარიელი ან არასწორი ანგარიში არ მიიღება', async () => {
    const pid = await open();
    const bad = [{ device: '' }, { device: 'x' }, { device: null }, { device: 'x'.repeat(81) }, { minutes: 0 }, { minutes: -5 }, { minutes: 6001 },
      { liked: '', problems: '', ideas: '' }, { liked: 'კარგია', problems: 'ბაგი', ideas: '' }, { liked: ' '.repeat(40), problems: '', ideas: '' },
      { liked: 'x'.repeat(1001) }, { problems: 'x'.repeat(2001) }, { ideas: 'x'.repeat(1001) }];
    for (const over of bad) await expect(report(alice, pid, over), JSON.stringify(over).slice(0, 50)).rejects.toThrow(/bad report/);
    expect(await mine(alice)).toEqual([]);
    // 30 სიმბოლო ჯამში საკმარისია, ერთ ველშიც
    expect(await report(alice, pid, { liked: '', problems: 'x'.repeat(30), ideas: '' })).toBe('ok');
    expect(await report(bob, pid, { liked: 'x'.repeat(10), problems: 'y'.repeat(10), ideas: 'z'.repeat(10) })).toBe('ok');
  });

  it('უცნობ ტესტზე პასუხია „unknown“', async () => {
    expect(await report(alice, '00000000-0000-4000-8000-000000000000')).toBe('unknown');
  });

  it('ერთ ტესტზე ერთი ანგარიშია: მეორედ გაგზავნა ასწორებს, სანამ არ შეფასებულა', async () => {
    const pid = await open();
    await report(alice, pid);
    expect(await report(alice, pid, { device: 'Linux', minutes: 90, liked: 'მუსიკა', ideas: 'ტუტორიალი' })).toBe('updated');
    const rows = await mine(alice);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ device: 'Linux', minutes: 90, liked: 'მუსიკა', ideas: 'ტუტორიალი', status: 'new' });
    expect(new Date(rows[0].updated_at) >= new Date(rows[0].created_at)).toBe(true);
    expect((await one(pid)).reports).toBe(1);
    await decide(pid, alice, 'useful');
    expect(await report(alice, pid, { liked: 'გვიან შეცვლა' })).toBe('locked');
    expect((await mine(alice))[0].liked).toBe('მუსიკა');
  });

  it('წევრი აუქმებს საკუთარ შეუფასებელ ანგარიშს; შეფასებულს და სხვისას ვერა', async () => {
    const pid = await open();
    await report(alice, pid);
    await report(bob, pid);
    expect(await call(carol, 'withdraw_report', [pid])).toBe(false);
    expect(await call(alice, 'withdraw_report', [pid])).toBe(true);
    expect(await mine(alice)).toEqual([]);
    expect((await one(pid)).reports).toBe(1);
    await decide(pid, bob, 'rejected');
    expect(await call(bob, 'withdraw_report', [pid])).toBe(false);
    expect(await mine(bob)).toHaveLength(1);
  });

  it('გუნდის წევრსაც შეუძლია ტესტირება, მაგრამ საკუთარ ანგარიშს ვერ აფასებს', async () => {
    const pid = await open();
    expect(await report(mod, pid)).toBe('ok');
    await expect(decide(pid, mod, 'useful', mod)).rejects.toThrow(/not yourself/);
    await decide(pid, mod, 'useful', admin);
    expect(await points(mod)).toBe(15);
  });

  it('ტექსტი ინახება ისე, როგორც დაიწერა (HTML არ სრულდება ბაზაში)', async () => {
    const pid = await open();
    const xss = '<img src=x onerror="alert(1)"> ეს არის საკმარისად გრძელი ტექსტი';
    await report(alice, pid, { problems: xss });
    expect((await staffReports(pid))[0].problems).toBe(xss);
  });
});

describe('შეფასება და ქულები', () => {
  it('სასარგებლო ანგარიში: +15 ქულა, ბეჯი „ტესტერი“, ჩანაწერი ჟურნალში', async () => {
    const pid = await open();
    await report(alice, pid);
    await decide(pid, alice, 'useful');
    expect(await points(alice)).toBe(15);
    expect(await badges(alice)).toEqual(['tester']);
    expect(await one(pid, alice)).toMatchObject({ mine: 'useful' });
    expect((await mine(alice))[0].status).toBe('useful');
    expect(await log('report_useful')).toEqual([{ action: 'report_useful', actor_id: mod, target_user: alice, detail: { playtest: pid, game: 'hellven' } }]);
    const row = (await t.admin('select decided_by, decided_at from public.playtest_reports where user_id = $1', [alice])).rows[0];
    expect(row.decided_by).toBe(mod);
    expect(row.decided_at).not.toBeNull();
  });

  it('უარყოფილი ანგარიში ქულას და ბეჯს არ იძლევა', async () => {
    const pid = await open();
    await report(alice, pid);
    await decide(pid, alice, 'rejected');
    expect(await points(alice)).toBe(0);
    expect(await badges(alice)).toEqual([]);
    expect(await one(pid, alice)).toMatchObject({ mine: 'rejected' });
    expect((await log('report_reject')).map((e) => e.detail)).toEqual([{ playtest: pid, game: 'hellven' }]);
  });

  it('გადაწყვეტილება იცვლება: ქულა მიჰყვება, ორჯერ არ ირიცხება', async () => {
    const pid = await open();
    await report(alice, pid);
    await decide(pid, alice, 'useful');
    await decide(pid, alice, 'useful');
    expect(await points(alice)).toBe(15);
    await decide(pid, alice, 'rejected', admin);
    expect(await points(alice)).toBe(0);
    await decide(pid, alice, 'useful');
    expect(await points(alice)).toBe(15);
    expect(await badges(alice)).toEqual(['tester']);
  });

  it('არასწორი გადაწყვეტილება და უცნობი ანგარიში', async () => {
    const pid = await open();
    await report(alice, pid);
    const rid = await reportId(pid, alice);
    for (const v of ['new', 'approved', '', null]) await expect(call(mod, 'decide_report', [rid, v]), String(v)).rejects.toThrow(/bad decision/);
    await expect(call(mod, 'decide_report', ['00000000-0000-4000-8000-000000000000', 'useful'])).rejects.toThrow(/not found/);
    expect((await mine(alice))[0].status).toBe('new');
  });

  it('დახურული ტესტის ანგარიშიც ფასდება', async () => {
    const pid = await open();
    await report(alice, pid);
    await call(admin, 'close_playtest', [pid]);
    await decide(pid, alice, 'useful');
    expect(await points(alice)).toBe(15);
  });

  it('რამდენიმე ტესტი: ქულა ჯამდება, ბეჯი ერთია', async () => {
    const a = await open();
    const b = await open({ game: 'sunrise' });
    await report(alice, a);
    await report(alice, b);
    await decide(a, alice, 'useful');
    await decide(b, alice, 'useful');
    expect(await points(alice)).toBe(30);
    expect(await badges(alice)).toEqual(['tester']);
  });

  it('ლიდერბორდში ითვლება: ყველა დროის და ამ თვის (შეფასების თარიღით)', async () => {
    const pid = await open();
    await report(alice, pid);
    await report(bob, pid);
    await decide(pid, alice, 'useful');
    await decide(pid, bob, 'useful');
    await t.admin(`update public.playtest_reports set decided_at = now() - interval '70 days' where user_id = $1`, [bob]);
    const board = async (period) => (await t.as(null, 'select username, points from public.leaderboard($1)', [period])).rows;
    expect(await board('all')).toEqual([{ username: 'alice', points: 15 }, { username: 'bob', points: 15 }]);
    expect(await board('month')).toEqual([{ username: 'alice', points: 15 }]);
  });

  it('მოწვეული წევრი სასარგებლო ანგარიშით ჩართულად ითვლება: მომწვევი +10-ს იღებს', async () => {
    const code = (await t.as(alice, 'select code from public.my_invites()')).rows[0].code;
    const dave = await t.signUp();
    expect(await call(dave, 'accept_invite', [code])).toBe('ok');
    const pid = await open();
    await report(dave, pid);
    expect(await points(alice)).toBe(0);
    await decide(pid, dave, 'useful');
    expect(await points(alice)).toBe(10);
    expect((await t.as(alice, 'select invited, active, points from public.my_invites()')).rows[0]).toEqual({ invited: 1, active: 1, points: 10 });
  });

  it('გუნდის სია: რაოდენობები მდგომარეობის მიხედვით და ბმული', async () => {
    const pid = await open();
    await open({ game: 'sunrise' });
    for (const u of [alice, bob, carol]) await report(u, pid);
    await decide(pid, alice, 'useful');
    await decide(pid, bob, 'rejected');
    const row = (await staffTests()).find((x) => x.id === pid);
    expect(row).toMatchObject({ game_slug: 'hellven', build_url: URL1, status: 'open', fresh: 1, useful: 1, rejected: 1 });
    expect((await staffTests()).find((x) => x.game_slug === 'sunrise')).toMatchObject({ fresh: 0, useful: 0, rejected: 0 });
    expect((await staffReports(pid)).map((r) => [r.username, r.status])).toEqual([['carol', 'new'], ['alice', 'useful'], ['bob', 'rejected']]);
  });
});

describe('ანგარიშის წაშლა', () => {
  it('წევრის ანგარიშის (account) წაშლისას მისი ტესტის ანგარიშებიც იშლება; ტესტი რჩება', async () => {
    const pid = await open();
    await report(alice, pid);
    await report(bob, pid);
    await t.admin('delete from auth.users where id = $1', [alice]);
    expect((await one(pid)).reports).toBe(1);
    expect((await staffReports(pid)).map((r) => r.username)).toEqual(['bob']);
  });

  it('ტესტის გამხსნელი ადმინის წაშლისას ტესტი და ანგარიშები რჩება', async () => {
    const pid = await open();
    await report(alice, pid);
    await t.admin('delete from auth.users where id = $1', [admin]);
    expect(await one(pid, alice)).toMatchObject({ status: 'open', reports: 1 });
  });
});
