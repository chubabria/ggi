// ივენთებისა და ღია ანგარიშების წესები ბაზაში: ვინ ამატებს, ვინ ადასტურებს, ვინ ხედავს მონახაზს,
// რა აღარ იშლება გამოქვეყნების შემდეგ და ვის შეუძლია ფაილის ატვირთვა.
import { describe, it, expect, beforeEach } from 'vitest';
import fs from 'node:fs';
import { randomUUID } from 'node:crypto';
import { createDb, LONG } from './helpers.js';

let t, alice, bob, carol, mod, admin;
const call = async (user, fn, params = []) => (await t.as(user, `select public.${fn}(${params.map((_, i) => `$${i + 1}`).join(', ')}) as r`, params)).rows[0].r;
// თარიღი თბილისის დროით, დღეიდან off დღით გადაწეული.
const day = (off = 0) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Tbilisi' }).format(new Date(Date.now() + off * 864e5));
const TITLE = 'GGI ზამთრის ჯემი';
const fields = (over = {}) => {
  const e = { kind: 'jam', title: TITLE, organizer: 'GGI', starts: day(-10), ends: day(-8), place: 'თბილისი', about: LONG, link: null, open: false, ...over };
  return [e.kind, e.title, e.organizer, e.starts, e.ends, e.place, e.about, e.link, e.open];
};
const submit = (user, over = {}) => call(user, 'submit_event', fields(over));
const edit = (user, eid, over = {}) => call(user, 'edit_event', [eid, ...fields(over)]);
const decide = (user, eid, status, reason = null) => call(user, 'decide_event', [eid, status, reason]);
// დადასტურებული ივენთი.
const live = async (user = alice, over = {}) => {
  const eid = await submit(user, over);
  await decide(admin, eid, 'published');
  return eid;
};
const line = (user, eid, over = {}) => {
  const l = { type: 'expense', amount: 120.5, currency: 'GEL', party: 'შპს დარბაზი', purpose: 'დარბაზის ქირა', date: day(-9), ...over };
  return call(user, 'add_event_line', [eid, l.type, l.amount, l.currency, l.party, l.purpose, l.date]);
};
const publish = (user, eid, note = null) => call(user, 'publish_event_report', [eid, note]);
const list = async (user = null, limit = 200) => (await t.as(user, 'select * from public.event_list($1)', [limit])).rows;
const get = async (eid, user = null) => (await t.as(user, 'select * from public.event_get($1)', [eid])).rows[0];
const report = async (eid, user = null) => (await t.as(user, 'select * from public.event_report($1)', [eid])).rows;
const docs = async (eid, user = null) => (await t.as(user, 'select * from public.event_doc_list($1)', [eid])).rows;
const comments = async (eid, user = null) => (await t.as(user, 'select * from public.event_comment_list($1)', [eid])).rows;
const log = async (action) => (await t.admin('select action, actor_id, target_user, detail from public.mod_log where action = $1 order by id', [action])).rows;
const count = async (table) => Number((await t.admin(`select count(*) as n from ${table}`)).rows[0].n);
// ფაილის ატვირთვა ისე, როგორც Storage აკეთებს: სტრიქონი storage.objects-ში შესული წევრის სახელით.
const name = (eid, ext = 'pdf') => `${eid}/${randomUUID()}.${ext}`;
const put = (user, path, bucket = 'event-docs') => t.as(user, 'insert into storage.objects (bucket_id, name) values ($1, $2)', [bucket, path]);
const upload = async (user, eid, ext = 'pdf') => { const path = name(eid, ext); await put(user, path); return path; };
const unlink = async (user, path) => (await t.as(user, `delete from storage.objects where bucket_id = 'event-docs' and name = $1`, [path])).affectedRows;
const addDoc = (user, eid, path, over = {}) => call(user, 'add_event_doc', [eid, over.line ?? null, path, over.label ?? 'დარბაზის ინვოისი']);
const RLS = /row-level security/;

beforeEach(async () => {
  t = await createDb();
  [alice, bob, carol, mod, admin] = await Promise.all([t.signUp({ name: 'Alice A' }), t.signUp(), t.signUp(), t.signUp(), t.signUp()]);
  for (const [id, username] of [[alice, 'alice'], [bob, 'bob'], [carol, 'carol'], [mod, 'mod_one'], [admin, 'admin_one']]) await t.admin('update public.profiles set username = $2 where id = $1', [id, username]);
  await t.admin(`update public.profiles set role = 'moderator' where id = $1`, [mod]);
  await t.admin(`update public.profiles set role = 'admin' where id = $1`, [admin]);
});

describe('უფლებები', () => {
  it('ცხრილებს პირდაპირ ვერავინ კითხულობს და ვერ წერს, გუნდიც კი', async () => {
    const eid = await live();
    await line(alice, eid);
    for (const who of [null, alice, mod, admin]) {
      for (const table of ['events', 'event_lines', 'event_docs']) {
        await expect(t.as(who, `select * from public.${table}`), table).rejects.toThrow(/permission denied/);
        await expect(t.as(who, `delete from public.${table}`), table).rejects.toThrow(/permission denied/);
      }
      await expect(t.as(who, `update public.events set status = 'published', report_at = now()`)).rejects.toThrow(/permission denied/);
      await expect(t.as(who, 'update public.event_lines set amount = 1')).rejects.toThrow(/permission denied/);
      await expect(t.as(who, 'insert into public.event_lines (event_id, type, amount, currency, purpose, on_date) values ($1, $2, 5, $3, $4, now())', [eid, 'income', 'GEL', 'შემოწირულობა'])).rejects.toThrow(/permission denied/);
    }
  });

  it('სტუმარი კითხულობს, მაგრამ ვერაფერს წერს', async () => {
    const eid = await live();
    await line(alice, eid);
    await publish(alice, eid);
    expect((await list()).map((e) => e.id)).toEqual([eid]);
    expect(await get(eid)).toMatchObject({ title: TITLE, mine: false, status: 'published' });
    expect(await report(eid)).toHaveLength(1);
    expect(await docs(eid)).toEqual([]);
    expect(await comments(eid)).toEqual([]);
    const denied = [
      ['submit_event', fields()], ['edit_event', [eid, ...fields()]], ['delete_event', [eid]], ['decide_event', [eid, 'hidden', 'მიზეზი']],
      ['add_event_line', [eid, 'income', 5, 'GEL', null, 'შემოწირულობა', day()]], ['drop_event_line', [1]], ['void_event_line', [1, 'შეცდომა']],
      ['add_event_doc', [eid, null, name(eid), 'ჩეკი']], ['drop_event_doc', [eid]], ['remove_event_doc', [eid, 'მიზეზი']],
      ['publish_event_report', [eid, null]], ['my_events', []], ['staff_events', []], ['add_event_comment', [eid, 'კითხვა მაქვს']],
    ];
    for (const [fn, params] of denied) await expect(call(null, fn, params), fn).rejects.toThrow(/permission denied/);
  });

  it('შიდა დამხმარე ფუნქციებს საიტიდან ვერავინ იძახებს', async () => {
    for (const who of [null, alice, admin]) {
      await expect(call(who, 'event_visible', ['hidden', alice])).rejects.toThrow(/permission denied/);
      await expect(call(who, 'event_books_visible', ['published', alice, null])).rejects.toThrow(/permission denied/);
      await expect(call(who, 'today_tbilisi')).rejects.toThrow(/permission denied/);
      await expect(call(who, 'event_fields_ok', fields().slice(0, 8))).rejects.toThrow(/permission denied/);
    }
  });

  it('წევრი და მოდერატორი ივენთს ვერ ადასტურებს და ადმინის რიგს ვერ ხედავს', async () => {
    const eid = await submit(alice);
    for (const who of [alice, bob, mod]) {
      await expect(decide(who, eid, 'published')).rejects.toThrow(/forbidden/);
      await expect(t.as(who, 'select * from public.staff_events()')).rejects.toThrow(/forbidden/);
    }
    expect((await get(eid, alice)).status).toBe('pending');
  });
});

describe('ივენთის დამატება', () => {
  it('წევრის ივენთი ჯერ განსახილველია: ხედავს თვითონ და გუნდი, სხვები ვერა', async () => {
    const eid = await submit(alice, { open: true });
    expect(await list()).toEqual([]);
    expect(await get(eid, alice)).toMatchObject({ status: 'pending', mine: true, open_books: true, username: 'alice', comments: 0 });
    expect(await get(eid)).toBeUndefined();
    expect(await get(eid, bob)).toBeUndefined();
    expect(await get(eid, mod)).toMatchObject({ status: 'pending', mine: false });
    expect((await t.as(alice, 'select * from public.my_events()')).rows).toMatchObject([{ id: eid, status: 'pending', lines: 0 }]);
    expect((await t.as(bob, 'select * from public.my_events()')).rows).toEqual([]);
    expect(await log('event_approve')).toEqual([]);
  });

  it('ადმინის ივენთი მაშინვე ქვეყნდება და ჟურნალში იწერება', async () => {
    const eid = await submit(admin);
    expect((await list()).map((e) => e.id)).toEqual([eid]);
    expect(await log('event_approve')).toEqual([{ action: 'event_approve', actor_id: admin, target_user: admin, detail: { event: eid, title: TITLE } }]);
  });

  it('ივენთი და სია ორგანიზატორის შიდა ნომერს არ აჩვენებს', async () => {
    const eid = await live();
    const keys = [...Object.keys(await get(eid)), ...Object.keys((await list())[0])];
    expect(keys).not.toContain('user_id');
    expect(keys).not.toContain('decided_by');
    expect(JSON.stringify([await get(eid), await list()])).not.toContain(alice);
  });

  it('ტექსტი იჭრება; ცარიელი ბმული ცარიელად რჩება', async () => {
    const eid = await submit(alice, { title: `  ${TITLE}\n`, organizer: ' GGI ', place: '\tთბილისი ', about: `\n${LONG}\n\n`, link: '   ' });
    expect(await get(eid, alice)).toMatchObject({ title: TITLE, organizer: 'GGI', place: 'თბილისი', about: LONG, link: null, ends_on: expect.anything() });
    const one = await submit(alice, { ends: null, link: ' https://example.com/jam ' });
    expect(await get(one, alice)).toMatchObject({ ends_on: null, link: 'https://example.com/jam' });
  });

  it('არასწორი მონაცემი არ ინახება', async () => {
    const bad = [
      { kind: 'party' }, { kind: null }, { title: 'მოკ' }, { title: 'ა'.repeat(121) }, { title: 'ორი\nხაზი აქ' },
      { organizer: 'ა' }, { organizer: 'ა'.repeat(121) }, { starts: null }, { starts: '2009-12-31' }, { starts: day(1200), ends: null },
      { ends: day(-11) }, { ends: day(60) }, { place: 'ა' }, { about: 'მოკლე აღწერა' }, { about: 'ა'.repeat(4001) },
      { link: 'http://example.com/jam' }, { link: 'https://exa mple.com' }, { link: 'javascript:alert(1)' }, { link: 'https://a.b' },
    ];
    for (const over of bad) await expect(submit(alice, over), JSON.stringify(over).slice(0, 60)).rejects.toThrow(/bad event/);
    expect(await count('public.events')).toBe(0);
  });

  it('ზღვრული სიგრძეები და თარიღები გადის', async () => {
    await submit(alice, { title: 'ა'.repeat(5), organizer: 'აბ', place: 'აბ', about: 'ა'.repeat(30), starts: '2010-01-01', ends: '2010-03-02' });
    await submit(alice, { title: 'ა'.repeat(120), organizer: 'ა'.repeat(120), place: 'ა'.repeat(120), about: 'ა'.repeat(4000), starts: day(1099), ends: null, link: `https://example.com/${'a'.repeat(280)}` });
    expect(await count('public.events')).toBe(2);
  });

  it('ერთდროულად მაქსიმუმ 3 განსახილველი ივენთი; ადმინს ლიმიტი არ აქვს', async () => {
    const first = await submit(alice);
    await submit(alice);
    await submit(alice);
    await expect(submit(alice)).rejects.toThrow(/too many events/);
    await decide(admin, first, 'published');
    await submit(alice);
    await expect(submit(alice)).rejects.toThrow(/too many events/);
    await submit(bob);
    for (let i = 0; i < 5; i++) await submit(admin);
    expect(await count('public.events')).toBe(10);
  });
});

describe('გადაწყვეტილება', () => {
  it('ადმინი ადასტურებს: ივენთი საჯარო ხდება და ჟურნალში იწერება', async () => {
    const eid = await submit(alice);
    await decide(admin, eid, 'published');
    expect((await list()).map((e) => e.id)).toEqual([eid]);
    expect(await get(eid)).toMatchObject({ status: 'published', status_reason: null });
    expect(await log('event_approve')).toEqual([{ action: 'event_approve', actor_id: admin, target_user: alice, detail: { event: eid, title: TITLE } }]);
    await expect(decide(admin, eid, 'published')).rejects.toThrow(/bad decision/);
  });

  it('უარყოფას მიზეზი სჭირდება; ორგანიზატორი მიზეზს ხედავს; შესწორება ივენთს ისევ განსახილველად აბრუნებს', async () => {
    const eid = await submit(alice);
    for (const why of [null, '', ' ა ', 'ა'.repeat(301)]) await expect(decide(admin, eid, 'rejected', why)).rejects.toThrow(/reason required/);
    await decide(admin, eid, 'rejected', ' ეს ივენთი გეიმინგს არ ეხება ');
    expect(await get(eid, alice)).toMatchObject({ status: 'rejected', status_reason: 'ეს ივენთი გეიმინგს არ ეხება' });
    expect(await get(eid)).toBeUndefined();
    expect(await log('event_reject')).toMatchObject([{ actor_id: admin, target_user: alice, detail: { event: eid, title: TITLE, reason: 'ეს ივენთი გეიმინგს არ ეხება' } }]);
    await edit(alice, eid, { title: 'თამაშების ჯემი თბილისში' });
    expect(await get(eid, alice)).toMatchObject({ status: 'pending', status_reason: null, title: 'თამაშების ჯემი თბილისში' });
    await decide(admin, eid, 'published');
    expect(await list()).toHaveLength(1);
  });

  it('დამალვა და დაბრუნება: დამალული ივენთი ორგანიზატორს და გუნდს უჩანს, სხვებს არა', async () => {
    const eid = await live();
    await line(alice, eid);
    await publish(alice, eid);
    await expect(decide(admin, eid, 'hidden')).rejects.toThrow(/reason required/);
    await decide(admin, eid, 'hidden', 'ყალბი ივენთია');
    expect(await list()).toEqual([]);
    expect(await get(eid)).toBeUndefined();
    expect(await report(eid)).toEqual([]);
    expect(await report(eid, bob)).toEqual([]);
    expect(await get(eid, alice)).toMatchObject({ status: 'hidden', status_reason: 'ყალბი ივენთია' });
    expect(await report(eid, alice)).toHaveLength(1);
    expect(await report(eid, mod)).toHaveLength(1);
    await expect(edit(alice, eid)).rejects.toThrow(/not found/);
    await decide(admin, eid, 'published');
    expect(await report(eid)).toHaveLength(1);
    expect((await log('event_hide'))[0].detail).toEqual({ event: eid, title: TITLE, reason: 'ყალბი ივენთია' });
    expect((await log('event_restore'))[0].detail).toEqual({ event: eid, title: TITLE });
  });

  it('უაზრო გადასვლა შეცდომაა', async () => {
    const pending = await submit(alice);
    const shown = await live(bob);
    await expect(decide(admin, pending, 'hidden', 'მიზეზი აქ')).rejects.toThrow(/bad decision/);
    await expect(decide(admin, shown, 'rejected', 'მიზეზი აქ')).rejects.toThrow(/bad decision/);
    await expect(decide(admin, shown, 'deleted', 'მიზეზი აქ')).rejects.toThrow(/bad decision/);
    await expect(decide(admin, shown, null)).rejects.toThrow(/bad decision/);
    await expect(decide(admin, randomUUID(), 'published')).rejects.toThrow(/not found/);
  });

  it('ორგანიზატორი ასწორებს გამოქვეყნებულ ივენთს; ღია ანგარიშის დაპირება უკან არ მიდის', async () => {
    const eid = await live(alice, { open: true });
    await edit(alice, eid, { place: 'ბათუმი', open: false });
    expect(await get(eid)).toMatchObject({ status: 'published', place: 'ბათუმი', open_books: true });
    expect((await get(eid)).edited_at).not.toBeNull();
    const quiet = await live(bob);
    await edit(bob, quiet, { open: true });
    expect((await get(quiet)).open_books).toBe(true);
    await expect(edit(bob, eid)).rejects.toThrow(/not found/);
    await expect(edit(admin, eid)).rejects.toThrow(/not found/);
    await expect(edit(alice, eid, { title: 'მოკ' })).rejects.toThrow(/bad event/);
  });

  it('გაუქმება: მხოლოდ სანამ ივენთი საჯარო არ გამხდარა, და მხოლოდ ორგანიზატორი', async () => {
    const pending = await submit(alice);
    const rejected = await submit(alice);
    await decide(admin, rejected, 'rejected', 'მიზეზი აქ');
    const shown = await live(alice);
    expect(await call(bob, 'delete_event', [pending])).toBe(false);
    expect(await call(admin, 'delete_event', [pending])).toBe(false);
    expect(await call(alice, 'delete_event', [pending])).toBe(true);
    expect(await call(alice, 'delete_event', [rejected])).toBe(true);
    expect(await call(alice, 'delete_event', [shown])).toBe(false);
    expect(await count('public.events')).toBe(1);
  });
});

describe('ანგარიშის სტრიქონები', () => {
  it('სტრიქონს ამატებს მხოლოდ დადასტურებული ივენთის ორგანიზატორი', async () => {
    const pending = await submit(alice);
    await expect(line(alice, pending)).rejects.toThrow(/not approved/);
    const eid = await live();
    await expect(line(bob, eid)).rejects.toThrow(/not found/);
    await expect(line(admin, eid)).rejects.toThrow(/not found/);
    const lid = await line(alice, eid, { type: 'income', amount: '1500.00', currency: 'USD', party: '  ', purpose: ' შემოწირულობა ' });
    expect(await report(eid, alice)).toMatchObject([{ id: lid, type: 'income', amount: '1500.00', currency: 'USD', party: null, purpose: 'შემოწირულობა', voided_at: null, late: false }]);
  });

  it('არასწორი სტრიქონი არ ინახება', async () => {
    const eid = await live();
    const bad = [
      { type: 'gift' }, { type: null }, { amount: 0 }, { amount: -5 }, { amount: null }, { amount: 10.555 }, { amount: 100000001 },
      { currency: 'GBP' }, { currency: null }, { party: 'ა' }, { party: 'ა'.repeat(121) }, { party: 'ორი\nხაზი' },
      { purpose: 'აბ' }, { purpose: 'ა'.repeat(201) }, { date: null }, { date: day(2) }, { date: '2009-12-31' },
    ];
    for (const over of bad) await expect(line(alice, eid, over), JSON.stringify(over).slice(0, 60)).rejects.toThrow(/bad line/);
    await line(alice, eid, { amount: 0.01, date: day(1), party: 'აბ', purpose: 'აბგ' });
    await line(alice, eid, { amount: 100000000, date: '2010-01-01' });
    expect(await count('public.event_lines')).toBe(2);
  });

  it('მონახაზი მხოლოდ ორგანიზატორს და გუნდს უჩანს', async () => {
    const eid = await live();
    await line(alice, eid);
    expect(await report(eid)).toEqual([]);
    expect(await report(eid, bob)).toEqual([]);
    expect(await report(eid, alice)).toHaveLength(1);
    expect(await report(eid, mod)).toHaveLength(1);
    expect((await list())[0].report_at).toBeNull();
  });

  it('მონახაზში სტრიქონი იშლება; გამოქვეყნების შემდეგ აღარ', async () => {
    const eid = await live();
    const a = await line(alice, eid);
    const b = await line(alice, eid, { purpose: 'პრიზები' });
    await expect(call(bob, 'drop_event_line', [a])).rejects.toThrow(/not found/);
    await expect(call(admin, 'drop_event_line', [a])).rejects.toThrow(/not found/);
    await expect(call(alice, 'drop_event_line', [999999])).rejects.toThrow(/not found/);
    expect(await call(alice, 'drop_event_line', [a])).toBe(true);
    await publish(alice, eid);
    await expect(call(alice, 'drop_event_line', [b])).rejects.toThrow(/report published/);
    expect((await report(eid)).map((l) => l.id)).toEqual([b]);
  });

  it('სტრიქონი, რომელსაც დოკუმენტი აქვს, არ იშლება', async () => {
    const eid = await live();
    const lid = await line(alice, eid);
    const did = await addDoc(alice, eid, await upload(alice, eid), { line: lid });
    await expect(call(alice, 'drop_event_line', [lid])).rejects.toThrow(/has docs/);
    await call(alice, 'drop_event_doc', [did]);
    expect(await call(alice, 'drop_event_line', [lid])).toBe(true);
  });

  it('გაუქმება მიზეზით: სტრიქონი რჩება და მიზეზი ჩანს', async () => {
    const eid = await live();
    const lid = await line(alice, eid);
    await line(alice, eid, { purpose: 'პრიზები' });
    await publish(alice, eid);
    for (const why of [null, '', 'აბ', 'ა'.repeat(301)]) await expect(call(alice, 'void_event_line', [lid, why])).rejects.toThrow(/reason required/);
    await expect(call(bob, 'void_event_line', [lid, 'შეცდომით ჩაიწერა'])).rejects.toThrow(/not found/);
    await expect(call(admin, 'void_event_line', [lid, 'შეცდომით ჩაიწერა'])).rejects.toThrow(/not found/);
    await call(alice, 'void_event_line', [lid, ' თანხა შეცდომით ჩაიწერა ']);
    const row = (await report(eid)).find((l) => l.id === lid);
    expect(row.void_reason).toBe('თანხა შეცდომით ჩაიწერა');
    expect(row.voided_at).not.toBeNull();
    await expect(call(alice, 'void_event_line', [lid, 'კიდევ ერთხელ'])).rejects.toThrow(/already voided/);
    expect(await report(eid)).toHaveLength(2);
  });

  it('ერთ ივენთზე მაქსიმუმ 300 სტრიქონი', async () => {
    const eid = await live();
    await t.admin(`insert into public.event_lines (event_id, type, amount, currency, purpose, on_date)
                   select $1, 'expense', 1, 'GEL', 'ხარჯი', current_date from generate_series(1, 299)`, [eid]);
    await line(alice, eid);
    await expect(line(alice, eid)).rejects.toThrow(/too many lines/);
  });
});

describe('ანგარიშის გამოქვეყნება', () => {
  it('ქვეყნდება, როცა ივენთი დაწყებულია და ერთი მოქმედი სტრიქონი მაინც წერია', async () => {
    const eid = await live();
    await expect(publish(alice, eid)).rejects.toThrow(/empty report/);
    const lid = await line(alice, eid);
    await call(alice, 'void_event_line', [lid, 'შეცდომით ჩაიწერა']);
    await expect(publish(alice, eid)).rejects.toThrow(/empty report/);
    await line(alice, eid, { type: 'income', party: null, purpose: 'შემოწირულობა' });
    expect(await publish(alice, eid, ' ნაშთი გადადის შემდეგ ჯემზე ')).toBe('ok');
    const e = await get(eid);
    expect(e).toMatchObject({ open_books: true, report_note: 'ნაშთი გადადის შემდეგ ჯემზე', report_edited_at: null });
    expect(e.report_at).not.toBeNull();
    expect(await report(eid)).toHaveLength(2);
    expect((await list())[0].report_at).not.toBeNull();
  });

  it('ჯერ არდაწყებული ივენთის ანგარიში არ ქვეყნდება', async () => {
    const eid = await live(alice, { starts: day(3), ends: null });
    await line(alice, eid, { date: day() });
    await expect(publish(alice, eid)).rejects.toThrow(/too early/);
    const today = await live(bob, { starts: day(), ends: null });
    await line(bob, today, { date: day() });
    expect(await publish(bob, today)).toBe('ok');
  });

  it('მეორედ მხოლოდ შენიშვნა იცვლება და იწერება, როდის', async () => {
    const eid = await live();
    await line(alice, eid);
    await publish(alice, eid, 'პირველი შენიშვნა');
    const first = (await get(eid)).report_at;
    expect(await publish(alice, eid, 'ნაშთი ჩაირიცხა შემდეგ ივენთზე')).toBe('updated');
    const e = await get(eid);
    expect(e.report_note).toBe('ნაშთი ჩაირიცხა შემდეგ ივენთზე');
    expect(e.report_at).toEqual(first);
    expect(e.report_edited_at).not.toBeNull();
    expect(await publish(alice, eid, '   ')).toBe('updated');
    expect((await get(eid)).report_note).toBeNull();
    await expect(publish(alice, eid, 'ა'.repeat(1001))).rejects.toThrow(/bad report/);
  });

  it('გამოქვეყნების შემდეგ დამატებული სტრიქონი მონიშნულია', async () => {
    const eid = await live();
    const early = await line(alice, eid);
    await publish(alice, eid);
    await t.admin(`update public.events set report_at = now() - interval '1 hour' where id = $1`, [eid]);
    await t.admin(`update public.event_lines set created_at = now() - interval '2 hours' where id = $1`, [early]);
    const late = await line(alice, eid, { purpose: 'დავიწყებული ხარჯი' });
    expect((await report(eid)).map((l) => [l.id, l.late])).toEqual([[early, false], [late, true]]);
  });

  it('სხვის ან დაუდასტურებელი ივენთის ანგარიშს ვერავინ აქვეყნებს', async () => {
    const eid = await live();
    await line(alice, eid);
    await expect(publish(bob, eid)).rejects.toThrow(/not found/);
    await expect(publish(admin, eid)).rejects.toThrow(/not found/);
    const pending = await submit(alice);
    await expect(publish(alice, pending)).rejects.toThrow(/not approved/);
    expect((await get(eid)).report_at).toBeNull();
  });
});

describe('დოკუმენტები', () => {
  it('კალათა საჯაროა და იღებს მხოლოდ სურათს და PDF-ს, 5 მბ-მდე', async () => {
    const { rows } = await t.admin(`select public, file_size_limit, allowed_mime_types from storage.buckets where id = 'event-docs'`);
    expect(rows).toEqual([{ public: true, file_size_limit: 5 * 1024 * 1024, allowed_mime_types: ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'] }]);
  });

  it('ფაილს ტვირთავს მხოლოდ დადასტურებული ივენთის ორგანიზატორი, სწორი სახელით', async () => {
    const eid = await live();
    const pending = await submit(bob);
    await t.admin(`insert into storage.buckets (id, name) values ('other', 'other')`);
    for (const ext of ['pdf', 'jpg', 'png', 'webp']) await upload(alice, eid, ext);
    await expect(put(bob, name(eid))).rejects.toThrow(RLS);
    await expect(put(mod, name(eid))).rejects.toThrow(RLS);
    await expect(put(admin, name(eid))).rejects.toThrow(RLS);
    await expect(put(null, name(eid))).rejects.toThrow(RLS);
    await expect(put(bob, name(pending))).rejects.toThrow(RLS);
    await expect(put(alice, name(eid), 'other')).rejects.toThrow(RLS);
    for (const bad of [name(eid, 'html'), name(eid, 'svg'), name(eid, 'exe'), `${eid}/receipt.pdf`, `${randomUUID()}.pdf`, `${eid}/${randomUUID()}.pdf/x`, `../${name(eid)}`, name(randomUUID()), name('not-a-uuid'), '']) {
      await expect(put(alice, bad), bad).rejects.toThrow(RLS);
    }
    expect(await count('storage.objects')).toBe(4);
  });

  it('დამალულ ივენთზე ატვირთვა აღარ შეიძლება', async () => {
    const eid = await live();
    await decide(admin, eid, 'hidden', 'ყალბი ივენთია');
    await expect(put(alice, name(eid))).rejects.toThrow(RLS);
  });

  it('დღეში მაქსიმუმ 40 ფაილი; ძველი ფაილები ლიმიტში არ ითვლება', async () => {
    const eid = await live();
    await t.admin(`insert into storage.objects (bucket_id, name, owner_id, created_at)
                   select 'event-docs', 'old/' || g, $1, now() - interval '25 hours' from generate_series(1, 50) g`, [alice]);
    await t.admin(`insert into storage.objects (bucket_id, name, owner_id) select 'event-docs', 'new/' || g, $1 from generate_series(1, 39) g`, [alice]);
    await upload(alice, eid);
    await expect(put(alice, name(eid))).rejects.toThrow(RLS);
  });

  it('ატვირთული ფაილი ანგარიშში იწერება სახელით და, სურვილისამებრ, სტრიქონზე', async () => {
    const eid = await live();
    const lid = await line(alice, eid);
    const path = await upload(alice, eid, 'jpg');
    const did = await addDoc(alice, eid, path, { line: lid, label: ' ჩეკი №12 ' });
    const general = await addDoc(alice, eid, await upload(alice, eid), { label: 'ბანკის ამონაწერი' });
    expect(await docs(eid, alice)).toMatchObject([
      { id: did, line_id: lid, path, label: 'ჩეკი №12', status: 'published', removed_reason: null },
      { id: general, line_id: null, label: 'ბანკის ამონაწერი' },
    ]);
  });

  it('ფაილი ჯერ ატვირთული უნდა იყოს, და ამავე წევრის მიერ', async () => {
    const eid = await live();
    await expect(addDoc(alice, eid, name(eid))).rejects.toThrow(/no file/);
    const foreign = name(eid);
    await t.admin(`insert into storage.objects (bucket_id, name, owner_id) values ('event-docs', $1, $2)`, [foreign, bob]);
    await expect(addDoc(alice, eid, foreign)).rejects.toThrow(/no file/);
    await t.admin(`insert into storage.buckets (id, name) values ('other', 'other')`);
    const elsewhere = name(eid);
    await t.admin(`insert into storage.objects (bucket_id, name, owner_id) values ('other', $1, $2)`, [elsewhere, alice]);
    await expect(addDoc(alice, eid, elsewhere)).rejects.toThrow(/no file/);
  });

  it('არასწორი დოკუმენტი არ იწერება', async () => {
    const eid = await live();
    const other = await live(bob);
    const theirLine = await line(bob, other);
    const path = await upload(alice, eid);
    await expect(addDoc(bob, eid, path)).rejects.toThrow(/not found/);
    await expect(addDoc(alice, eid, path, { label: 'ა' })).rejects.toThrow(/bad doc/);
    await expect(addDoc(alice, eid, path, { label: 'ა'.repeat(121) })).rejects.toThrow(/bad doc/);
    await expect(addDoc(alice, eid, path, { line: theirLine })).rejects.toThrow(/bad doc/);
    await expect(addDoc(alice, eid, path, { line: 999999 })).rejects.toThrow(/bad doc/);
    await expect(addDoc(alice, eid, null)).rejects.toThrow(/bad doc/);
    await expect(addDoc(alice, eid, `${eid}/receipt.pdf`)).rejects.toThrow(/bad doc/);
    // სხვა ივენთის საქაღალდეში ატვირთული ფაილი ამ ივენთს ვერ მიებმება.
    await expect(addDoc(bob, other, path)).rejects.toThrow(/bad doc/);
    await addDoc(alice, eid, path);
    await expect(addDoc(alice, eid, path)).rejects.toThrow(/bad doc/);
    const pending = await submit(carol);
    await expect(addDoc(carol, pending, name(pending))).rejects.toThrow(/not approved/);
    expect(await count('public.event_docs')).toBe(1);
  });

  it('მონახაზის დოკუმენტები მხოლოდ ორგანიზატორს და გუნდს უჩანს; გამოქვეყნების შემდეგ ყველას', async () => {
    const eid = await live();
    await line(alice, eid);
    const path = await upload(alice, eid);
    await addDoc(alice, eid, path);
    expect(await docs(eid)).toEqual([]);
    expect(await docs(eid, bob)).toEqual([]);
    expect(await docs(eid, mod)).toHaveLength(1);
    await publish(alice, eid);
    expect(await docs(eid)).toMatchObject([{ path, status: 'published' }]);
  });

  it('მონახაზში დოკუმენტი იშლება და ფაილიც; გამოქვეყნების შემდეგ ვერც ერთი', async () => {
    const eid = await live();
    await line(alice, eid);
    const path = await upload(alice, eid);
    const did = await addDoc(alice, eid, path);
    // ანგარიშში ჩაწერილ ფაილს ორგანიზატორი კალათიდან ვერ შლის.
    expect(await unlink(alice, path)).toBe(0);
    await expect(call(bob, 'drop_event_doc', [did])).rejects.toThrow(/not found/);
    expect(await call(alice, 'drop_event_doc', [did])).toBe(path);
    expect(await docs(eid, alice)).toEqual([]);
    expect(await unlink(bob, path)).toBe(0);
    expect(await unlink(alice, path)).toBe(1);

    const kept = await upload(alice, eid);
    const keptId = await addDoc(alice, eid, kept);
    await publish(alice, eid);
    await expect(call(alice, 'drop_event_doc', [keptId])).rejects.toThrow(/report published/);
    expect(await unlink(alice, kept)).toBe(0);
    expect(await count('storage.objects')).toBe(1);
  });

  it('ჩაუწერელ ფაილს შლის მხოლოდ ამტვირთავი; გუნდი შლის ნებისმიერს; სტუმარი ვერაფერს', async () => {
    const eid = await live();
    const [a, b, c] = [await upload(alice, eid), await upload(alice, eid), await upload(alice, eid)];
    await addDoc(alice, eid, c);
    expect(await unlink(null, a)).toBe(0);
    expect(await unlink(bob, a)).toBe(0);
    expect(await unlink(alice, a)).toBe(1);
    expect(await unlink(mod, b)).toBe(1);
    expect(await unlink(admin, c)).toBe(1);
    // სიას ხედავს მხოლოდ ის, ვისაც წაშლა შეუძლია.
    const d = await upload(alice, eid);
    expect((await t.as(bob, 'select name from storage.objects')).rows).toEqual([]);
    expect((await t.as(null, 'select name from storage.objects')).rows).toEqual([]);
    expect((await t.as(alice, 'select name from storage.objects')).rows).toEqual([{ name: d }]);
  });

  it('გუნდი ხსნის დოკუმენტს მიზეზით: ფაილი ჯერ უნდა წაიშალოს, ჩანაწერი რჩება მიზეზით', async () => {
    const eid = await live();
    await line(alice, eid);
    const path = await upload(alice, eid);
    const did = await addDoc(alice, eid, path, { label: 'ბანკის ამონაწერი' });
    await publish(alice, eid);
    await expect(call(alice, 'remove_event_doc', [did, 'პირადი ნომერი ჩანს'])).rejects.toThrow(/forbidden/);
    await expect(call(mod, 'remove_event_doc', [did, ' '])).rejects.toThrow(/reason required/);
    await expect(call(mod, 'remove_event_doc', [did, 'პირადი ნომერი ჩანს'])).rejects.toThrow(/file not removed/);
    expect(await unlink(mod, path)).toBe(1);
    await call(mod, 'remove_event_doc', [did, ' პირადი ნომერი ჩანს ']);
    expect(await docs(eid)).toMatchObject([{ id: did, path: null, label: 'ბანკის ამონაწერი', status: 'removed', removed_reason: 'პირადი ნომერი ჩანს' }]);
    expect(await log('doc_remove')).toEqual([{ action: 'doc_remove', actor_id: mod, target_user: alice,
      detail: { event: eid, title: TITLE, label: 'ბანკის ამონაწერი', reason: 'პირადი ნომერი ჩანს' } }]);
    await expect(call(mod, 'remove_event_doc', [did, 'კიდევ ერთხელ'])).rejects.toThrow(/not found/);
    await expect(call(mod, 'remove_event_doc', [randomUUID(), 'მიზეზი აქ'])).rejects.toThrow(/not found/);
  });

  it('ერთ ივენთზე მაქსიმუმ 100 დოკუმენტი', async () => {
    const eid = await live();
    await t.admin(`insert into public.event_docs (event_id, path, label)
                   select $1::uuid, $1::text || '/' || gen_random_uuid() || '.pdf', 'ჩეკი' from generate_series(1, 100)`, [eid]);
    await expect(addDoc(alice, eid, await upload(alice, eid))).rejects.toThrow(/too many docs/);
  });
});

describe('კითხვები და კომენტარები', () => {
  const ask = (user, eid, body = 'დარბაზის ქირა რატომ არის ასეთი ძვირი?') => call(user, 'add_event_comment', [eid, body]);

  it('წევრი წერს გამოქვეყნებული ივენთის ქვეშ; ჩანს ძველიდან ახლისკენ და ითვლება', async () => {
    const eid = await live();
    const a = await ask(bob, eid, '  პირველი კითხვა  ');
    const b = await ask(alice, eid, 'პასუხი ორგანიზატორისგან');
    const byId = (rows) => [...rows].sort((x, y) => String(x[0]).localeCompare(String(y[0]))); // ერთ წამს დაწერილების რიგი შემთხვევითია
    expect(byId((await comments(eid)).map((c) => [c.id, c.body, c.username]))).toEqual(byId([[a, 'პირველი კითხვა', 'bob'], [b, 'პასუხი ორგანიზატორისგან', 'alice']]));
    expect((await comments(eid, bob)).map((c) => c.mine)).toEqual([true, false]);
    expect((await get(eid)).comments).toBe(2);
    expect(Object.keys((await comments(eid))[0])).not.toContain('user_id');
  });

  it('განსახილველ, დამალულ ან არარსებულ ივენთზე და ცარიელი ტექსტით არ იწერება', async () => {
    const pending = await submit(alice);
    const hidden = await live(bob);
    await decide(admin, hidden, 'hidden', 'ყალბი ივენთია');
    for (const eid of [pending, hidden, randomUUID()]) await expect(ask(carol, eid)).rejects.toThrow(/not found/);
    const eid = await live(carol);
    for (const body of ['', ' ა ', null, 'ა'.repeat(2001)]) await expect(ask(bob, eid, body)).rejects.toThrow(/bad comment/);
    expect(await count('public.post_comments')).toBe(0);
  });

  it('დღიური ლიმიტი საერთოა პოსტის კომენტარებთან: სულ 50', async () => {
    const eid = await live();
    const pid = await call(alice, 'create_post', ['talk', 'როგორ დავიწყო Godot-ით?', LONG, null]);
    await t.admin(`insert into public.post_comments (post_id, user_id, body) select $1, $2, 'კომენტარი' from generate_series(1, 49)`, [pid, bob]);
    await ask(bob, eid);
    await expect(ask(bob, eid)).rejects.toThrow(/too many comments/);
    await expect(call(bob, 'add_comment', [pid, 'კიდევ ერთი'])).rejects.toThrow(/too many comments/);
  });

  it('კომენტარი ეკუთვნის ან პოსტს, ან ივენთს: ორივეს ან არც ერთს ბაზა არ იღებს', async () => {
    const eid = await live();
    const pid = await call(alice, 'create_post', ['talk', 'როგორ დავიწყო Godot-ით?', LONG, null]);
    await expect(t.admin('insert into public.post_comments (post_id, event_id, user_id, body) values ($1, $2, $3, $4)', [pid, eid, bob, 'ორივეზე'])).rejects.toThrow(/post_comments_parent/);
    await expect(t.admin('insert into public.post_comments (user_id, body) values ($1, $2)', [bob, 'არსად'])).rejects.toThrow(/post_comments_parent/);
  });

  it('ავტორი შლის; წევრი ატყობინებს; გუნდი მალავს და რიგში ივენთის სახელი ჩანს', async () => {
    const eid = await live();
    const mine = await ask(bob, eid);
    const rude = await ask(carol, eid, 'შეურაცხმყოფელი ტექსტი');
    expect(await call(alice, 'delete_comment', [mine])).toBe(false);
    expect(await call(bob, 'delete_comment', [mine])).toBe(true);
    await expect(call(carol, 'flag_content', [null, rude, 'შეურაცხყოფაა'])).rejects.toThrow(/not yourself/);
    expect(await call(bob, 'flag_content', [null, rude, 'შეურაცხყოფაა'])).toBe('ok');
    expect((await comments(eid, bob))[0].flagged).toBe(true);
    const queue = (await t.as(mod, 'select * from public.staff_content()')).rows;
    expect(queue).toMatchObject([{ kind: 'comment', post_id: null, event_id: eid, comment_id: rude, title: TITLE, username: 'carol', flags: 1, reasons: ['შეურაცხყოფაა'] }]);
    await call(mod, 'moderate_comment', [rude, true, 'შეურაცხყოფა']);
    expect(await comments(eid)).toEqual([]);
    expect(await comments(eid, carol)).toMatchObject([{ status: 'hidden', hidden_reason: 'შეურაცხყოფა' }]);
    expect((await get(eid)).comments).toBe(0);
    expect((await log('comment_hide'))[0].detail).toEqual({ event: eid, comment: rude, reason: 'შეურაცხყოფა' });
    await call(mod, 'moderate_comment', [rude, false, null]);
    expect((await log('comment_restore'))[0].detail).toEqual({ event: eid, comment: rude });
    expect(await comments(eid)).toHaveLength(1);
  });

  it('დამალული ივენთის კომენტარზე შეტყობინება არ იგზავნება; კომენტარები სხვებს არ უჩანს', async () => {
    const eid = await live();
    const cid = await ask(bob, eid);
    await decide(admin, eid, 'hidden', 'ყალბი ივენთია');
    await expect(call(carol, 'flag_content', [null, cid, 'სპამია აქ'])).rejects.toThrow(/not found/);
    expect(await comments(eid)).toEqual([]);
    expect(await comments(eid, carol)).toEqual([]);
    expect(await comments(eid, alice)).toHaveLength(1);
  });

  it('პოსტის კომენტარები ისევ ისე მუშაობს; რიგში მათ ივენთი არ უწერია', async () => {
    const pid = await call(alice, 'create_post', ['talk', 'როგორ დავიწყო Godot-ით?', LONG, null]);
    const cid = await call(bob, 'add_comment', [pid, 'კარგი კითხვაა.']);
    await call(carol, 'flag_content', [null, cid, 'სპამია აქ']);
    await call(carol, 'flag_content', [pid, null, 'სპამია აქ']);
    const queue = (await t.as(mod, 'select * from public.staff_content()')).rows;
    expect(queue.map((r) => [r.kind, r.post_id, r.event_id])).toEqual(expect.arrayContaining([['post', pid, null], ['comment', pid, null]]));
    await call(mod, 'moderate_comment', [cid, true, 'სპამი']);
    expect((await log('comment_hide'))[0].detail).toEqual({ post: pid, comment: cid, reason: 'სპამი' });
  });
});

describe('სიები', () => {
  it('საჯარო სიაში მხოლოდ გამოქვეყნებული ივენთებია, ახლიდან ძველისკენ', async () => {
    const old = await live(alice, { starts: day(-100), ends: null, title: 'ძველი მითაფი', kind: 'meetup' });
    const soon = await live(bob, { starts: day(20), ends: day(22), title: 'მომავალი ჯემი' });
    await submit(carol);
    const hidden = await live(carol);
    await decide(admin, hidden, 'hidden', 'ყალბი ივენთია');
    expect((await list()).map((e) => e.id)).toEqual([soon, old]);
    expect((await list(null, 1)).map((e) => e.id)).toEqual([soon]);
    expect(await list(null, -5)).toHaveLength(1);
    expect(await list(null, null)).toHaveLength(2);
    expect((await list())[1]).toMatchObject({ kind: 'meetup', title: 'ძველი მითაფი', organizer: 'GGI', place: 'თბილისი', open_books: false, report_at: null });
  });

  it('ადმინის რიგი: ჯერ განსახილველი (ძველიდან), მერე დამალული; გამოქვეყნებული და უარყოფილი არ ჩანს', async () => {
    const first = await submit(alice);
    const second = await submit(bob, { open: true });
    const hidden = await live(carol);
    await decide(admin, hidden, 'hidden', 'ყალბი ივენთია');
    await live(carol);
    const rejected = await submit(carol);
    await decide(admin, rejected, 'rejected', 'მიზეზი აქ');
    await t.admin(`update public.events set created_at = now() - interval '1 day' where id = $1`, [first]);
    const rows = (await t.as(admin, 'select * from public.staff_events()')).rows;
    expect(rows.map((r) => [r.id, r.status])).toEqual([[first, 'pending'], [second, 'pending'], [hidden, 'hidden']]);
    expect(rows[1]).toMatchObject({ username: 'bob', open_books: true, about: LONG });
    expect(rows[2].status_reason).toBe('ყალბი ივენთია');
  });

  it('„ჩემი ივენთები“: ყველა სტატუსი, მიზეზით და სტრიქონების რაოდენობით', async () => {
    const shown = await live();
    await line(alice, shown);
    await line(alice, shown);
    const rejected = await submit(alice, { title: 'უარყოფილი ივენთი' });
    await decide(admin, rejected, 'rejected', 'მიზეზი აქ');
    await live(bob);
    const rows = (await t.as(alice, 'select * from public.my_events()')).rows;
    expect(rows).toHaveLength(2);
    expect(rows.find((r) => r.id === shown)).toMatchObject({ status: 'published', lines: 2, report_at: null });
    expect(rows.find((r) => r.id === rejected)).toMatchObject({ status: 'rejected', status_reason: 'მიზეზი აქ', lines: 0 });
  });
});

describe('ანგარიშის წაშლა', () => {
  it('ორგანიზატორის წაშლისას გამოქვეყნებული ივენთი და ანგარიში რჩება, სახელის გარეშე; მისი კომენტარები იშლება', async () => {
    const eid = await live();
    await line(alice, eid);
    const path = await upload(alice, eid);
    await addDoc(alice, eid, path);
    await publish(alice, eid);
    const theirs = await live(bob);
    await call(alice, 'add_event_comment', [theirs, 'კარგი ივენთი იყო']);
    await call(bob, 'add_event_comment', [eid, 'მადლობა ანგარიშისთვის']);
    await t.as(alice, 'select public.delete_my_account()');
    expect(await get(eid)).toMatchObject({ title: TITLE, username: null, display_name: null, mine: false, comments: 1 });
    expect(await report(eid)).toHaveLength(1);
    expect(await docs(eid)).toMatchObject([{ path }]);
    expect(await comments(theirs)).toEqual([]);
    expect((await list()).map((e) => e.id).sort()).toEqual([eid, theirs].sort());
  });
});

describe('ძველი ბაზა', () => {
  it('008-მდე ივენთები არ არსებობს; 009 მათ ამატებს და პოსტის კომენტარებს არ აზიანებს', async () => {
    const old = await createDb({ upTo: '008_posts.sql' });
    await expect(old.as(null, 'select * from public.event_list()')).rejects.toThrow(/does not exist/);
    const [ann, ben, staff] = [await old.signUp(), await old.signUp(), await old.signUp()];
    await old.admin('update public.profiles set username = $2 where id = $1', [ann, 'ann']);
    await old.admin(`update public.profiles set role = 'moderator' where id = $1`, [staff]);
    const pid = (await old.as(ann, 'select public.create_post($1, $2, $3, null) as r', ['talk', 'როგორ დავიწყო Godot-ით?', LONG])).rows[0].r;
    const cid = (await old.as(ben, 'select public.add_comment($1, $2) as r', [pid, 'კარგი კითხვაა.'])).rows[0].r;
    await old.as(ben, 'select public.like_post($1, true)', [pid]);
    await old.as(ann, 'select public.flag_content(null, $1, $2)', [cid, 'სპამია აქ']);
    const before = (await old.as(null, 'select username, points from public.leaderboard($1, 50)', ['all'])).rows;
    await old.db.exec(fs.readFileSync(new URL('../../supabase/migrations/009_events.sql', import.meta.url), 'utf8'));
    expect((await old.as(null, 'select * from public.event_list()')).rows).toEqual([]);
    expect((await old.as(null, 'select id, body from public.comment_list($1)', [pid])).rows).toEqual([{ id: cid, body: 'კარგი კითხვაა.' }]);
    expect((await old.as(staff, 'select kind, post_id, event_id, flags from public.staff_content()')).rows).toEqual([{ kind: 'comment', post_id: pid, event_id: null, flags: 1 }]);
    expect((await old.as(null, 'select username, points from public.leaderboard($1, 50)', ['all'])).rows).toEqual(before);
    // ძველი წესებიც ძალაშია: წევრი რიგს ვერ ხედავს, სტუმარი ვერ ატყობინებს.
    await expect(old.as(ben, 'select * from public.staff_content()')).rejects.toThrow(/forbidden/);
    await expect(old.as(null, 'select public.flag_content(null, $1, $2)', [cid, 'სპამია აქ'])).rejects.toThrow(/permission denied/);
  });
});
