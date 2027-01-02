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

describe('წერილების რიგი', () => {
  it('დამტკიცების მოლოდინში: მხოლოდ გუნდს, მისამართის გარეშე; GitHub-ს თხოვნა მიდის; დემოზე არაფერი', async () => {
    expect(await queue()).toEqual([]);
    await t.admin(`insert into vault.secrets (name, secret) values ('github_dispatch_token', 'tok')`);
    await apply(null, {});
    const [l, ...rest] = await queue();
    expect(rest).toEqual([]);
    expect(l).toMatchObject({ kind: 'team', status: 'pending', name: 'Realfox', slug: 'realfox', country: '', genres: ['Puzzle'], platforms: ['pc'] });
    expect(JSON.stringify(l)).not.toContain('@');
    expect(await sent()).toEqual([expect.stringMatching(/publisher-letters\.yml\/dispatches$/)]);
  });
  it('დამტკიცებაზე ერთი მისალმება; შეჩერება და დაბრუნება მეორეს არ ქმნის', async () => {
    await apply(null, {});
    const id = await real();
    await decide(id, 'approved');
    const l = (await queue()).find((x) => x.kind === 'welcome');
    expect(await kinds()).toEqual(['team', 'welcome']);
    expect(l).toMatchObject({ to: 'pitch@realfox.example', name: 'Realfox', slug: 'realfox', has_owner: false, lang: 'en' });
    for (const x of await queue()) await call(SERVICE, 'publisher_letter_done', [x.id, true]);
    await decide(id, 'paused', 'შემოწმება');
    await decide(id, 'approved');
    expect(await queue()).toEqual([]);
  });
  it('უარზე წერილი არ მიდის; ანგარიშით მიმღებს has_owner აქვს', async () => {
    await apply(null, {});
    await decide(await real(), 'rejected', 'არ არსებობს');
    expect(await queue()).toEqual([]);
    await apply(owner, { delivery: 'account', contact_email: 'o@realfox.example', name: 'Ownfox' });
    await decide((await one(`select id from public.publishers where name = 'Ownfox'`)).id, 'approved');
    expect((await queue()).find((x) => x.kind === 'welcome')).toMatchObject({ has_owner: true });
  });
  it('ვერ გაგზავნილი ხუთჯერ იცდება; კვირაზე ძველი აღარ მიდის', async () => {
    await apply(null, {});
    const id = (await queue()).find((l) => l.kind === 'team').id;
    for (let i = 0; i < 4; i += 1) await call(SERVICE, 'publisher_letter_done', [id, false]);
    expect(await kinds()).toEqual(['team']);
    await call(SERVICE, 'publisher_letter_done', [id, false]);
    expect(await kinds()).toEqual([]);
    await decide(await real(), 'approved');
    expect(await kinds()).toEqual(['welcome']);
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
