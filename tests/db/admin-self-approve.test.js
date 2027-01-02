// სუპერ ადმინი საკუთარ განაცხადსაც წყვეტს (020_admin_self_approve.sql): დეველოპერის მოთხოვნა, თამაშის ბარათი,
// გამომცემლის განაცხადი, pitch. ადმინი და მოდერატორი ისევ ვერა. ჟურნალში ასეთ ჩანაწერს detail.self = true აქვს.
// საკუთარი როლი, ქულა, ბეჯი, „მაქვს ეს თამაში“ და ტესტის ანგარიში ყველასთვის აკრძალული რჩება, სუპერ ადმინისთვისაც.
import { describe, it, expect, beforeEach } from 'vitest';
import { createDb } from './helpers.js';
import { catalogSyncMap } from '../../src/lib/publishers.js';

let t, boss, admin, admin2, mod, dev, member;
const call = async (user, fn, params = []) => (await t.as(user, `select public.${fn}(${params.map((_, i) => `$${i + 1}`).join(', ')}) as r`, params)).rows[0].r;
const log = async (action) => (await t.admin('select action, actor_id, target_user, detail from public.mod_log where action = $1 order by id', [action])).rows;
const one = async (sql, params = []) => (await t.admin(sql, params)).rows[0];

const STUDIO = 'anti-gaming';
const GAMES = [
  { slug: 'hellven', studio: STUDIO, genre: 'Puzzle', platforms: ['Windows', 'Android'] },
  { slug: 'drift-king', studio: 'abelix', genre: 'Racing', platforms: ['Windows'] },
];
const NOTE = 'სტუდიის დამფუძნებელი ვარ; მოგწერთ სტუდიის ოფიციალური მეილიდან.';
const CARD = {
  name: 'Hellven', genre: 'Puzzle', platforms: ['Windows'], status: 'in-development', storeUrl: 'https://store.steampowered.com/app/123456/Hellven/',
  summary: 'ღამის ცვლაში მარტო რჩები საწყობში და უნდა გაარკვიო, რა ხდება.', summaryEn: 'Alone on a night shift in a warehouse.',
  free: false, priceUnknown: true, ai: 'none', aiNote: '', hideRevenue: false,
};
const APP = (email) => ({
  name: `Pub ${email.split('@')[0]}`, country: 'PL', city: 'Warsaw', site: 'https://realfox.example', contact_email: email,
  contact_phone: '', about: 'ვეძებთ თავსატეხებს.', genres: ['Puzzle'], platforms: ['pc'], stages: ['demo'], offers: ['marketing'],
  budget: '', pitch_wants: '', response_days: 7, games_published: 5, consent: true, delivery: 'account',
});
const claim = async (user, studio = STUDIO) => {
  await call(user, 'claim_studio', [studio, NOTE]);
  return (await one('select id from public.studio_claims where user_id = $1 and studio_slug = $2 order by created_at desc limit 1', [user, studio])).id;
};
const editCard = (user) => call(user, 'submit_card', [STUDIO, 'hellven', false, JSON.stringify(CARD), null]);
const apply = async (user, email) => {
  expect(await call(user, 'apply_publisher', [JSON.stringify(APP(email))])).toBe('ok');
  return (await one('select id from public.publishers where lower(contact_email) = $1', [email])).id;
};
const pitch = (user) => call(user, 'submit_pitch', ['hellven', 'demo', ['marketing'], null, 'https://youtu.be/hellven', 'https://studio.itch.io/hellven', 'მოკლე თავსატეხი.']);

beforeEach(async () => {
  t = await createDb();
  // საჯარო განაცხადი 029-დან დახურულია; აქ მისი წესები და დამტკიცების გზა მოწმდება, ამიტომ ტესტი მას ხსნის.
  await t.admin('grant execute on function public.apply_publisher(jsonb) to anon, authenticated');
  [boss, admin, admin2, mod, dev, member] = await Promise.all(Array.from({ length: 6 }, (_, i) => t.signUp({}, `u${i}@mail.example`)));
  for (const [id, name] of [[boss, 'boss'], [admin, 'admin_one'], [admin2, 'admin_two'], [mod, 'mod_one'], [dev, 'dev_one'], [member, 'member']]) {
    await t.admin('update public.profiles set username = $2 where id = $1', [id, name]);
  }
  await t.admin(`update public.profiles set role = 'super_admin' where id = $1`, [boss]);
  await t.admin(`update public.profiles set role = 'admin' where id = any($1)`, [[admin, admin2]]);
  await t.admin(`update public.profiles set role = 'moderator' where id = $1`, [mod]);
  await call(boss, 'sync_catalog', [JSON.stringify(catalogSyncMap(GAMES))]);
});

describe('სუპერ ადმინი საკუთარს წყვეტს', () => {
  it('დეველოპერის მოთხოვნა: ამტკიცებს და აუქმებს საკუთარს; ჟურნალში self', async () => {
    const cid = await claim(boss);
    await call(boss, 'decide_studio_claim', [cid, 'approved', '']);
    expect((await one('select status, decided_by from public.studio_claims where id = $1', [cid]))).toEqual({ status: 'approved', decided_by: boss });
    await call(boss, 'decide_studio_claim', [cid, 'revoked', 'სატესტოდ']);
    expect(await log('studio_approve')).toEqual([{ action: 'studio_approve', actor_id: boss, target_user: boss, detail: { studio: STUDIO, self: true } }]);
    expect(await log('studio_revoke')).toEqual([{ action: 'studio_revoke', actor_id: boss, target_user: boss, detail: { studio: STUDIO, reason: 'სატესტოდ', self: true } }]);
    // სხვისი გადაწყვეტილება ჩვეულებრივად იწერება, self-ის გარეშე.
    await call(boss, 'decide_studio_claim', [await claim(dev), 'approved', '']);
    expect((await log('studio_approve'))[1].detail).toEqual({ studio: STUDIO });
  });

  it('თამაშის ბარათი, გამომცემლის განაცხადი და pitch: ამტკიცებს საკუთარს; ჟურნალში self', async () => {
    await call(boss, 'decide_studio_claim', [await claim(boss), 'approved', '']);
    const sid = await editCard(boss);
    await call(boss, 'decide_card', [sid, 'approved', '']);
    expect((await one('select status from public.game_cards where id = $1', [sid])).status).toBe('approved');
    expect((await log('card_approve'))[0]).toMatchObject({ actor_id: boss, target_user: boss, detail: { game: 'hellven', self: true } });
    const sid2 = await editCard(boss);
    await call(boss, 'decide_card', [sid2, 'rejected', 'სატესტოდ']);
    expect((await log('card_reject'))[0].detail).toMatchObject({ reason: 'სატესტოდ', self: true });

    const pid = await apply(boss, 'boss@pub.example');
    await call(boss, 'decide_publisher', [pid, 'approved', '']);
    expect((await one('select status from public.publishers where id = $1', [pid])).status).toBe('approved');
    expect((await log('publisher_approve'))[0]).toMatchObject({ actor_id: boss, target_user: boss, detail: { self: true } });

    const own = await pitch(boss);
    expect(await call(boss, 'decide_pitch', [own, 'approved', '', []])).toBeGreaterThanOrEqual(0);
    expect((await one('select status from public.pitches where id = $1', [own])).status).toBe('live');
    expect((await log('pitch_approve'))[0]).toMatchObject({ actor_id: boss, target_user: boss, detail: { game: 'hellven', self: true } });
  });

  it('pitch სხვა წევრისაა, მაგრამ თამაში სუპერ ადმინის სტუდიისაა: წყვეტს, ჟურნალში self', async () => {
    await call(boss, 'decide_studio_claim', [await claim(boss), 'approved', '']);
    await call(boss, 'decide_studio_claim', [await claim(dev), 'approved', '']);
    const id = await pitch(dev);
    await call(boss, 'decide_pitch', [id, 'returned', 'ტრეილერი არ იხსნება', []]);
    expect((await log('pitch_return'))[0]).toMatchObject({ actor_id: boss, target_user: dev, detail: { reason: 'ტრეილერი არ იხსნება', self: true } });
  });
});

describe('ადმინი და მოდერატორი საკუთარს ისევ ვერ წყვეტენ', () => {
  it('ადმინი: მოთხოვნა, ბარათი, გამომცემელი, pitch → not yourself; მოდერატორი → forbidden', async () => {
    const cid = await claim(admin);
    await expect(call(admin, 'decide_studio_claim', [cid, 'approved', ''])).rejects.toThrow(/not yourself/);
    await expect(call(mod, 'decide_studio_claim', [cid, 'approved', ''])).rejects.toThrow(/forbidden/);
    await call(admin2, 'decide_studio_claim', [cid, 'approved', '']);
    expect((await log('studio_approve'))[0].detail).toEqual({ studio: STUDIO });

    const sid = await editCard(admin);
    await expect(call(admin, 'decide_card', [sid, 'approved', ''])).rejects.toThrow(/not yourself/);

    const pid = await apply(admin, 'admin@pub.example');
    await expect(call(admin, 'decide_publisher', [pid, 'approved', ''])).rejects.toThrow(/not yourself/);

    const own = await pitch(admin);
    await expect(call(admin, 'decide_pitch', [own, 'approved', '', []])).rejects.toThrow(/not yourself/);
    // სტუდიის წევრი ადმინი სხვის pitch-საც ვერ წყვეტს თავისი სტუდიის თამაშზე.
    await call(boss, 'decide_studio_claim', [await claim(dev), 'approved', '']);
    await call(admin2, 'decide_pitch', [own, 'returned', 'სატესტოდ', []]);
    const mate = await pitch(dev);
    await expect(call(admin, 'decide_pitch', [mate, 'approved', '', []])).rejects.toThrow(/not yourself/);

    const modCid = await claim(mod, 'abelix');
    await expect(call(mod, 'decide_studio_claim', [modCid, 'approved', ''])).rejects.toThrow(/forbidden/);
  });
});

describe('დანარჩენი აკრძალვები სუპერ ადმინზეც რჩება', () => {
  it('საკუთარი როლი, ქულა, ბეჯი', async () => {
    await expect(call(boss, 'set_role', [boss, 'user'])).rejects.toThrow(/not yourself/);
    await expect(call(boss, 'award_points', [boss, 10, 'მიზეზი'])).rejects.toThrow(/not yourself/);
    await expect(call(boss, 'set_badge', [boss, 'tester', true])).rejects.toThrow(/not yourself/);
    expect((await one('select role from public.profiles where id = $1', [boss])).role).toBe('super_admin');
  });

  it('„მაქვს ეს თამაში“ (ქულაა) და ტესტის ანგარიში (ბეჯია) საკუთარზე', async () => {
    await t.as(boss, `insert into public.game_claims (game_slug, note) values ('hellven', 'ვიყიდე')`);
    await expect(call(boss, 'decide_claim', [boss, 'hellven', true])).rejects.toThrow(/not yourself/);

    const pt = await call(boss, 'open_playtest', ['hellven', 'https://studio.itch.io/hellven-playtest', 'შეამოწმე პირველი სამი დონე: მართვა და სირთულე.', 'Windows', null]);
    expect(await call(boss, 'submit_report', [pt, 'Windows 11', 40, 'ატმოსფერო', 'მეორე დონეზე პერსონაჟი კედელში იჭედება, თუ ხტუნვისას მარცხნივ მიდიხარ.', ''])).toBe('ok');
    const rid = (await one('select id from public.playtest_reports where playtest_id = $1 and user_id = $2', [pt, boss])).id;
    await expect(call(boss, 'decide_report', [rid, 'useful'])).rejects.toThrow(/not yourself/);
  });
});
