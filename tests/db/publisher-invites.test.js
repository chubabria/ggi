// 029: გამომცემლის პირადი ბმული. ერთხელ მუშაობს, ვადა აქვს, უქმდება; საჯარო განაცხადი დახურულია.
import { describe, it, expect, beforeEach } from 'vitest';
import { createDb, SERVICE } from './helpers.js';

let t, member, mod, admin, admin2, boss;
const call = async (user, fn, params = []) => (await t.as(user, `select public.${fn}(${params.map((_, i) => `$${i + 1}`).join(', ')}) as r`, params)).rows[0].r;
const one = async (sql, params = []) => (await t.admin(sql, params)).rows[0];
const FORM = (over = {}) => ({ name: 'Realfox', contact_email: 'pitch@realfox.example', genres: ['Puzzle'], platforms: ['pc'],
  stages: ['prototype', 'demo', 'vertical_slice', 'nearly_done'], lang: 'en', consent: true, ...over });
const make = (over = {}, by = admin) => call(by, 'create_publisher_invite', [JSON.stringify({ name: 'Realfox', email: 'Pitch@Realfox.example', country: 'pl', lang: 'en', ...over })]);
const token = async (over, by) => (await make(over, by)).token;
const open = (tok, who = null) => call(who, 'publisher_invite', [tok]);
const accept = (tok, over = {}, who = null) => call(who, 'accept_publisher_invite', [tok, JSON.stringify(FORM(over))]);
const list = async () => (await call(admin, 'staff_publisher_invites')).invites;
const count = async () => (await one('select count(*)::int as n from public.publishers where not is_demo')).n;
const letters = async () => (await call(SERVICE, 'publisher_letters_queued')).map((l) => l.kind);
const log = async (action) => (await t.admin('select actor_id, detail from public.mod_log where action = $1 order by id', [action])).rows;

beforeEach(async () => {
  t = await createDb();
  [member, mod, admin, admin2, boss] = await Promise.all(Array.from({ length: 5 }, (_, i) => t.signUp({}, `u${i}@mail.example`)));
  for (const [id, role] of [[mod, 'moderator'], [admin, 'admin'], [admin2, 'admin'], [boss, 'super_admin']]) await t.admin('update public.profiles set role = $2 where id = $1', [id, role]);
});

describe('საჯარო განაცხადი დახურულია', () => {
  it('ძველ ფუნქციას ვერც სტუმარი იძახებს, ვერც წევრი, ვერც ადმინი', async () => {
    for (const who of [null, member, admin]) await expect(call(who, 'apply_publisher', [JSON.stringify(FORM())])).rejects.toThrow(/permission denied/);
    expect(await count()).toBe(0);
  });
});

describe('ბმულის შექმნა', () => {
  it('მხოლოდ ადმინი; ბაზაში მხოლოდ ჰეშია; ჟურნალში სახელი, მეილის გარეშე', async () => {
    for (const who of [member, mod]) await expect(make({}, who)).rejects.toThrow(/forbidden/);
    await expect(make({}, null)).rejects.toThrow(/permission denied/);
    const r = await make();
    expect(r.token).toMatch(/^[0-9a-f]{64}$/);
    expect(r.replaced).toBe(false);
    expect(Math.round((new Date(r.expires_at) - Date.now()) / 864e5)).toBe(30);
    const row = await one('select * from public.publisher_invites');
    expect(JSON.stringify(row)).not.toContain(r.token);
    expect(row).toMatchObject({ name: 'Realfox', contact_email: 'pitch@realfox.example', country: 'PL', lang: 'en', created_by: admin });
    expect(JSON.stringify(await list())).not.toMatch(new RegExp(`${r.token}|${row.hash}`));
    expect(await log('publisher_invite')).toEqual([{ actor_id: admin, detail: { name: 'Realfox' } }]);
  });
  it('არასწორი ველები და უკვე დარეგისტრირებული მეილი უარია', async () => {
    for (const over of [{ name: 'R' }, { name: 'a\nb' }, { email: 'nope' }, { country: 'Poland' }, { lang: 'de' }, { days: 0 }, { days: 91 }, { days: 'x' }]) {
      await expect(make(over), JSON.stringify(over)).rejects.toThrow(/bad invite/);
    }
    expect((await accept(await token())).state).toBe('ok');
    await expect(make({ name: 'Other' })).rejects.toThrow(/email in use/);
    expect(await make({ name: 'Other', email: '', country: '' })).toMatchObject({ replaced: false });
  });
  it('იმავე სახელზე ახალი ბმული ძველს აუქმებს', async () => {
    const a = await token();
    const b = await make({ name: 'REALFOX' });
    expect(b.replaced).toBe(true);
    expect(await open(a)).toEqual({ state: 'cancelled' });
    expect((await open(b.token)).state).toBe('open');
  });
  it('ცხრილებს პირდაპირ ვერავინ კითხულობს; გუნდის ფუნქციები მხოლოდ ადმინისაა', async () => {
    for (const who of [null, member, admin]) for (const tb of ['publisher_invites', 'publisher_settings']) await expect(t.as(who, `select * from public.${tb}`)).rejects.toThrow(/permission denied/);
    for (const who of [member, mod]) {
      await expect(call(who, 'staff_publisher_invites')).rejects.toThrow(/forbidden/);
      await expect(call(who, 'set_invite_auto_approve', [false])).rejects.toThrow(/forbidden/);
      await expect(call(who, 'cancel_publisher_invite', ['00000000-0000-4000-8000-000000000000'])).rejects.toThrow(/forbidden/);
    }
  });
});

describe('ბმულით შემოსვლა', () => {
  it('სტუმარი: გახსნა ბმულს არ ხარჯავს, დადასტურება მაშინვე კატალოგში ამატებს; მისალმება და გუნდის წერილი', async () => {
    const tok = await token();
    for (let i = 0; i < 3; i += 1) expect(await open(tok)).toEqual({ state: 'open', name: 'Realfox', email: 'pitch@realfox.example', country: 'PL' });
    expect(await accept(tok, { contact_email: 'PITCH@realfox.example' })).toEqual({ state: 'ok', status: 'approved', slug: 'realfox' });
    expect(await one('select status, contact_email, delivery, owner_id, decided_by from public.publishers where not is_demo')).toEqual({ status: 'approved', contact_email: 'pitch@realfox.example', delivery: 'email', owner_id: null, decided_by: admin });
    expect((await t.as(null, `select slug from public.publisher_list() where not is_demo`)).rows).toEqual([{ slug: 'realfox' }]);
    expect((await letters()).sort()).toEqual(['team', 'welcome']);
    expect(await log('publisher_join')).toEqual([{ actor_id: null, detail: { publisher: 'realfox', name: 'Realfox', status: 'approved' } }]);
    expect((await list())[0]).toMatchObject({ state: 'used', publisher: 'Realfox', status: 'approved', email: '' });
  });
  it('გამოყენებული, ვადაგასული, გაუქმებული და არასწორი ბმული არაფერს ქმნის', async () => {
    const used = await token();
    await accept(used);
    expect(await open(used)).toEqual({ state: 'used', slug: 'realfox' });
    const late = await token({ name: 'Late', email: '' });
    await t.admin(`update public.publisher_invites set expires_at = now() - interval '1 second' where name = 'Late'`);
    const off = await token({ name: 'Off', email: '' });
    await call(admin2, 'cancel_publisher_invite', [(await list()).find((i) => i.name === 'Off').id]);
    for (const [tok, state] of [[used, 'used'], [late, 'expired'], [off, 'cancelled'], ['f'.repeat(64), 'invalid'], ['x', 'invalid'], [null, 'invalid']]) {
      expect((await open(tok)).state, state).toBe(state);
      expect(await accept(tok, { contact_email: 'second@realfox.example' }), state).toEqual({ state });
    }
    expect(await count()).toBe(1);
    await expect(call(admin, 'cancel_publisher_invite', [(await list()).find((i) => i.name === 'Off').id])).rejects.toThrow(/bad state/);
    expect(await log('publisher_invite_cancel')).toEqual([{ actor_id: admin2, detail: { name: 'Off' } }]);
  });
  it('დარეგისტრირებული მეილი: გვეუბნება და ბმული არ იხარჯება', async () => {
    await accept(await token());
    const tok = await token({ name: 'Second', email: '' });
    expect(await accept(tok, { name: 'Second', contact_email: 'PITCH@realfox.example' })).toEqual({ state: 'email' });
    expect((await accept(tok, { name: 'Second', contact_email: 'ok@second.example' })).state).toBe('ok');
  });
  it('თანხმობა და ველები ისევ მოწმდება; შეცდომა ბმულს არ ხარჯავს', async () => {
    const tok = await token();
    await expect(accept(tok, { consent: false })).rejects.toThrow(/consent required/);
    await expect(accept(tok, { genres: [] })).rejects.toThrow(/bad publisher/);
    await expect(accept(tok, { delivery: 'account' })).rejects.toThrow(/not signed in/);
    expect((await open(tok)).state).toBe('open');
  });
  it('შესული წევრი კაბინეტით: მფლობელია; მეორე კაბინეტი აღარ ეძლევა', async () => {
    expect((await accept(await token(), { delivery: 'account' }, member)).state).toBe('ok');
    expect((await one('select owner_id from public.publishers where not is_demo')).owner_id).toBe(member);
    const tok = await token({ name: 'Second', email: '' });
    expect(await accept(tok, { name: 'Second', contact_email: 'b@second.example', delivery: 'account' }, member)).toEqual({ state: 'exists' });
  });
});

describe('ვინ მტკიცდება მაშინვე', () => {
  const P = 'pitch@realfox.example';
  const invited = (over = {}) => t.signUp({}, P).then(async (id) => { await t.admin('update auth.users set email_confirmed_at = $2 where id = $1', [id, over.unconfirmed ? null : '2026-12-01']); return id; });
  it('ბმულის მეილით: ანგარიშის გარეშე ან იმავე დადასტურებული მეილის ანგარიშით', async () => {
    expect((await accept(await token())).status).toBe('approved');
    await t.admin('delete from public.publishers where not is_demo');
    expect((await accept(await token(), { delivery: 'account' }, await invited())).status).toBe('approved');
  });
  it('სხვა მეილი, უმეილო ბმული, სხვისი ან დაუდასტურებელი ანგარიში: რიგშია, მხოლოდ გუნდის წერილით', async () => {
    for (const [name, link, over, who] of [
      ['სხვა მეილი', {}, { contact_email: 'other@acme.example' }, null],
      ['უმეილო ბმული', { email: '' }, {}, null],
      ['სხვისი ანგარიში', {}, { delivery: 'account' }, member],
      ['დაუდასტურებელი ანგარიში', {}, { delivery: 'account' }, await invited({ unconfirmed: true })],
    ]) {
      expect(await accept(await token(link), over, who), name).toEqual({ state: 'ok', status: 'pending', slug: null });
      expect((await t.as(null, 'select slug from public.publisher_list() where not is_demo')).rows, name).toEqual([]);
      expect(await letters(), name).toEqual(['team']);
      expect((await one('select count(*)::int as n from public.pitch_deliveries d join public.publishers p on p.id = d.publisher_id where not p.is_demo')).n, name).toBe(0);
      await t.admin('delete from public.publishers where not is_demo');
    }
  });
});

it('ძველი ზღვარი, თუ დაყენებული იყო, ბმულით შემოსულებს არ ეხება', async () => {
  t = await createDb({ before: async (db, f) => {
    if (f.startsWith('029')) await db.exec(`create function public.publishers_guest_limit() returns trigger language plpgsql as $$ begin return null; end $$;
      create trigger publishers_guest_limit before insert on public.publishers for each row execute function public.publishers_guest_limit();`);
  } });
  admin = await t.signUp({}, 'a@mail.example');
  await t.admin(`update public.profiles set role = 'admin' where id = $1`, [admin]);
  for (let i = 0; i < 5; i += 1) {
    const email = `p${i}@acme.example`;
    expect((await accept(await token({ name: `Pub ${i}`, email }), { name: `Pub ${i}`, contact_email: email })).status).toBe('approved');
  }
  expect(await count()).toBe(5);
  expect((await one(`select count(*)::int as n from pg_proc where proname = 'publishers_guest_limit'`)).n).toBe(0);
});

describe('ხელით დამტკიცებაზე გადართვა', () => {
  it('გამორთვის მერე ბმულით შემოსული რიგშია; დამტკიცებაზე მისალმება', async () => {
    expect((await call(admin, 'staff_publisher_invites')).auto).toBe(true);
    await call(admin, 'set_invite_auto_approve', [false]);
    await call(admin, 'set_invite_auto_approve', [false]); // უცვლელი ჟურნალში არ იწერება
    expect(await log('publisher_invite_mode')).toEqual([{ actor_id: admin, detail: { auto: false } }]);
    expect(await accept(await token())).toEqual({ state: 'ok', status: 'pending', slug: null });
    expect(await letters()).toEqual(['team']);
    await call(admin, 'decide_publisher', [(await one('select id from public.publishers where not is_demo')).id, 'approved', '']);
    expect((await letters()).sort()).toEqual(['team', 'welcome']);
  });
  it('ადმინი საკუთარი ბმულით საკუთარ თავს ვერ ამტკიცებს; სუპერ ადმინი კი', async () => {
    expect((await accept(await token(), { delivery: 'account' }, admin)).status).toBe('pending');
    expect((await accept(await token({ name: 'Boss', email: '' }, boss), { name: 'Boss', contact_email: 'b@boss.example', delivery: 'account' }, boss)).status).toBe('approved');
  });
});

it('გამოუყენებელი ბმული დასრულებიდან 30 დღეში იშლება, გამოყენებული რჩება', async () => {
  await accept(await token());
  await make({ name: 'Old', email: 'old@old.example' });
  await make({ name: 'Fresh', email: '' });
  await t.admin(`update public.publisher_invites set expires_at = now() - interval '31 days' where name in ('Old', 'Realfox')`);
  await call(SERVICE, 'publisher_sweep');
  expect((await list()).map((i) => i.name).sort()).toEqual(['Fresh', 'Realfox']);
});
