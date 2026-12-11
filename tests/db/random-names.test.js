// შემთხვევითი საჩვენებელი სახელები (019): რეგისტრაცია, name_auto, დეველოპერის სიტყვა, 🎲 (roll_name).
import { describe, it, expect, beforeEach } from 'vitest';
import { createDb } from './helpers.js';

let t, ADJ, GAMER, DEV;
const words = async (kind) => (await t.admin('select public.name_words($1) as w', [kind])).rows[0].w;
const prof = async (id) => (await t.admin('select display_name, name_auto from public.profiles where id = $1', [id])).rows[0];
const roll = async (user) => (await t.as(user, 'select public.roll_name() as r')).rows[0].r;
const NOTE = 'სტუდიის დამფუძნებელი ვარ; მოგწერთ სტუდიის ოფიციალური მეილიდან.';
const claimId = async (user, studio) => (await t.admin(`select id from public.studio_claims where user_id = $1 and studio_slug = $2 order by created_at desc limit 1`, [user, studio])).rows[0].id;

let admin;
const approve = async (user, studio = 'anti-gaming') => {
  await t.as(user, 'select public.claim_studio($1, $2)', [studio, NOTE]);
  await t.as(admin, `select public.decide_studio_claim($1, 'approved', '')`, [await claimId(user, studio)]);
};

// სახელი = ზედსართავი + არსებითი (+ არჩევითი რიცხვი, თუ ზუსტად ასეთი უკვე არსებობდა).
function parts(name) {
  const m = /^(\S+) (\S+)(?: (\d+))?$/.exec(name || '');
  expect(m, name).not.toBeNull();
  return { adj: m[1], noun: m[2], n: m[3] };
}

beforeEach(async () => {
  t = await createDb();
  [ADJ, GAMER, DEV] = [await words('adj'), await words('gamer'), await words('dev')];
  admin = await t.signUp();
  await t.admin(`update public.profiles set role = 'admin' where id = $1`, [admin]);
  await t.as(admin, 'select public.sync_catalog($1)', [JSON.stringify({ hellven: 'anti-gaming', 'drift-king': 'abelix' })]);
});

describe('სიტყვების სია', () => {
  it('საკმარისი, უნიკალური, ერთსიტყვიანი ქართული სიტყვები; დეველოპერის და მოთამაშის სიები არ იკვეთება', () => {
    expect(ADJ.length).toBeGreaterThanOrEqual(40);
    expect(GAMER.length).toBeGreaterThanOrEqual(15);
    expect(DEV.length).toBeGreaterThanOrEqual(12);
    for (const list of [ADJ, GAMER, DEV]) {
      expect(new Set(list).size).toBe(list.length);
      for (const w of list) expect(w, w).toMatch(/^[ა-ჺ]+$/);
    }
    expect(GAMER.filter((w) => DEV.includes(w))).toEqual([]);
    // ყველაზე გრძელი წყვილი რიცხვითაც 40 სიმბოლოში ეტევა.
    const longest = Math.max(...ADJ.map((a) => a.length)) + 1 + Math.max(...GAMER.concat(DEV).map((n) => n.length)) + 5;
    expect(longest).toBeLessThanOrEqual(40);
  });

  it('უცნობ სიაზე null', async () => {
    expect(await words('other')).toBeNull();
  });
});

describe('რეგისტრაცია', () => {
  it('Google/Discord-ის სახელი საჯარო სახელად აღარ გადადის: ახალ ანგარიშს შემთხვევითი სახელი აქვს', async () => {
    for (const meta of [{ full_name: 'Giorgi Beridze' }, { name: 'Nino' }, {}]) {
      const id = await t.signUpRaw(meta, 'x@example.test');
      const p = await prof(id);
      expect(p.name_auto).toBe(true);
      expect(p.display_name).not.toMatch(/Giorgi|Nino/);
      const { adj, noun, n } = parts(p.display_name);
      expect(ADJ).toContain(adj);
      expect(GAMER).toContain(noun);
      expect(n).toBeUndefined();
    }
  });

  it('სხვას ზუსტად იგივე სახელი არ ხვდება: დაკავების შემდეგ რიცხვი ემატება', async () => {
    // ყველა ორსიტყვიანი წყვილი დაკავებულია: ახალი წევრი რიცხვიან სახელს იღებს.
    const all = ADJ.flatMap((a) => GAMER.map((g) => `${a} ${g}`));
    await t.admin(`insert into auth.users (id) select gen_random_uuid() from generate_series(1, $1)`, [all.length]);
    await t.admin(`update public.profiles p set display_name = x.name from (
      select id, row_number() over (order by id) as rn from public.profiles where name_auto) q
      join unnest($1::text[]) with ordinality as x(name, rn) on x.rn = q.rn where p.id = q.id`, [all]);
    const taken = (await t.admin('select count(distinct display_name)::int as n from public.profiles where display_name = any($1)', [all])).rows[0].n;
    expect(taken).toBe(all.length);
    const id = await t.signUpRaw();
    const { adj, noun, n } = parts((await prof(id)).display_name);
    expect(ADJ).toContain(adj);
    expect(GAMER).toContain(noun);
    expect(Number(n)).toBeGreaterThanOrEqual(2);
  });

  it('ბევრი რეგისტრაციის შემდეგაც სახელები განსხვავდება', async () => {
    const ids = [];
    for (let i = 0; i < 40; i++) ids.push(await t.signUpRaw());
    const names = (await t.admin('select display_name from public.profiles where id = any($1)', [ids])).rows.map((r) => r.display_name);
    expect(new Set(names).size).toBe(names.length);
  });
});

describe('name_auto', () => {
  it('წევრი სახელს თვითონ ცვლის ან შლის: name_auto ქრება', async () => {
    const a = await t.signUpRaw();
    const b = await t.signUpRaw();
    await t.as(a, `update public.profiles set display_name = 'ალისა' where id = $1`, [a]);
    expect(await prof(a)).toEqual({ display_name: 'ალისა', name_auto: false });
    await t.as(b, 'update public.profiles set display_name = null where id = $1', [b]);
    expect(await prof(b)).toEqual({ display_name: null, name_auto: false });
  });

  it('ფორმა იგივე სახელს ხელახლა აგზავნის (მხოლოდ bio შეიცვალა): name_auto რჩება', async () => {
    const a = await t.signUpRaw();
    const before = await prof(a);
    await t.as(a, `update public.profiles set display_name = $2, bio = 'გამარჯობა', username = 'alisa' where id = $1`, [a, before.display_name]);
    expect(await prof(a)).toEqual(before);
  });

  it('name_auto-ს წევრი ვერც კითხულობს საჯაროდ და ვერც ცვლის', async () => {
    const a = await t.signUpRaw();
    await expect(t.as(a, 'update public.profiles set name_auto = true where id = $1', [a])).rejects.toThrow(/permission denied/);
    await expect(t.as(null, 'select name_auto from public.profiles')).rejects.toThrow(/permission denied/);
    await expect(t.as(a, 'select name_auto from public.profiles')).rejects.toThrow(/permission denied/);
  });

  it('შიდა ფუნქციები პირდაპირ არავის ეძახება', async () => {
    const a = await t.signUpRaw();
    for (const who of [null, a]) {
      await expect(t.as(who, 'select public.random_display_name(false)'), String(who)).rejects.toThrow(/permission denied/);
      await expect(t.as(who, 'select public.is_developer($1)', [a]), String(who)).rejects.toThrow(/permission denied/);
    }
  });
});

describe('დეველოპერი', () => {
  it('სტუდიის დამტკიცებაზე ავტომატური სახელი დეველოპერის სიტყვით იცვლება, name_auto რჩება', async () => {
    const dev = await t.signUpRaw();
    await t.as(dev, 'select public.claim_studio($1, $2)', ['anti-gaming', NOTE]);
    expect(GAMER).toContain(parts((await prof(dev)).display_name).noun); // მოთხოვნა ჯერ არაფერს ცვლის
    await t.as(admin, `select public.decide_studio_claim($1, 'approved', '')`, [await claimId(dev, 'anti-gaming')]);
    const p = await prof(dev);
    expect(p.name_auto).toBe(true);
    expect(ADJ).toContain(parts(p.display_name).adj);
    expect(DEV).toContain(parts(p.display_name).noun);
  });

  it('თვითონ დაწერილი სახელი დამტკიცებისას არ იცვლება', async () => {
    const dev = await t.signUpRaw();
    await t.as(dev, `update public.profiles set display_name = 'Anti Gaming' where id = $1`, [dev]);
    await approve(dev);
    expect(await prof(dev)).toEqual({ display_name: 'Anti Gaming', name_auto: false });
  });

  it('უარი სახელს არ ცვლის; მეორე სტუდიის დამტკიცება დეველოპერის სახელს თავიდან აღარ ცვლის', async () => {
    const dev = await t.signUpRaw();
    await t.as(dev, 'select public.claim_studio($1, $2)', ['anti-gaming', NOTE]);
    const first = (await prof(dev)).display_name;
    await t.as(admin, `select public.decide_studio_claim($1, 'rejected', 'ვერ დავადასტურეთ')`, [await claimId(dev, 'anti-gaming')]);
    expect((await prof(dev)).display_name).toBe(first);
    await approve(dev, 'abelix');
    const devName = (await prof(dev)).display_name;
    expect(DEV).toContain(parts(devName).noun);
    await approve(dev, 'anti-gaming');
    expect((await prof(dev)).display_name).toBe(devName);
  });

  it('ძველი წევრი (019-მდე, name_auto = false) დამტკიცებისას სახელს ინარჩუნებს', async () => {
    const old = await t.signUp({ full_name: 'Giorgi Beridze' });
    await approve(old);
    expect(await prof(old)).toEqual({ display_name: 'Giorgi Beridze', name_auto: false });
  });
});

describe('🎲 roll_name', () => {
  it('სტუმარი ვერ იძახებს', async () => {
    await expect(roll(null)).rejects.toThrow(/permission denied/);
  });

  it('აბრუნებს ახალ მოთამაშის სახელს და არაფერს ინახავს', async () => {
    const a = await t.signUpRaw();
    const before = await prof(a);
    for (let i = 0; i < 10; i++) {
      const name = await roll(a);
      expect(name).not.toBe(before.display_name);
      expect(ADJ).toContain(parts(name).adj);
      expect(GAMER).toContain(parts(name).noun);
    }
    expect(await prof(a)).toEqual(before);
  });

  it('დეველოპერს დეველოპერის სიტყვა ხვდება, თვითონ დაწერილი სახელის შემთხვევაშიც', async () => {
    const dev = await t.signUpRaw();
    await t.as(dev, `update public.profiles set display_name = 'Anti Gaming' where id = $1`, [dev]);
    await approve(dev);
    for (let i = 0; i < 10; i++) expect(DEV).toContain(parts(await roll(dev)).noun);
  });

  it('აგდებული სახელის შენახვა წევრის არჩევანია: name_auto ქრება', async () => {
    const a = await t.signUpRaw();
    const name = await roll(a);
    await t.as(a, 'update public.profiles set display_name = $2 where id = $1', [a, name]);
    expect(await prof(a)).toEqual({ display_name: name, name_auto: false });
  });
});
