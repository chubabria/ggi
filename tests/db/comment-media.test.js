// სურათი და გიფი კომენტარში: კალათის წესები, დაწერა ფაილით, ვის უჩანს, წაშლა და გუნდის მიერ მოხსნა.
// წესები: supabase/migrations/011_comment_media.sql.
import { describe, it, expect, beforeEach } from 'vitest';
import fs from 'node:fs';
import { randomUUID } from 'node:crypto';
import { createDb, LONG } from './helpers.js';
import { MEDIA_BUCKET, MEDIA_TYPES, MEDIA_LIMITS } from '../../src/lib/media.js';

let t, alice, bob, mod, admin, pid;
const SQL = fs.readFileSync(new URL('../../supabase/migrations/011_comment_media.sql', import.meta.url), 'utf8');
const call = async (user, fn, params = []) => (await t.as(user, `select public.${fn}(${params.map((_, i) => `$${i + 1}`).join(', ')}) as r`, params)).rows[0].r;
const say = (user, body = 'კარგი კითხვაა.', parent = null, media = null, on = pid) => call(user, 'add_comment', [on, body, parent, media]);
const thread = async (user = null, on = pid) => (await t.as(user, 'select * from public.comment_list($1)', [on])).rows;
const one = async (cid, user = null, on = pid) => (await thread(user, on)).find((c) => c.id === cid);
const file = (_user, ext = 'webp') => `${randomUUID()}.${ext}`;
// ატვირთვა ისე, როგორც Storage აკეთებს: სტრიქონი storage.objects-ში შესული წევრის სახელით.
const put = (user, path, bucket = MEDIA_BUCKET) => t.as(user, 'insert into storage.objects (bucket_id, name) values ($1, $2)', [bucket, path]);
const unlink = async (user, path) => (await t.as(user, `delete from storage.objects where bucket_id = $2 and name = $1`, [path, MEDIA_BUCKET])).affectedRows;
const stored = async (path) => Number((await t.admin('select count(*) as n from storage.objects where name = $1', [path])).rows[0].n);
const upload = async (user, ext = 'webp') => { const path = file(user, ext); await put(user, path); return path; };
const day = (off = 0) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Tbilisi' }).format(new Date(Date.now() + off * 864e5));

beforeEach(async () => {
  t = await createDb();
  [alice, bob, mod, admin] = await Promise.all([t.signUp({ name: 'Alice A' }), t.signUp(), t.signUp(), t.signUp()]);
  for (const [id, username] of [[alice, 'alice'], [bob, 'bob'], [mod, 'mod_one'], [admin, 'admin_one']]) await t.admin('update public.profiles set username = $2 where id = $1', [id, username]);
  await t.admin(`update public.profiles set role = 'moderator' where id = $1`, [mod]);
  await t.admin(`update public.profiles set role = 'admin' where id = $1`, [admin]);
  pid = await call(alice, 'create_post', ['talk', 'როგორ დავიწყო Godot-ით?', LONG, null]);
});

describe('კალათა', () => {
  it('საჯაროა, 5 MB-მდე, მხოლოდ სურათები; რიცხვები გვერდის ლოგიკას ემთხვევა', async () => {
    const b = (await t.admin('select * from storage.buckets where id = $1', [MEDIA_BUCKET])).rows[0];
    expect(b).toMatchObject({ public: true, file_size_limit: MEDIA_LIMITS.bytes });
    expect([...b.allowed_mime_types].sort()).toEqual(Object.keys(MEDIA_TYPES).sort());
    expect(SQL).toContain(`< ${MEDIA_LIMITS.perDay}`);
    for (const ext of Object.values(MEDIA_TYPES)) expect(SQL).toContain(ext);
  });

  it('წევრი ტვირთავს მხოლოდ შემთხვევითი სახელით და მხოლოდ სურათს', async () => {
    for (const ext of ['jpg', 'png', 'webp', 'gif']) await put(alice, file(alice, ext));
    for (const bad of ['photo.png', `${randomUUID()}.pdf`, `${randomUUID()}.svg`, `${alice}/${randomUUID()}.png`, `x/${randomUUID()}.png`, `${randomUUID()}.PNG`, `${randomUUID()}`]) {
      await expect(put(alice, bad), bad).rejects.toThrow(/row-level security/);
    }
    await expect(put(null, file(alice))).rejects.toThrow(/row-level security|permission denied/);
    // სხვა კალათაში ეს წესი არაფერს უშვებს
    await t.admin(`insert into storage.buckets (id, name) values ('other', 'other')`);
    await expect(put(alice, file(alice), 'other')).rejects.toThrow(/row-level security/);
  });

  it('დღეში მაქსიმუმ 60 ფაილი; ძველი ფაილი ლიმიტში არ ითვლება', async () => {
    await t.admin(`insert into storage.objects (bucket_id, name, owner_id, created_at) select $2, 'old/' || g, $1, now() - interval '25 hours' from generate_series(1, 80) g`, [alice, MEDIA_BUCKET]);
    await t.admin(`insert into storage.objects (bucket_id, name, owner_id) select 'event-docs', 'docs/' || g, $1 from generate_series(1, 80) g`, [alice]);
    await t.admin(`insert into storage.objects (bucket_id, name, owner_id) select $2, 'new/' || g, $1 from generate_series(1, 59) g`, [alice, MEDIA_BUCKET]);
    await put(alice, file(alice));
    await expect(put(alice, file(alice))).rejects.toThrow(/row-level security/);
    await put(bob, file(bob));
  });

  it('საკუთარ ფაილს წევრი ხედავს და შლის; სხვისას ვერა; გუნდი ნებისმიერს', async () => {
    const mine = await upload(alice);
    const other = await upload(bob);
    const seen = async (who) => (await t.as(who, 'select name from storage.objects where bucket_id = $1', [MEDIA_BUCKET])).rows.map((r) => r.name).sort();
    expect(await seen(alice)).toEqual([mine]);
    expect(await seen(mod)).toEqual([mine, other].sort());
    expect(await seen(null).catch(() => [])).toEqual([]);
    expect(await unlink(alice, other)).toBe(0);
    expect(await unlink(null, mine).catch(() => 0)).toBe(0);
    expect(await unlink(alice, mine)).toBe(1);
    expect(await unlink(mod, other)).toBe(1);
  });

  it('კომენტარზე მიბმულ საკუთარ ფაილსაც წევრი შლის; ანგარიშის წაშლამდე გვერდი იღებს საკუთარი ფაილების სიას', async () => {
    const path = await upload(bob);
    const spare = await upload(bob, 'gif');
    await upload(alice);
    await t.admin(`insert into storage.objects (bucket_id, name, owner_id) values ('event-docs', 'docs/1', $1)`, [bob]);
    await say(bob, 'ნახეთ', null, path);
    const mine = async (who) => (await t.as(who, 'select * from public.my_comment_media() as name')).rows.map((r) => r.name).sort();
    expect(await mine(bob)).toEqual([path, spare].sort());
    expect(await mine(mod)).toEqual([]);
    await expect(mine(null)).rejects.toThrow(/permission denied/);
    expect(await unlink(bob, path)).toBe(1);
    expect(await mine(bob)).toEqual([spare]);
  });

  it('ფაილის სახელში და სიაში წევრის შიდა ნომერი არ ჩანს', async () => {
    const path = await upload(bob);
    await say(bob, 'სურათი', null, path);
    expect(JSON.stringify(await thread(alice))).not.toContain(bob);
  });

  it('დამხმარე ფუნქციებს სტუმარი ვერ იძახებს', async () => {
    await expect(call(null, 'can_put_comment_media', [file(alice)])).rejects.toThrow(/permission denied/);
    await expect(call(null, 'can_drop_comment_media', [alice])).rejects.toThrow(/permission denied/);
    for (const who of [null, alice, admin]) await expect(call(who, 'insert_comment', [pid, null, 'პირდაპირ', null, null])).rejects.toThrow(/permission denied/);
  });
});

describe('კომენტარი სურათით', () => {
  it('წევრი წერს კომენტარს თავისი ატვირთული ფაილით; სიაში ჩანს ფაილის სახელი', async () => {
    const path = await upload(bob, 'gif');
    const cid = await say(bob, 'ნახეთ ეს', null, path);
    expect(await one(cid)).toMatchObject({ body: 'ნახეთ ეს', media: path, media_removed: null });
    // ძველი გვერდი p_media-ს არ აგზავნის: მუშაობს, როგორც ადრე
    const plain = (await t.as(bob, 'select public.add_comment($1, $2) as r', [pid, 'უსურათო'])).rows[0].r;
    expect(await one(plain)).toMatchObject({ media: null });
    const reply = (await t.as(alice, 'select public.add_comment($1, $2, $3) as r', [pid, 'პასუხი', cid])).rows[0].r;
    expect(await one(reply)).toMatchObject({ parent_id: cid, media: null });
  });

  it('სურათიან კომენტარს ტექსტი შეიძლება არ ჰქონდეს; უსურათოს არა', async () => {
    const path = await upload(bob);
    const cid = await say(bob, '   ', null, path);
    expect(await one(cid)).toMatchObject({ body: '', media: path });
    await expect(say(bob, '', null, null)).rejects.toThrow(/bad comment/);
    await expect(say(bob, 'ა', null, null)).rejects.toThrow(/bad comment/);
    // ერთი სიმბოლო სურათთან ერთადაც არ არის ტექსტი
    await expect(say(bob, 'ა', null, await upload(bob))).rejects.toThrow(/bad comment/);
    await expect(say(bob, 'ა'.repeat(2001), null, await upload(bob))).rejects.toThrow(/bad comment/);
  });

  it('ფაილი უნდა არსებობდეს, ამ წევრის იყოს, სწორი სახელი ჰქონდეს და სხვა კომენტარზე არ ეწეროს', async () => {
    await expect(say(bob, 'არ ამიტვირთავს', null, file(bob))).rejects.toThrow(/no file/);
    const foreign = await upload(alice);
    await expect(say(bob, 'სხვისი ფაილი', null, foreign)).rejects.toThrow(/no file/);
    for (const bad of ['x.png', `${bob}/a.png`, `https://evil.example/x.gif`, `${randomUUID()}.svg`, `../${randomUUID()}.png`, `${bob}/${randomUUID()}.png`]) {
      await expect(say(bob, 'ცუდი სახელი', null, bad), bad).rejects.toThrow(/bad media/);
    }
    const path = await upload(bob);
    await say(bob, 'პირველი', null, path);
    await expect(say(bob, 'მეორედ იგივე', null, path)).rejects.toThrow(/bad media/);
    // სხვა კალათაში ატვირთული ფაილი არ ითვლება
    const elsewhere = file(bob);
    await t.admin(`insert into storage.buckets (id, name) values ('other', 'other')`);
    await t.admin(`insert into storage.objects (bucket_id, name, owner_id) values ('other', $1, $2)`, [elsewhere, bob]);
    await expect(say(bob, 'სხვა კალათა', null, elsewhere)).rejects.toThrow(/no file/);
  });

  it('სტუმარი ხედავს სურათს, მაგრამ სურათით ვერ წერს', async () => {
    const path = await upload(bob);
    const cid = await say(bob, 'სურათი', null, path);
    expect((await one(cid, null)).media).toBe(path);
    await expect(say(null, 'სტუმარი', null, path)).rejects.toThrow(/permission denied/);
  });

  it('ივენთის ქვეშაც იგივე წესია', async () => {
    const eid = await call(alice, 'submit_event', ['jam', 'GGI ზამთრის ჯემი', 'GGI', day(-10), null, 'თბილისი', LONG, null, false]);
    await call(admin, 'decide_event', [eid, 'published', null]);
    const path = await upload(bob, 'png');
    const cid = await call(bob, 'add_event_comment', [eid, '', null, path]);
    const rows = (await t.as(null, 'select * from public.event_comment_list($1)', [eid])).rows;
    expect(rows.find((c) => c.id === cid)).toMatchObject({ body: '', media: path });
    await expect(call(bob, 'add_event_comment', [eid, 'მეორედ', null, path])).rejects.toThrow(/bad media/);
  });

  it('შესწორება სურათს ინარჩუნებს; სურათიანს ტექსტი ეხსნება, უსურათოს არა', async () => {
    const path = await upload(bob);
    const cid = await say(bob, 'ტექსტი და სურათი', null, path);
    await call(bob, 'edit_comment', [cid, '']);
    expect(await one(cid)).toMatchObject({ body: '', media: path });
    await call(bob, 'edit_comment', [cid, 'ისევ ტექსტი']);
    expect(await one(cid)).toMatchObject({ body: 'ისევ ტექსტი', media: path });
    await expect(call(bob, 'edit_comment', [cid, 'ა'])).rejects.toThrow(/bad comment/);
    const plain = await say(bob, 'უსურათო');
    await expect(call(bob, 'edit_comment', [plain, ''])).rejects.toThrow(/bad comment/);
  });

  it('სურათს პირდაპირ ცხრილში ვერავინ ცვლის', async () => {
    const cid = await say(bob, 'სურათი', null, await upload(bob));
    for (const who of [null, bob, mod, admin]) {
      await expect(t.as(who, 'update public.post_comments set media = null where id = $1', [cid])).rejects.toThrow(/permission denied/);
      await expect(t.as(who, 'select media from public.post_comments')).rejects.toThrow(/permission denied/);
    }
  });
});

describe('დამალვა და წაშლა', () => {
  it('დამალულ კომენტარზე სურათს ხედავს მხოლოდ ავტორი და გუნდი', async () => {
    const path = await upload(bob);
    const cid = await say(bob, 'სადავო სურათი', null, path);
    await say(alice, 'პასუხი', cid);
    await call(mod, 'moderate_comment', [cid, true, 'წესებს არღვევს']);
    expect(await one(cid, null)).toMatchObject({ status: 'hidden', body: null, media: null });
    expect(await one(cid, alice)).toMatchObject({ media: null });
    expect(await one(cid, bob)).toMatchObject({ media: path });
    expect(await one(cid, mod)).toMatchObject({ media: path });
    await call(mod, 'moderate_comment', [cid, false, null]);
    expect((await one(cid, null)).media).toBe(path);
  });

  it('წაშლა: უპასუხო კომენტარი ქრება; პასუხებიანზე რჩება ცარიელი ადგილი სურათის გარეშე', async () => {
    const lone = await say(bob, 'მარტო', null, await upload(bob));
    expect(await call(bob, 'delete_comment', [lone])).toBe(true);
    expect(await one(lone)).toBeUndefined();

    const path = await upload(bob);
    const cid = await say(bob, '', null, path);
    await say(alice, 'პასუხი', cid);
    expect(await call(bob, 'delete_comment', [cid])).toBe(true);
    expect(await one(cid, bob)).toMatchObject({ status: 'deleted', body: null, media: null, media_removed: null });
    expect((await t.admin('select media, media_removed, body from public.post_comments where id = $1', [cid])).rows[0]).toEqual({ media: null, media_removed: null, body: '' });
    // ფაილს გვერდი შლის; წაშლის შემდეგ იგივე ფაილი ახალ კომენტარზე შეიძლება დაეწეროს
    expect(await stored(path)).toBe(1);
    await say(bob, 'თავიდან', null, path);
  });

  it('ანგარიშის წაშლა: სურათიანი კომენტარი ცარიელ ადგილად რჩება სურათის გარეშე', async () => {
    const cid = await say(bob, 'სურათი', null, await upload(bob));
    await say(alice, 'პასუხი', cid);
    const lone = await say(bob, '', null, await upload(bob));
    await call(bob, 'delete_my_account');
    expect(await one(lone)).toBeUndefined();
    expect(await one(cid)).toMatchObject({ status: 'deleted', media: null, username: null });
  });
});

describe('გუნდი ხსნის სურათს', () => {
  let cid, path;
  beforeEach(async () => {
    path = await upload(bob);
    cid = await say(bob, 'სურათი ტექსტით', null, path);
  });

  it('ჯერ ფაილი იშლება, მერე კომენტარზე რჩება მიზეზი და ტექსტი; ჟურნალში იწერება', async () => {
    await expect(call(mod, 'remove_comment_media', [cid, 'წესებს არღვევს'])).rejects.toThrow(/file not removed/);
    expect(await unlink(mod, path)).toBe(1);
    await call(mod, 'remove_comment_media', [cid, '  წესებს არღვევს  ']);
    expect(await one(cid)).toMatchObject({ body: 'სურათი ტექსტით', media: null, media_removed: 'წესებს არღვევს', status: 'published' });
    const log = (await t.admin(`select * from public.mod_log where action = 'media_remove'`)).rows;
    expect(log).toHaveLength(1);
    expect(log[0]).toMatchObject({ actor_id: mod, target_user: bob, detail: { post: pid, comment: cid, reason: 'წესებს არღვევს' } });
    // მეორედ აღარაფერია მოსახსნელი
    await expect(call(mod, 'remove_comment_media', [cid, 'კიდევ ერთხელ'])).rejects.toThrow(/not found/);
  });

  it('მხოლოდ სურათისგან შემდგარი კომენტარი მოხსნის შემდეგაც რჩება, მიზეზით', async () => {
    const p2 = await upload(bob, 'gif');
    const only = await say(bob, '', null, p2);
    await unlink(admin, p2);
    await call(admin, 'remove_comment_media', [only, 'სპამი']);
    expect(await one(only)).toMatchObject({ body: '', media: null, media_removed: 'სპამი' });
    // ავტორს შეუძლია ტექსტი დაამატოს ან წაშალოს
    await call(bob, 'edit_comment', [only, 'ბოდიში']);
    expect(await call(bob, 'delete_comment', [only])).toBe(true);
  });

  it('წევრი და სტუმარი ვერ ხსნის; მიზეზი სავალდებულოა', async () => {
    await unlink(mod, path);
    await expect(call(bob, 'remove_comment_media', [cid, 'ჩემი სურათია'])).rejects.toThrow(/forbidden/);
    await expect(call(alice, 'remove_comment_media', [cid, 'არ მომწონს'])).rejects.toThrow(/forbidden/);
    await expect(call(null, 'remove_comment_media', [cid, 'სტუმარი'])).rejects.toThrow(/permission denied/);
    for (const bad of [null, '', '  ', 'აა', 'ა'.repeat(301)]) await expect(call(mod, 'remove_comment_media', [cid, bad])).rejects.toThrow(/reason required/);
    await expect(call(mod, 'remove_comment_media', [randomUUID(), 'არარსებული'])).rejects.toThrow(/not found/);
    const plain = await say(bob, 'უსურათო');
    await expect(call(mod, 'remove_comment_media', [plain, 'სურათი არ აქვს'])).rejects.toThrow(/not found/);
  });
});

describe('ძველი ბაზიდან გადასვლა', () => {
  it('010-ზე დაწერილი კომენტარები და წაშლილი ადგილები 011-ის შემდეგაც ადგილზეა', async () => {
    const old = await createDb({ upTo: '010_comment_threads.sql' });
    const [a, b] = await Promise.all([old.signUp(), old.signUp()]);
    const run = async (user, fn, params) => (await old.as(user, `select public.${fn}(${params.map((_, i) => `$${i + 1}`).join(', ')}) as r`, params)).rows[0].r;
    const p = await run(a, 'create_post', ['talk', 'ძველი პოსტი სათაურით', LONG, null]);
    const c1 = await run(b, 'add_comment', [p, 'ძველი კომენტარი', null]);
    const c2 = await run(a, 'add_comment', [p, 'პასუხი', c1]);
    await run(b, 'delete_comment', [c1]);
    await old.db.exec(SQL);
    const rows = (await old.as(null, 'select * from public.comment_list($1)', [p])).rows;
    expect(rows.find((c) => c.id === c1)).toMatchObject({ status: 'deleted', media: null });
    expect(rows.find((c) => c.id === c2)).toMatchObject({ body: 'პასუხი', media: null, media_removed: null });
  });
});
