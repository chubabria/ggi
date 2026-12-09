// დეველოპერის კაბინეტის წესები ბაზაში: ვინ ითხოვს სტუდიას, ვინ ამტკიცებს, რას მართავს დეველოპერი და რას ვერა.
import { describe, it, expect, beforeEach } from 'vitest';
import { createDb } from './helpers.js';

let t, dev, other, member, mod, admin, admin2;
const call = async (user, fn, params = []) => (await t.as(user, `select public.${fn}(${params.map((_, i) => `$${i + 1}`).join(', ')}) as r`, params)).rows[0].r;
const rows = async (user, fn, params = []) => (await t.as(user, `select * from public.${fn}(${params.map((_, i) => `$${i + 1}`).join(', ')})`, params)).rows;
const log = async (action) => (await t.admin('select action, actor_id, target_user, detail from public.mod_log where action = $1 order by id', [action])).rows;
const claimId = async (user, studio) => (await t.admin(`select id from public.studio_claims where user_id = $1 and studio_slug = $2 order by created_at desc limit 1`, [user, studio])).rows[0]?.id;

const NOTE = 'სტუდიის დამფუძნებელი ვარ; მოგწერთ სტუდიის ოფიციალური მეილიდან.';
const CATALOG = { hellven: 'anti-gaming', sunrise: 'anti-gaming', 'drift-king': 'abelix', letters: 'abelix', solo: 'solo-dev' };
const URL1 = 'https://studio.itch.io/hellven-playtest';
const FOCUS = 'შეამოწმე პირველი სამი დონე: მართვა და სირთულე.';
const PROBLEMS = 'მეორე დონეზე პერსონაჟი კედელში იჭედება, თუ ხტუნვისას მარცხნივ მიდიხარ.';

const sync = (map = CATALOG, by = admin) => call(by, 'sync_catalog', [JSON.stringify(map)]);
const claim = (user, studio = 'anti-gaming', note = NOTE) => call(user, 'claim_studio', [studio, note]);
const decide = async (user, studio, verdict, reason = '', by = admin) => call(by, 'decide_studio_claim', [await claimId(user, studio), verdict, reason]);
const approve = async (user, studio = 'anti-gaming') => { await claim(user, studio); await decide(user, studio, 'approved'); };
const open = (by, game = 'hellven', over = {}) => {
  const p = { url: URL1, focus: FOCUS, platforms: 'Windows', closes: null, ...over };
  return call(by, 'open_playtest', [game, p.url, p.focus, p.platforms, p.closes]);
};
const report = (user, pid, problems = PROBLEMS) => call(user, 'submit_report', [pid, 'Windows 11', 40, 'ატმოსფერო', problems, '']);

beforeEach(async () => {
  t = await createDb();
  [dev, other, member, mod, admin, admin2] = await Promise.all([t.signUp(), t.signUp(), t.signUp(), t.signUp(), t.signUp(), t.signUp()]);
  for (const [id, name] of [[dev, 'dev_one'], [other, 'dev_two'], [member, 'member'], [mod, 'mod_one'], [admin, 'admin_one'], [admin2, 'admin_two']]) await t.admin('update public.profiles set username = $2 where id = $1', [id, name]);
  await t.admin(`update public.profiles set role = 'moderator' where id = $1`, [mod]);
  await t.admin(`update public.profiles set role = 'admin' where id = any($1)`, [[admin, admin2]]);
  await sync();
});

describe('უფლებები', () => {
  it('ცხრილებს პირდაპირ ვერავინ კითხულობს და ვერ წერს, გუნდიც კი', async () => {
    await claim(dev);
    for (const who of [null, dev, member, mod, admin]) {
      for (const table of ['studio_claims', 'catalog_games']) await expect(t.as(who, `select * from public.${table}`), table).rejects.toThrow(/permission denied/);
      await expect(t.as(who, `update public.studio_claims set status = 'approved'`)).rejects.toThrow(/permission denied/);
      await expect(t.as(who, `insert into public.studio_claims (user_id, studio_slug, note, status) values ($1, 'abelix', $2, 'approved')`, [dev, NOTE])).rejects.toThrow(/permission denied/);
      await expect(t.as(who, `insert into public.catalog_games (game_slug, studio_slug) values ('x', 'anti-gaming')`)).rejects.toThrow(/permission denied/);
      await expect(t.as(who, 'delete from public.catalog_games')).rejects.toThrow(/permission denied/);
    }
  });

  it('სტუმარი ვერაფერს იძახებს', async () => {
    await claim(dev);
    const cid = await claimId(dev, 'anti-gaming');
    for (const [fn, params] of [['claim_studio', ['abelix', NOTE]], ['withdraw_studio_claim', [cid]], ['decide_studio_claim', [cid, 'approved', '']], ['sync_catalog', [JSON.stringify(CATALOG)]]]) {
      await expect(call(null, fn, params), fn).rejects.toThrow(/permission denied/);
    }
    for (const [fn, params] of [['my_studios', []], ['staff_studio_claims', []], ['dev_playtests', []], ['dev_reports', [cid]]]) await expect(rows(null, fn, params), fn).rejects.toThrow(/permission denied/);
    await expect(t.as(null, `select public.owns_game('hellven')`)).rejects.toThrow(/permission denied/);
  });

  it('owns_game პირდაპირ არც წევრს ეძახება: მხოლოდ სხვა ფუნქციების შიგნით მუშაობს', async () => {
    await approve(dev);
    await expect(t.as(dev, `select public.owns_game('hellven')`)).rejects.toThrow(/permission denied/);
  });
});

describe('კატალოგის სია', () => {
  it('შემოაქვს მხოლოდ ადმინს; ითვლის ცვლილებებს და ჟურნალში წერს მხოლოდ მაშინ, როცა რამე შეიცვალა', async () => {
    for (const who of [member, mod, dev]) await expect(sync(CATALOG, who)).rejects.toThrow(/forbidden/);
    expect(await log('catalog_sync')).toHaveLength(1); // beforeEach-ის პირველი შევსება
    expect((await log('catalog_sync'))[0].detail).toEqual({ changed: 5, games: 5 });
    expect(await sync()).toBe(0);
    expect(await log('catalog_sync')).toHaveLength(1);
    // ერთი თამაში სხვა სტუდიაზე გადავიდა, ერთი ამოვარდა, ერთი დაემატა.
    const next = { ...CATALOG, sunrise: 'abelix', fresh: 'solo-dev' };
    delete next.letters;
    expect(await sync(next)).toBe(3);
    const got = (await t.admin('select game_slug, studio_slug from public.catalog_games order by game_slug')).rows;
    expect(Object.fromEntries(got.map((r) => [r.game_slug, r.studio_slug]))).toEqual(next);
    expect(await log('catalog_sync')).toHaveLength(2);
  });

  it('ცარიელ ან გაფუჭებულ სიას არ იღებს და არსებულს ხელს არ ახლებს', async () => {
    for (const bad of ['{}', '[]', '"x"', 'null', '{"Bad Slug":"a"}', '{"ok":"Bad Slug"}', '{"ok":5}', '{"ok":null}', '{"ok":{"a":1}}', `{"${'a'.repeat(81)}":"x"}`]) {
      await expect(call(admin, 'sync_catalog', [bad]), bad).rejects.toThrow(/bad catalog/);
    }
    await expect(t.as(admin, 'select public.sync_catalog(null)')).rejects.toThrow(/bad catalog/);
    expect((await t.admin('select count(*)::int as n from public.catalog_games')).rows[0].n).toBe(5);
  });
});

describe('სტუდიის მოთხოვნა', () => {
  it('წევრი აგზავნის; იმავე სტუდიაზე მეორედ ვერა; ხედავს მხოლოდ თავისას და თამაშებს მხოლოდ დამტკიცების შემდეგ', async () => {
    expect(await claim(dev)).toBe('ok');
    expect(await claim(dev)).toBe('exists');
    expect(await claim(other, 'abelix')).toBe('ok');
    const mine = await rows(dev, 'my_studios');
    expect(mine).toHaveLength(1);
    expect(mine[0]).toMatchObject({ studio_slug: 'anti-gaming', status: 'pending', reason: '', games: [] });
    expect(Object.keys(mine[0])).not.toContain('note');
    expect(await rows(member, 'my_studios')).toEqual([]);
    await decide(dev, 'anti-gaming', 'approved');
    expect((await rows(dev, 'my_studios'))[0]).toMatchObject({ status: 'approved', games: ['hellven', 'sunrise'] });
    expect(await claim(dev)).toBe('exists'); // დამტკიცებულზეც
  });

  it('არასწორი მონაცემი', async () => {
    for (const [studio, note] of [['Bad Slug', NOTE], ['', NOTE], [null, NOTE], ['anti-gaming', 'მოკლე'], ['anti-gaming', null], ['anti-gaming', ' '.repeat(40)], ['anti-gaming', 'ა'.repeat(601)], ['a'.repeat(81), NOTE]]) {
      await expect(claim(dev, studio, note), `${studio} / ${String(note).slice(0, 10)}`).rejects.toThrow(/bad claim/);
    }
    expect(await rows(dev, 'my_studios')).toEqual([]);
  });

  it('ზღვარი: ერთდროულად 3 განსახილველი და 30 დღეში 6', async () => {
    for (const s of ['s-one', 's-two', 's-three']) expect(await claim(dev, s)).toBe('ok');
    await expect(claim(dev, 's-four')).rejects.toThrow(/too many claims/);
    for (const s of ['s-one', 's-two', 's-three']) await decide(dev, s, 'rejected', 'ვერ დადასტურდა');
    for (const s of ['s-four', 's-five', 's-six']) expect(await claim(dev, s)).toBe('ok');
    for (const s of ['s-four', 's-five', 's-six']) await decide(dev, s, 'rejected', 'ვერ დადასტურდა');
    await expect(claim(dev, 's-seven')).rejects.toThrow(/too many claims/);
    // ერთი თვის შემდეგ ისევ შეუძლია.
    await t.admin(`update public.studio_claims set created_at = now() - interval '31 days' where user_id = $1`, [dev]);
    expect(await claim(dev, 's-seven')).toBe('ok');
    expect(await claim(other, 's-one')).toBe('ok'); // სხვის ზღვარი სხვას არ ეხება
  });

  it('აუქმებს მხოლოდ თავის განსახილველს; უარის შემდეგ თავიდან შეუძლია გაგზავნა', async () => {
    await claim(dev);
    const cid = await claimId(dev, 'anti-gaming');
    expect(await call(other, 'withdraw_studio_claim', [cid])).toBe(false);
    expect(await call(dev, 'withdraw_studio_claim', [cid])).toBe(true);
    expect(await rows(dev, 'my_studios')).toEqual([]);
    await claim(dev);
    await decide(dev, 'anti-gaming', 'rejected', 'მეილი სტუდიის არ არის');
    expect(await call(dev, 'withdraw_studio_claim', [await claimId(dev, 'anti-gaming')])).toBe(false);
    expect((await rows(dev, 'my_studios'))[0]).toMatchObject({ status: 'rejected', reason: 'მეილი სტუდიის არ არის' });
    expect(await claim(dev)).toBe('ok');
    expect((await rows(dev, 'my_studios')).map((r) => r.status).sort()).toEqual(['pending', 'rejected']);
    await approve(other);
    expect(await call(other, 'withdraw_studio_claim', [await claimId(other, 'anti-gaming')])).toBe(false); // დამტკიცებულს წევრი ვერ შლის
  });
});

describe('ადმინის გადაწყვეტილება', () => {
  it('სიას და ახსნას ხედავს მხოლოდ ადმინი', async () => {
    await claim(dev);
    for (const who of [member, dev, mod]) await expect(rows(who, 'staff_studio_claims')).rejects.toThrow(/forbidden/);
    const list = await rows(admin, 'staff_studio_claims');
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({ user_id: dev, username: 'dev_one', studio_slug: 'anti-gaming', note: NOTE, status: 'pending' });
  });

  it('ამტკიცებს და უარყოფს მხოლოდ ადმინი; საკუთარს ვერა; უარს მიზეზი სჭირდება; ჟურნალში იწერება', async () => {
    await claim(dev);
    await claim(other, 'abelix');
    await claim(admin, 'solo-dev');
    const cid = await claimId(dev, 'anti-gaming');
    for (const who of [member, dev, mod]) await expect(call(who, 'decide_studio_claim', [cid, 'approved', ''])).rejects.toThrow(/forbidden/);
    await expect(call(admin, 'decide_studio_claim', [await claimId(admin, 'solo-dev'), 'approved', ''])).rejects.toThrow(/not yourself/);
    for (const verdict of ['pending', 'yes', null, '']) await expect(call(admin, 'decide_studio_claim', [cid, verdict, ''])).rejects.toThrow(/bad decision/);
    await expect(call(admin, 'decide_studio_claim', [cid, 'rejected', ' '])).rejects.toThrow(/reason required/);
    await expect(call(admin, 'decide_studio_claim', [cid, 'rejected', 'ა'.repeat(301)])).rejects.toThrow(/bad decision/);
    await expect(call(admin, 'decide_studio_claim', [cid, 'revoked', 'ჯერ დამტკიცებული არ არის'])).rejects.toThrow(/already decided/);
    await expect(call(admin, 'decide_studio_claim', ['00000000-0000-4000-8000-000000000000', 'approved', ''])).rejects.toThrow(/not found/);

    await decide(dev, 'anti-gaming', 'approved');
    await expect(call(admin, 'decide_studio_claim', [cid, 'approved', ''])).rejects.toThrow(/already decided/);
    await expect(call(admin, 'decide_studio_claim', [cid, 'rejected', 'გვიან'])).rejects.toThrow(/already decided/);
    await decide(other, 'abelix', 'rejected', 'ვერ დადასტურდა');
    await decide(admin, 'solo-dev', 'approved', '', admin2); // ადმინის მოთხოვნას სხვა ადმინი წყვეტს

    expect(await log('studio_approve')).toEqual([
      { action: 'studio_approve', actor_id: admin, target_user: dev, detail: { studio: 'anti-gaming' } },
      { action: 'studio_approve', actor_id: admin2, target_user: admin, detail: { studio: 'solo-dev' } },
    ]);
    expect(await log('studio_reject')).toEqual([{ action: 'studio_reject', actor_id: admin, target_user: other, detail: { studio: 'abelix', reason: 'ვერ დადასტურდა' } }]);
    const list = await rows(admin, 'staff_studio_claims');
    expect(list.map((r) => `${r.username}:${r.status}`)).toEqual(['dev_one:approved', 'admin_one:approved', 'dev_two:rejected']);
    // ძველი უარი სიიდან ქრება, დამტკიცებული რჩება.
    await t.admin(`update public.studio_claims set decided_at = now() - interval '40 days'`);
    expect((await rows(admin, 'staff_studio_claims')).map((r) => r.status)).toEqual(['approved', 'approved']);
  });

  it('გაუქმება: უფლება მაშინვე ქრება, ღია ტესტი რჩება და მას ადმინი ხურავს', async () => {
    await approve(dev);
    const pid = await open(dev);
    await expect(decide(dev, 'anti-gaming', 'revoked', '')).rejects.toThrow(/reason required/);
    await decide(dev, 'anti-gaming', 'revoked', 'სტუდიიდან წავიდა');
    expect((await log('studio_revoke'))[0]).toMatchObject({ target_user: dev, detail: { studio: 'anti-gaming', reason: 'სტუდიიდან წავიდა' } });
    expect((await rows(dev, 'my_studios'))[0]).toMatchObject({ status: 'revoked', reason: 'სტუდიიდან წავიდა', games: [] });
    await expect(call(dev, 'close_playtest', [pid])).rejects.toThrow(/forbidden/);
    await expect(open(dev, 'sunrise')).rejects.toThrow(/forbidden/);
    expect(await rows(dev, 'dev_playtests')).toEqual([]);
    await expect(rows(dev, 'dev_reports', [pid])).rejects.toThrow(/forbidden/);
    await call(admin, 'close_playtest', [pid]);
    expect(await claim(dev)).toBe('ok'); // თავიდან მოთხოვნა შეუძლია
  });
});

describe('დეველოპერი მართავს ტესტებს', () => {
  it('ხსნის მხოლოდ თავისი სტუდიის თამაშზე; განსახილველი ან უარყოფილი მოთხოვნა უფლებას არ იძლევა', async () => {
    await claim(dev);
    await expect(open(dev)).rejects.toThrow(/forbidden/);
    await decide(dev, 'anti-gaming', 'rejected', 'ვერ დადასტურდა');
    await expect(open(dev)).rejects.toThrow(/forbidden/);
    await approve(dev);
    const pid = await open(dev);
    expect(pid).toMatch(/^[0-9a-f-]{36}$/);
    await expect(open(dev, 'drift-king')).rejects.toThrow(/forbidden/); // სხვა სტუდიის თამაში
    await expect(open(dev, 'not-in-catalog')).rejects.toThrow(/forbidden/);
    await expect(open(dev, null)).rejects.toThrow(/forbidden/);
    await expect(open(member)).rejects.toThrow(/forbidden/);
    await expect(open(mod, 'sunrise')).rejects.toThrow(/forbidden/); // მოდერატორი ისევ ვერ ხსნის
    await expect(open(dev)).rejects.toThrow(/already open/);
    await expect(open(dev, 'sunrise', { url: 'http://insecure.example/x' })).rejects.toThrow(/bad playtest/);
    expect(await log('playtest_open')).toEqual([{ action: 'playtest_open', actor_id: dev, target_user: null, detail: { playtest: pid, game: 'hellven', by: 'dev' } }]);
    const pub = (await rows(member, 'playtest_list')).find((r) => r.id === pid);
    expect(pub).toMatchObject({ game_slug: 'hellven', status: 'open', build_url: URL1 });
  });

  it('ასწორებს და ხურავს თავისას, ადმინის გახსნილსაც; სხვისას ვერა და ვერც იგებს, არსებობს თუ არა', async () => {
    await approve(dev);
    await approve(other, 'abelix');
    const mine = await open(dev);
    const byAdmin = await open(admin, 'sunrise');
    const theirs = await open(other, 'drift-king');
    await call(dev, 'edit_playtest', [mine, 'https://studio.itch.io/v2', 'ახალი აღწერა: შეამოწმე მეორე დონე.', 'Windows, Linux', null]);
    await call(dev, 'edit_playtest', [byAdmin, 'https://studio.itch.io/sunrise', FOCUS, '', null]);
    await expect(call(dev, 'edit_playtest', [mine, 'ftp://x', FOCUS, '', null])).rejects.toThrow(/bad playtest/);
    for (const pid of [theirs, '00000000-0000-4000-8000-000000000000']) {
      await expect(call(dev, 'edit_playtest', [pid, URL1, FOCUS, '', null])).rejects.toThrow(/forbidden/);
      await expect(call(dev, 'close_playtest', [pid])).rejects.toThrow(/forbidden/);
      await expect(rows(dev, 'dev_reports', [pid])).rejects.toThrow(/forbidden/);
    }
    for (const pid of [mine, byAdmin]) {
      await expect(call(member, 'edit_playtest', [pid, URL1, FOCUS, '', null])).rejects.toThrow(/forbidden/);
      await expect(call(member, 'close_playtest', [pid])).rejects.toThrow(/forbidden/);
    }
    await call(dev, 'close_playtest', [mine]);
    await expect(call(dev, 'close_playtest', [mine])).rejects.toThrow(/already closed/);
    await expect(call(dev, 'edit_playtest', [mine, URL1, FOCUS, '', null])).rejects.toThrow(/already closed/);
    expect((await log('playtest_edit')).map((l) => l.detail.by)).toEqual(['dev', 'dev']);
    expect((await log('playtest_close'))[0].detail).toEqual({ playtest: mine, game: 'hellven', by: 'dev' });
    // ადმინის მოქმედებას ნიშანი არ აწერია; არარსებულ ტესტზე ადმინი ისევ „ვერ მოიძებნა“-ს იღებს.
    await call(admin, 'close_playtest', [theirs]);
    expect((await log('playtest_close'))[1].detail).toEqual({ playtest: theirs, game: 'drift-king' });
    await expect(call(admin, 'close_playtest', ['00000000-0000-4000-8000-000000000000'])).rejects.toThrow(/not found/);
    expect((await log('playtest_open')).map((l) => l.detail.by ?? 'staff')).toEqual(['dev', 'staff', 'dev']);
  });

  it('თამაში სხვა სტუდიაზე გადავიდა ან კატალოგიდან ამოვარდა: უფლებაც მიჰყვება', async () => {
    await approve(dev);
    const pid = await open(dev);
    await sync({ ...CATALOG, hellven: 'abelix' });
    await expect(call(dev, 'close_playtest', [pid])).rejects.toThrow(/forbidden/);
    expect((await rows(dev, 'my_studios'))[0].games).toEqual(['sunrise']);
    expect(await rows(dev, 'dev_playtests')).toEqual([]);
    await approve(other, 'abelix');
    expect((await rows(other, 'dev_playtests')).map((r) => r.id)).toEqual([pid]); // ახალი მფლობელი ხედავს
    const less = { ...CATALOG };
    delete less.sunrise;
    await sync(less);
    await expect(open(dev, 'sunrise')).rejects.toThrow(/forbidden/);
  });

  it('ორ დეველოპერს ერთ სტუდიაზე ერთნაირი უფლება აქვს', async () => {
    await approve(dev);
    await approve(other);
    const pid = await open(dev);
    await call(other, 'close_playtest', [pid]);
    expect((await rows(other, 'dev_playtests'))[0]).toMatchObject({ id: pid, status: 'closed' });
  });
});

describe('დეველოპერი კითხულობს ანგარიშებს', () => {
  it('ხედავს თავისი თამაშების ყველა ტესტს ბმულით; ანგარიშებში უარყოფილი არ არის და ავტორის იდენტიფიკატორი არ ჩანს', async () => {
    await approve(dev);
    await approve(other, 'abelix');
    const pid = await open(dev);
    const old = await open(admin, 'sunrise');
    await open(other, 'drift-king');
    await report(member, pid);
    await report(mod, pid, 'მენიუში ღილაკი არ მუშაობს, თუ თამაში ფანჯრის რეჟიმშია გახსნილი.');
    await report(other, pid, 'სპამი სპამი სპამი სპამი სპამი სპამი სპამი სპამი სპამი');
    await call(mod, 'decide_report', [(await t.admin('select id from public.playtest_reports where user_id = $1', [member])).rows[0].id, 'useful']);
    await call(mod, 'decide_report', [(await t.admin('select id from public.playtest_reports where user_id = $1', [other])).rows[0].id, 'rejected']);
    await call(admin, 'close_playtest', [old]);

    const tests = await rows(dev, 'dev_playtests');
    expect(tests.map((r) => `${r.game_slug}:${r.status}:${r.reports}`)).toEqual(['hellven:open:2', 'sunrise:closed:0']);
    expect(tests[0].build_url).toBe(URL1);
    const reports = await rows(dev, 'dev_reports', [pid]);
    expect(reports.map((r) => `${r.username}:${r.status}`)).toEqual(['member:useful', 'mod_one:new']);
    expect(reports[0]).toMatchObject({ device: 'Windows 11', minutes: 40, liked: 'ატმოსფერო', problems: PROBLEMS });
    expect(Object.keys(reports[0]).sort()).toEqual(['created_at', 'device', 'display_name', 'ideas', 'liked', 'minutes', 'problems', 'status', 'username']);
    // დახურული ტესტის ანგარიშებიც იკითხება; სხვა წევრი და სხვა დეველოპერი ვერ ხედავს.
    expect(await rows(dev, 'dev_reports', [old])).toEqual([]);
    for (const who of [member, other]) await expect(rows(who, 'dev_reports', [pid])).rejects.toThrow(/forbidden/);
    expect(await rows(member, 'dev_playtests')).toEqual([]);
  });

  it('ქულას ვერ არიცხავს და გუნდის სიებს ვერ ხედავს', async () => {
    await approve(dev);
    const pid = await open(dev);
    await report(member, pid);
    const rid = (await t.admin('select id from public.playtest_reports where user_id = $1', [member])).rows[0].id;
    await expect(call(dev, 'decide_report', [rid, 'useful'])).rejects.toThrow(/forbidden/);
    await expect(rows(dev, 'staff_playtests')).rejects.toThrow(/forbidden/);
    await expect(rows(dev, 'staff_reports', [pid])).rejects.toThrow(/forbidden/);
    await expect(rows(dev, 'staff_studio_claims')).rejects.toThrow(/forbidden/);
    await expect(sync(CATALOG, dev)).rejects.toThrow(/forbidden/);
    expect((await t.as(dev, 'select * from public.mod_log')).rows).toEqual([]); // ჟურნალი მხოლოდ გუნდისაა
  });
});

describe('ანგარიშის წაშლა', () => {
  it('მოთხოვნებიც იშლება და უფლებაც ქრება; ტესტი და ჟურნალი რჩება', async () => {
    await approve(dev);
    const pid = await open(dev);
    await t.as(dev, 'select public.delete_my_account()');
    expect((await t.admin('select count(*)::int as n from public.studio_claims')).rows[0].n).toBe(0);
    expect((await rows(admin, 'staff_playtests')).map((r) => r.id)).toEqual([pid]);
    expect((await log('studio_approve'))[0]).toMatchObject({ target_user: null, detail: { studio: 'anti-gaming' } });
  });
});
