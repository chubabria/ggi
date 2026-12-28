// ფოტოების ფილტრი ბაზაში: გამორთული არაფერს ცვლის; ჩართული შეუმოწმებელ ფაილს არ იღებს. წესები: 028_media_filter.sql.
import { describe, it, expect, beforeEach } from 'vitest';
import { randomUUID } from 'node:crypto';
import { createDb, LONG, SERVICE } from './helpers.js';

let t, alice, bob;
const POST = 'post-media';
const COMMENT = 'comment-media';
const call = async (user, fn, params = []) => (await t.as(user, `select public.${fn}(${params.map((_, i) => `$${i + 1}`).join(', ')}) as r`, params)).rows[0].r;
const put = (user, bucket, name) => t.as(user, 'insert into storage.objects (bucket_id, name) values ($1, $2)', [bucket, name]);
const upload = async (user, bucket) => { const n = `${randomUUID()}.webp`; await put(user, bucket, n); return n; };
const begin = (user, bucket, name) => call(user, 'begin_media_check', [bucket, name]);
const finish = (user, bucket, name, verdict) => call(user, 'finish_media_check', [bucket, name, verdict, { sexual: 0.1 }]);
const post = (user, media = []) => call(user, 'create_post', ['talk', 'სათაური ფოტოთი', LONG, null, media]);
const enable = (on) => t.admin('update public.media_filter set enabled = $1', [on]);

beforeEach(async () => { t = await createDb(); [alice, bob] = await Promise.all([t.signUp(), t.signUp()]); });

describe('ფილტრი', () => {
  it('გამორთული: შეუმოწმებელი ფოტო ძველებურად იდება', async () => {
    const pid = await post(alice, [await upload(alice, POST)]);
    await call(alice, 'add_comment', [pid, '', null, await upload(alice, COMMENT)]);
  });

  it('ჩართული: პოსტს და კომენტარს მხოლოდ სუფთად ცნობილი ფაილი ებმება; უფოტო პოსტი იწერება', async () => {
    await enable(true);
    const pid = await post(alice);
    for (const [bucket, use] of [[POST, (n) => post(alice, [n])], [COMMENT, (n) => call(alice, 'add_comment', [pid, '', null, n])]]) {
      const [a, b] = [await upload(alice, bucket), await upload(alice, bucket)];
      await expect(use(a)).rejects.toThrow('not checked');
      expect(await begin(alice, bucket, a)).toBe('check');
      await expect(use(a)).rejects.toThrow('not checked');
      await finish(SERVICE, bucket, a, 'ok');
      expect(await begin(alice, bucket, a)).toBe('ok');
      await use(a);
      await begin(alice, bucket, b);
      await finish(SERVICE, bucket, b, 'blocked');
      await expect(use(b)).rejects.toThrow('not checked');
      await expect(finish(SERVICE, bucket, b, 'ok')).rejects.toThrow('not found');
    }
  });

  it('შედეგს წევრი ვერ წერს, სხვის ფაილს ვერ ამოწმებს და ცხრილებს ვერ ხედავს', async () => {
    const a = await upload(alice, POST);
    await expect(begin(bob, POST, a)).rejects.toThrow('no file');
    await expect(begin(null, POST, a)).rejects.toThrow(/permission denied/);
    await begin(alice, POST, a);
    for (const who of [null, alice]) {
      await expect(finish(who, POST, a, 'ok')).rejects.toThrow(/permission denied/);
      for (const sql of ['select * from public.media_checks', 'select * from public.media_filter', 'update public.media_filter set enabled = false']) await expect(t.as(who, sql)).rejects.toThrow(/permission denied/);
    }
  });

  it('სუფთა ფოტოს წაშლის მერე იმავე სახელით სხვა ვერ აიტვირთება', async () => {
    for (const bucket of [POST, COMMENT]) {
      const a = await upload(alice, bucket);
      await begin(alice, bucket, a);
      await finish(SERVICE, bucket, a, 'ok');
      await t.as(alice, 'delete from storage.objects where bucket_id = $1 and name = $2', [bucket, a]);
      await expect(put(alice, bucket, a)).rejects.toThrow(/row-level security/);
    }
  });

  it('ერთ ფაილზე 5 ცდა, დღეში 100 ფაილი', async () => {
    const a = await upload(alice, POST);
    for (let i = 0; i < 5; i++) expect(await begin(alice, POST, a)).toBe('check');
    await expect(begin(alice, POST, a)).rejects.toThrow('not checked');
    await t.admin(`insert into public.media_checks (bucket, name, user_id) select 'post-media', 'old-' || g, $1 from generate_series(1, 99) g`, [alice]);
    await expect(begin(alice, POST, await upload(alice, POST))).rejects.toThrow('not checked');
    expect(await begin(bob, POST, await upload(bob, POST))).toBe('check');
  });
});
