// QA 4.1: ბარათის დამტკიცებისთანავე ბაზა GitHub-ს სთხოვს გადატანის (cards.yml) გაშვებას.
// pg_net და Vault ტესტში ყალბია (helpers.js): net.sent-ში ჩანს, რა გაიგზავნებოდა.
import { describe, it, expect, beforeEach } from 'vitest';
import { createDb, SERVICE } from './helpers.js';

const TOKEN = 'github_pat_TEST_0000000000000000000000';
const STUDIO = 'anti-gaming';
const NOTE = 'სტუდიის დამფუძნებელი ვარ; მოგწერთ სტუდიის ოფიციალური მეილიდან.';
const card = (name) => ({
  name, genre: 'Puzzle', platforms: ['Windows'], status: 'in-development', storeUrl: 'https://store.steampowered.com/app/123456/Night_Shift/',
  summary: 'ღამის ცვლაში მარტო რჩები საწყობში და უნდა გაარკვიო, რა ხდება.', summaryEn: 'Alone on a night shift in a warehouse.',
  free: false, priceUnknown: true, ai: 'none', aiNote: '', hideRevenue: false,
});

let t, dev, member, admin;
const call = async (user, fn, params = []) => (await t.as(user, `select public.${fn}(${params.map((_, i) => `$${i + 1}`).join(', ')}) as r`, params)).rows[0].r;
const sent = async () => (await t.admin('select * from net.sent order by id')).rows;
const state = async () => (await t.admin('select * from public.transfer_state')).rows[0];
const setToken = (v = TOKEN) => t.admin(`insert into vault.secrets (name, secret) values ('github_dispatch_token', $1)`, [v]);
const ageDispatch = (sec) => t.admin(`update public.transfer_state set last_dispatch_at = now() - make_interval(secs => $1)`, [sec]);
let n = 0;
const submit = async () => {
  n += 1;
  const cover = `${dev}/0000000${n}-0000-4000-8000-000000000000.webp`;
  await t.as(dev, `insert into storage.objects (bucket_id, name) values ('game-covers', $1)`, [cover]);
  return call(dev, 'submit_card', [STUDIO, `game-${n}`, true, JSON.stringify(card(`Game ${n}`)), cover]);
};
const approve = async () => call(admin, 'decide_card', [await submit(), 'approved', '']);

beforeEach(async () => {
  t = await createDb();
  n = 0;
  [dev, member, admin] = await Promise.all(Array.from({ length: 3 }, () => t.signUp()));
  for (const [id, name] of [[dev, 'dev_one'], [member, 'member'], [admin, 'admin_one']]) await t.admin('update public.profiles set username = $2 where id = $1', [id, name]);
  await t.admin(`update public.profiles set role = 'admin' where id = $1`, [admin]);
  await call(admin, 'sync_catalog', [JSON.stringify({ hellven: STUDIO })]);
  await call(dev, 'claim_studio', [STUDIO, NOTE]);
  const cid = (await t.admin('select id from public.studio_claims where user_id = $1', [dev])).rows[0].id;
  await call(admin, 'decide_studio_claim', [cid, 'approved', '']);
});

describe('გასაღების გარეშე', () => {
  it('დამტკიცება ჩვეულებრივ მუშაობს და GitHub-ს არაფერი ეგზავნება', async () => {
    await approve();
    expect(await sent()).toEqual([]);
    expect((await state()).last_dispatch_at).toBeNull();
    expect(await t.admin('select public.request_transfer(true) as r').then((r) => r.rows[0].r)).toBe('no-token');
  });

  it('ცარიელი გასაღებიც გასაღების არქონაა', async () => {
    await setToken('   ');
    await approve();
    expect(await sent()).toEqual([]);
  });

  it('Vault-ის გარეშეც (გაფართოება არ არის) დამტკიცება არ ტყდება', async () => {
    await t.admin('drop schema vault cascade');
    await approve();
    expect(await sent()).toEqual([]);
  });
});

describe('გასაღებით', () => {
  beforeEach(() => setToken());

  it('დამტკიცებაზე იგზავნება ზუსტად ერთი სწორი მოთხოვნა', async () => {
    await approve();
    const [req, ...rest] = await sent();
    expect(rest).toEqual([]);
    expect(req.url).toBe('https://api.github.com/repos/chubabria/ggi/actions/workflows/cards.yml/dispatches');
    expect(req.body).toEqual({ ref: 'main' });
    expect(req.headers).toMatchObject({ Authorization: `Bearer ${TOKEN}`, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28' });
    expect(req.headers['User-Agent']).toBeTruthy();
    const s = await state();
    expect(s.last_dispatch_at).not.toBeNull();
    expect(Number(s.last_request_id)).toBe(Number(req.id));
  });

  it('უარყოფა და განაცხადი არაფერს უშვებს', async () => {
    const sid = await submit();
    expect(await sent()).toEqual([]);
    await call(admin, 'decide_card', [sid, 'rejected', 'ყდა ამ თამაშის არ არის']);
    expect(await sent()).toEqual([]);
  });

  it('2 წუთში მეორე დამტკიცება ახალ მოთხოვნას არ აგზავნის; 2 წუთის შემდეგ ისევ აგზავნის', async () => {
    await approve();
    await approve();
    await approve();
    expect(await sent()).toHaveLength(1);
    await ageDispatch(100);
    await approve();
    expect(await sent()).toHaveLength(1);
    await ageDispatch(121);
    await approve();
    expect(await sent()).toHaveLength(2);
    expect(await t.admin('select public.request_transfer() as r').then((r) => r.rows[0].r)).toBe('debounced');
    expect(await t.admin('select public.request_transfer(true) as r').then((r) => r.rows[0].r)).toBe('sent');
    expect(await sent()).toHaveLength(3);
  });

  it('ჩავარდნილი HTTP მოთხოვნა დამტკიცებას არ ჩაშლის და დროს არ ინიშნავს', async () => {
    await t.admin(`create or replace function net.http_post(url text, body jsonb default '{}', params jsonb default '{}', headers jsonb default '{}', timeout_milliseconds integer default 5000)
      returns bigint language plpgsql as $$ begin raise exception 'connection refused %', headers; end $$`);
    const sid = await submit();
    await call(admin, 'decide_card', [sid, 'approved', '']);
    expect((await t.admin('select status from public.game_cards where id = $1', [sid])).rows[0].status).toBe('approved');
    expect((await state()).last_dispatch_at).toBeNull();
    const r = await t.admin('select public.request_transfer(true) as r');
    expect(r.rows[0].r).toBe('failed');
    expect(JSON.stringify(r.rows)).not.toContain(TOKEN);
  });

  it('pg_net-ის გარეშეც (net სქემა არ არის) დამტკიცება არ ტყდება', async () => {
    await t.admin('drop schema net cascade');
    const sid = await submit();
    await call(admin, 'decide_card', [sid, 'approved', '']);
    expect((await t.admin('select status from public.game_cards where id = $1', [sid])).rows[0].status).toBe('approved');
    expect((await state()).last_dispatch_at).toBeNull();
  });
});

describe('გასაღები არავის უჩანს', () => {
  beforeEach(() => setToken());

  it('Vault-ს, პარამეტრებს და გაშვების ფუნქციას ვერც სტუმარი, ვერც წევრი, ვერც ადმინი, ვერც სერვერის გასაღები ეხება', async () => {
    for (const who of [null, member, dev, admin, SERVICE]) {
      await expect(t.as(who, 'select * from vault.decrypted_secrets'), String(who)).rejects.toThrow(/permission denied/);
      await expect(t.as(who, 'select * from vault.secrets'), String(who)).rejects.toThrow(/permission denied/);
      await expect(t.as(who, 'select * from public.transfer_state'), String(who)).rejects.toThrow(/permission denied/);
      await expect(t.as(who, `update public.transfer_state set repo = 'evil/repo'`), String(who)).rejects.toThrow(/permission denied/);
      await expect(t.as(who, 'select public.request_transfer(true)'), String(who)).rejects.toThrow(/permission denied/);
      await expect(t.as(who, 'select public.transfer_on_card_approve()'), String(who)).rejects.toThrow(/permission denied|trigger/);
    }
  });

  it('სტატუსს ხედავს მხოლოდ ადმინი და მასში გასაღები არ არის', async () => {
    for (const who of [null, member, dev]) await expect(t.as(who, 'select * from public.transfer_status()'), String(who)).rejects.toThrow(/permission denied|forbidden/);
    let rows = (await t.as(admin, 'select * from public.transfer_status()')).rows;
    expect(rows).toEqual([{ enabled: true, last_dispatch_at: null, code: null }]);
    await approve();
    const id = (await sent())[0].id;
    await t.admin('insert into net._http_response (id, status_code, content) values ($1, 204, $2)', [id, '']);
    rows = (await t.as(admin, 'select * from public.transfer_status()')).rows;
    expect(rows[0].enabled).toBe(true);
    expect(rows[0].last_dispatch_at).toBeInstanceOf(Date);
    expect(rows[0].code).toBe(204);
    expect(JSON.stringify(rows)).not.toContain(TOKEN);
    expect(Object.keys(rows[0]).sort()).toEqual(['code', 'enabled', 'last_dispatch_at']);
  });

  it('გასაღების გარეშე სტატუსი „გამორთულია“', async () => {
    await t.admin('delete from vault.secrets');
    expect((await t.as(admin, 'select * from public.transfer_status()')).rows).toEqual([{ enabled: false, last_dispatch_at: null, code: null }]);
  });

  it('გაგზავნის შემდეგ გასაღები პარამეტრების ცხრილში არ ინახება', async () => {
    await approve();
    const { rows } = await t.admin(`select row_to_json(s)::text as j from public.transfer_state s`);
    expect(rows[0].j).not.toContain(TOKEN);
  });
});
