// ფოტოები პოსტში: კალათის წესები, დაწერა, შესწორება, ვის უჩანს და გუნდის მიერ მოხსნა.
// წესები: supabase/migrations/026_post_photos.sql.
import { describe, it, expect, beforeEach } from 'vitest';
import { randomUUID } from 'node:crypto';
import { createDb, LONG } from './helpers.js';
import { PHOTO_BUCKET, PHOTO_LIMITS } from '../../src/lib/media.js';

let t, alice, bob, mod;
const TITLE = 'დევლოგი ფოტოებით';
const call = async (user, fn, params = []) => (await t.as(user, `select public.${fn}(${params.map((_, i) => `$${i + 1}`).join(', ')}) as r`, params)).rows[0].r;
const post = (user, media) => call(user, 'create_post', ['devlog', TITLE, LONG, null, ...(media === undefined ? [] : [media])]);
const edit = (user, pid, media) => call(user, 'edit_post', [pid, 'devlog', TITLE, LONG, null, ...(media === undefined ? [] : [media])]);
const get = async (pid, user = null) => (await t.as(user, 'select * from public.post_get($1)', [pid])).rows[0];
const feed = async () => (await t.as(null, 'select * from public.post_feed()')).rows;
const name = (ext = 'webp') => `${randomUUID()}.${ext}`;
const put = (user, path) => t.as(user, 'insert into storage.objects (bucket_id, name) values ($1, $2)', [PHOTO_BUCKET, path]);
const upload = async (user, ext) => { const p = name(ext); await put(user, p); return p; };
const unlink = async (user, path) => (await t.as(user, 'delete from storage.objects where bucket_id = $1 and name = $2', [PHOTO_BUCKET, path])).affectedRows;

beforeEach(async () => {
  t = await createDb();
  [alice, bob, mod] = await Promise.all([t.signUp(), t.signUp(), t.signUp()]);
  await t.admin(`update public.profiles set role = 'moderator' where id = $1`, [mod]);
});

describe('კალათა', () => {
  it('ატვირთავს მხოლოდ წევრი, შემთხვევითი სახელით, დღეში 30-ს', async () => {
    await put(alice, name());
    await put(alice, name('jpg'));
    for (const bad of ['photo.webp', name('gif'), name('png'), `x/${name()}`]) await expect(put(alice, bad), bad).rejects.toThrow(/row-level security/);
    await expect(put(null, name())).rejects.toThrow(/row-level security/);
    for (let i = 2; i < PHOTO_LIMITS.perDay; i++) await put(alice, name());
    await expect(put(alice, name())).rejects.toThrow(/row-level security/);
    await put(bob, name());
  });
  it('ფაილს შლის პატრონი ან გუნდი; საკუთარი სია მხოლოდ საკუთარია', async () => {
    const [a, b] = [await upload(alice), await upload(alice)];
    expect(await unlink(bob, a)).toBe(0);
    const mine = async (who) => (await t.as(who, 'select * from public.my_post_media() as name')).rows.map((r) => r.name).sort();
    expect(await mine(alice)).toEqual([a, b].sort());
    expect(await mine(bob)).toEqual([]);
    await expect(mine(null)).rejects.toThrow(/permission denied/);
    expect(await unlink(alice, a)).toBe(1);
    expect(await unlink(mod, b)).toBe(1);
  });
});

describe('დაწერა და შესწორება', () => {
  it('ფოტოები რიგით ინახება; ლენტაში პირველი ჩანს; ძველი გამოძახება ფოტოს გარეშე მუშაობს', async () => {
    const files = [await upload(alice), await upload(alice, 'jpg')];
    const pid = await post(alice, files);
    expect((await get(pid)).media).toEqual(files);
    expect((await feed())[0].cover).toBe(files[0]);
    const plain = await post(bob);
    expect((await get(plain)).media).toEqual([]);
    expect((await feed()).find((p) => p.id === plain).cover).toBeNull();
  });
  it('უარი: სხვისი ან არარსებული ფაილი, გამეორება, ხუთი ფოტო, უცხო მისამართი, სხვა პოსტის ფოტო', async () => {
    const mine = [];
    for (let i = 0; i < 5; i++) mine.push(await upload(alice));
    const other = await upload(bob);
    await expect(post(alice, [other])).rejects.toThrow('no file');
    await expect(post(alice, [name()])).rejects.toThrow('no file');
    for (const bad of [mine, [mine[0], mine[0]], ['https://evil.example/a.webp'], [null], [mine[0], null]]) await expect(post(alice, bad)).rejects.toThrow('bad media');
    await post(alice, mine.slice(0, 4));
    await expect(post(alice, [mine[0]])).rejects.toThrow('bad media');
    await expect(call(alice, 'check_post_media', [[], []])).rejects.toThrow(/permission denied/);
  });
  it('შესწორება: უცვლელი რჩება, თუ სია არ მოვიდა; იცვლება რიგი, ემატება და იხსნება', async () => {
    const [a, b, c] = [await upload(alice), await upload(alice), await upload(alice)];
    const pid = await post(alice, [a, b]);
    await edit(alice, pid);
    expect((await get(pid)).media).toEqual([a, b]);
    await edit(alice, pid, [b, c]);
    expect((await get(pid)).media).toEqual([b, c]);
    await expect(edit(alice, pid, [await upload(bob)])).rejects.toThrow('no file');
    await expect(edit(bob, pid, [])).rejects.toThrow('not found');
    await edit(alice, pid, []);
    expect((await get(pid)).media).toEqual([]);
  });
});

describe('გუნდი ხსნის ფოტოებს', () => {
  it('ჯერ ფაილები იშლება, მერე რჩება მიზეზი და ჩანაწერი ჟურნალში; ახალი ფოტო მიზეზს ცვლის', async () => {
    const a = await upload(alice);
    const pid = await post(alice, [a]);
    await expect(call(alice, 'remove_post_media', [pid, 'მიზეზი'])).rejects.toThrow('forbidden');
    await expect(call(mod, 'remove_post_media', [pid, ' '])).rejects.toThrow('reason required');
    await expect(call(mod, 'remove_post_media', [pid, 'სხვისი ფოტო'])).rejects.toThrow('file not removed');
    await unlink(mod, a);
    await call(mod, 'remove_post_media', [pid, 'სხვისი ფოტო']);
    expect(await get(pid)).toMatchObject({ media: [], media_removed: 'სხვისი ფოტო', title: TITLE });
    await expect(call(mod, 'remove_post_media', [pid, 'სხვისი ფოტო'])).rejects.toThrow('not found');
    expect((await t.admin(`select target_user, detail from public.mod_log where action = 'post_media_remove'`)).rows)
      .toEqual([{ target_user: alice, detail: { post: pid, title: TITLE, reason: 'სხვისი ფოტო' } }]);
    await edit(alice, pid);
    expect((await get(pid)).media_removed).toBe('სხვისი ფოტო');
    await edit(alice, pid, [await upload(alice)]);
    expect((await get(pid)).media_removed).toBeNull();
  });
});
