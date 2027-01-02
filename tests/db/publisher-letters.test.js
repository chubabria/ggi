// 029: მოკლე განაცხადი (ქვეყანა და შეთავაზება ცარიელი) და წერილების რიგი. წესები: supabase/migrations/029_publisher_invites.sql.
import { describe, it, expect, beforeEach } from 'vitest';
import { createDb, SERVICE } from './helpers.js';

let t, owner, admin;
const call = async (user, fn, params = []) => (await t.as(user, `select public.${fn}(${params.map((_, i) => `$${i + 1}`).join(', ')}) as r`, params)).rows[0].r;
const one = async (sql, params = []) => (await t.admin(sql, params)).rows[0];
const SHORT = (over = {}) => ({ name: 'Realfox', contact_email: 'pitch@realfox.example', genres: ['Puzzle'], platforms: ['pc'],
  stages: ['prototype', 'demo', 'vertical_slice', 'nearly_done'], lang: 'en', consent: true, ...over });
const apply = (user, over) => call(user, 'apply_publisher', [JSON.stringify(SHORT(over))]);
const queue = () => call(SERVICE, 'publisher_letters_queued');
const kinds = async () => (await queue()).map((l) => l.kind);
const real = async () => (await one('select id from public.publishers where not is_demo')).id;
const decide = (id, verdict, why = '') => call(admin, 'decide_publisher', [id, verdict, why]);
const sent = async () => (await t.admin('select url from net.sent order by id')).rows.map((r) => r.url);

beforeEach(async () => {
  t = await createDb();
  // საჯარო განაცხადი 029-დან დახურულია; აქ მისი წესები და დამტკიცების გზა მოწმდება, ამიტომ ტესტი მას ხსნის.
  await t.admin('grant execute on function public.apply_publisher(jsonb) to anon, authenticated');
  [owner, admin] = await Promise.all([t.signUp({}, 'o@mail.example'), t.signUp({}, 'a@mail.example')]);
  await t.admin(`update public.profiles set role = 'admin' where id = $1`, [admin]);
});

describe('მოკლე განაცხადი', () => {
  it('ქვეყნის და შეთავაზების გარეშე მიიღება: ცარიელი, null ან საერთოდ არ არის', async () => {
    for (const [i, over] of [{}, { country: '', offers: [] }, { country: null, offers: null }].entries()) {
      expect(await apply(null, { ...over, contact_email: `p${i}@realfox.example` })).toBe('ok');
    }
    const { rows } = await t.admin('select country, offers, status from public.publishers where not is_demo');
    expect(rows).toEqual(Array(3).fill({ country: '', offers: [], status: 'pending' }));
  });
  it('არასწორი ისევ უარია', async () => {
    for (const over of [{ country: 'Poland' }, { country: 'P' }, { offers: ['money'] }, { offers: 'funding' }, { offers: {} }, { stages: [] }, { genres: [] }]) {
      await expect(apply(null, over), JSON.stringify(over)).rejects.toThrow(/bad publisher/);
    }
  });
});

// ბმულით შემოსვლა: წერილი მხოლოდ ამ გზით იქმნება.
const join = async (over = {}, who = null) => {
  const { token } = await call(admin, 'create_publisher_invite', [JSON.stringify({ name: over.name || 'Realfox', email: SHORT(over).contact_email })]);
  return call(who, 'accept_publisher_invite', [token, JSON.stringify(SHORT(over))]);
};
const manual = () => call(admin, 'set_invite_auto_approve', [false]);

describe('წერილების რიგი', () => {
  it('ბმულის გარეშე ჩაწერილ გამომცემელზე წერილი არ იქმნება: არც განაცხადზე, არც დამტკიცებაზე', async () => {
    await t.admin(`insert into vault.secrets (name, secret) values ('github_dispatch_token', 'tok')`);
    await apply(null, {});
    await decide(await real(), 'approved');
    expect(await queue()).toEqual([]);
    expect(await sent()).toEqual([]);
  });
  it('ბმულის შექმნა და გახსნა წერილს არ ქმნის', async () => {
    const { token } = await call(admin, 'create_publisher_invite', [JSON.stringify({ name: 'Realfox', email: 'pitch@realfox.example' })]);
    await call(null, 'publisher_invite', [token]);
    expect(await queue()).toEqual([]);
  });
  it('ბმულით შემოსულზე: მისალმება და გუნდის წერილი (მისამართის გარეშე); GitHub-ს თხოვნა მიდის', async () => {
    await t.admin(`insert into vault.secrets (name, secret) values ('github_dispatch_token', 'tok')`);
    await join();
    const [w, team, ...rest] = await queue();
    expect(rest).toEqual([]);
    expect(w).toMatchObject({ kind: 'welcome', to: 'pitch@realfox.example', name: 'Realfox', slug: 'realfox', has_owner: false, lang: 'en' });
    expect(team).toMatchObject({ kind: 'team', status: 'approved', name: 'Realfox', country: '', genres: ['Puzzle'], platforms: ['pc'] });
    expect(JSON.stringify(team)).not.toContain('@');
    expect(await sent()).toEqual([expect.stringMatching(/publisher-letters\.yml\/dispatches$/)]);
  });
  it('ხელით დამტკიცებისას: ჯერ გუნდს, დამტკიცებაზე ერთი მისალმება; შეჩერება და დაბრუნება მეორეს არ ქმნის', async () => {
    await manual();
    await join();
    expect(await kinds()).toEqual(['team']);
    const id = await real();
    await decide(id, 'approved');
    expect(await kinds()).toEqual(['welcome', 'team']);
    for (const x of await queue()) await call(SERVICE, 'publisher_letter_done', [x.id, true]);
    await decide(id, 'paused', 'შემოწმება');
    await decide(id, 'approved');
    expect(await queue()).toEqual([]);
  });
  it('უარზე წერილი არ მიდის; ანგარიშით მიმღებს has_owner აქვს', async () => {
    await manual();
    await join();
    await decide(await real(), 'rejected', 'არ არსებობს');
    expect(await queue()).toEqual([]);
    await call(admin, 'set_invite_auto_approve', [true]);
    await join({ delivery: 'account', contact_email: 'o@mail.example', name: 'Ownfox' }, owner);
    expect((await queue())[0]).toMatchObject({ kind: 'welcome', has_owner: true });
  });
  it('24 საათში მაქსიმუმ 20: ჯერ გამომცემლის წერილები, დანარჩენი ელოდება', async () => {
    for (let i = 0; i < 12; i += 1) await join({ name: `Pub ${i}`, contact_email: `p${i}@realfox.example` });
    const first = await queue();
    expect(first.map((l) => l.kind)).toEqual([...Array(12).fill('welcome'), ...Array(8).fill('team')]);
    for (const l of first.slice(0, 15)) await call(SERVICE, 'publisher_letter_done', [l.id, true]);
    expect(await queue()).toHaveLength(5);
    for (const l of await queue()) await call(SERVICE, 'publisher_letter_done', [l.id, true]);
    expect(await queue()).toEqual([]);
    await t.admin(`update public.publisher_letters set sent_at = sent_at - interval '25 hours'`);
    expect(await kinds()).toEqual(Array(4).fill('team'));
  });
  it('ვერ გაგზავნილი ხუთჯერ იცდება; კვირაზე ძველი აღარ მიდის', async () => {
    await join();
    const { id } = (await queue())[0];
    for (let i = 0; i < 4; i += 1) await call(SERVICE, 'publisher_letter_done', [id, false]);
    expect(await kinds()).toEqual(['welcome', 'team']);
    await call(SERVICE, 'publisher_letter_done', [id, false]);
    expect(await kinds()).toEqual(['team']);
    await t.admin(`update public.publisher_letters set created_at = now() - interval '8 days'`);
    expect(await queue()).toEqual([]);
  });
  it('რიგს მხოლოდ სერვერის გასაღები კითხულობს', async () => {
    for (const who of [null, owner, admin]) {
      await expect(call(who, 'publisher_letters_queued')).rejects.toThrow(/permission denied/);
      await expect(call(who, 'publisher_letter_done', [1, true])).rejects.toThrow(/permission denied/);
      await expect(t.as(who, 'select * from public.publisher_letters')).rejects.toThrow(/permission denied/);
    }
  });
});
