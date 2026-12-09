// ივენთის გვერდის წესები ბაზაში (016_event_page.sql): ყდა, ფოტოები, ბილეთი და ბმულები.
// ვინ ტვირთავს და აბამს, რა ჩანს სტუმრისთვის, და როგორ ხსნის გუნდი ფაილს მიზეზით.
import { describe, it, expect, beforeEach } from 'vitest';
import { randomUUID } from 'node:crypto';
import { createDb, LONG } from './helpers.js';

let t, alice, bob, mod, admin;
const call = async (user, fn, params = []) => (await t.as(user, `select public.${fn}(${params.map((_, i) => `$${i + 1}`).join(', ')}) as r`, params)).rows[0].r;
const day = (off = 0) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Tbilisi' }).format(new Date(Date.now() + off * 864e5));
const submit = (user, over = {}) => call(user, 'submit_event', ['jam', over.title ?? 'GGI ზამთრის ჯემი', 'GGI', day(10), day(11), 'თბილისი', LONG, null, false]);
const decide = (user, eid, status, reason = null) => call(user, 'decide_event', [eid, status, reason]);
const live = async (user = alice) => { const eid = await submit(user); await decide(admin, eid, 'published'); return eid; };
const get = async (eid, user = null) => (await t.as(user, 'select * from public.event_get($1)', [eid])).rows[0];
const list = async (user = null) => (await t.as(user, 'select * from public.event_list(200)')).rows;
const name = (eid, ext = 'webp') => `${eid}/${randomUUID()}.${ext}`;
const put = (user, path, bucket = 'event-media') => t.as(user, 'insert into storage.objects (bucket_id, name) values ($1, $2)', [bucket, path]);
const upload = async (user, eid, ext = 'webp') => { const path = name(eid, ext); await put(user, path); return path; };
const unlink = async (user, path) => (await t.as(user, `delete from storage.objects where bucket_id = 'event-media' and name = $1`, [path])).affectedRows;
const extras = (user, eid, over = {}) => call(user, 'set_event_extras', [eid, over.url === undefined ? 'https://tkt.ge/event/12345' : over.url, over.price === undefined ? '25 ₾-დან' : over.price, JSON.stringify(over.links ?? [])]);
const cover = (user, eid, path) => call(user, 'set_event_cover', [eid, path]);
const photo = (user, eid, path) => call(user, 'add_event_photo', [eid, path]);
const log = async (action) => (await t.admin('select action, actor_id, target_user, detail from public.mod_log where action = $1 order by id', [action])).rows;
const RLS = /row-level security/;
const LINKS = [{ label: 'Facebook-ის ივენთი', url: 'https://www.facebook.com/events/123456' }, { label: 'Discord', url: 'https://discord.gg/abcdefg' }];

beforeEach(async () => {
  t = await createDb();
  [alice, bob, mod, admin] = await Promise.all([t.signUp({ name: 'Alice A' }), t.signUp(), t.signUp(), t.signUp()]);
  for (const [id, username] of [[alice, 'alice'], [bob, 'bob'], [mod, 'mod_one'], [admin, 'admin_one']]) await t.admin('update public.profiles set username = $2 where id = $1', [id, username]);
  await t.admin(`update public.profiles set role = 'moderator' where id = $1`, [mod]);
  await t.admin(`update public.profiles set role = 'admin' where id = $1`, [admin]);
});

describe('უფლებები', () => {
  it('ფოტოების ცხრილს პირდაპირ ვერავინ კითხულობს; შიდა ფუნქციებს ვერავინ იძახებს', async () => {
    const eid = await live();
    for (const who of [null, alice, mod, admin]) {
      await expect(t.as(who, 'select * from public.event_photos')).rejects.toThrow(/permission denied/);
      await expect(t.as(who, `select public.event_links_clean('[]'::jsonb)`)).rejects.toThrow(/permission denied/);
      await expect(t.as(who, 'select public.event_media_ok($1, $2)', [eid, name(eid)])).rejects.toThrow(/permission denied/);
    }
  });

  it('სტუმარი ვერაფერს ცვლის', async () => {
    const eid = await live();
    for (const [fn, params] of [['set_event_extras', [eid, null, null, '[]']], ['set_event_cover', [eid, null]], ['add_event_photo', [eid, name(eid)]],
      ['drop_event_photo', [randomUUID()]], ['remove_event_media', [eid, name(eid), 'მიზეზი']]]) {
      await expect(call(null, fn, params), fn).rejects.toThrow(/permission denied/);
    }
  });
});

describe('ბილეთი და ბმულები', () => {
  it('ორგანიზატორი უთითებს ფასს, ბილეთის ბმულს და დამატებით ბმულებს; ყველა ხედავს', async () => {
    const eid = await live();
    await extras(alice, eid, { links: [{ label: '  Facebook-ის ივენთი ', url: ' https://www.facebook.com/events/123456 ' }, LINKS[1]] });
    const e = await get(eid);
    expect(e).toMatchObject({ ticket_url: 'https://tkt.ge/event/12345', ticket_price: '25 ₾-დან', links: LINKS, cover: null, photos: [] });
    expect((await list())[0]).toMatchObject({ id: eid, ticket_url: 'https://tkt.ge/event/12345', ticket_price: '25 ₾-დან', cover: null });
    // ცარიელი მნიშვნელობები ველს ასუფთავებს; ფასი ბმულის გარეშეც შეიძლება („უფასო“).
    await extras(alice, eid, { url: '  ', price: 'უფასო', links: [] });
    expect(await get(eid)).toMatchObject({ ticket_url: null, ticket_price: 'უფასო', links: [] });
    await extras(alice, eid, { url: null, price: null });
    expect(await get(eid)).toMatchObject({ ticket_url: null, ticket_price: null });
  });

  it('განსახილველ და უარყოფილ ივენთზეც ინახება; დამალულზე და სხვისაზე არა', async () => {
    const eid = await submit(alice);
    await extras(alice, eid);
    expect((await get(eid, alice)).ticket_price).toBe('25 ₾-დან');
    expect((await t.as(admin, 'select * from public.staff_events()')).rows[0]).toMatchObject({ id: eid, ticket_url: 'https://tkt.ge/event/12345', ticket_price: '25 ₾-დან', links: [], cover: null });
    await decide(admin, eid, 'rejected', 'აღწერა არ ემთხვევა');
    await extras(alice, eid, { price: '30 ₾' });
    await expect(extras(bob, eid)).rejects.toThrow(/not found/);
    await expect(extras(admin, eid)).rejects.toThrow(/not found/);
    const live2 = await live(alice);
    await decide(admin, live2, 'hidden', 'დუბლიკატია');
    await expect(extras(alice, live2)).rejects.toThrow(/not found/);
  });

  it.each([
    ['http ბმული', { url: 'http://tkt.ge/event/12345' }, /bad ticket/],
    ['javascript ბმული', { url: 'javascript:alert(1)' }, /bad ticket/],
    ['ბმული შუალედით', { url: 'https://tkt.ge/a b' }, /bad ticket/],
    ['ბმული ბრჭყალით', { url: 'https://tkt.ge/"onmouseover=x' }, /bad ticket/],
    ['ძალიან გრძელი ფასი', { price: 'ა'.repeat(41) }, /bad ticket/],
    ['ფასი ხაზის გადატანით', { price: '25\n₾' }, /bad ticket/],
    ['ბმულები მასივი არ არის', { links: { label: 'x', url: 'https://example.com/abc' } }, /bad links/],
    ['7 ბმული', { links: Array.from({ length: 7 }, (_, i) => ({ label: `ბმული ${i}`, url: `https://example.com/page/${i}` })) }, /bad links/],
    ['ბმული სახელის გარეშე', { links: [{ url: 'https://example.com/abc' }] }, /bad links/],
    ['მოკლე სახელი', { links: [{ label: 'x', url: 'https://example.com/abc' }] }, /bad links/],
    ['http დამატებით ბმულში', { links: [{ label: 'საიტი', url: 'http://example.com/abc' }] }, /bad links/],
    ['რიცხვი ბმულის ნაცვლად', { links: [{ label: 'საიტი', url: 5 }] }, /bad links/],
    ['სტრიქონი ობიექტის ნაცვლად', { links: ['https://example.com/abc'] }, /bad links/],
  ])('არასწორი მონაცემი: %s', async (_n, over, error) => {
    const eid = await live();
    await expect(extras(alice, eid, over)).rejects.toThrow(error);
    expect(await get(eid)).toMatchObject({ ticket_url: null, ticket_price: null, links: [] });
  });

  it('ზედმეტი ველები ბმულში არ ინახება', async () => {
    const eid = await live();
    await extras(alice, eid, { links: [{ label: 'საიტი', url: 'https://example.com/abc', onclick: 'x', html: '<b>' }] });
    expect((await get(eid)).links).toEqual([{ label: 'საიტი', url: 'https://example.com/abc' }]);
  });
});

describe('ატვირთვა კალათაში', () => {
  it('ორგანიზატორი ტვირთავს მხოლოდ საკუთარი ივენთის საქაღალდეში, სწორი სახელით', async () => {
    const eid = await live();
    const pending = await submit(alice);
    await put(alice, name(eid));
    await put(alice, name(eid, 'jpg'));
    await put(alice, name(eid, 'png'));
    await put(alice, name(pending)); // ყდა განხილვამდეც იტვირთება, რომ ადმინმა ნახოს
    for (const bad of [name(eid, 'pdf'), name(eid, 'gif'), name(eid, 'svg'), `${eid}/cover.webp`, `${randomUUID()}.webp`, `${eid}/../${randomUUID()}.webp`, name(randomUUID())]) {
      await expect(put(alice, bad), bad).rejects.toThrow(RLS);
    }
    await expect(put(bob, name(eid))).rejects.toThrow(RLS);
    await expect(put(admin, name(eid))).rejects.toThrow(RLS);
    await expect(put(null, name(eid))).rejects.toThrow(RLS);
    // დოკუმენტების კალათის წესი ამ კალათას არ ეხება და პირიქით.
    await expect(put(alice, name(eid), 'event-docs')).resolves.toBeTruthy();
    await expect(put(alice, name(eid, 'pdf'))).rejects.toThrow(RLS);
  });

  it('დამალულ ივენთზე აღარ იტვირთება; დღეში 60 ფაილის ზღვარია', async () => {
    const eid = await live();
    await decide(admin, eid, 'hidden', 'დუბლიკატია');
    await expect(put(alice, name(eid))).rejects.toThrow(RLS);
    const other = await live();
    await t.admin(`insert into storage.objects (bucket_id, name, owner_id) select 'event-media', $1 || '/' || gen_random_uuid() || '.webp', $2 from generate_series(1, 59)`, [other, alice]);
    await put(alice, name(other));
    await expect(put(alice, name(other))).rejects.toThrow(RLS);
    await t.admin(`update storage.objects set created_at = now() - interval '25 hours' where bucket_id = 'event-media'`);
    await put(alice, name(other));
  });
});

describe('ყდა', () => {
  it('ორგანიზატორი აბამს ატვირთულ ფაილს; შეცვლისას ძველი სახელი ბრუნდება წასაშლელად', async () => {
    const eid = await live();
    const a = await upload(alice, eid);
    expect(await cover(alice, eid, a)).toBeNull();
    expect((await get(eid)).cover).toBe(a);
    expect((await list())[0].cover).toBe(a);
    // მიბმულ ყდას ორგანიზატორი ვერ წაშლის კალათიდან
    expect(await unlink(alice, a)).toBe(0);
    const b = await upload(alice, eid, 'jpg');
    expect(await cover(alice, eid, b)).toBe(a);
    expect(await unlink(alice, a)).toBe(1);
    expect(await cover(alice, eid, b)).toBeNull(); // იგივე ყდა: წასაშლელი არაფერია
    expect(await cover(alice, eid, null)).toBe(b);
    expect((await get(eid)).cover).toBeNull();
  });

  it('სხვისი, არარსებული ან სხვა ივენთის ფაილი ყდად ვერ მიება', async () => {
    const eid = await live();
    const other = await live();
    const foreign = await upload(alice, other);
    await expect(cover(alice, eid, name(eid))).rejects.toThrow(/bad media/); // ფაილი არ ატვირთულა
    await expect(cover(alice, eid, foreign)).rejects.toThrow(/bad media/);
    await expect(cover(alice, eid, 'cover.webp')).rejects.toThrow(/bad media/);
    await t.admin(`insert into storage.objects (bucket_id, name, owner_id) values ('event-media', $1, $2)`, [`${eid}/11111111-1111-4111-8111-111111111111.webp`, bob]);
    await expect(cover(alice, eid, `${eid}/11111111-1111-4111-8111-111111111111.webp`)).rejects.toThrow(/bad media/);
    await expect(cover(bob, eid, null)).rejects.toThrow(/not found/);
    const p = await upload(alice, eid);
    await photo(alice, eid, p);
    await expect(cover(alice, eid, p)).rejects.toThrow(/bad media/); // ფოტო ყდაც ვერ იქნება
  });
});

describe('ფოტოები', () => {
  it('ორგანიზატორი ამატებს და ხსნის; რიგი დამატების მიხედვითაა', async () => {
    const eid = await live();
    const [a, b] = [await upload(alice, eid), await upload(alice, eid, 'png')];
    const pa = await photo(alice, eid, a);
    await t.admin(`update public.event_photos set created_at = now() - interval '1 minute' where id = $1`, [pa]);
    const pb = await photo(alice, eid, b);
    expect((await get(eid)).photos).toEqual([{ id: pa, path: a }, { id: pb, path: b }]);
    expect(await unlink(alice, a)).toBe(0); // მიბმული ფოტო კალათიდან არ იშლება
    await expect(call(bob, 'drop_event_photo', [pa])).rejects.toThrow(/not found/);
    expect(await call(alice, 'drop_event_photo', [pa])).toBe(a);
    expect(await unlink(alice, a)).toBe(1);
    expect((await get(eid)).photos).toEqual([{ id: pb, path: b }]);
    await expect(call(alice, 'drop_event_photo', [pa])).rejects.toThrow(/not found/);
  });

  it('ერთი ფაილი ორჯერ არ ემატება; ყდა ფოტოდ არ ემატება; მაქსიმუმ 12', async () => {
    const eid = await live();
    const a = await upload(alice, eid);
    await photo(alice, eid, a);
    await expect(photo(alice, eid, a)).rejects.toThrow(/bad media/);
    const c = await upload(alice, eid);
    await cover(alice, eid, c);
    await expect(photo(alice, eid, c)).rejects.toThrow(/bad media/);
    await expect(photo(bob, eid, await upload(alice, eid))).rejects.toThrow(/not found/);
    for (let i = 0; i < 11; i++) await photo(alice, eid, await upload(alice, eid));
    await expect(photo(alice, eid, await upload(alice, eid))).rejects.toThrow(/too many photos/);
    expect((await get(eid)).photos).toHaveLength(12);
  });

  it('განსახილველი ივენთის ყდა და ფოტოები მხოლოდ ორგანიზატორს და გუნდს უჩანს', async () => {
    const eid = await submit(alice);
    await cover(alice, eid, await upload(alice, eid));
    await photo(alice, eid, await upload(alice, eid));
    expect(await get(eid)).toBeUndefined();
    expect(await get(eid, bob)).toBeUndefined();
    expect((await get(eid, alice)).photos).toHaveLength(1);
    expect((await get(eid, mod)).cover).toBeTruthy();
    expect(await list()).toEqual([]);
  });

  it('ივენთის წაშლით ფოტოების ჩანაწერებიც იშლება', async () => {
    const eid = await submit(alice);
    await photo(alice, eid, await upload(alice, eid));
    expect(await call(alice, 'delete_event', [eid])).toBe(true);
    expect(Number((await t.admin('select count(*) as n from public.event_photos')).rows[0].n)).toBe(0);
  });
});

describe('გუნდი ხსნის ყდას ან ფოტოს', () => {
  it('მოდერატორი ხსნის მიზეზით, ფაილს შლის და ჟურნალში იწერება', async () => {
    const eid = await live();
    const [c, p] = [await upload(alice, eid), await upload(alice, eid)];
    await cover(alice, eid, c);
    await photo(alice, eid, p);
    await expect(call(alice, 'remove_event_media', [eid, c, 'სხვისი სურათია'])).rejects.toThrow(/forbidden/);
    await expect(call(mod, 'remove_event_media', [eid, c, ' '])).rejects.toThrow(/reason required/);
    await expect(call(mod, 'remove_event_media', [eid, name(eid), 'სხვისი სურათია'])).rejects.toThrow(/not found/);
    await call(mod, 'remove_event_media', [eid, c, 'სხვისი სურათია']);
    await call(admin, 'remove_event_media', [eid, p, 'ივენთს არ ეხება']);
    expect(await get(eid)).toMatchObject({ cover: null, photos: [] });
    expect(await unlink(mod, c)).toBe(1);
    expect(await unlink(admin, p)).toBe(1);
    expect(await log('event_media_remove')).toEqual([
      { action: 'event_media_remove', actor_id: mod, target_user: alice, detail: { event: eid, title: 'GGI ზამთრის ჯემი', what: 'cover', reason: 'სხვისი სურათია' } },
      { action: 'event_media_remove', actor_id: admin, target_user: alice, detail: { event: eid, title: 'GGI ზამთრის ჯემი', what: 'photo', reason: 'ივენთს არ ეხება' } },
    ]);
  });

  it('სხვა წევრი სხვის ფაილს კალათიდან ვერ შლის', async () => {
    const eid = await live();
    const loose = await upload(alice, eid);
    expect(await unlink(bob, loose)).toBe(0);
    expect(await unlink(null, loose)).toBe(0);
    expect(await unlink(alice, loose)).toBe(1);
  });
});
