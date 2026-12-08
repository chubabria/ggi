// ჯილდოების წესები ბაზაში: ვინ ამატებს, ვინ იღებს, როგორ ტარდება გათამაშება, ვის რა უჩანს.
import { describe, it, expect, beforeEach } from 'vitest';
import { createDb } from './helpers.js';

let t, alice, bob, carol, mod, admin;
const call = async (user, fn, params = []) => (await t.as(user, `select public.${fn}(${params.map((_, i) => `$${i + 1}`).join(', ')}) as r`, params)).rows[0].r;
const list = async (user = null) => (await t.as(user, 'select * from public.reward_list()')).rows;
const one = async (id, user = null) => (await list(user)).find((r) => r.id === id);
const mine = async (user) => (await t.as(user, 'select * from public.my_rewards()')).rows;
const give = (user, pts, ago = '0 days') =>
  t.admin(`insert into public.point_awards (user_id, points, reason, created_at) values ($1, $2, 'ტესტი', now() - $3::interval)`, [user, pts, ago]);
const log = async (action) => (await t.admin('select action, actor_id, detail from public.mod_log where action = $1 order by id', [action])).rows;
const create = (over = {}, by = admin) => {
  const r = { title: 'Hellven-ის Steam გასაღები', description: 'სრული თამაში', sponsor: 'Studio X', kind: 'claim', quantity: 2, min_points: 0, min_month: 0, note: 'გააქტიურე Steam-ში', closes: null, ...over };
  return call(by, 'create_reward', [r.title, r.description, r.sponsor, r.kind, r.quantity, r.min_points, r.min_month, r.note, r.closes]);
};
const codes = (id, arr, by = admin) => call(by, 'add_reward_codes', [id, arr]);

beforeEach(async () => {
  t = await createDb();
  [alice, bob, carol, mod, admin] = await Promise.all([t.signUp(), t.signUp(), t.signUp(), t.signUp(), t.signUp()]);
  for (const [id, name] of [[alice, 'alice'], [bob, 'bob'], [carol, 'carol'], [mod, 'mod_one'], [admin, 'admin_one']]) await t.admin('update public.profiles set username = $2 where id = $1', [id, name]);
  await t.admin(`update public.profiles set role = 'moderator' where id = $1`, [mod]);
  await t.admin(`update public.profiles set role = 'admin' where id = $1`, [admin]);
});

describe('უფლებები', () => {
  it('ცხრილებს პირდაპირ ვერავინ კითხულობს და ვერ წერს, გუნდიც კი', async () => {
    const id = await create();
    for (const who of [null, alice, mod, admin]) {
      for (const table of ['rewards', 'reward_entries', 'reward_wins', 'reward_codes']) {
        await expect(t.as(who, `select * from public.${table}`), table).rejects.toThrow(/permission denied/);
      }
      await expect(t.as(who, `update public.rewards set status = 'open'`)).rejects.toThrow(/permission denied/);
      await expect(t.as(who, 'insert into public.reward_wins (reward_id, user_id) values ($1, $2)', [id, alice])).rejects.toThrow(/permission denied/);
      await expect(t.as(who, 'insert into public.reward_entries (reward_id, user_id) values ($1, $2)', [id, alice])).rejects.toThrow(/permission denied/);
    }
  });

  it('სტუმარი ხედავს სიას, მაგრამ ვერაფერს იღებს და ვერაფერს მართავს', async () => {
    const id = await create();
    expect(await list(null)).toHaveLength(1);
    for (const sql of ['select public.claim_reward($1)', 'select public.enter_reward($1)', 'select public.leave_reward($1)', 'select public.draw_reward($1)', 'select public.end_reward($1)']) {
      await expect(t.as(null, sql, [id]), sql).rejects.toThrow(/permission denied/);
    }
    await expect(t.as(null, 'select * from public.my_rewards()')).rejects.toThrow(/permission denied/);
    await expect(t.as(null, 'select * from public.staff_rewards()')).rejects.toThrow(/permission denied/);
    await expect(t.as(null, 'select public.add_reward_codes($1, $2)', [id, ['K']])).rejects.toThrow(/permission denied/);
  });

  it('წევრი და მოდერატორი ჯილდოებს ვერ მართავენ', async () => {
    const id = await create({ kind: 'raffle' });
    await call(alice, 'enter_reward', [id]);
    for (const who of [alice, mod]) {
      await expect(create({}, who)).rejects.toThrow(/forbidden/);
      await expect(codes(id, ['K'], who)).rejects.toThrow(/forbidden/);
      await expect(call(who, 'draw_reward', [id])).rejects.toThrow(/forbidden/);
      await expect(call(who, 'end_reward', [id])).rejects.toThrow(/forbidden/);
      await expect(t.as(who, 'select * from public.staff_rewards()')).rejects.toThrow(/forbidden/);
    }
    expect((await one(id)).status).toBe('open');
  });

  it('შიდა დამხმარე ფუნქციებს საიტიდან ვერავინ იძახებს', async () => {
    const id = await create();
    await codes(id, ['SECRET-1']);
    for (const who of [null, alice, admin]) {
      await expect(t.as(who, 'select public.reward_take_code($1)', [id])).rejects.toThrow(/permission denied/);
      await expect(t.as(who, 'select public.reward_gate(0, 0, $1)', [alice])).rejects.toThrow(/permission denied/);
    }
  });
});

describe('ჯილდოს დამატება', () => {
  it('ადმინი ამატებს; საჯარო სიაში ჩანს მხოლოდ საჯარო ველები', async () => {
    const id = await create({ min_points: 75, min_month: 10 });
    const r = await one(id);
    expect(r).toMatchObject({ title: 'Hellven-ის Steam გასაღები', description: 'სრული თამაში', sponsor: 'Studio X', kind: 'claim', quantity: 2,
      min_points: 75, min_month: 10, status: 'open', entrants: 0, taken: 0, winners: [], mine: null, ended_at: null });
    expect(Object.keys(r)).not.toContain('winner_note');
    expect(Object.keys(r)).not.toContain('created_by');
    expect(await log('reward_create')).toEqual([{ action: 'reward_create', actor_id: admin, detail: { reward: 'Hellven-ის Steam გასაღები', kind: 'claim', quantity: 2 } }]);
  });

  it('ცარიელი სპონსორი null-ია; სათაური იჭრება', async () => {
    const id = await create({ title: '  ბეტაზე წვდომა  ', sponsor: '  ' });
    expect(await one(id)).toMatchObject({ title: 'ბეტაზე წვდომა', sponsor: null });
  });

  it('არასწორი მონაცემი არ ინახება', async () => {
    const future = new Date(Date.now() + 864e5).toISOString();
    const bad = [{ title: 'ab' }, { title: null }, { title: 'x'.repeat(81) }, { kind: 'shop' }, { kind: null }, { quantity: 0 }, { quantity: 501 }, { quantity: null },
      { min_points: -1 }, { min_month: -5 }, { description: 'x'.repeat(601) }, { note: 'x'.repeat(401) }, { sponsor: 'x' }, { closes: new Date(Date.now() - 1000).toISOString() }];
    for (const over of bad) await expect(create(over), JSON.stringify(over).slice(0, 40)).rejects.toThrow(/bad reward/);
    expect(await list()).toEqual([]);
    expect(await log('reward_create')).toEqual([]);
    expect(await create({ closes: future })).toMatch(/^[0-9a-f-]{36}$/);
  });
});

describe('გასაღებები', () => {
  it('ემატება გაწმენდილი და უნიკალური; ჟურნალში მხოლოდ რაოდენობაა', async () => {
    const id = await create({ quantity: 3 });
    expect(await codes(id, ['  AAAA-1 ', 'BBBB-2', '', '   ', 'AAAA-1'])).toBe(2);
    expect(await codes(id, ['BBBB-2', 'CCCC-3'])).toBe(1); // გამეორებული არ ორმაგდება
    expect((await t.admin('select code from public.reward_codes order by id')).rows.map((r) => r.code)).toEqual(['AAAA-1', 'BBBB-2', 'CCCC-3']);
    const entries = await log('reward_codes');
    expect(entries.map((e) => e.detail)).toEqual([{ reward: 'Hellven-ის Steam გასაღები', added: 2 }, { reward: 'Hellven-ის Steam გასაღები', added: 1 }]);
    expect((await t.admin(`select count(*)::int as n from public.mod_log where detail::text ~ 'AAAA|BBBB|CCCC'`)).rows[0].n).toBe(0);
  });

  it('რაოდენობაზე მეტი გასაღები არ მიიღება, უკვე გაცემულის ჩათვლით', async () => {
    const id = await create({ quantity: 2 });
    await expect(codes(id, ['A1', 'B2', 'C3'])).rejects.toThrow(/too many codes/);
    await codes(id, ['A1']);
    await call(alice, 'claim_reward', [id]);
    await expect(codes(id, ['B2', 'C3'])).rejects.toThrow(/too many codes/);
    expect(await codes(id, ['B2'])).toBe(1);
  });

  it('ცარიელი სია, ზედმეტად გრძელი გასაღები, უცნობი ან დასრულებული ჯილდო', async () => {
    const id = await create();
    for (const arr of [[], ['', '  '], null, ['x'.repeat(201)]]) await expect(codes(id, arr)).rejects.toThrow(/bad code/);
    await expect(codes('00000000-0000-4000-8000-000000000000', ['A'])).rejects.toThrow(/not found/);
    await call(admin, 'end_reward', [id]);
    await expect(codes(id, ['A'])).rejects.toThrow(/already ended/);
  });

  it('გასაღები არც საჯარო სიაში ჩანს, არც გუნდის სიაში: მხოლოდ რაოდენობა', async () => {
    const id = await create();
    await codes(id, ['TOP-SECRET-KEY']);
    const staff = (await t.as(admin, 'select * from public.staff_rewards()')).rows;
    expect(staff).toHaveLength(1);
    expect(staff[0]).toMatchObject({ id, codes_free: 1, taken: 0, entrants: 0, winner_note: 'გააქტიურე Steam-ში' });
    expect(JSON.stringify(staff) + JSON.stringify(await list(admin))).not.toContain('TOP-SECRET-KEY');
  });
});

describe('ჯილდოს აღება (claim)', () => {
  it('წევრი იღებს: გასაღებს და მითითებას მხოლოდ თვითონ ხედავს, სახელი საჯაროა', async () => {
    const id = await create();
    await codes(id, ['KEY-ONE', 'KEY-TWO']);
    expect(await call(alice, 'claim_reward', [id])).toBe('ok');
    expect(await mine(alice)).toMatchObject([{ reward_id: id, title: 'Hellven-ის Steam გასაღები', sponsor: 'Studio X', kind: 'claim', code: 'KEY-ONE', note: 'გააქტიურე Steam-ში' }]);
    expect(await mine(bob)).toEqual([]);
    expect(await one(id, alice)).toMatchObject({ taken: 1, mine: 'won', status: 'open', winners: [{ username: 'alice', display_name: null }] });
    expect((await one(id, bob)).mine).toBeNull();
    expect((await one(id, null)).mine).toBeNull();
    expect(JSON.stringify(await list(bob))).not.toContain('KEY-');
  });

  it('ერთ წევრს ერთი; ყველა გასაღები ერთხელ გაიცემა; მარაგის ამოწურვაზე ჯილდო იხურება', async () => {
    const id = await create();
    await codes(id, ['KEY-ONE', 'KEY-TWO']);
    await call(alice, 'claim_reward', [id]);
    expect(await call(alice, 'claim_reward', [id])).toBe('already');
    expect(await call(bob, 'claim_reward', [id])).toBe('ok');
    expect((await mine(bob))[0].code).toBe('KEY-TWO');
    expect((await t.admin('select count(*)::int as n from public.reward_codes')).rows[0].n).toBe(0);
    const r = await one(id);
    expect(r).toMatchObject({ status: 'done', taken: 2 });
    expect(r.ended_at).not.toBeNull();
    expect(await call(carol, 'claim_reward', [id])).toBe('closed');
    expect(await mine(carol)).toEqual([]);
  });

  it('გასაღების გარეშე ჯილდო: გამარჯვებული ხედავს მითითებას', async () => {
    const id = await create({ title: 'ბეტა-ტესტზე წვდომა', note: 'მოგვწერე ჯგუფში და ჩაგრთავთ' });
    await call(alice, 'claim_reward', [id]);
    expect(await mine(alice)).toMatchObject([{ code: null, note: 'მოგვწერე ჯგუფში და ჩაგრთავთ' }]);
  });

  it('დონის ზღვარი: საკმარისი ქულის გარეშე არ გაიცემა', async () => {
    const id = await create({ min_points: 25 });
    await give(alice, 24);
    expect(await call(alice, 'claim_reward', [id])).toBe('points');
    await give(alice, 1);
    expect(await call(alice, 'claim_reward', [id])).toBe('ok');
  });

  it('თვის აქტივობის ზღვარი: ძველი ქულა არ ითვლება', async () => {
    const id = await create({ min_month: 10 });
    await give(alice, 500, '40 days');
    expect(await call(alice, 'claim_reward', [id])).toBe('month');
    await give(alice, 10);
    expect(await call(alice, 'claim_reward', [id])).toBe('ok');
  });

  it('ადმინი ვერ იღებს (თვითონ მართავს); მოდერატორი იღებს', async () => {
    const id = await create();
    expect(await call(admin, 'claim_reward', [id])).toBe('staff');
    expect(await call(mod, 'claim_reward', [id])).toBe('ok');
  });

  it('ვადაგასული, უცნობი ან სხვა ტიპის ჯილდო', async () => {
    const id = await create();
    await t.admin(`update public.rewards set closes_at = now() - interval '1 second' where id = $1`, [id]);
    expect(await call(alice, 'claim_reward', [id])).toBe('closed');
    expect(await call(alice, 'claim_reward', ['00000000-0000-4000-8000-000000000000'])).toBe('unknown');
    expect(await call(alice, 'claim_reward', [await create({ kind: 'raffle' })])).toBe('unknown');
    expect(await mine(alice)).toEqual([]);
  });

  it('გამარჯვებულის ანგარიშის წაშლა ადგილს არ ათავისუფლებს; სახელი ქრება', async () => {
    const id = await create({ quantity: 2 });
    await call(alice, 'claim_reward', [id]);
    await t.as(alice, 'select public.delete_my_account()');
    expect(await one(id)).toMatchObject({ taken: 1, winners: [], status: 'open' });
    expect(await call(bob, 'claim_reward', [id])).toBe('ok');
    expect(await call(carol, 'claim_reward', [id])).toBe('closed');
  });
});

describe('გათამაშება (raffle)', () => {
  let id;
  beforeEach(async () => { id = await create({ kind: 'raffle', quantity: 1 }); });

  it('ჩაწერა, განმეორება, ამოწერა; რაოდენობა საჯაროა, ვინ ჩაეწერა, არა', async () => {
    expect(await call(alice, 'enter_reward', [id])).toBe('ok');
    expect(await call(alice, 'enter_reward', [id])).toBe('already');
    expect(await call(bob, 'enter_reward', [id])).toBe('ok');
    expect(await one(id, alice)).toMatchObject({ entrants: 2, taken: 0, winners: [], mine: 'entered' });
    expect((await one(id, carol)).mine).toBeNull();
    expect(JSON.stringify(await one(id, null))).not.toMatch(/alice|bob/);
    expect(await call(alice, 'leave_reward', [id])).toBe(true);
    expect(await call(alice, 'leave_reward', [id])).toBe(false);
    expect(await one(id, alice)).toMatchObject({ entrants: 1, mine: null });
  });

  it('ჩაწერაზეც იგივე ზღვრები მოქმედებს', async () => {
    const hard = await create({ kind: 'raffle', min_points: 75, min_month: 5 });
    expect(await call(alice, 'enter_reward', [hard])).toBe('points');
    await give(alice, 80, '40 days');
    expect(await call(alice, 'enter_reward', [hard])).toBe('month');
    await give(alice, 5);
    expect(await call(alice, 'enter_reward', [hard])).toBe('ok');
    expect(await call(admin, 'enter_reward', [id])).toBe('staff');
    expect(await call(alice, 'enter_reward', [await create()])).toBe('unknown'); // claim ტიპზე ჩაწერა არ არის
    await t.admin(`update public.rewards set closes_at = now() - interval '1 second' where id = $1`, [id]);
    expect(await call(bob, 'enter_reward', [id])).toBe('closed');
  });

  it('გათამაშება: გამარჯვებული ჩაწერილთაგანაა, იღებს გასაღებს, შედეგი საჯაროა და ჟურნალშია', async () => {
    await codes(id, ['RAFFLE-KEY']);
    for (const u of [alice, bob, carol]) await call(u, 'enter_reward', [id]);
    expect(await call(admin, 'draw_reward', [id])).toBe(1);
    const r = await one(id);
    expect(r).toMatchObject({ status: 'done', taken: 1, entrants: 3 });
    expect(r.winners).toHaveLength(1);
    expect(['alice', 'bob', 'carol']).toContain(r.winners[0].username);
    const winner = { alice, bob, carol }[r.winners[0].username];
    expect(await mine(winner)).toMatchObject([{ reward_id: id, kind: 'raffle', code: 'RAFFLE-KEY' }]);
    for (const u of [alice, bob, carol]) {
      expect((await one(id, u)).mine).toBe(u === winner ? 'won' : 'entered');
      if (u !== winner) expect(await mine(u)).toEqual([]);
    }
    expect((await log('reward_draw')).map((e) => e.detail)).toEqual([{ reward: 'Hellven-ის Steam გასაღები', entrants: 3, winners: 1, unused_codes: 0 }]);
  });

  it('გათამაშება ერთხელ ტარდება; მერე ვერც ჩაეწერები, ვერც ამოეწერები', async () => {
    await call(alice, 'enter_reward', [id]);
    await call(admin, 'draw_reward', [id]);
    await expect(call(admin, 'draw_reward', [id])).rejects.toThrow(/already ended/);
    await expect(call(admin, 'end_reward', [id])).rejects.toThrow(/already ended/);
    expect(await call(bob, 'enter_reward', [id])).toBe('closed');
    expect(await call(alice, 'leave_reward', [id])).toBe(false);
    expect((await one(id)).taken).toBe(1);
  });

  it('მონაწილეების გარეშე არ ტარდება; claim ტიპზე არ ეშვება', async () => {
    await expect(call(admin, 'draw_reward', [id])).rejects.toThrow(/no entrants/);
    expect((await one(id)).status).toBe('open');
    await expect(call(admin, 'draw_reward', [await create()])).rejects.toThrow(/not found/);
    await expect(call(admin, 'draw_reward', ['00000000-0000-4000-8000-000000000000'])).rejects.toThrow(/not found/);
  });

  it('პრიზი მეტია, ვიდრე მონაწილე: ყველა იგებს, თითო ერთხელ; ზედმეტი გასაღები იშლება', async () => {
    const big = await create({ kind: 'raffle', quantity: 5 });
    await codes(big, ['K1', 'K2', 'K3', 'K4']);
    for (const u of [alice, bob]) await call(u, 'enter_reward', [big]);
    expect(await call(admin, 'draw_reward', [big])).toBe(2);
    const got = [(await mine(alice))[0].code, (await mine(bob))[0].code].sort();
    expect(got).toEqual(['K1', 'K2']);
    expect((await t.admin('select count(*)::int as n from public.reward_codes')).rows[0].n).toBe(0);
    expect((await log('reward_draw'))[0].detail).toMatchObject({ entrants: 2, winners: 2, unused_codes: 2 });
  });

  it('რამდენიმე პრიზი: გამარჯვებულები განსხვავებულები არიან', async () => {
    const two = await create({ kind: 'raffle', quantity: 2 });
    for (const u of [alice, bob, carol, mod]) await call(u, 'enter_reward', [two]);
    expect(await call(admin, 'draw_reward', [two])).toBe(2);
    const names = (await one(two)).winners.map((w) => w.username);
    expect(new Set(names).size).toBe(2);
  });

  it('ვინც ჩაწერის შემდეგ ადმინი გახდა, გათამაშებაში არ მონაწილეობს', async () => {
    await call(alice, 'enter_reward', [id]);
    await call(bob, 'enter_reward', [id]);
    await t.admin(`update public.profiles set role = 'admin' where id = $1`, [alice]);
    await call(admin, 'draw_reward', [id]);
    expect((await one(id)).winners).toEqual([{ username: 'bob', display_name: null }]);
  });

  it('არჩევანი შემთხვევითია: ბევრ გათამაშებაში ორივე მონაწილე იგებს', async () => {
    const wins = { alice: 0, bob: 0 };
    for (let i = 0; i < 30; i++) {
      const r = await create({ kind: 'raffle', quantity: 1, title: `გათამაშება ${i}` });
      await call(alice, 'enter_reward', [r]);
      await call(bob, 'enter_reward', [r]);
      await call(admin, 'draw_reward', [r]);
      wins[(await one(r)).winners[0].username]++;
    }
    expect(wins.alice + wins.bob).toBe(30);
    expect(wins.alice).toBeGreaterThan(0);
    expect(wins.bob).toBeGreaterThan(0);
  });
});

describe('ჯილდოს დახურვა', () => {
  it('თუ არავის მიუღია, უქმდება: სიაში 30 დღე ჩანს, გასაღებები იშლება', async () => {
    const id = await create({ kind: 'raffle' });
    await codes(id, ['K1']);
    await call(alice, 'enter_reward', [id]);
    expect(await call(admin, 'end_reward', [id])).toBe('cancelled');
    expect(await one(id, alice)).toMatchObject({ status: 'cancelled', taken: 0, mine: 'entered' });
    expect((await t.admin('select count(*)::int as n from public.reward_codes')).rows[0].n).toBe(0);
    expect((await log('reward_end'))[0].detail).toEqual({ reward: 'Hellven-ის Steam გასაღები', status: 'cancelled', unused_codes: 1 });
    await t.admin(`update public.rewards set ended_at = now() - interval '31 days' where id = $1`, [id]);
    expect(await one(id)).toBeUndefined();
  });

  it('თუ ვინმემ უკვე მიიღო, სრულდება: მიღებული რჩება, ახალი აღარ გაიცემა', async () => {
    const id = await create({ quantity: 3 });
    await codes(id, ['K1', 'K2']);
    await call(alice, 'claim_reward', [id]);
    expect(await call(admin, 'end_reward', [id])).toBe('done');
    expect(await call(bob, 'claim_reward', [id])).toBe('closed');
    expect(await mine(alice)).toMatchObject([{ code: 'K1' }]);
    expect(await one(id)).toMatchObject({ status: 'done', taken: 1 });
    await t.admin(`update public.rewards set ended_at = now() - interval '300 days' where id = $1`, [id]);
    expect(await one(id)).toBeDefined(); // დასრულებული (გამარჯვებულებით) არ ქრება
  });
});

describe('სია', () => {
  it('ჯერ ღია ჯილდოები, მერე დასრულებულები ახლიდან ძველისკენ', async () => {
    const a = await create({ title: 'პირველი' });
    const b = await create({ title: 'მეორე' });
    const c = await create({ title: 'მესამე' });
    await t.admin(`update public.rewards set created_at = now() - interval '3 days' where id = $1`, [a]);
    await t.admin(`update public.rewards set created_at = now() - interval '2 days' where id = $1`, [b]);
    await call(admin, 'end_reward', [c]);
    expect((await list()).map((r) => r.title)).toEqual(['მეორე', 'პირველი', 'მესამე']);
  });

  it('ჯილდო ქულას არ ხარჯავს: პროფილის ქულა იგივე რჩება', async () => {
    const id = await create({ min_points: 25 });
    await give(alice, 40);
    await call(alice, 'claim_reward', [id]);
    expect((await t.as(null, 'select points from public.profile_stats where id = $1', [alice])).rows[0].points).toBe(40);
  });
});

describe('მიგრაცია 006 არსებულ ბაზაზე', () => {
  it('ეშვება 005-ის შემდეგ და არსებულ მონაცემებს არ ეხება', async () => {
    const old = await createDb({ upTo: '005_invites.sql' });
    const u = await old.signUp();
    await old.admin(`insert into public.point_awards (user_id, points, reason) values ($1, 7, 'x')`, [u]);
    await expect(old.as(null, 'select * from public.reward_list()')).rejects.toThrow();
    const fs = await import('node:fs');
    await old.db.exec(fs.readFileSync(new URL('../../supabase/migrations/006_rewards.sql', import.meta.url), 'utf8'));
    expect((await old.as(null, 'select * from public.reward_list()')).rows).toEqual([]);
    expect((await old.as(null, 'select points from public.profile_stats where id = $1', [u])).rows[0].points).toBe(7);
  });
});
