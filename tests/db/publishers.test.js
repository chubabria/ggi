// გამომცემლები ბაზაში: განაცხადი, გუნდის გადაწყვეტილება, pitch, დამთხვევა, მიწოდება, მეილის ბმულები, საკონტაქტოს
// გახსნა, pitch deck-ის წესები, დემო, პაუზა და შეტყობინებები. წესები: supabase/migrations/018_publishers.sql.
import { describe, it, expect, beforeEach } from 'vitest';
import { randomUUID } from 'node:crypto';
import { createDb, SERVICE } from './helpers.js';
import { gameCodes, matchPublishers, catalogSyncMap, DECK_BUCKET } from '../../src/lib/publishers.js';

let t, dev, mate, member, owner, owner2, mod, admin, admin2;
const call = async (user, fn, params = []) => (await t.as(user, `select public.${fn}(${params.map((_, i) => `$${i + 1}`).join(', ')}) as r`, params)).rows[0].r;
const rows = async (user, fn, params = []) => (await t.as(user, `select * from public.${fn}(${params.map((_, i) => `$${i + 1}`).join(', ')})`, params)).rows;
const log = async (action) => (await t.admin('select action, actor_id, target_user, detail from public.mod_log where action = $1 order by id', [action])).rows;
const one = async (sql, params = []) => (await t.admin(sql, params)).rows[0];

const GAMES = [
  { slug: 'hellven', studio: 'anti-gaming', genre: 'Puzzle', platforms: ['Windows', 'Android'] },
  { slug: 'sunrise', studio: 'anti-gaming', genre: 'RPG', platforms: ['iOS'] },
  { slug: 'drift-king', studio: 'abelix', genre: 'Racing', platforms: ['Windows'] },
  { slug: 'quiet-tale', studio: 'anti-gaming', genre: 'Visual Novel', platforms: ['Web'] },
];
const CATALOG = catalogSyncMap(GAMES);
const TRAILER = 'https://youtu.be/hellven-trailer';
const BUILD = 'https://studio.itch.io/hellven-demo';
const NOTE = 'მოკლე თავსატეხი მშვიდი რიტმით. დემო უკვე Steam-ზეა.';

const APP = (over = {}) => ({
  name: 'Realfox Publishing', country: 'PL', city: 'Warsaw', site: 'https://realfox.example', contact_email: 'pitch@realfox.example',
  contact_phone: '+48 600 100 200', about: 'ვეძებთ თავსატეხებს.', genres: ['Puzzle', 'Strategy'], platforms: ['pc'],
  stages: ['demo', 'vertical_slice'], offers: ['funding', 'marketing'], budget: '$10k', pitch_wants: 'ტრეილერი.',
  response_days: 7, games_published: 5, consent: true, ...over,
});
const apply = (user, over = {}) => call(user, 'apply_publisher', [JSON.stringify(APP(over))]);
const pubId = async (email) => (await one('select id from public.publishers where lower(contact_email) = $1 order by created_at desc limit 1', [email]))?.id;
const decide = (id, verdict, reason = '', by = admin) => call(by, 'decide_publisher', [id, verdict, reason]);
// სტუმრის მეილით გამომცემელი, დამტკიცებული.
async function emailPublisher(over = {}) {
  expect(await apply(null, over)).toBe('ok');
  const id = await pubId((over.contact_email || APP().contact_email).toLowerCase());
  await decide(id, 'approved');
  return id;
}
// ანგარიშით გამომცემელი (მფლობელი = user), დამტკიცებული.
async function accountPublisher(user, over = {}) {
  expect(await apply(user, { delivery: 'account', ...over })).toBe('ok');
  const id = await pubId((over.contact_email || APP().contact_email).toLowerCase());
  await decide(id, 'approved');
  return id;
}
const pitch = (by = dev, over = {}) => {
  const p = { game: 'hellven', stage: 'demo', needs: ['marketing'], deck: null, trailer: TRAILER, build: BUILD, note: NOTE, ...over };
  return call(by, 'submit_pitch', [p.game, p.stage, p.needs, p.deck, p.trailer, p.build, p.note]);
};
const decidePitch = (id, verdict = 'approved', note = '', exclude = [], by = admin) => call(by, 'decide_pitch', [id, verdict, note, exclude]);
const deliveries = async (pid) => (await t.admin('select d.*, p.name, p.is_demo from public.pitch_deliveries d join public.publishers p on p.id = d.publisher_id where d.pitch_id = $1 order by p.name', [pid])).rows;
const digest = async (issue = true) => rows(SERVICE, 'digest_due', [issue]);
const put = (user, path) => t.as(user, 'insert into storage.objects (bucket_id, name) values ($1, $2)', [DECK_BUCKET, path]);
const visible = async (user, path) => (await t.as(user, 'select name from storage.objects where bucket_id = $1 and name = $2', [DECK_BUCKET, path])).rows.length > 0;

beforeEach(async () => {
  t = await createDb();
  // საჯარო განაცხადი 029-დან დახურულია; აქ მისი წესები და დამტკიცების გზა მოწმდება, ამიტომ ტესტი მას ხსნის.
  await t.admin('grant execute on function public.apply_publisher(jsonb) to anon, authenticated');
  [dev, mate, member, owner, owner2, mod, admin, admin2] = await Promise.all(Array.from({ length: 8 }, (_, i) => t.signUp({}, `u${i}@mail.example`)));
  for (const [id, name] of [[dev, 'dev_one'], [mate, 'dev_mate'], [member, 'member'], [owner, 'pub_owner'], [owner2, 'pub_owner2'], [mod, 'mod_one'], [admin, 'admin_one'], [admin2, 'admin_two']]) {
    await t.admin('update public.profiles set username = $2 where id = $1', [id, name]);
  }
  await t.admin(`update public.profiles set role = 'moderator' where id = $1`, [mod]);
  await t.admin(`update public.profiles set role = 'admin' where id = any($1)`, [[admin, admin2]]);
  expect(await call(admin, 'sync_catalog', [JSON.stringify(CATALOG)])).toBe(4);
  for (const u of [dev, mate]) {
    await call(u, 'claim_studio', ['anti-gaming', 'სტუდიის დამფუძნებელი ვარ; მოგწერთ სტუდიის მეილიდან.']);
    const cid = (await one('select id from public.studio_claims where user_id = $1', [u])).id;
    await call(admin, 'decide_studio_claim', [cid, 'approved', '']);
  }
});

describe('უფლებები', () => {
  it('ცხრილებს პირდაპირ ვერავინ კითხულობს და ვერ წერს, გუნდიც კი', async () => {
    for (const who of [null, member, owner, mod, admin]) {
      for (const table of ['publishers', 'pitches', 'pitch_deliveries', 'pub_tokens', 'notifications']) {
        await expect(t.as(who, `select * from public.${table}`), table).rejects.toThrow(/permission denied/);
        await expect(t.as(who, `delete from public.${table}`), table).rejects.toThrow(/permission denied/);
      }
      await expect(t.as(who, `update public.publishers set status = 'approved'`)).rejects.toThrow(/permission denied/);
      await expect(t.as(who, `insert into public.notifications (user_id, kind) values ($1, 'x')`, [member])).rejects.toThrow(/permission denied/);
    }
  });

  it('შიდა ფუნქციებს პირდაპირ ვერავინ იძახებს; სკრიპტის ფუნქციებს მხოლოდ სერვერის გასაღები', async () => {
    for (const who of [null, member, admin]) {
      for (const sql of ['select public.pub_clean($1::jsonb)', 'select public.pitch_fanout()', 'select public.pub_new_token()',
        `select public.pub_answer(gen_random_uuid(), 'interested', '', '', 'email')`, `select public.pub_game_meta('hellven')`,
        'select public.pub_free_slug($1::text)']) {
        await expect(t.as(who, sql, sql.includes('$1') ? ['{}'] : []), sql).rejects.toThrow(/permission denied/);
      }
      for (const sql of ['select * from public.digest_due(false)', `select public.digest_mark(gen_random_uuid(), '{}')`, 'select * from public.digest_notifications()',
        `select public.digest_notifications_mark('{}', 'sent')`, 'select public.publisher_sweep()']) {
        await expect(t.as(who, sql), sql).rejects.toThrow(/permission denied/);
      }
    }
    expect(await digest(false)).toEqual([]);
  });

  it('სტუმარი მხოლოდ საჯარო ფუნქციებს იძახებს', async () => {
    for (const [fn, params] of [['my_publisher', []], ['my_deliveries', []], ['my_pitches', []], ['my_pitchable_games', []], ['my_notifications', [10]],
      ['staff_publishers', []], ['staff_pitches', []]]) {
      await expect(rows(null, fn, params), fn).rejects.toThrow(/permission denied/);
    }
    for (const [fn, params] of [['submit_pitch', ['hellven', 'demo', ['marketing'], null, TRAILER, BUILD, '']], ['decide_publisher', [randomUUID(), 'approved', '']],
      ['answer_delivery', [randomUUID(), 'interested', '', '']], ['update_my_publisher', ['{}']], ['set_my_pause', [true, null]], ['mark_notifications_read', [null]],
      ['withdraw_pitch', [randomUUID()]], ['pitch_matches', ['hellven', 'demo', []]], ['decide_pitch', [randomUUID(), 'approved', '', []]]]) {
      await expect(call(null, fn, params), fn).rejects.toThrow(/permission denied/);
    }
    expect((await rows(null, 'publisher_list')).length).toBe(6);
    expect(await call(null, 'answer_by_token', ['0'.repeat(64), 'interested', '', ''])).toBe('invalid');
  });
});

describe('კატალოგი და დემო', () => {
  it('ექვსი დემო გამომცემელი: ყველა is_demo, Saturn Lane დაპაუზებულია; ჯერ ვინც იღებს, მერე ანბანით; საკონტაქტო არ ჩანს', async () => {
    // მიგრაციაში პაუზა 2027-02-01-მდეა. იმ დღიდან ბაზა გამომცემელს სწორად ხსნის, ამიტომ აქ პაუზა ყოველთვის დღევანდელ დღეს მიჰყვება.
    await t.admin(`update public.publishers set paused_until = current_date + 30 where slug = 'demo-saturn-lane-interactive'`);
    const list = await rows(null, 'publisher_list');
    expect(list.map((p) => p.name)).toEqual(['Demo Mtsvane Kva Games', 'Demo Orbit Pear Mobile', 'Demo Pixelharbor', 'Demo Quietfox Publishing',
      'Demo Rkinis Kari', 'Demo Saturn Lane Interactive']);
    expect(list.every((p) => p.is_demo && p.name.startsWith('Demo '))).toBe(true);
    expect(list.map((p) => p.accepting)).toEqual([true, true, true, true, true, false]);
    expect(list[5].paused_until).toBeTruthy();
    expect(list.filter((p) => p.country === 'GE').map((p) => [p.city, p.delivery])).toEqual([['Tbilisi', 'account'], ['Batumi', 'email']]);
    expect(Object.fromEntries(list.map((p) => [p.slug, p.delivery]))).toMatchObject({ 'demo-quietfox-publishing': 'account', 'demo-pixelharbor': 'email', 'demo-saturn-lane-interactive': 'account', 'demo-orbit-pear-mobile': 'email' });
    for (const p of list) {
      expect(Object.keys(p)).not.toContain('contact_email');
      expect(Object.keys(p)).not.toContain('contact_phone');
      expect(p.site).toMatch(/^https:\/\/[a-z-]+\.example$/);
    }
    const all = (await t.admin('select contact_email, owner_id from public.publishers')).rows;
    expect(all.every((p) => /@[a-z-]+\.example$/.test(p.contact_email) && p.owner_id === null)).toBe(true);
    expect(await rows(null, 'publisher_get', ['demo-quietfox-publishing'])).toMatchObject([{ budget: '$20k–$150k', genres: ['Indie', 'Simulation', 'Strategy'] }]);
    expect(await rows(null, 'publisher_get', ['nope'])).toEqual([]);
  });

  it('განსახილველი, უარყოფილი და გუნდის მიერ შეჩერებული კატალოგში არ ჩანს; პაუზის თარიღი რომ გავა, ისევ იღებს', async () => {
    await apply(null);
    expect((await rows(null, 'publisher_list')).length).toBe(6);
    const quietfox = (await one(`select id from public.publishers where slug = 'demo-quietfox-publishing'`)).id;
    await decide(quietfox, 'paused', 'დემო ჩანაწერი');
    expect((await rows(null, 'publisher_list')).map((p) => p.slug)).not.toContain('demo-quietfox-publishing');
    await t.admin(`update public.publishers set paused_until = current_date - 1 where slug = 'demo-saturn-lane-interactive'`);
    expect((await rows(null, 'publisher_get', ['demo-saturn-lane-interactive']))[0]).toMatchObject({ accepting: true, paused_until: null });
  });
});

describe('განაცხადი', () => {
  it('სტუმარი აგზავნის მეილით მიღებაზე; თანხმობა სავალდებულოა; ანგარიშით მიღებას შესვლა სჭირდება', async () => {
    expect(await apply(null)).toBe('ok');
    const p = await one('select * from public.publishers where is_demo = false');
    expect(p).toMatchObject({ status: 'pending', delivery: 'email', owner_id: null, applicant_id: null, slug: 'realfox-publishing', country: 'PL', lang: 'en', email_freq: 'weekly' });
    expect(p.genres).toEqual(['Puzzle', 'Strategy']);
    await expect(apply(null, { consent: false, contact_email: 'a@b.example' })).rejects.toThrow(/consent required/);
    await expect(call(null, 'apply_publisher', [JSON.stringify({ ...APP({ contact_email: 'c@d.example' }), consent: undefined })])).rejects.toThrow(/consent required/);
    await expect(apply(null, { delivery: 'account', contact_email: 'e@f.example' })).rejects.toThrow(/not signed in/);
  });

  it('ველები მოწმდება: სიტყვები სიიდან, https, მეილი, ზღვრები, ახალი ხაზი სახელში', async () => {
    const bad = [
      { name: 'x' }, { name: 'a\nb' }, { country: 'Poland' }, { site: 'http://realfox.example' }, { site: 'javascript:alert(1)' },
      { contact_email: 'not-an-email' }, { contact_phone: 'call me' }, { genres: [] }, { genres: ['Puzzle', 'Puzzle'] }, { genres: ['Dating'] },
      { platforms: ['PC'] }, { stages: ['alpha'] }, { offers: ['money'] }, { offers: 'funding' }, { response_days: 0 }, { response_days: 1.5 },
      { games_published: 99999 }, { about: 'ა'.repeat(1001) }, { budget: 'ა'.repeat(81) }, { lang: 'ru' }, { name: 5 },
    ];
    for (const over of bad) await expect(apply(null, { ...over, contact_email: over.contact_email || 'v@w.example' }), JSON.stringify(over)).rejects.toThrow(/bad publisher/);
    expect(await apply(null, { about: 'პირველი\nმეორე', response_days: null, games_published: null, site: '' })).toBe('ok');
  });

  it('ერთ მეილზე მეორე განაცხადი ჩუმად არ იქმნება; სტუმრებისგან დღეში მაქსიმუმ 30 (ზღვარზეც ჩუმად)', async () => {
    expect(await apply(null)).toBe('ok');
    expect(await apply(null, { name: 'Other Name', contact_email: 'PITCH@realfox.example' })).toBe('ok');
    expect((await one('select count(*)::int as n from public.publishers where not is_demo')).n).toBe(1);
    await t.admin(`insert into public.publishers (slug, name, country, contact_email, delivery, genres, platforms, stages, offers)
                   select 'spam-' || g, 'Spam ' || g, 'US', 'spam' || g || '@spam.example', 'email', '{Puzzle}', '{pc}', '{demo}', '{qa}' from generate_series(1, 29) g`);
    // ზღვარზე პასუხი იგივეა ('ok'), რაც დაკავებულ მეილზე, მაგრამ ჩანაწერი არ იქმნება.
    expect(await apply(null, { contact_email: 'new@new.example' })).toBe('ok');
    expect(await pubId('new@new.example')).toBeUndefined();
    // შესულ წევრს ეს ზღვარი არ ეხება.
    expect(await apply(member, { contact_email: 'new@new.example' })).toBe('ok');
  });

  it('შესული წევრი ანგარიშით ხდება მფლობელი; მეორე კაბინეტს ვერ გახსნის; პირად ველებს ხედავს მხოლოდ თვითონ', async () => {
    expect(await apply(owner, { delivery: 'account' })).toBe('ok');
    expect(await apply(owner, { delivery: 'account', contact_email: 'second@realfox.example' })).toBe('exists');
    const mine = await rows(owner, 'my_publisher');
    expect(mine).toHaveLength(1);
    expect(mine[0]).toMatchObject({ status: 'pending', delivery: 'account', contact_email: 'pitch@realfox.example', contact_phone: '+48 600 100 200', accepting: false });
    expect(await rows(member, 'my_publisher')).toEqual([]);
    // ქართული სახელიდან მისამართი არ გამოდის: publisher, publisher-2…
    expect(await apply(null, { name: 'ქართული გამომცემელი', contact_email: 'ka@ka.example', country: 'ge' })).toBe('ok');
    expect(await apply(null, { name: 'სხვა გამომცემელი', contact_email: 'kb@ka.example', country: 'GE' })).toBe('ok');
    expect((await t.admin(`select slug, lang from public.publishers where country = 'GE' and not is_demo order by created_at`)).rows).toEqual([{ slug: 'publisher', lang: 'ka' }, { slug: 'publisher-2', lang: 'ka' }]);
  });
});

describe('გუნდის გადაწყვეტილება', () => {
  it('ადმინი ამტკიცებს და ჟურნალში იწერება; წევრი და მოდერატორი ვერა', async () => {
    await apply(owner, { delivery: 'account' });
    const id = await pubId('pitch@realfox.example');
    for (const who of [member, mod, owner]) {
      await expect(decide(id, 'approved', '', who)).rejects.toThrow(/forbidden/);
      await expect(rows(who, 'staff_publishers')).rejects.toThrow(/forbidden/);
      await expect(call(who, 'staff_edit_publisher', [id, '{}'])).rejects.toThrow(/forbidden/);
    }
    const staff = await rows(admin, 'staff_publishers');
    expect(staff[0]).toMatchObject({ id, status: 'pending', owner_username: 'pub_owner', applicant_username: 'pub_owner', contact_email: 'pitch@realfox.example' });
    await decide(id, 'approved');
    expect((await rows(null, 'publisher_list')).map((p) => p.slug)).toContain('realfox-publishing');
    expect(await log('publisher_approve')).toEqual([{ action: 'publisher_approve', actor_id: admin, target_user: owner, detail: { publisher: 'realfox-publishing', name: 'Realfox Publishing' } }]);
    await expect(decide(id, 'approved')).rejects.toThrow(/already decided/);
    await expect(decide(id, 'rejected', 'სპამი')).rejects.toThrow(/already decided/);
  });

  it('უარს და შეჩერებას მიზეზი სჭირდება; საკუთარ განაცხადს ადმინი ვერ წყვეტს', async () => {
    await apply(null);
    const id = await pubId('pitch@realfox.example');
    await expect(decide(id, 'rejected', '')).rejects.toThrow(/reason required/);
    await expect(decide(id, 'maybe', 'x')).rejects.toThrow(/bad decision/);
    await decide(id, 'rejected', 'ვებსაიტი არ მუშაობს');
    expect((await log('publisher_reject'))[0].detail).toMatchObject({ reason: 'ვებსაიტი არ მუშაობს' });
    // უარყოფის შემდეგ იმავე მეილით ხელახლა შეიძლება.
    expect(await apply(null)).toBe('ok');
    expect(await apply(admin, { delivery: 'account', contact_email: 'boss@admin.example' })).toBe('ok');
    const own = await pubId('boss@admin.example');
    await expect(decide(own, 'approved')).rejects.toThrow(/not yourself/);
    await decide(own, 'approved', '', admin2);
    await expect(decide(own, 'paused', '')).rejects.toThrow(/reason required/);
    await decide(own, 'paused', 'შეჩერდა', admin2);
    expect((await log('publisher_suspend'))[0].detail).toMatchObject({ reason: 'შეჩერდა' });
    await decide(own, 'approved', '', admin2);
  });

  it('გუნდი ასწორებს ნებისმიერ ველს; ჟურნალში ჩანს, რა შეიცვალა', async () => {
    const id = await emailPublisher();
    await call(admin, 'staff_edit_publisher', [id, JSON.stringify({ name: 'Realfox Games', genres: ['Puzzle'] })]);
    expect(await one('select name, genres, slug from public.publishers where id = $1', [id])).toEqual({ name: 'Realfox Games', genres: ['Puzzle'], slug: 'realfox-publishing' });
    expect((await log('publisher_edit'))[0].detail).toEqual({ publisher: 'realfox-publishing', name: 'Realfox Games', fields: ['genres', 'name'], by: 'staff' });
    await expect(call(admin, 'staff_edit_publisher', [id, JSON.stringify({ contact_email: 'nope' })])).rejects.toThrow(/bad publisher/);
  });
});

describe('კატალოგის თამაშები: ჟანრი და პლატფორმები', () => {
  it('sync_catalog ინახავს ჟანრს და პლატფორმებს; ძველი ფორმა მათ ხელს არ ახლებს', async () => {
    expect(await one(`select genre, platforms from public.catalog_games where game_slug = 'hellven'`)).toEqual({ genre: 'Puzzle', platforms: ['Windows', 'Android'] });
    expect(await call(admin, 'sync_catalog', [JSON.stringify(CATALOG)])).toBe(0);
    expect(await call(admin, 'sync_catalog', [JSON.stringify({ hellven: 'anti-gaming', sunrise: 'anti-gaming', 'drift-king': 'abelix', 'quiet-tale': 'anti-gaming' })])).toBe(0);
    expect(await one(`select genre from public.catalog_games where game_slug = 'hellven'`)).toEqual({ genre: 'Puzzle' });
    expect(await call(admin, 'sync_catalog', [JSON.stringify({ ...CATALOG, hellven: { studio: 'anti-gaming', genre: 'Strategy', platforms: ['Switch'] } })])).toBe(1);
    for (const bad of [{ x: { studio: 'Bad Slug' } }, { x: { genre: 'Puzzle' } }, { x: { studio: 'a', genre: 5 } }, { x: { studio: 'a', platforms: 'Windows' } },
      { x: { studio: 'a', platforms: [1] } }, { x: { studio: 'a', genre: 'a\nb' } }, { x: { studio: 'a', genre: null } }]) {
      await expect(call(admin, 'sync_catalog', [JSON.stringify(bad)]), JSON.stringify(bad)).rejects.toThrow(/bad catalog/);
    }
  });

  it('დეველოპერი ხედავს თავის თამაშებს გამომცემლის სიტყვებით (Web → pc, Visual Novel → + Narrative)', async () => {
    const games = await rows(dev, 'my_pitchable_games');
    expect(games.map((g) => [g.game_slug, g.genres, g.platforms])).toEqual([
      ['hellven', ['Puzzle'], ['pc', 'mobile']], ['quiet-tale', ['Visual Novel', 'Narrative'], ['pc']], ['sunrise', ['RPG'], ['mobile']],
    ]);
    for (const g of GAMES.filter((x) => x.studio === 'anti-gaming')) expect(gameCodes(g), g.slug).toEqual((({ genres, platforms }) => ({ genres, platforms }))(games.find((x) => x.game_slug === g.slug)));
    expect(await rows(member, 'my_pitchable_games')).toEqual([]);
  });
});

describe('pitch', () => {
  it('pitch-ს აგზავნის მხოლოდ თამაშის დადასტურებული დეველოპერი', async () => {
    await expect(pitch(member)).rejects.toThrow(/forbidden/);
    await expect(pitch(owner)).rejects.toThrow(/forbidden/);
    await expect(pitch(dev, { game: 'drift-king' })).rejects.toThrow(/forbidden/);
    await expect(pitch(dev, { game: 'no-such-game' })).rejects.toThrow(/forbidden/);
    const id = await pitch(dev);
    expect(await one('select status, genres, platforms, studio_slug, user_id from public.pitches where id = $1', [id]))
      .toEqual({ status: 'pending', genres: ['Puzzle'], platforms: ['pc', 'mobile'], studio_slug: 'anti-gaming', user_id: dev });
    // თანაგუნდელი ხედავს და ასწორებს; ერთ თამაშზე ერთი pitch.
    expect((await rows(mate, 'my_pitches')).map((p) => [p.id, p.mine])).toEqual([[id, false]]);
    expect(await rows(member, 'my_pitches')).toEqual([]);
    expect(await pitch(mate, { stage: 'vertical_slice' })).toBe(id);
    expect((await rows(dev, 'my_pitches'))[0]).toMatchObject({ stage: 'vertical_slice', mine: false, status: 'pending' });
    await expect(rows(member, 'pitch_matches', ['hellven', 'demo', []])).rejects.toThrow(/forbidden/);
    await expect(rows(owner, 'pitch_matches', ['hellven', 'demo', []])).rejects.toThrow(/forbidden/);
  });

  it('ველები მოწმდება: ტრეილერი სავალდებულოა, deck ან ბილდი, სიტყვები სიიდან, 600 სიმბოლო', async () => {
    for (const over of [{ stage: 'alpha' }, { needs: [] }, { needs: ['money'] }, { needs: null }, { trailer: '' }, { trailer: 'http://youtu.be/x123456' },
      { build: 'javascript:alert(1)' }, { note: 'ა'.repeat(601) }, { note: 'a\u0007b' }]) {
      await expect(pitch(dev, over), JSON.stringify(over)).rejects.toThrow(/bad pitch/);
    }
    await expect(pitch(dev, { build: '' })).rejects.toThrow(/deck or build required/);
    await expect(pitch(dev, { build: '', deck: `${dev}/${randomUUID()}.pdf` })).rejects.toThrow(/bad deck/); // ფაილი არ არსებობს
    await t.admin(`update public.catalog_games set genre = '', platforms = '{}' where game_slug = 'sunrise'`);
    await expect(pitch(dev, { game: 'sunrise' })).rejects.toThrow(/game meta unknown/);
    expect(await pitch(dev, { note: 'პირველი\nმეორე', build: BUILD })).toBeTruthy();
  });

  it('დაბრუნებული pitch ისწორდება და ისევ განსახილველი ხდება; ცოცხალზე მეორე ვერ გაიგზავნება', async () => {
    const id = await pitch();
    await expect(decidePitch(id, 'returned', '')).rejects.toThrow(/reason required/);
    await decidePitch(id, 'returned', 'ტრეილერი არ იხსნება');
    expect((await rows(dev, 'my_pitches'))[0]).toMatchObject({ status: 'returned', staff_note: 'ტრეილერი არ იხსნება' });
    expect((await rows(dev, 'my_notifications', [10]))[0]).toMatchObject({ kind: 'pitch_returned', data: { pitch: id, game: 'hellven', note: 'ტრეილერი არ იხსნება' } });
    expect(await pitch(dev, { trailer: 'https://youtu.be/new-trailer' })).toBe(id);
    expect((await rows(dev, 'my_pitches'))[0]).toMatchObject({ status: 'pending', staff_note: '' });
    await decidePitch(id);
    await expect(pitch()).rejects.toThrow(/pitch exists/);
    expect(await log('pitch_return')).toHaveLength(1);
  });

  it('pitch-ს წყვეტს მხოლოდ ადმინი და არა ავტორი', async () => {
    await t.admin(`update public.profiles set role = 'admin' where id = $1`, [mate]);
    const id = await pitch(mate);
    for (const who of [member, mod, dev]) {
      await expect(decidePitch(id, 'approved', '', [], who)).rejects.toThrow(/forbidden/);
      await expect(rows(who, 'staff_pitches')).rejects.toThrow(/forbidden/);
    }
    await expect(decidePitch(id, 'approved', '', [], mate)).rejects.toThrow(/not yourself/);
    expect(await decidePitch(id)).toBe(0);
    await expect(decidePitch(id)).rejects.toThrow(/already decided/);
  });
});

describe('დამთხვევა და მიწოდება', () => {
  let realfox, mobilefox;
  beforeEach(async () => {
    realfox = await emailPublisher(); // Puzzle/Strategy · pc · demo, vertical slice
    mobilefox = await accountPublisher(owner, { name: 'Mobilefox', contact_email: 'hi@mobilefox.example', genres: ['Puzzle'], platforms: ['mobile'], stages: ['prototype', 'demo'] });
  });

  it('ჟანრი და პლატფორმა და სტადია; დემოც ჩანს, მაგრამ არ მიიღებს; ბრაუზერის სარკე იგივეს ითვლის', async () => {
    const demo = await rows(dev, 'pitch_matches', ['hellven', 'demo', ['marketing', 'qa']]);
    expect(demo.map((m) => [m.name, m.is_demo, m.will_receive])).toEqual([
      ['Mobilefox', false, true], ['Realfox Publishing', false, true],
      ['Demo Mtsvane Kva Games', true, false], ['Demo Orbit Pear Mobile', true, false],
    ]);
    expect(demo[1]).toMatchObject({ genre_hits: ['Puzzle'], platform_hits: ['pc'], offer_hits: ['marketing'], already_sent: false });
    expect((await rows(dev, 'pitch_matches', ['hellven', 'nearly_done', []])).map((m) => m.name)).toEqual(['Demo Mtsvane Kva Games']);
    expect((await rows(dev, 'pitch_matches', ['hellven', 'prototype', []])).map((m) => m.name)).toEqual(['Mobilefox', 'Demo Orbit Pear Mobile']);
    // Saturn Lane: RPG · pc/console · vertical slice, მაგრამ დაპაუზებულია; sunrise მხოლოდ მობილურია.
    expect(await rows(dev, 'pitch_matches', ['sunrise', 'vertical_slice', []])).toEqual([]);
    await expect(rows(dev, 'pitch_matches', ['hellven', 'alpha', []])).rejects.toThrow(/bad pitch/);
    // იგივე წესი ბრაუზერში (src/lib/publishers.js): საჯარო სია + თამაშის კოდები.
    const list = await rows(null, 'publisher_list');
    for (const [game, stage] of [['hellven', 'demo'], ['hellven', 'nearly_done'], ['hellven', 'prototype'], ['sunrise', 'vertical_slice'], ['quiet-tale', 'demo']]) {
      const g = gameCodes(GAMES.find((x) => x.slug === game));
      const db = (await rows(dev, 'pitch_matches', [game, stage, []])).map((m) => m.slug);
      expect(matchPublishers(list, g, stage).map((m) => m.slug), `${game} ${stage}`).toEqual(db);
    }
    expect((await rows(admin, 'pitch_matches', ['hellven', 'demo', []])).length).toBe(4); // გუნდიც ხედავს
  });

  it('დამტკიცებისას მიდის მხოლოდ ნამდვილებთან, გუნდის მოხსნილის გარდა; დეველოპერი იღებს შეტყობინებას', async () => {
    const id = await pitch();
    const staff = (await rows(admin, 'staff_pitches'))[0];
    expect(staff).toMatchObject({ id, username: 'dev_one', status: 'pending', deliveries: 0 });
    expect(staff.matches.map((m) => [m.name, m.is_demo, m.excluded])).toEqual([
      ['Mobilefox', false, false], ['Realfox Publishing', false, false], ['Demo Mtsvane Kva Games', true, false], ['Demo Orbit Pear Mobile', true, false],
    ]);
    expect(await decidePitch(id, 'approved', '', [mobilefox])).toBe(1);
    const sent = await deliveries(id);
    expect(sent.map((d) => [d.name, d.status, d.is_demo])).toEqual([['Realfox Publishing', 'sent', false]]);
    expect((await rows(dev, 'my_notifications', [5])).map((n) => [n.kind, n.data.count])).toEqual([['pitch_approved', 1]]);
    expect((await log('pitch_approve'))[0]).toMatchObject({ actor_id: admin, target_user: dev, detail: { game: 'hellven', count: 1, excluded: 1 } });
    // მოხსნილი გამომცემელი შემდეგაც ვერ მიიღებს (გაგრძელება, sweep).
    expect(await call(SERVICE, 'publisher_sweep')).toBe(0);
    expect((await deliveries(id)).length).toBe(1);
  });

  it('ერთი თამაში ერთ გამომცემელთან ერთხელ: ამოღების და ახალი pitch-ის შემდეგაც', async () => {
    const first = await pitch();
    expect(await decidePitch(first)).toBe(2);
    await call(dev, 'withdraw_pitch', [first]);
    const second = await pitch(dev, { stage: 'prototype' });
    expect(second).not.toBe(first);
    expect(await decidePitch(second)).toBe(0); // Mobilefox-ს და Realfox-ს უკვე მიუვიდა
    expect((await rows(dev, 'pitch_matches', ['hellven', 'demo', []])).filter((m) => !m.is_demo).map((m) => [m.already_sent, m.will_receive])).toEqual([[true, false], [true, false]]);
    const d = (await deliveries(first))[0];
    await expect(t.admin('insert into public.pitch_deliveries (pitch_id, publisher_id, game_slug) values ($1, $2, $3)', [second, d.publisher_id, 'hellven'])).rejects.toThrow(/unique|duplicate/);
  });

  it('დემო გამომცემელი ნამდვილ მიწოდებას არასდროს იღებს: არც დამტკიცებით, არც sweep-ით, არც მეილით', async () => {
    const id = await pitch(dev, { game: 'quiet-tale', stage: 'demo' }); // Visual Novel → Narrative: ემთხვევა მხოლოდ Demo Mtsvane Kva-ს
    expect((await rows(dev, 'pitch_matches', ['quiet-tale', 'demo', []])).map((m) => [m.name, m.will_receive])).toEqual([['Demo Mtsvane Kva Games', false]]);
    expect(await decidePitch(id)).toBe(0);
    expect(await call(SERVICE, 'publisher_sweep')).toBe(0);
    await pitch();
    await decidePitch((await rows(dev, 'my_pitches')).find((p) => p.game_slug === 'hellven').id);
    expect((await t.admin('select count(*)::int as n from public.pitch_deliveries d join public.publishers p on p.id = d.publisher_id where p.is_demo')).rows[0].n).toBe(0);
    expect((await digest(false)).map((r) => r.name)).toEqual(['Realfox Publishing', 'Mobilefox']);
  });

  it('ახლად დამტკიცებული გამომცემელი ცოცხალ pitch-ს მაშინვე იღებს; შეჩერებულს არა, გაგრძელების შემდეგ კი იღებს', async () => {
    const id = await pitch();
    await decidePitch(id);
    const late = await emailPublisher({ name: 'Latefox', contact_email: 'late@latefox.example' });
    expect((await deliveries(id)).map((d) => d.name)).toContain('Latefox');
    expect((await rows(dev, 'my_notifications', [5]))[0]).toMatchObject({ kind: 'pitch_sent', data: { count: 1 } });
    await call(dev, 'pause_pitch', [id]);
    await expect(call(dev, 'pause_pitch', [id])).rejects.toThrow(/bad state/);
    await expect(call(member, 'pause_pitch', [id])).rejects.toThrow(/forbidden/);
    const later = await emailPublisher({ name: 'Pausefox', contact_email: 'p@pausefox.example' });
    expect((await deliveries(id)).map((d) => d.name)).not.toContain('Pausefox');
    // შეჩერებულზეც უკვე გაგზავნილი რჩება და პასუხი შეიძლება.
    const d = (await deliveries(id)).find((x) => x.publisher_id === late);
    await t.admin('update public.pitch_deliveries set emailed_at = null');
    const tok = (await digest()).find((r) => r.publisher_id === late).items.find((i) => i.delivery === d.id).token;
    expect(await call(null, 'answer_by_token', [tok, 'more_info', '', 'გვჭირდება ბილდი'])).toBe('ok');
    expect(await call(mate, 'resume_pitch', [id])).toBe(1);
    expect((await deliveries(id)).map((x) => x.publisher_id)).toContain(later);
    expect((await rows(dev, 'my_pitches'))[0]).toMatchObject({ status: 'live', sent: 4, more_info: 1 });
  });

  it('გამომცემლის საკუთარი პაუზა: ახალი აღარ მოდის; გაგრძელებისას მაშინვე მოდის', async () => {
    await call(owner, 'set_my_pause', [true, null]);
    expect((await rows(owner, 'my_publisher'))[0]).toMatchObject({ paused: true, accepting: false });
    expect((await rows(null, 'publisher_get', ['mobilefox']))[0]).toMatchObject({ accepting: false });
    const id = await pitch();
    expect(await decidePitch(id)).toBe(1);
    expect(await rows(owner, 'my_deliveries')).toEqual([]);
    await expect(call(owner, 'set_my_pause', [true, '2000-01-01'])).rejects.toThrow(/bad date/);
    await expect(call(member, 'set_my_pause', [true, null])).rejects.toThrow(/not found/);
    await call(owner, 'set_my_pause', [false, null]);
    expect((await rows(owner, 'my_deliveries')).map((d) => d.game_slug)).toEqual(['hellven']);
    expect((await log('publisher_pause'))[0]).toMatchObject({ actor_id: owner, detail: { publisher: 'mobilefox', by: 'owner' } });
    expect(await log('publisher_resume')).toHaveLength(1);
  });

  it('კრიტერიუმის შეცვლა ხელახალ განხილვას არ ითხოვს, ჟურნალში იწერება და ახალ დამთხვევას მაშინვე აგზავნის; სახელს ვერ ცვლის', async () => {
    const id = await pitch(dev, { game: 'sunrise', stage: 'demo' }); // RPG · mobile
    expect(await decidePitch(id)).toBe(0);
    await call(owner, 'update_my_publisher', [JSON.stringify({ genres: ['Puzzle', 'RPG'], name: 'Hacked', country: 'US', email_freq: 'each', about: 'ახალი' })]);
    const p = (await rows(owner, 'my_publisher'))[0];
    expect(p).toMatchObject({ name: 'Mobilefox', country: 'PL', genres: ['Puzzle', 'RPG'], email_freq: 'each', status: 'approved', about: 'ახალი' });
    expect((await log('publisher_edit'))[0].detail).toEqual({ publisher: 'mobilefox', name: 'Mobilefox', fields: ['about', 'email_freq', 'genres'], by: 'owner' });
    expect((await deliveries(id)).map((d) => d.name)).toEqual(['Mobilefox']);
    await call(owner, 'update_my_publisher', [JSON.stringify({ about: 'ახალი' })]);
    expect(await log('publisher_edit')).toHaveLength(1); // არაფერი შეცვლილა
    await expect(call(owner, 'update_my_publisher', [JSON.stringify({ stages: [] })])).rejects.toThrow(/bad publisher/);
    await expect(call(member, 'update_my_publisher', ['{}'])).rejects.toThrow(/not found/);
  });
});

describe('პასუხები', () => {
  let realfox, mobilefox, id;
  beforeEach(async () => {
    realfox = await emailPublisher();
    mobilefox = await accountPublisher(owner, { name: 'Mobilefox', contact_email: 'hi@mobilefox.example', contact_phone: '', genres: ['Puzzle'], platforms: ['mobile'], stages: ['demo'] });
    await accountPublisher(owner2, { name: 'Otherfox', contact_email: 'hi@otherfox.example', genres: ['Racing'], platforms: ['pc'], stages: ['demo'] });
    id = await pitch();
    await decidePitch(id);
  });
  const deliveryOf = async (pub) => (await one('select * from public.pitch_deliveries where pitch_id = $1 and publisher_id = $2', [id, pub]));
  const tokenFor = async (pub) => (await digest()).find((r) => r.publisher_id === pub).items[0].token;

  it('მეილის ბმული: მუშაობს შესვლის გარეშე, მხოლოდ ერთხელ; სხვა მონაცემს არ აბრუნებს', async () => {
    const tok = await tokenFor(realfox);
    expect(tok).toMatch(/^[0-9a-f]{64}$/);
    expect(await call(null, 'token_delivery', [tok])).toEqual({ state: 'ok', game: 'hellven', status: 'sent' });
    expect((await deliveryOf(realfox)).seen_at).toBeTruthy();
    expect(await call(null, 'answer_by_token', [tok, 'interested', '', 'მოგწერთ ამ კვირაში'])).toBe('ok');
    expect(await call(null, 'answer_by_token', [tok, 'interested', '', ''])).toBe('already');
    expect(await call(null, 'answer_by_token', [tok, 'declined', 'genre', ''])).toBe('already');
    expect(await deliveryOf(realfox)).toMatchObject({ status: 'interested', note: 'მოგწერთ ამ კვირაში', answered_via: 'email', reason: '' });
    expect((await rows(dev, 'my_notifications', [10])).filter((n) => n.kind === 'pitch_answer')).toHaveLength(1);
    for (const bad of ['', 'x', 'A'.repeat(64), '0'.repeat(64), null]) expect(await call(null, 'answer_by_token', [bad, 'interested', '', ''])).toBe('invalid');
    await expect(call(null, 'answer_by_token', [tok, 'maybe', '', ''])).rejects.toThrow(/bad answer/);
    // ბაზაში თვითონ გასაღები არ ინახება, მხოლოდ მისი ჰეში.
    expect((await t.admin('select count(*)::int as n from public.pub_tokens where hash = $1', [tok])).rows[0].n).toBe(0);
  });

  it('„მეტი ინფორმაცია“-ს შემდეგ საბოლოო პასუხი შეიძლება; „არ მერგება“ მიზეზით', async () => {
    const tok = await tokenFor(realfox);
    expect(await call(null, 'answer_by_token', [tok, 'more_info', 'budget', 'ბილდი გვჭირდება'])).toBe('ok');
    expect(await deliveryOf(realfox)).toMatchObject({ status: 'more_info', reason: '' });
    expect(await call(null, 'answer_by_token', [tok, 'more_info', '', ''])).toBe('already');
    await expect(call(null, 'answer_by_token', [tok, 'declined', 'weird', ''])).rejects.toThrow(/bad answer/);
    expect(await call(null, 'answer_by_token', [tok, 'declined', 'too_early', ''])).toBe('ok');
    expect(await deliveryOf(realfox)).toMatchObject({ status: 'declined', reason: 'too_early' });
  });

  it('ვადაგასული ბმული და ამოღებული pitch: ბმული აღარ მუშაობს და მასალა აღარ ჩანს', async () => {
    const tok = await tokenFor(realfox);
    await t.admin(`update public.pub_tokens set expires_at = now() - interval '1 minute'`);
    expect(await call(null, 'answer_by_token', [tok, 'interested', '', ''])).toBe('expired');
    expect(await call(null, 'token_delivery', [tok])).toEqual({ state: 'expired' });
    await t.admin(`update public.pub_tokens set expires_at = now() + interval '1 day'`);
    expect((await rows(owner, 'my_deliveries')).length).toBe(1);
    await expect(call(member, 'withdraw_pitch', [id])).rejects.toThrow(/forbidden/);
    await call(dev, 'withdraw_pitch', [id]);
    expect(await call(null, 'answer_by_token', [tok, 'interested', '', ''])).toBe('invalid');
    expect(await call(null, 'token_delivery', [tok])).toEqual({ state: 'invalid' });
    expect(await rows(owner, 'my_deliveries')).toEqual([]);
    const d = (await rows(owner, 'my_publisher'))[0];
    expect(d.status).toBe('approved');
    expect(await call(owner, 'answer_delivery', [(await deliveryOf(mobilefox)).id, 'interested', '', ''])).toBe('invalid');
    expect(await rows(dev, 'my_pitch_replies', [id])).toEqual([]);
    expect((await rows(dev, 'my_pitches'))[0]).toMatchObject({ status: 'withdrawn', sent: 0 });
    expect(await log('pitch_withdraw')).toHaveLength(1);
    await expect(call(dev, 'withdraw_pitch', [id])).rejects.toThrow(/bad state/);
    expect(await digest(false)).toEqual([]);
  });

  it('კაბინეტი: მფლობელი ხედავს, ხსნის და პასუხობს; სხვისას ვერ', async () => {
    const [d] = await rows(owner, 'my_deliveries');
    expect(d).toMatchObject({ game_slug: 'hellven', studio_slug: 'anti-gaming', stage: 'demo', needs: ['marketing'], trailer_url: TRAILER, build_url: BUILD, note: NOTE, status: 'sent', seen_at: null, pitch_status: 'live' });
    expect(await rows(owner2, 'my_deliveries')).toEqual([]);
    await expect(call(owner2, 'answer_delivery', [d.id, 'interested', '', ''])).rejects.toThrow(/forbidden/);
    await expect(call(member, 'answer_delivery', [d.id, 'interested', '', ''])).rejects.toThrow(/forbidden/);
    await call(owner2, 'mark_delivery_seen', [d.id]);
    expect((await deliveryOf(mobilefox)).seen_at).toBeNull();
    await call(owner, 'mark_delivery_seen', [d.id]);
    expect((await rows(dev, 'my_pitch_replies', [id])).find((r) => r.publisher_name === 'Mobilefox')).toMatchObject({ status: 'sent', seen: true });
    expect(await call(owner, 'answer_delivery', [d.id, 'declined', 'genre', ''])).toBe('ok');
    expect(await call(owner, 'answer_delivery', [d.id, 'interested', '', ''])).toBe('already');
    expect(await deliveryOf(mobilefox)).toMatchObject({ status: 'declined', reason: 'genre', answered_via: 'cabinet' });
  });

  it('საკონტაქტო ჩანს მხოლოდ „მაინტერესებს“-ის შემდეგ და მხოლოდ თამაშის დეველოპერს', async () => {
    const before = await rows(dev, 'my_pitch_replies', [id]);
    expect(before.map((r) => [r.publisher_name, r.contact_email, r.contact_phone])).toEqual([['Mobilefox', null, null], ['Realfox Publishing', null, null]]);
    const tok = await tokenFor(realfox);
    expect(await call(null, 'answer_by_token', [tok, 'more_info', '', ''])).toBe('ok');
    expect((await rows(dev, 'my_pitch_replies', [id])).every((r) => r.contact_email === null)).toBe(true);
    await call(owner, 'answer_delivery', [(await deliveryOf(mobilefox)).id, 'declined', '', '']);
    expect(await call(null, 'answer_by_token', [tok, 'interested', '', ''])).toBe('ok');
    for (const who of [dev, mate]) {
      const after = await rows(who, 'my_pitch_replies', [id]);
      expect(after.map((r) => [r.publisher_name, r.status, r.contact_email, r.contact_phone])).toEqual([
        ['Realfox Publishing', 'interested', 'pitch@realfox.example', '+48 600 100 200'], ['Mobilefox', 'declined', null, null],
      ]);
    }
    for (const who of [member, owner, owner2, null]) await expect(rows(who, 'my_pitch_replies', [id])).rejects.toThrow(/forbidden|permission denied/);
    // კატალოგში საკონტაქტო ისევ არ ჩანს.
    expect(Object.keys((await rows(null, 'publisher_get', ['realfox-publishing']))[0])).not.toContain('contact_email');
    // სტუდიიდან წასულ დეველოპერს საკონტაქტო აღარ უჩანს.
    const cid = (await one('select id from public.studio_claims where user_id = $1', [mate])).id;
    await call(admin, 'decide_studio_claim', [cid, 'revoked', 'წავიდა სტუდიიდან']);
    await expect(rows(mate, 'my_pitch_replies', [id])).rejects.toThrow(/forbidden/);
  });

  it('შეტყობინებები: დეველოპერი ხედავს და მონიშნავს წაკითხულად; სხვა ვერ ხედავს', async () => {
    await call(owner, 'answer_delivery', [(await deliveryOf(mobilefox)).id, 'interested', '', '']);
    const list = await rows(dev, 'my_notifications', [10]);
    expect(list.map((n) => n.kind)).toEqual(['pitch_answer', 'pitch_approved']);
    expect(list[0].data).toEqual({ pitch: id, game: 'hellven', publisher: 'Mobilefox', publisher_slug: 'mobilefox', answer: 'interested', reason: '' });
    expect(await call(dev, 'unread_notifications')).toBe(2);
    expect(await rows(mate, 'my_notifications', [10])).toEqual([]);
    expect(await call(mate, 'mark_notifications_read', [null])).toBe(0);
    expect(await call(dev, 'mark_notifications_read', [[list[0].id]])).toBe(1);
    expect(await call(dev, 'unread_notifications')).toBe(1);
    expect(await call(dev, 'mark_notifications_read', [null])).toBe(1);
    expect((await rows(dev, 'my_notifications', [1])).length).toBe(1);
  });
});

describe('კვირის მეილი (სერვერის გასაღები)', () => {
  it('სია: მხოლოდ დამტკიცებული, არა-დემო, მეილით მიმღები; გასაღების გარეშე ბაზა არ იცვლება; მონიშვნის შემდეგ კვირა ელოდება', async () => {
    const realfox = await emailPublisher();
    const never = await accountPublisher(owner, { name: 'Quietmail', contact_email: 'q@quietmail.example', genres: ['Puzzle'], platforms: ['pc'], stages: ['demo'] });
    await call(owner, 'update_my_publisher', [JSON.stringify({ email_freq: 'never' })]);
    const id = await pitch(dev, { deck: null });
    await decidePitch(id);
    expect((await deliveries(id)).length).toBe(2);
    const dry = await digest(false);
    expect(dry).toHaveLength(1);
    expect(dry[0]).toMatchObject({ publisher_id: realfox, name: 'Realfox Publishing', email: 'pitch@realfox.example', lang: 'en', delivery: 'email', has_owner: false, manage_token: null });
    expect(dry[0].items).toEqual([{ delivery: expect.any(String), game: 'hellven', studio: 'anti-gaming', genres: ['Puzzle'], platforms: ['pc', 'mobile'], stage: 'demo',
      needs: ['marketing'], trailer: TRAILER, build: BUILD, note: NOTE, deck: null, token: null }]);
    expect((await t.admin('select count(*)::int as n from public.pub_tokens')).rows[0].n).toBe(0);
    const [real] = await digest();
    expect(real.manage_token).toMatch(/^[0-9a-f]{64}$/);
    expect((await t.admin(`select kind, count(*)::int as n from public.pub_tokens group by kind order by kind`)).rows).toEqual([{ kind: 'answer', n: 1 }, { kind: 'manage', n: 1 }]);
    expect(await call(SERVICE, 'digest_mark', [realfox, [real.items[0].delivery]])).toBe(1);
    expect(await digest(false)).toEqual([]);
    // ახალი მიწოდება ერთ კვირამდე მეილს არ იწვევს (weekly), each კი მომდევნო დღის გაშვებაზე (20 საათის შემდეგ).
    const id2 = await pitch(dev, { game: 'quiet-tale', stage: 'demo' });
    await call(admin, 'staff_edit_publisher', [realfox, JSON.stringify({ genres: ['Puzzle', 'Narrative'] })]);
    await decidePitch(id2);
    expect(await digest(false)).toEqual([]);
    await call(admin, 'staff_edit_publisher', [realfox, JSON.stringify({ email_freq: 'each' })]);
    expect(await digest(false)).toEqual([]);
    await t.admin(`update public.publishers set last_digest_at = now() - interval '21 hours' where id = $1`, [realfox]);
    expect((await digest(false)).map((r) => r.items.map((i) => i.game))).toEqual([['quiet-tale']]);
    expect(never).toBeTruthy();
  });

  it('მართვის ბმული: პაუზა, გაგრძელება, გამოწერის გაუქმება — შესვლის გარეშე', async () => {
    const realfox = await emailPublisher();
    const id = await pitch();
    await decidePitch(id);
    const [{ manage_token: tok }] = await digest();
    expect(await call(null, 'manage_by_token', [tok, 'status', null])).toEqual({ state: 'ok', name: 'Realfox Publishing', paused: false, paused_until: null, email_freq: 'weekly' });
    const until = new Date(Date.now() + 20 * 864e5).toISOString().slice(0, 10);
    expect(await call(null, 'manage_by_token', [tok, 'pause', until])).toMatchObject({ state: 'ok', paused: true, paused_until: until });
    const listed = (await rows(null, 'publisher_get', ['realfox-publishing']))[0];
    expect(listed.accepting).toBe(false);
    expect(new Date(listed.paused_until).toISOString().slice(0, 10)).toBe(until);
    await expect(call(null, 'manage_by_token', [tok, 'pause', '2001-01-01'])).rejects.toThrow(/bad date/);
    await expect(call(null, 'manage_by_token', [tok, 'drop', null])).rejects.toThrow(/bad action/);
    expect(await call(null, 'manage_by_token', [tok, 'resume', null])).toMatchObject({ paused: false });
    expect(await call(null, 'manage_by_token', [tok, 'unsubscribe', null])).toMatchObject({ email_freq: 'never', paused: true });
    expect((await log('publisher_unsubscribe'))[0]).toMatchObject({ actor_id: null, detail: { publisher: 'realfox-publishing', by: 'email' } });
    expect(await call(null, 'manage_by_token', ['f'.repeat(64), 'status', null])).toEqual({ state: 'invalid' });
    const [{ hash }] = (await t.admin(`select hash from public.pub_tokens where kind = 'answer'`)).rows;
    expect(hash).toMatch(/^[0-9a-f]{64}$/);
    // პასუხის ბმული მართვისთვის არ გამოდგება და პირიქით.
    expect(await call(null, 'answer_by_token', [tok, 'interested', '', ''])).toBe('invalid');
    expect(realfox).toBeTruthy();
  });

  it('დეველოპერის შეტყობინებები მეილისთვის: მისამართით; მონიშვნის შემდეგ აღარ ჩანს', async () => {
    await emailPublisher();
    const id = await pitch();
    await decidePitch(id);
    const list = await rows(SERVICE, 'digest_notifications');
    expect(list.map((n) => [n.email, n.kind, n.data.count])).toEqual([['u0@mail.example', 'pitch_approved', 1]]);
    await expect(call(SERVICE, 'digest_notifications_mark', [[list[0].id], 'maybe'])).rejects.toThrow(/bad state/);
    expect(await call(SERVICE, 'digest_notifications_mark', [[list[0].id], 'skipped'])).toBe(1);
    expect(await rows(SERVICE, 'digest_notifications')).toEqual([]);
    // საიტზე შეტყობინება რჩება.
    expect((await rows(dev, 'my_notifications', [5])).length).toBe(1);
  });
});

describe('pitch deck-ის კალათა', () => {
  let path, mobilefox;
  beforeEach(async () => {
    mobilefox = await accountPublisher(owner, { name: 'Mobilefox', contact_email: 'hi@mobilefox.example', genres: ['Puzzle'], platforms: ['mobile'], stages: ['demo'] });
    await accountPublisher(owner2, { name: 'Otherfox', contact_email: 'hi@otherfox.example', genres: ['Racing'], platforms: ['pc'], stages: ['demo'] });
    path = `${dev}/${randomUUID()}.pdf`;
  });

  it('პირადია, 10 MB, მხოლოდ PDF', async () => {
    expect(await one('select public, file_size_limit, allowed_mime_types from storage.buckets where id = $1', [DECK_BUCKET]))
      .toEqual({ public: false, file_size_limit: 10485760, allowed_mime_types: ['application/pdf'] });
  });

  it('ტვირთავს მხოლოდ დადასტურებული დეველოპერი, საკუთარ საქაღალდეში, შემთხვევითი სახელით', async () => {
    await put(dev, path);
    for (const [who, p] of [[member, `${member}/${randomUUID()}.pdf`], [owner, `${owner}/${randomUUID()}.pdf`], [dev, `${mate}/${randomUUID()}.pdf`],
      [dev, `${dev}/deck.pdf`], [dev, `${dev}/${randomUUID()}.png`], [dev, `${randomUUID()}.pdf`]]) {
      await expect(put(who, p), p).rejects.toThrow(/row-level security/);
    }
    await expect(put(null, `${dev}/${randomUUID()}.pdf`)).rejects.toThrow(/row-level security|permission denied/);
  });

  it('კითხულობს ამტვირთავი, გუნდი და ანგარიშით მიმღები გამომცემელი; ამოღების შემდეგ გამომცემელი ვეღარ', async () => {
    await put(dev, path);
    const id = await pitch(dev, { deck: path, build: '' });
    for (const who of [dev, admin]) expect(await visible(who, path), who).toBe(true);
    expect(await visible(mate, path)).toBe(true); // იმავე სტუდიის დადასტურებული წევრი
    for (const who of [member, owner, owner2, mod]) expect(await visible(who, path), who).toBe(false); // ჯერ განსახილველია
    await decidePitch(id);
    expect(await visible(owner, path)).toBe(true);
    expect((await rows(owner, 'my_deliveries'))[0].deck_path).toBe(path);
    for (const who of [owner2, member, mod]) expect(await visible(who, path), who).toBe(false);
    // ცოცხალ pitch-ში მყოფ ფაილს ამტვირთავი ვერ შლის; გუნდი შეძლებდა.
    expect((await t.as(dev, 'delete from storage.objects where name = $1', [path])).affectedRows).toBe(0);
    await call(dev, 'withdraw_pitch', [id]);
    expect(await visible(owner, path)).toBe(false);
    expect(await visible(dev, path)).toBe(true);
    expect((await t.as(dev, 'delete from storage.objects where name = $1', [path])).affectedRows).toBe(1);
    expect(mobilefox).toBeTruthy();
  });

  it('სხვის ან არარსებულ ფაილს pitch-ში ვერ ჩასვამ', async () => {
    const mates = `${mate}/${randomUUID()}.pdf`;
    await put(mate, mates);
    await expect(pitch(dev, { deck: mates })).rejects.toThrow(/bad deck/);
    await expect(pitch(dev, { deck: `${dev}/${randomUUID()}.pdf` })).rejects.toThrow(/bad deck/);
    // თანაგუნდელს შეუძლია სხვის ატვირთულ ძველ deck-ს დატოვება შესწორებისას.
    const id = await pitch(mate, { deck: mates });
    expect(await pitch(dev, { deck: mates, stage: 'vertical_slice' })).toBe(id);
  });
});

// ── რევიუს შესწორებები ──────────────────────────────────────────────────────
describe('არხის გარეშე გამომცემელი (email_freq = never)', () => {
  it('მეილით მიმღები ან უმფლობელო „არასოდეს“-ით არ იღებს: არც დამთხვევაში, არც მიწოდებაში, არც გუნდის სიაში', async () => {
    const mailfox = await emailPublisher();
    const orphan = await accountPublisher(owner, { name: 'Orphanfox', contact_email: 'o@orphan.example' });
    const cabinet = await accountPublisher(owner2, { name: 'Cabinetfox', contact_email: 'c@cabinet.example' });
    await t.admin(`update public.publishers set email_freq = 'never' where id = any($1)`, [[mailfox, orphan, cabinet]]);
    await t.admin('update public.publishers set owner_id = null where id = $1', [orphan]);
    const names = (await rows(dev, 'pitch_matches', ['hellven', 'demo', []])).filter((m) => !m.is_demo).map((m) => m.name);
    expect(names).toEqual(['Cabinetfox']);
    const id = await pitch();
    const staff = (await rows(admin, 'staff_pitches')).find((x) => x.id === id);
    expect(staff.matches.filter((m) => !m.is_demo).map((m) => m.name)).toEqual(['Cabinetfox']);
    await decidePitch(id);
    expect((await deliveries(id)).map((d) => d.name)).toEqual(['Cabinetfox']);
    expect(await call(SERVICE, 'publisher_sweep')).toBe(0);
    expect((await rows(null, 'publisher_get', ['realfox-publishing']))[0].accepting).toBe(false);
  });

  it('„არასოდეს“ მხოლოდ ანგარიშით მიმღებს: განაცხადში და გუნდის შესწორებაში მოწმდება', async () => {
    await expect(apply(null, { email_freq: 'never' })).rejects.toThrow(/bad publisher/);
    await expect(apply(member, { email_freq: 'never', contact_email: 'm@m.example' })).rejects.toThrow(/bad publisher/);
    expect(await apply(owner, { delivery: 'account', email_freq: 'never' })).toBe('ok');
    const id = await emailPublisher({ contact_email: 'mail@mail.example' });
    await expect(call(admin, 'staff_edit_publisher', [id, JSON.stringify({ email_freq: 'never' })])).rejects.toThrow(/bad publisher/);
  });

  it('გამოწერაგაუქმებული მეილით მიმღები: გუნდი მაინც ასწორებს; „გააგრძელე“ ისევ კვირაში ერთ მეილს რთავს და თამაშს აგზავნის', async () => {
    const id = await emailPublisher();
    const p1 = await pitch();
    await decidePitch(p1);
    const [{ manage_token: tok }] = await digest();
    expect(await call(null, 'manage_by_token', [tok, 'unsubscribe', null])).toMatchObject({ email_freq: 'never', paused: true });
    await call(admin, 'staff_edit_publisher', [id, JSON.stringify({ about: 'შესწორებული' })]);
    expect(await one('select about, email_freq from public.publishers where id = $1', [id])).toEqual({ about: 'შესწორებული', email_freq: 'never' });
    const p2 = await pitch(dev, { game: 'quiet-tale' });
    await call(admin, 'staff_edit_publisher', [id, JSON.stringify({ genres: ['Puzzle', 'Narrative'] })]);
    await decidePitch(p2);
    expect(await deliveries(p2)).toEqual([]);
    expect(await call(null, 'manage_by_token', [tok, 'resume', null])).toMatchObject({ email_freq: 'weekly', paused: false });
    expect((await deliveries(p2)).map((d) => d.name)).toEqual(['Realfox Publishing']);
  });
});

describe('განაცხადი და კაბინეტი: გაჟონვის გარეშე', () => {
  it('წევრის ზღვარი მეილის შემოწმებამდეა და ჩუმია: ზღვარზე დაკავებული და ახალი მეილი ერთნაირ პასუხს იღებს', async () => {
    expect(await apply(member, { contact_email: 'a1@x.example' })).toBe('ok');
    expect(await apply(member, { contact_email: 'a2@x.example' })).toBe('ok');
    // ორი განსახილველი: მესამე ჩუმად არ იქმნება, საკუთარ მეილზეც 'exists' აღარ ბრუნდება.
    expect(await apply(member, { contact_email: 'a3@x.example' })).toBe('ok');
    expect(await apply(member, { contact_email: 'a1@x.example' })).toBe('ok');
    expect(await pubId('a3@x.example')).toBeUndefined();
    expect((await one('select count(*)::int as n from public.publishers where applicant_id = $1', [member])).n).toBe(2);
  });

  it('მფლობელი მეილს ვერ ცვლის (ჩუმად იგნორდება), ტელეფონს ცვლის; გუნდის შესწორებაში დაკავებული მეილი → email in use', async () => {
    const id = await accountPublisher(owner);
    await call(owner, 'update_my_publisher', [JSON.stringify({ contact_email: 'stolen@other.example', contact_phone: '+995 555 000 000' })]);
    expect(await one('select contact_email, contact_phone from public.publishers where id = $1', [id])).toEqual({ contact_email: 'pitch@realfox.example', contact_phone: '+995 555 000 000' });
    expect((await log('publisher_edit'))[0].detail.fields).toEqual(['contact_phone']);
    const other = await emailPublisher({ name: 'Otherfox', contact_email: 'hi@otherfox.example' });
    await expect(call(admin, 'staff_edit_publisher', [other, JSON.stringify({ contact_email: 'PITCH@realfox.example' })])).rejects.toThrow(/email in use/);
    await call(admin, 'staff_edit_publisher', [other, JSON.stringify({ contact_email: 'new@otherfox.example' })]);
    expect((await one('select contact_email from public.publishers where id = $1', [other])).contact_email).toBe('new@otherfox.example');
  });

  it('გუნდი საკუთარ გამომცემელს ვერ ასწორებს; საკუთარი სტუდიის pitch-ს ვერ წყვეტს, თუნდაც ავტორი არ იყოს', async () => {
    const own = await accountPublisher(admin, { contact_email: 'boss@admin.example' }).catch(() => null);
    expect(own).toBeNull(); // საკუთარს ვერც ამტკიცებს
    const ownId = await pubId('boss@admin.example');
    await expect(call(admin, 'staff_edit_publisher', [ownId, JSON.stringify({ about: 'x' })])).rejects.toThrow(/not yourself/);
    await call(admin2, 'staff_edit_publisher', [ownId, JSON.stringify({ about: 'x' })]);
    await t.admin(`update public.profiles set role = 'admin' where id = $1`, [mate]);
    const id = await pitch(dev); // ავტორი dev, mate იმავე სტუდიაშია
    await expect(decidePitch(id, 'approved', '', [], mate)).rejects.toThrow(/not yourself/);
    await expect(decidePitch(id, 'returned', 'შენიშვნა', [], mate)).rejects.toThrow(/not yourself/);
    expect(await decidePitch(id)).toBe(0);
  });
});

describe('ანგარიშის წაშლა', () => {
  it('pitch, მიწოდებები და „ერთხელ, სამუდამოდ“ რჩება; პასუხი და გუნდის სია არ ტყდება', async () => {
    const realfox = await emailPublisher();
    const id = await pitch(dev);
    await decidePitch(id);
    const [{ items: [{ token }] }] = await digest();
    await t.admin('delete from auth.users where id = $1', [dev]);
    expect(await one('select user_id, status from public.pitches where id = $1', [id])).toEqual({ user_id: null, status: 'live' });
    expect(await call(null, 'answer_by_token', [token, 'more_info', '', ''])).toBe('ok');
    const staff = await rows(admin, 'staff_pitches');
    expect(staff.find((x) => x.id === id)).toMatchObject({ user_id: null, username: null });
    // თანაგუნდელი ამოიღებს და თავიდან აგზავნის: იმავე გამომცემელთან აღარ მიდის.
    await call(mate, 'withdraw_pitch', [id]);
    const again = await pitch(mate);
    expect(await decidePitch(again)).toBe(0);
    expect((await one('select count(*)::int as n from public.pitch_deliveries where publisher_id = $1', [realfox])).n).toBe(1);
  });
});

describe('pitch deck: სტუდიის წევრები', () => {
  it('სტუდიის წევრი ხედავს თამაშის pitch-ის deck-ს; სხვა სტუდიის წევრი ვერა', async () => {
    const path = `${dev}/${randomUUID()}.pdf`;
    await put(dev, path);
    expect(await visible(mate, path)).toBe(false); // ჯერ pitch-ში არ არის
    await pitch(dev, { deck: path, build: '' });
    expect(await visible(mate, path)).toBe(true);
    await call(member, 'claim_studio', ['abelix', 'სტუდიის დამფუძნებელი ვარ; მოგწერთ სტუდიის მეილიდან.']);
    const cid = (await one('select id from public.studio_claims where user_id = $1', [member])).id;
    await call(admin, 'decide_studio_claim', [cid, 'approved', '']);
    expect(await visible(member, path)).toBe(false);
  });
});

describe('გასაღებების მოვლა', () => {
  it('sweep შლის ვადაგასულს; ახალი მართვის გასაღები ძველს შლის; digest_drop ასუფთავებს და ათვლას იწყებს', async () => {
    const realfox = await emailPublisher();
    await call(admin, 'staff_edit_publisher', [realfox, JSON.stringify({ email_freq: 'each' })]);
    const id = await pitch();
    await decidePitch(id);
    const [first] = await digest();
    expect((await t.admin(`select kind, count(*)::int as n from public.pub_tokens group by kind order by kind`)).rows).toEqual([{ kind: 'answer', n: 1 }, { kind: 'manage', n: 1 }]);
    // სკრიპტმა მეილი ვერ ააწყო: გასაღებები იშლება და იმავე დღეს თავიდან აღარ გაიცემა (each = დღეში ერთხელ მაქსიმუმ).
    for (const who of [null, member, admin]) await expect(call(who, 'digest_drop', [realfox]), String(who)).rejects.toThrow(/permission denied/);
    expect(await call(SERVICE, 'digest_drop', [realfox])).toBe(1);
    expect(await digest(false)).toEqual([]);
    expect((await call(null, 'manage_by_token', [first.manage_token, 'status', null])).state).toBe('ok');
    // დღის შემდეგ ისევ: ახალი მართვის გასაღები ძველს აუქმებს.
    await t.admin(`update public.publishers set last_digest_at = now() - interval '1 day' where id = $1`, [realfox]);
    const [second] = await digest();
    expect(second.manage_token).not.toBe(first.manage_token);
    expect(await call(null, 'manage_by_token', [first.manage_token, 'status', null])).toEqual({ state: 'invalid' });
    expect((await call(null, 'manage_by_token', [second.manage_token, 'status', null])).state).toBe('ok');
    await t.admin(`update public.pub_tokens set expires_at = now() - interval '1 minute' where kind = 'answer'`);
    await call(SERVICE, 'publisher_sweep');
    expect((await t.admin(`select kind from public.pub_tokens`)).rows).toEqual([{ kind: 'manage' }]);
  });

  it('ერთდროული ჩაწერები რიგში დგება (advisory lock)', async () => {
    const src = async (fn) => (await one(`select prosrc from pg_proc where proname = $1`, [fn])).prosrc;
    expect(await src('apply_publisher')).toMatch(/pg_advisory_xact_lock[\s\S]*contact_email[\s\S]*publisher_slug[\s\S]*pub_free_slug/);
    expect(await src('submit_pitch')).toMatch(/pg_advisory_xact_lock\(hashtextextended\('submit_pitch:user:'[\s\S]*'submit_pitch:game:'/);
  });
});
