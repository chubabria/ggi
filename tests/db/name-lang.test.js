// შემთხვევითი სახელი წევრის ენაზე (025_name_lang.sql): რეგისტრაცია, 🎲 roll_name და სტუდიის დამტკიცება profiles.lang-ს
// მიჰყვება; ქართული წევრის ქცევა 019-ისაა (იხ. random-names.test.js), არსებული სახელები არ იცვლება.
import { describe, it, expect, beforeEach } from 'vitest';
import { createDb } from './helpers.js';

let t, KA, EN, admin;
const words = async (kind, lang) => (await t.admin('select public.name_words($1, $2) as w', [kind, lang])).rows[0].w;
const prof = async (id) => (await t.admin('select display_name, name_auto, lang from public.profiles where id = $1', [id])).rows[0];
const roll = async (user) => (await t.as(user, 'select public.roll_name() as r')).rows[0].r;
const NOTE = 'სტუდიის დამფუძნებელი ვარ; მოგწერთ სტუდიის ოფიციალური მეილიდან.';
const claimId = async (user, studio) => (await t.admin('select id from public.studio_claims where user_id = $1 and studio_slug = $2 order by created_at desc limit 1', [user, studio])).rows[0].id;
const approve = async (user, studio = 'anti-gaming') => {
  await t.as(user, 'select public.claim_studio($1, $2)', [studio, NOTE]);
  await t.as(admin, `select public.decide_studio_claim($1, 'approved', '')`, [await claimId(user, studio)]);
};

function parts(name) {
  const m = /^(\S+) (\S+)(?: (\d+))?$/.exec(name || '');
  expect(m, name).not.toBeNull();
  return { adj: m[1], noun: m[2], n: m[3] };
}

beforeEach(async () => {
  t = await createDb();
  KA = { adj: await words('adj', 'ka'), gamer: await words('gamer', 'ka'), dev: await words('dev', 'ka') };
  EN = { adj: await words('adj', 'en'), gamer: await words('gamer', 'en'), dev: await words('dev', 'en') };
  admin = await t.signUp();
  await t.admin(`update public.profiles set role = 'admin' where id = $1`, [admin]);
  await t.as(admin, 'select public.sync_catalog($1)', [JSON.stringify({ hellven: 'anti-gaming', 'drift-king': 'abelix' })]);
});

describe('ინგლისური სიტყვები', () => {
  it('საკმარისი, უნიკალური, ერთსიტყვიანი, დიდი ასოთი; დეველოპერის და მოთამაშის სიები არ იკვეთება', () => {
    expect(EN.adj.length).toBeGreaterThanOrEqual(40);
    expect(EN.gamer.length).toBeGreaterThanOrEqual(15);
    expect(EN.dev.length).toBeGreaterThanOrEqual(12);
    for (const list of Object.values(EN)) {
      expect(new Set(list).size).toBe(list.length);
      for (const w of list) expect(w, w).toMatch(/^[A-Z][a-z]+$/);
    }
    expect(EN.gamer.filter((w) => EN.dev.includes(w))).toEqual([]);
    const longest = Math.max(...EN.adj.map((a) => a.length)) + 1 + Math.max(...EN.gamer.concat(EN.dev).map((n) => n.length)) + 5;
    expect(longest).toBeLessThanOrEqual(40);
  });

  it('name_words(kind, ka) და სხვა/ცარიელი ენა = 019-ის ქართული სია; ერთარგუმენტიანი უცვლელია', async () => {
    for (const kind of ['adj', 'gamer', 'dev']) {
      const old = (await t.admin('select public.name_words($1) as w', [kind])).rows[0].w;
      expect(KA[kind]).toEqual(old);
      expect(await words(kind, 'ru')).toEqual(old);
      expect(await words(kind, null)).toEqual(old);
    }
    expect(await words('other', 'en')).toBeNull();
  });

  it('შიდა სახელის ფუნქცია პირდაპირ არავის ეძახება', async () => {
    const a = await t.signUpRaw();
    for (const who of [null, a]) {
      await expect(t.as(who, `select public.random_display_name(false, null, 'en')`), String(who)).rejects.toThrow(/permission denied/);
      await expect(t.as(who, 'select public.random_display_name(false)'), String(who)).rejects.toThrow(/permission denied/);
    }
  });
});

describe('რეგისტრაცია', () => {
  it('lang = en: ინგლისური სახელი; lang = ka ან მის გარეშე: ქართული', async () => {
    for (const [meta, list] of [[{ lang: 'en' }, EN], [{ lang: 'ka' }, KA], [{}, KA], [{ lang: 'ru' }, KA]]) {
      const id = await t.signUpRaw({ ...meta, full_name: 'Giorgi Beridze' }, 'x@example.test');
      const p = await prof(id);
      expect(p.lang).toBe(meta.lang === 'en' ? 'en' : 'ka');
      expect(p.name_auto).toBe(true);
      const { adj, noun, n } = parts(p.display_name);
      expect(list.adj, JSON.stringify(meta)).toContain(adj);
      expect(list.gamer).toContain(noun);
      expect(n).toBeUndefined();
    }
  });

  it('ინგლისური სახელიც უნიკალურია: ყველა წყვილი დაკავებულია → რიცხვი ემატება', async () => {
    const all = EN.adj.flatMap((a) => EN.gamer.map((g) => `${a} ${g}`));
    await t.admin('insert into auth.users (id) select gen_random_uuid() from generate_series(1, $1)', [all.length]);
    await t.admin(`update public.profiles p set display_name = x.name from (
      select id, row_number() over (order by id) as rn from public.profiles where name_auto) q
      join unnest($1::text[]) with ordinality as x(name, rn) on x.rn = q.rn where p.id = q.id`, [all]);
    const id = await t.signUpRaw({ lang: 'en' });
    const { adj, noun, n } = parts((await prof(id)).display_name);
    expect(EN.adj).toContain(adj);
    expect(EN.gamer).toContain(noun);
    expect(Number(n)).toBeGreaterThanOrEqual(2);
  });

  it('ბევრი ინგლისური რეგისტრაციის შემდეგაც სახელები განსხვავდება', async () => {
    const ids = [];
    for (let i = 0; i < 30; i++) ids.push(await t.signUpRaw({ lang: 'en' }));
    const names = (await t.admin('select display_name from public.profiles where id = any($1)', [ids])).rows.map((r) => r.display_name);
    expect(new Set(names).size).toBe(names.length);
  });
});

describe('🎲 roll_name წევრის ენაზე', () => {
  it('en წევრს ინგლისური, ka წევრს ქართული; არაფერს ინახავს, ამჟამინდელს არ იმეორებს', async () => {
    const en = await t.signUpRaw({ lang: 'en' });
    const ka = await t.signUpRaw({ lang: 'ka' });
    for (const [u, list] of [[en, EN], [ka, KA]]) {
      const before = await prof(u);
      for (let i = 0; i < 8; i++) {
        const name = await roll(u);
        expect(name).not.toBe(before.display_name);
        expect(list.adj).toContain(parts(name).adj);
        expect(list.gamer).toContain(parts(name).noun);
      }
      expect(await prof(u)).toEqual(before);
    }
  });

  it('ენის შეცვლის შემდეგ 🎲 ახალ ენაზეა, არსებული სახელი კი არ იცვლება', async () => {
    const u = await t.signUpRaw();
    const before = await prof(u);
    expect(KA.gamer).toContain(parts(before.display_name).noun);
    await t.as(u, `select public.set_my_lang('en')`);
    expect((await prof(u)).display_name).toBe(before.display_name);
    expect(EN.gamer).toContain(parts(await roll(u)).noun);
  });

  it('en დეველოპერს ინგლისური დეველოპერის სიტყვა ხვდება', async () => {
    const dev = await t.signUpRaw({ lang: 'en' });
    await t.as(dev, `update public.profiles set display_name = 'Anti Gaming' where id = $1`, [dev]);
    await approve(dev);
    for (let i = 0; i < 8; i++) expect(EN.dev).toContain(parts(await roll(dev)).noun);
  });
});

describe('სტუდიის დამტკიცება', () => {
  it('en წევრის ავტომატური სახელი ინგლისური დეველოპერის სიტყვით იცვლება; მეორე დამტკიცება აღარ ცვლის', async () => {
    const dev = await t.signUpRaw({ lang: 'en' });
    await approve(dev);
    const p = await prof(dev);
    expect(p.name_auto).toBe(true);
    expect(EN.adj).toContain(parts(p.display_name).adj);
    expect(EN.dev).toContain(parts(p.display_name).noun);
    await approve(dev, 'abelix');
    expect((await prof(dev)).display_name).toBe(p.display_name);
  });

  it('ka წევრი ქართულ დეველოპერის სიტყვას იღებს (019-ის ქცევა)', async () => {
    const dev = await t.signUpRaw();
    await approve(dev);
    expect(KA.dev).toContain(parts((await prof(dev)).display_name).noun);
  });

  it('უკვე დეველოპერის სახელი სხვა ენაზე (ქართული, ენა მერე შეიცვალა) აღარ იცვლება', async () => {
    const dev = await t.signUpRaw();
    await t.admin(`update public.profiles set display_name = 'მამაცი დეველოპერი', lang = 'en' where id = $1`, [dev]);
    await approve(dev);
    expect(await prof(dev)).toEqual({ display_name: 'მამაცი დეველოპერი', name_auto: true, lang: 'en' });
  });

  it('თვითონ დაწერილი სახელი en წევრსაც არ ეცვლება', async () => {
    const dev = await t.signUpRaw({ lang: 'en' });
    await t.as(dev, `update public.profiles set display_name = 'Anti Gaming' where id = $1`, [dev]);
    await approve(dev);
    expect(await prof(dev)).toEqual({ display_name: 'Anti Gaming', name_auto: false, lang: 'en' });
  });
});

describe('მიგრაცია არსებულ ბაზაზე', () => {
  it('025 არცერთ არსებულ პროფილს არ ეხება', async () => {
    let before = null;
    const db = await createDb({
      before: async (pg, f) => {
        if (f !== '025_name_lang.sql') return;
        await pg.query(`insert into auth.users (raw_user_meta_data) values ('{"lang":"en"}'), ('{}')`);
        await pg.query(`update public.profiles set display_name = 'Giorgi', name_auto = false where display_name is not null and lang = 'ka'`);
        before = (await pg.query('select id, display_name, name_auto, lang from public.profiles order by id')).rows;
      },
    });
    expect(before.length).toBe(2);
    expect((await db.admin('select id, display_name, name_auto, lang from public.profiles order by id')).rows).toEqual(before);
  });

  it('ინგლისურენოვანი დემო გამომცემლის ქართული ტექსტი ინგლისურით იცვლება; ქართულენოვანი დემო უცვლელია', async () => {
    const rows = (await t.admin(`select slug, lang, pitch_wants from public.publishers where is_demo order by slug`)).rows;
    expect(rows.find((r) => r.slug === 'demo-quietfox-publishing').pitch_wants).toBe('A trailer is required; pitch deck up to 10 slides.');
    for (const r of rows) if (r.lang === 'en') expect(r.pitch_wants, r.slug).not.toMatch(/[Ⴀ-ჿ]/);
    expect(rows.find((r) => r.slug === 'demo-rkinis-kari').pitch_wants).toMatch(/[Ⴀ-ჿ]/);
  });

  it('დემოს გასწორება მხოლოდ ქართულ ტექსტს ეხება (გუნდის შეცვლილი ტექსტი რჩება)', async () => {
    const db = await createDb({
      before: async (pg, f) => {
        if (f === '025_name_lang.sql') await pg.query(`update public.publishers set pitch_wants = 'Team text' where slug = 'demo-quietfox-publishing'`);
      },
    });
    expect((await db.admin(`select pitch_wants from public.publishers where slug = 'demo-quietfox-publishing'`)).rows[0].pitch_wants).toBe('Team text');
  });
});
