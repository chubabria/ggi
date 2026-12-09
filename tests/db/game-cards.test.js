// თამაშის ბარათის განაცხადები ბაზაში: ვინ აგზავნის, რა გადის შემოწმებას, ვინ ამტკიცებს და რას ხედავს სკრიპტი.
import { describe, it, expect, beforeEach } from 'vitest';
import { createDb } from './helpers.js';

let t, dev, mate, other, member, mod, admin, admin2;
const call = async (user, fn, params = []) => (await t.as(user, `select public.${fn}(${params.map((_, i) => `$${i + 1}`).join(', ')}) as r`, params)).rows[0].r;
const rows = async (user, fn, params = []) => (await t.as(user, `select * from public.${fn}(${params.map((_, i) => `$${i + 1}`).join(', ')})`, params)).rows;
const log = async (action) => (await t.admin('select action, actor_id, target_user, detail from public.mod_log where action = $1 order by id', [action])).rows;

const STUDIO = 'anti-gaming';
const CATALOG = { hellven: STUDIO, sunrise: STUDIO, 'drift-king': 'abelix' };
const NOTE = 'სტუდიის დამფუძნებელი ვარ; მოგწერთ სტუდიის ოფიციალური მეილიდან.';
const card = (over = {}) => ({
  name: 'Night Shift', genre: 'Puzzle', platforms: ['Windows', 'Linux'], status: 'in-development', storeUrl: 'https://store.steampowered.com/app/123456/Night_Shift/',
  summary: 'ღამის ცვლაში მარტო რჩები საწყობში და უნდა გაარკვიო, რა ხდება.', summaryEn: 'Alone on a night shift in a warehouse.',
  free: false, priceUnknown: true, ai: 'none', aiNote: '', hideRevenue: false, ...over,
});
const coverOf = (user, n = 1, ext = 'webp') => `${user}/0000000${n}-0000-4000-8000-000000000000.${ext}`;
const put = (user, path) => t.as(user, `insert into storage.objects (bucket_id, name) values ('game-covers', $1)`, [path]);
const submit = (user, over = {}) => {
  const p = { studio: STUDIO, game: 'night-shift', isNew: true, card: card(), cover: coverOf(user), ...over };
  return call(user, 'submit_card', [p.studio, p.game, p.isNew, p.card === null ? null : JSON.stringify(p.card), p.cover]);
};
const approveClaim = async (user, studio = STUDIO) => {
  await call(user, 'claim_studio', [studio, NOTE]);
  const cid = (await t.admin('select id from public.studio_claims where user_id = $1 and studio_slug = $2 order by created_at desc limit 1', [user, studio])).rows[0].id;
  await call(admin, 'decide_studio_claim', [cid, 'approved', '']);
};
const stored = async (sid) => (await t.admin('select * from public.game_cards where id = $1', [sid])).rows[0];

beforeEach(async () => {
  t = await createDb();
  [dev, mate, other, member, mod, admin, admin2] = await Promise.all(Array.from({ length: 7 }, () => t.signUp()));
  for (const [id, name] of [[dev, 'dev_one'], [mate, 'dev_mate'], [other, 'dev_two'], [member, 'member'], [mod, 'mod_one'], [admin, 'admin_one'], [admin2, 'admin_two']]) await t.admin('update public.profiles set username = $2 where id = $1', [id, name]);
  await t.admin(`update public.profiles set role = 'moderator' where id = $1`, [mod]);
  await t.admin(`update public.profiles set role = 'admin' where id = any($1)`, [[admin, admin2]]);
  await call(admin, 'sync_catalog', [JSON.stringify(CATALOG)]);
  await approveClaim(dev);
  await approveClaim(other, 'abelix');
  await put(dev, coverOf(dev));
});

describe('უფლებები', () => {
  it('ცხრილს პირდაპირ ვერავინ კითხულობს და ვერ წერს', async () => {
    await submit(dev);
    for (const who of [null, dev, member, mod, admin]) {
      await expect(t.as(who, 'select * from public.game_cards')).rejects.toThrow(/permission denied/);
      await expect(t.as(who, `update public.game_cards set status = 'approved'`)).rejects.toThrow(/permission denied/);
      await expect(t.as(who, 'delete from public.game_cards')).rejects.toThrow(/permission denied/);
    }
  });

  it('სტუმარი მხოლოდ დამტკიცებულ ბარათებს კითხულობს; დანარჩენი ფუნქციები დაკეტილია', async () => {
    const sid = await submit(dev);
    for (const [fn, params] of [['submit_card', [STUDIO, 'x-game', true, JSON.stringify(card()), null]], ['withdraw_card', [sid]], ['decide_card', [sid, 'approved', '']],
      ['card_clean', [JSON.stringify(card())]], ['can_put_cover', ['x']], ['can_drop_cover', ['x']], ['game_studio', ['hellven']], ['my_covers', []]]) {
      await expect(call(null, fn, params), fn).rejects.toThrow(/permission denied/);
    }
    for (const fn of ['my_cards', 'staff_cards']) await expect(rows(null, fn), fn).rejects.toThrow(/permission denied/);
    expect(await rows(null, 'approved_cards')).toEqual([]);
    // შემოწმების დამხმარე ფუნქციებს წევრიც ვერ იძახებს პირდაპირ.
    for (const fn of ['card_genres', 'card_platforms']) await expect(t.as(dev, `select public.${fn}()`), fn).rejects.toThrow(/permission denied/);
    await expect(call(dev, 'card_clean', [JSON.stringify(card())])).rejects.toThrow(/permission denied/);
    await expect(call(dev, 'game_studio', ['hellven'])).rejects.toThrow(/permission denied/);
  });
});

describe('ყდის ატვირთვა', () => {
  it('მხოლოდ დადასტურებული დეველოპერი, საკუთარ საქაღალდეში, სწორი სახელით', async () => {
    await put(dev, coverOf(dev, 2, 'jpg'));
    await put(dev, coverOf(dev, 3, 'png'));
    for (const bad of [coverOf(other, 4), `${dev}/cover.webp`, coverOf(dev, 5, 'gif'), coverOf(dev, 5, 'svg'), `${dev}/../${coverOf(dev, 5)}`, '0000000a-0000-4000-8000-000000000000.webp']) {
      await expect(put(dev, bad), bad).rejects.toThrow(/row-level security/);
    }
    await expect(put(member, coverOf(member))).rejects.toThrow(/row-level security/); // სტუდია არ აქვს
    await expect(put(mod, coverOf(mod))).rejects.toThrow(/row-level security/);
    await call(mate, 'claim_studio', [STUDIO, NOTE]);
    await expect(put(mate, coverOf(mate))).rejects.toThrow(/row-level security/); // მოთხოვნა ჯერ განიხილება
    await expect(t.as(null, `insert into storage.objects (bucket_id, name) values ('game-covers', $1)`, [coverOf(dev, 6)])).rejects.toThrow(/row-level security/);
  });

  it('დღეში მაქსიმუმ 20 ფაილი; კალათის ზღვრები Storage-ს აქვს', async () => {
    await t.admin(`insert into storage.objects (bucket_id, name, owner_id) select 'game-covers', 'n/' || g, $1 from generate_series(1, 18) g`, [dev]);
    await t.admin(`insert into storage.objects (bucket_id, name, owner_id, created_at) select 'game-covers', 'old/' || g, $1, now() - interval '25 hours' from generate_series(1, 40) g`, [dev]);
    await put(dev, coverOf(dev, 2)); // მე-20
    await expect(put(dev, coverOf(dev, 3))).rejects.toThrow(/row-level security/);
    const b = (await t.admin(`select public, file_size_limit, allowed_mime_types from storage.buckets where id = 'game-covers'`)).rows[0];
    expect(b).toEqual({ public: true, file_size_limit: 1048576, allowed_mime_types: ['image/jpeg', 'image/png', 'image/webp'] });
  });

  it('სიაში ხედავს და შლის ამტვირთავი საკუთარს, ადმინი ნებისმიერს', async () => {
    const seen = async (who) => (await t.as(who, `select name from storage.objects where bucket_id = 'game-covers'`)).rows.length;
    expect(await seen(dev)).toBe(1);
    expect(await seen(other)).toBe(0);
    expect(await seen(mod)).toBe(0);
    expect(await seen(admin)).toBe(1);
    expect((await t.as(other, `delete from storage.objects where bucket_id = 'game-covers'`)).affectedRows).toBe(0);
    expect((await t.as(dev, `delete from storage.objects where bucket_id = 'game-covers'`)).affectedRows).toBe(1);
  });
});

describe('ბარათის შემოწმება', () => {
  it('სწორი ბარათი ინახება გასუფთავებული: მოჭრილი ჰარები, პლატფორმები სიის რიგით, ზედმეტი ველების გარეშე', async () => {
    const sid = await submit(dev, { card: { ...card({ name: '  Night Shift ', platforms: ['Linux', 'Windows'], ai: 'none', aiNote: 'არ უნდა დარჩეს' }), image: 'https://evil.example/x.png', studio: 'abelix', developer: 'სხვა', added: '2020-01-01', source: 'x' } });
    const row = await stored(sid);
    expect(row.card).toEqual(card());
    expect(row).toMatchObject({ user_id: dev, studio_slug: STUDIO, kind: 'new', game_slug: 'night-shift', cover: coverOf(dev), status: 'pending' });
  });

  it('არასავალდებულო ველები: ცარიელი ინგლისური აღწერა, AI-ის ახსნა მხოლოდ „გამოიყენეს“-ზე', async () => {
    const sid = await submit(dev, { card: { name: 'Night Shift', genre: 'Puzzle', platforms: ['Web'], status: 'released', storeUrl: 'https://studio.itch.io/night', summary: 'ა'.repeat(20) } });
    expect((await stored(sid)).card).toEqual({ name: 'Night Shift', genre: 'Puzzle', platforms: ['Web'], status: 'released', storeUrl: 'https://studio.itch.io/night',
      summary: 'ა'.repeat(20), summaryEn: '', free: false, priceUnknown: false, ai: '', aiNote: '', hideRevenue: false });
    await submit(dev, { card: card({ ai: 'used', aiNote: ' კონცეპტ არტი ' }) });
    expect((await stored(sid)).card).toMatchObject({ ai: 'used', aiNote: 'კონცეპტ არტი' });
  });

  it.each([
    ['სახელი მოკლეა', { name: 'ა' }], ['სახელი გრძელია', { name: 'ა'.repeat(81) }], ['სახელი ტექსტი არ არის', { name: 5 }], ['სახელი ცარიელია', { name: '   ' }],
    ['სახელში ახალი ხაზია', { name: 'Night\nShift' }], ['უცნობი ჟანრი', { genre: 'MMO' }], ['ჟანრი არ არის', { genre: undefined }],
    ['უცნობი მდგომარეობა', { status: 'cancelled' }], ['ბმული http-ია', { storeUrl: 'http://store.steampowered.com/app/1' }], ['ბმულში ჰარია', { storeUrl: 'https://x.example/a b' }],
    ['ბმულში ბრჭყალია', { storeUrl: 'https://x.example/"onload' }], ['ბმული javascript-ია', { storeUrl: 'javascript:alert(1)' }], ['ბმული გრძელია', { storeUrl: `https://x.example/${'a'.repeat(300)}` }],
    ['აღწერა მოკლეა', { summary: 'მოკლე' }], ['აღწერა გრძელია', { summary: 'ა'.repeat(301) }], ['აღწერაში ახალი ხაზია', { summary: `${'ა'.repeat(30)}\n---\nstatus: x` }],
    ['ინგლისური აღწერა მოკლეა', { summaryEn: 'short' }], ['ინგლისური აღწერა გრძელია', { summaryEn: 'a'.repeat(301) }],
    ['უფასოც და ფასი უცნობიც', { free: true, priceUnknown: true }], ['free ტექსტია', { free: 'true' }], ['hideRevenue რიცხვია', { hideRevenue: 1 }],
    ['უცნობი AI ნიშანი', { ai: 'maybe' }], ['AI-ის ახსნა გრძელია', { ai: 'used', aiNote: 'ა'.repeat(201) }],
    ['პლატფორმა არ არის', { platforms: [] }], ['პლატფორმები სია არ არის', { platforms: 'Windows' }], ['უცნობი პლატფორმა', { platforms: ['Windows', 'Amiga'] }],
    ['პლატფორმა მეორდება', { platforms: ['Windows', 'Windows'] }], ['პლატფორმა ტექსტი არ არის', { platforms: [1] }], ['პლატფორმები აკლია', { platforms: undefined }],
  ])('არ გადის: %s', async (_name, over) => {
    await expect(submit(dev, { card: card(over) })).rejects.toThrow(/bad card/);
  });

  it('ბარათი ობიექტი უნდა იყოს', async () => {
    for (const bad of [null, [], 'x', 5]) await expect(submit(dev, { card: bad })).rejects.toThrow(/bad card|forbidden/);
    expect((await t.admin('select count(*)::int as n from public.game_cards')).rows[0].n).toBe(0);
  });
});

describe('ახალი თამაში', () => {
  it('აგზავნის მხოლოდ სტუდიის დადასტურებული დეველოპერი', async () => {
    await put(other, coverOf(other));
    for (const who of [member, mod, admin]) await expect(submit(who, { cover: null })).rejects.toThrow(/forbidden/);
    await expect(submit(other, { cover: coverOf(other) })).rejects.toThrow(/forbidden/); // სხვა სტუდიის დეველოპერი
    await call(mate, 'claim_studio', [STUDIO, NOTE]);
    await expect(submit(mate, { cover: null })).rejects.toThrow(/forbidden/); // განსახილველი მოთხოვნა არ კმარა
    for (const over of [{ studio: null }, { game: null }, { isNew: null }, { studio: 'no-such' }]) await expect(submit(dev, over)).rejects.toThrow(/forbidden/);
    expect(await submit(dev)).toMatch(/^[0-9a-f-]{36}$/);
  });

  it('მისამართი: ფორმა, სიგრძე და დაკავებული', async () => {
    for (const bad of ['Night-Shift', 'night shift', '-night', 'night-', 'night--shift', 'a', 'a'.repeat(61), 'ღამე', '../x']) await expect(submit(dev, { game: bad }), bad).rejects.toThrow(/bad slug/);
    await expect(submit(dev, { game: 'hellven' })).rejects.toThrow(/slug taken/); // კატალოგშია (თავისიც კი: ეს შესწორებაა და არა ახალი)
    await expect(submit(dev, { game: 'drift-king' })).rejects.toThrow(/slug taken/);
    await put(other, coverOf(other));
    await call(other, 'submit_card', ['abelix', 'night-shift', true, JSON.stringify(card()), coverOf(other)]);
    await expect(submit(dev)).rejects.toThrow(/slug taken/); // სხვა სტუდიამ უკვე მოითხოვა
    expect(await submit(dev, { game: 'night-shift-2' })).toBeTruthy();
  });

  it('ყდა სავალდებულოა, თავისი უნდა იყოს და კალათაში უნდა იდოს', async () => {
    await expect(submit(dev, { cover: null })).rejects.toThrow(/cover required/);
    await expect(submit(dev, { cover: coverOf(dev, 9) })).rejects.toThrow(/bad cover/); // არ ატვირთულა
    await put(other, coverOf(other));
    await expect(submit(dev, { cover: coverOf(other) })).rejects.toThrow(/bad cover/); // სხვისია
    for (const bad of ['https://evil.example/x.webp', `${dev}/x.webp`, `../${coverOf(dev)}`]) await expect(submit(dev, { cover: bad })).rejects.toThrow(/bad cover/);
  });

  it('იმავე თამაშზე ხელახლა გაგზავნა განსახილველს ანაცვლებს; თანაგუნდელსაც შეუძლია', async () => {
    const sid = await submit(dev);
    expect(await submit(dev, { card: card({ name: 'Night Shift 2' }), cover: null })).toBe(sid); // ყდა რჩება
    expect(await stored(sid)).toMatchObject({ cover: coverOf(dev), user_id: dev });
    expect((await stored(sid)).card.name).toBe('Night Shift 2');
    await approveClaim(mate);
    await put(mate, coverOf(mate));
    expect(await submit(mate, { cover: coverOf(mate) })).toBe(sid);
    expect(await stored(sid)).toMatchObject({ cover: coverOf(mate), user_id: mate });
    expect((await t.admin('select count(*)::int as n from public.game_cards')).rows[0].n).toBe(1);
  });

  it('ზღვარი: ერთდროულად 10 განსახილველი', async () => {
    for (let i = 0; i < 10; i++) await submit(dev, { game: `game-${i}` });
    await expect(submit(dev, { game: 'game-10' })).rejects.toThrow(/too many cards/);
    expect(await submit(dev, { game: 'game-3', card: card({ name: 'შესწორებული' }) })).toBeTruthy(); // არსებულის ჩანაცვლება ზღვარში არ ითვლება
  });

  it('ზღვარი: დღეში 20 განაცხადი', async () => {
    await t.admin(`insert into public.game_cards (user_id, studio_slug, kind, game_slug, card, cover, status, decided_at)
      select $1, $2, 'new', 'old-' || g, '{}', 'x', 'rejected', now() from generate_series(1, 20) g`, [dev, STUDIO]);
    await expect(submit(dev)).rejects.toThrow(/too many cards/);
    await t.admin(`update public.game_cards set created_at = now() - interval '25 hours'`);
    expect(await submit(dev)).toBeTruthy();
  });
});

describe('არსებული თამაშის შესწორება', () => {
  const edit = (user, over = {}) => submit(user, { game: 'hellven', isNew: false, cover: null, ...over });

  it('მხოლოდ თავისი სტუდიის თამაშზე; ყდა არასავალდებულოა', async () => {
    const sid = await edit(dev);
    expect(await stored(sid)).toMatchObject({ kind: 'edit', game_slug: 'hellven', cover: null, studio_slug: STUDIO });
    await expect(edit(dev, { game: 'drift-king' })).rejects.toThrow(/forbidden/);
    await expect(edit(dev, { game: 'not-in-catalog' })).rejects.toThrow(/forbidden/);
    await expect(edit(other, { studio: 'abelix' })).rejects.toThrow(/forbidden/); // hellven abelix-ის არ არის
    await expect(edit(member)).rejects.toThrow(/forbidden/);
    expect(await edit(dev, { game: 'sunrise', cover: coverOf(dev) })).toBeTruthy();
  });

  it('უფლების გაუქმების შემდეგ ვეღარ აგზავნის', async () => {
    const cid = (await t.admin('select id from public.studio_claims where user_id = $1', [dev])).rows[0].id;
    await call(admin, 'decide_studio_claim', [cid, 'revoked', 'სტუდიიდან წავიდა']);
    await expect(edit(dev)).rejects.toThrow(/forbidden/);
    await expect(put(dev, coverOf(dev, 2))).rejects.toThrow(/row-level security/);
  });
});

describe('ჩემი ბარათები და გაუქმება', () => {
  it('ხედავს საკუთარს და თავისი სტუდიისას; სხვა სტუდია და უბრალო წევრი ვერაფერს', async () => {
    const sid = await submit(dev);
    await approveClaim(mate);
    const mine = await rows(dev, 'my_cards');
    expect(mine).toHaveLength(1);
    expect(mine[0]).toMatchObject({ id: sid, studio_slug: STUDIO, kind: 'new', game_slug: 'night-shift', status: 'pending', reason: '', mine: true, cover: coverOf(dev) });
    expect(mine[0].card.name).toBe('Night Shift');
    expect((await rows(mate, 'my_cards'))[0]).toMatchObject({ id: sid, mine: false });
    for (const who of [other, member, mod]) expect(await rows(who, 'my_cards')).toEqual([]);
  });

  it('აუქმებს მხოლოდ ავტორი და მხოლოდ განსახილველს', async () => {
    const sid = await submit(dev);
    await approveClaim(mate);
    expect(await call(mate, 'withdraw_card', [sid])).toBe(false);
    expect(await call(other, 'withdraw_card', [sid])).toBe(false);
    expect(await call(dev, 'withdraw_card', [sid])).toBe(true);
    expect(await rows(dev, 'my_cards')).toEqual([]);
    const again = await submit(dev);
    await call(admin, 'decide_card', [again, 'approved', '']);
    expect(await call(dev, 'withdraw_card', [again])).toBe(false);
  });

  it('უარის მიზეზს ხედავს; ძველი გადაწყვეტილი სიიდან ქრება', async () => {
    const sid = await submit(dev);
    await call(admin, 'decide_card', [sid, 'rejected', 'სურათი თამაშის არ არის']);
    expect((await rows(dev, 'my_cards'))[0]).toMatchObject({ status: 'rejected', reason: 'სურათი თამაშის არ არის' });
    await t.admin(`update public.game_cards set decided_at = now() - interval '91 days'`);
    expect(await rows(dev, 'my_cards')).toEqual([]);
  });
});

describe('ადმინის გადაწყვეტილება', () => {
  it('რიგს ხედავს მხოლოდ ადმინი; განსახილველი პირველია', async () => {
    const a = await submit(dev);
    const b = await submit(dev, { game: 'hellven', isNew: false, cover: null });
    for (const who of [member, dev, mod]) await expect(rows(who, 'staff_cards')).rejects.toThrow(/forbidden/);
    await call(admin, 'decide_card', [a, 'rejected', 'ვერ დადასტურდა']);
    const list = await rows(admin, 'staff_cards');
    expect(list.map((r) => `${r.game_slug}:${r.status}`)).toEqual(['hellven:pending', 'night-shift:rejected']);
    expect(list[0]).toMatchObject({ id: b, user_id: dev, username: 'dev_one', studio_slug: STUDIO, kind: 'edit' });
    await t.admin(`update public.game_cards set decided_at = now() - interval '31 days' where id = $1`, [a]);
    expect(await rows(admin, 'staff_cards')).toHaveLength(1);
  });

  it('ამტკიცებს და უარყოფს მხოლოდ ადმინი; საკუთარს ვერა; უარს მიზეზი სჭირდება; ჟურნალში იწერება', async () => {
    const sid = await submit(dev);
    for (const who of [member, dev, mod]) await expect(call(who, 'decide_card', [sid, 'approved', ''])).rejects.toThrow(/forbidden/);
    for (const verdict of ['pending', 'revoked', null, '']) await expect(call(admin, 'decide_card', [sid, verdict, ''])).rejects.toThrow(/bad decision/);
    await expect(call(admin, 'decide_card', [sid, 'rejected', ' '])).rejects.toThrow(/reason required/);
    await expect(call(admin, 'decide_card', [sid, 'rejected', 'ა'.repeat(301)])).rejects.toThrow(/bad decision/);
    await expect(call(admin, 'decide_card', ['00000000-0000-4000-8000-000000000000', 'approved', ''])).rejects.toThrow(/not found/);
    await call(admin, 'decide_card', [sid, 'approved', '']);
    await expect(call(admin, 'decide_card', [sid, 'rejected', 'გვიან'])).rejects.toThrow(/already decided/);
    expect(await log('card_approve')).toEqual([{ action: 'card_approve', actor_id: admin, target_user: dev, detail: { game: 'night-shift', studio: STUDIO, kind: 'new', name: 'Night Shift' } }]);

    const second = await submit(dev, { game: 'hellven', isNew: false, cover: null });
    await call(admin2, 'decide_card', [second, 'rejected', 'აღწერა რეკლამაა']);
    expect((await log('card_reject'))[0]).toEqual({ action: 'card_reject', actor_id: admin2, target_user: dev, detail: { game: 'hellven', studio: STUDIO, kind: 'edit', name: 'Night Shift', reason: 'აღწერა რეკლამაა' } });
    // ადმინი, რომელიც თვითონ დეველოპერია, საკუთარს ვერ ამტკიცებს.
    await approveClaim(admin2);
    await put(admin2, coverOf(admin2));
    const own = await submit(admin2, { game: 'own-game', cover: coverOf(admin2) });
    await expect(call(admin2, 'decide_card', [own, 'approved', ''])).rejects.toThrow(/not yourself/);
    await call(admin, 'decide_card', [own, 'approved', '']);
  });

  it('დამტკიცებისას კიდევ ერთხელ მოწმდება, რომ კატალოგი არ შეცვლილა', async () => {
    const fresh = await submit(dev);
    const edit = await submit(dev, { game: 'hellven', isNew: false, cover: null });
    await call(admin, 'sync_catalog', [JSON.stringify({ ...CATALOG, 'night-shift': 'abelix', hellven: 'abelix' })]);
    await expect(call(admin, 'decide_card', [fresh, 'approved', ''])).rejects.toThrow(/slug taken/);
    await expect(call(admin, 'decide_card', [edit, 'approved', ''])).rejects.toThrow(/stale card/);
    await call(admin, 'decide_card', [fresh, 'rejected', 'მისამართი დაკავებულია']); // უარყოფა ყოველთვის შეიძლება
  });
});

describe('სკრიპტის სია (approved_cards)', () => {
  it('მხოლოდ დამტკიცებული, ავტორის გარეშე, გადაწყვეტის რიგით; კითხულობს სტუმარიც', async () => {
    const a = await submit(dev);
    const b = await submit(dev, { game: 'hellven', isNew: false, cover: null });
    const c = await submit(dev, { game: 'pending-game' });
    const d = await submit(dev, { game: 'rejected-game' });
    await call(admin, 'decide_card', [b, 'approved', '']);
    await call(admin, 'decide_card', [a, 'approved', '']);
    await call(admin, 'decide_card', [d, 'rejected', 'არა']);
    await t.admin(`update public.game_cards set decided_at = now() - interval '1 hour' where id = $1`, [b]);
    for (const who of [null, member, dev]) {
      const feed = await rows(who, 'approved_cards');
      expect(feed.map((r) => r.id)).toEqual([b, a]);
      expect(Object.keys(feed[0]).sort()).toEqual(['card', 'cover', 'decided_at', 'game_slug', 'id', 'kind', 'studio_slug']);
      expect(feed[1]).toMatchObject({ kind: 'new', game_slug: 'night-shift', studio_slug: STUDIO, cover: coverOf(dev) });
      expect(feed[1].card).toEqual(card());
    }
    expect(c).toBeTruthy();
    await t.admin(`update public.game_cards set decided_at = now() - interval '91 days' where id = $1`, [b]);
    expect((await rows(null, 'approved_cards')).map((r) => r.id)).toEqual([a]);
  });
});

describe('დამტკიცებული ახალი თამაში მაშინვე დეველოპერისაა', () => {
  const URL1 = 'https://studio.itch.io/night-shift-playtest';
  const FOCUS = 'შეამოწმე პირველი სამი დონე: მართვა და სირთულე.';
  const open = (user, game) => call(user, 'open_playtest', [game, URL1, FOCUS, '', null]);

  it('განსახილველზე ტესტს ვერ ხსნის; დამტკიცების შემდეგ ხსნის და თამაში „ჩემს თამაშებშია“', async () => {
    const sid = await submit(dev);
    await expect(open(dev, 'night-shift')).rejects.toThrow(/forbidden/);
    expect((await rows(dev, 'my_studios'))[0].games).toEqual(['hellven', 'sunrise']);
    await call(admin, 'decide_card', [sid, 'approved', '']);
    expect((await rows(dev, 'my_studios'))[0].games).toEqual(['hellven', 'night-shift', 'sunrise']);
    expect(await open(dev, 'night-shift')).toMatch(/^[0-9a-f-]{36}$/);
    await expect(open(other, 'night-shift')).rejects.toThrow(/forbidden/);
    expect((await rows(dev, 'dev_playtests')).map((r) => r.game_slug)).toEqual(['night-shift']);
    // თანაგუნდელიც მართავს.
    await approveClaim(mate);
    expect((await rows(mate, 'my_studios'))[0].games).toContain('night-shift');
  });

  it('გამოქვეყნებამდეც ასწორებს; იმავე მისამართით მეორე „ახალს“ ვეღარ აგზავნის', async () => {
    const sid = await submit(dev);
    await expect(submit(dev, { isNew: false, cover: null })).rejects.toThrow(/slug taken|forbidden/); // ჯერ განიხილება: იგივე განაცხადი იცვლება, შესწორება ცალკე ვერ იქნება
    await call(admin, 'decide_card', [sid, 'approved', '']);
    await expect(submit(dev)).rejects.toThrow(/slug taken/);
    await put(other, coverOf(other));
    await expect(call(other, 'submit_card', ['abelix', 'night-shift', true, JSON.stringify(card()), coverOf(other)])).rejects.toThrow(/slug taken/);
    await expect(call(other, 'submit_card', ['abelix', 'night-shift', false, JSON.stringify(card()), null])).rejects.toThrow(/forbidden/);
    const edit = await submit(dev, { isNew: false, cover: null, card: card({ name: 'Night Shift: Final' }) });
    expect(await stored(edit)).toMatchObject({ kind: 'edit', game_slug: 'night-shift', status: 'pending' });
    await call(admin, 'decide_card', [edit, 'approved', '']);
    expect((await rows(null, 'approved_cards')).map((r) => r.kind)).toEqual(['new', 'edit']);
  });

  it('როცა თამაში კატალოგის სიაში ჩნდება, ბოლო სიტყვა კატალოგისაა', async () => {
    const sid = await submit(dev);
    await call(admin, 'decide_card', [sid, 'approved', '']);
    await call(admin, 'sync_catalog', [JSON.stringify({ ...CATALOG, 'night-shift': 'abelix' })]);
    await expect(open(dev, 'night-shift')).rejects.toThrow(/forbidden/);
    expect((await rows(dev, 'my_studios'))[0].games).toEqual(['hellven', 'sunrise']);
    expect(await open(other, 'night-shift')).toBeTruthy();
  });

  it('უარყოფილი ან შესწორების ბარათი უფლებას არ იძლევა; უფლების გაუქმებაზე ქრება', async () => {
    const sid = await submit(dev);
    await call(admin, 'decide_card', [sid, 'rejected', 'არა']);
    await expect(open(dev, 'night-shift')).rejects.toThrow(/forbidden/);
    const ok = await submit(dev, { game: 'night-two' });
    await call(admin, 'decide_card', [ok, 'approved', '']);
    const cid = (await t.admin('select id from public.studio_claims where user_id = $1', [dev])).rows[0].id;
    await call(admin, 'decide_studio_claim', [cid, 'revoked', 'სტუდიიდან წავიდა']);
    await expect(open(dev, 'night-two')).rejects.toThrow(/forbidden/);
  });
});

describe('ანგარიშის წაშლა', () => {
  it('წასაშლელი ყდების სია: საკუთარი ფაილები, გარდა იმისა, რაც თანაგუნდელის განაცხადს სჭირდება', async () => {
    const list = async (who) => (await t.as(who, 'select public.my_covers() as f')).rows.map((r) => r.f).sort();
    await put(dev, coverOf(dev, 2));
    const sid = await submit(dev); // coverOf(dev, 1)
    expect(await list(dev)).toEqual([coverOf(dev, 1), coverOf(dev, 2)]);
    expect(await list(other)).toEqual([]);
    expect(await list(member)).toEqual([]);
    // თანაგუნდელმა განაცხადი გადაიბარა იმავე ყდით: ფაილი განაცხადს სჭირდება და სიაში აღარ არის.
    await approveClaim(mate);
    await submit(mate, { cover: null, card: card({ name: 'Night Shift 2' }) });
    expect(await stored(sid)).toMatchObject({ user_id: mate, cover: coverOf(dev, 1) });
    expect(await list(dev)).toEqual([coverOf(dev, 2)]);
    expect(await list(mate)).toEqual([]);
  });

  it('განაცხადები იშლება; ჟურნალი რჩება სახელის გარეშე', async () => {
    const sid = await submit(dev);
    await call(admin, 'decide_card', [sid, 'approved', '']);
    await t.as(dev, 'select public.delete_my_account()');
    expect((await t.admin('select count(*)::int as n from public.game_cards')).rows[0].n).toBe(0);
    expect(await rows(null, 'approved_cards')).toEqual([]);
    expect((await log('card_approve'))[0]).toMatchObject({ target_user: null, detail: { game: 'night-shift' } });
  });
});
