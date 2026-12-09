// კომენტარების ხე ბაზაში: პასუხი, ხმა, შესწორება, წაშლა პასუხების დაუკარგავად. წესები ერთნაირია პოსტის და ივენთის ქვეშ.
import { describe, it, expect, beforeEach } from 'vitest';
import fs from 'node:fs';
import { randomUUID } from 'node:crypto';
import { createDb, LONG } from './helpers.js';

let t, alice, bob, carol, mod, admin, pid;
const call = async (user, fn, params = []) => (await t.as(user, `select public.${fn}(${params.map((_, i) => `$${i + 1}`).join(', ')}) as r`, params)).rows[0].r;
const post = (user, title = 'როგორ დავიწყო Godot-ით?') => call(user, 'create_post', ['talk', title, LONG, null]);
const say = (user, body = 'კარგი კითხვაა.', parent = null, on = pid) => call(user, 'add_comment', [on, body, parent]);
const vote = (user, cid, value) => call(user, 'vote_comment', [cid, value]);
const thread = async (user = null, on = pid) => (await t.as(user, 'select * from public.comment_list($1)', [on])).rows;
// სია დროით ლაგდება, ერთსა და იმავე წამს დაწერილი კი id-ით: სწრაფ მანქანაზე რიგი შემთხვევითია, ამიტომ შედარება რიგზე არ არის დამოკიდებული.
const byId = (rows) => [...rows].sort((x, y) => String(x[0]).localeCompare(String(y[0])));
const one = async (cid, user = null, on = pid) => (await thread(user, on)).find((c) => c.id === cid);
const get = async (user = null, on = pid) => (await t.as(user, 'select * from public.post_get($1)', [on])).rows[0];
const count = async (table) => Number((await t.admin(`select count(*) as n from public.${table}`)).rows[0].n);
const points = async (user) => (await t.admin('select points from public.profile_stats where id = $1', [user])).rows[0].points;
const day = (off = 0) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Tbilisi' }).format(new Date(Date.now() + off * 864e5));
const event = async (user = alice) => {
  const eid = await call(user, 'submit_event', ['jam', 'GGI ზამთრის ჯემი', 'GGI', day(-10), null, 'თბილისი', LONG, null, false]);
  await call(admin, 'decide_event', [eid, 'published', null]);
  return eid;
};

beforeEach(async () => {
  t = await createDb();
  [alice, bob, carol, mod, admin] = await Promise.all([t.signUp({ name: 'Alice A' }), t.signUp(), t.signUp(), t.signUp(), t.signUp()]);
  for (const [id, username] of [[alice, 'alice'], [bob, 'bob'], [carol, 'carol'], [mod, 'mod_one'], [admin, 'admin_one']]) await t.admin('update public.profiles set username = $2 where id = $1', [id, username]);
  await t.admin(`update public.profiles set role = 'moderator' where id = $1`, [mod]);
  await t.admin(`update public.profiles set role = 'admin' where id = $1`, [admin]);
  pid = await post(alice);
});

describe('უფლებები', () => {
  it('ხმების ცხრილს პირდაპირ ვერავინ კითხულობს და ვერ წერს', async () => {
    const cid = await say(bob);
    await vote(carol, cid, 1);
    for (const who of [null, alice, mod, admin]) {
      await expect(t.as(who, 'select * from public.comment_votes')).rejects.toThrow(/permission denied/);
      await expect(t.as(who, 'delete from public.comment_votes')).rejects.toThrow(/permission denied/);
      await expect(t.as(who, 'insert into public.comment_votes (comment_id, user_id, value) values ($1, $2, 1)', [cid, alice])).rejects.toThrow(/permission denied/);
      await expect(t.as(who, 'update public.post_comments set parent_id = null, edited_at = null')).rejects.toThrow(/permission denied/);
    }
  });

  it('სტუმარი ხედავს ხეს და ჯამს, მაგრამ ვერ წერს, ვერ ასწორებს და ხმას ვერ აძლევს', async () => {
    const cid = await say(bob);
    await vote(carol, cid, 1);
    expect(await one(cid)).toMatchObject({ score: 1, my_vote: 0, mine: false, parent_id: null });
    await expect(say(null, 'სტუმრის პასუხი', cid)).rejects.toThrow(/permission denied/);
    await expect(vote(null, cid, 1)).rejects.toThrow(/permission denied/);
    await expect(call(null, 'edit_comment', [cid, 'სხვა ტექსტი'])).rejects.toThrow(/permission denied/);
  });

  it('შიდა დამხმარე ფუნქციებს საიტიდან ვერავინ იძახებს', async () => {
    for (const who of [null, alice, admin]) {
      await expect(call(who, 'comment_place_open', [pid, null])).rejects.toThrow(/permission denied/);
      await expect(call(who, 'sweep_deleted_comments')).rejects.toThrow(/permission denied/);
      await expect(call(who, 'insert_comment', [pid, null, 'პირდაპირ ჩაწერა', null, null])).rejects.toThrow(/permission denied/);
      await expect(t.as(who, 'select * from public.thread_rows($1, null)', [pid])).rejects.toThrow(/permission denied/);
    }
  });

  it('სია ავტორის შიდა ნომერს არ აჩვენებს', async () => {
    const cid = await say(bob);
    await say(carol, 'პასუხი', cid);
    const rows = await thread(alice);
    expect(Object.keys(rows[0]).sort()).toEqual(['body', 'created_at', 'display_name', 'edited_at', 'flagged', 'hidden_reason', 'id', 'media', 'media_removed', 'mine', 'my_vote', 'parent_id', 'score', 'status', 'username']);
    expect(JSON.stringify(rows)).not.toContain(bob);
  });
});

describe('პასუხი', () => {
  it('წევრი პასუხობს კომენტარს და პასუხის პასუხსაც; ყველა ითვლება', async () => {
    const top = await say(bob, 'მთავარი კომენტარი');
    const reply = await say(carol, '  პასუხი ბობს  ', top);
    const deep = await say(alice, 'პასუხი პასუხზე', reply);
    expect(byId((await thread()).map((c) => [c.id, c.parent_id, c.body, c.username]))).toEqual(byId([
      [top, null, 'მთავარი კომენტარი', 'bob'], [reply, top, 'პასუხი ბობს', 'carol'], [deep, reply, 'პასუხი პასუხზე', 'alice'],
    ]));
    expect((await get()).comments).toBe(3);
  });

  it('ძველი გამოძახება მშობლის გარეშე ისევ მუშაობს', async () => {
    const cid = await call(bob, 'add_comment', [pid, 'ორი არგუმენტით']);
    expect(await one(cid)).toMatchObject({ parent_id: null, body: 'ორი არგუმენტით' });
  });

  it('სხვა პოსტის, დამალულ, წაშლილ ან არარსებულ კომენტარს ვერ უპასუხებ', async () => {
    const other = await post(bob, 'სხვა პოსტი აქ არის');
    const elsewhere = await say(carol, 'სხვა პოსტზე', null, other);
    await expect(say(bob, 'პასუხი', elsewhere)).rejects.toThrow(/not found/);
    await expect(say(bob, 'პასუხი', randomUUID())).rejects.toThrow(/not found/);
    const hidden = await say(carol, 'დასამალი');
    await call(mod, 'moderate_comment', [hidden, true, 'სპამი']);
    await expect(say(bob, 'პასუხი', hidden)).rejects.toThrow(/not found/);
    const gone = await say(carol, 'წასაშლელი');
    await say(bob, 'პასუხი მანამდე', gone);
    await call(carol, 'delete_comment', [gone]);
    await expect(say(bob, 'პასუხი მერე', gone)).rejects.toThrow(/not found/);
  });

  it('პასუხიც იგივე წესებს ემორჩილება: სიგრძე, დამალული პოსტი, დღიური ლიმიტი', async () => {
    const top = await say(bob);
    for (const body of ['', 'ა', null, 'ა'.repeat(2001)]) await expect(say(carol, body, top)).rejects.toThrow(/bad comment/);
    await t.admin(`insert into public.post_comments (post_id, user_id, body, parent_id) select $1, $2, 'პასუხი', $3 from generate_series(1, 50)`, [pid, carol, top]);
    await expect(say(carol, 'ორმოცდამეთერთმეტე', top)).rejects.toThrow(/too many comments/);
    await call(mod, 'moderate_post', [pid, true, 'სპამია']);
    await expect(say(bob, 'დამალულ პოსტზე', top)).rejects.toThrow(/not found/);
  });

  it('ივენთის ქვეშაც: პასუხი მხოლოდ იმავე ივენთის კომენტარს', async () => {
    const eid = await event();
    const q = await call(bob, 'add_event_comment', [eid, 'დარბაზი რა ღირდა?', null]);
    const a = await call(alice, 'add_event_comment', [eid, 'ანგარიშში წერია', q]);
    const rows = (await t.as(null, 'select * from public.event_comment_list($1)', [eid])).rows;
    expect(byId(rows.map((c) => [c.id, c.parent_id]))).toEqual(byId([[q, null], [a, q]]));
    const onPost = await say(carol);
    await expect(call(bob, 'add_event_comment', [eid, 'არეული პასუხი', onPost])).rejects.toThrow(/not found/);
    await expect(say(bob, 'არეული პასუხი', q)).rejects.toThrow(/not found/);
    expect(await call(bob, 'add_event_comment', [eid, 'ორი არგუმენტით'])).toMatch(/^[0-9a-f-]{36}$/);
  });
});

describe('ხმა', () => {
  it('მომწონს, არ მომწონს, შეცვლა და მოხსნა; ჯამი ყველას უჩანს, საკუთარი ხმა მხოლოდ თვითონ', async () => {
    const cid = await say(bob);
    expect(await vote(carol, cid, 1)).toBe(1);
    expect(await vote(carol, cid, 1)).toBe(1);
    expect(await vote(alice, cid, 1)).toBe(2);
    expect(await vote(mod, cid, -1)).toBe(1);
    expect(await vote(carol, cid, -1)).toBe(-1);
    expect(await one(cid, carol)).toMatchObject({ score: -1, my_vote: -1 });
    expect(await one(cid, alice)).toMatchObject({ score: -1, my_vote: 1 });
    expect(await one(cid, bob)).toMatchObject({ score: -1, my_vote: 0, mine: true });
    expect(await vote(carol, cid, 0)).toBe(0);
    expect(await vote(carol, cid, 0)).toBe(0);
    expect(await count('comment_votes')).toBe(2);
  });

  it('საკუთარზე, უცნობი მნიშვნელობით, დამალულზე ან არარსებულზე ხმა არ ითვლება', async () => {
    const cid = await say(bob);
    await expect(vote(bob, cid, 1)).rejects.toThrow(/not yourself/);
    for (const v of [2, -2, 100, null]) await expect(vote(carol, cid, v)).rejects.toThrow(/bad vote/);
    await expect(vote(carol, randomUUID(), 1)).rejects.toThrow(/not found/);
    await call(mod, 'moderate_comment', [cid, true, 'სპამი']);
    await expect(vote(carol, cid, 1)).rejects.toThrow(/not found/);
    const other = await say(bob, 'მეორე კომენტარი');
    await call(mod, 'moderate_post', [pid, true, 'სპამია']);
    await expect(vote(carol, other, 1)).rejects.toThrow(/not found/);
    expect(await count('comment_votes')).toBe(0);
  });

  it('კომენტარის ხმა ქულას არ იძლევა და არ აკლებს', async () => {
    const cid = await say(bob);
    const before = await points(bob);
    await vote(carol, cid, 1);
    await vote(alice, cid, 1);
    await vote(mod, cid, -1);
    expect(await points(bob)).toBe(before);
    expect(await points(carol)).toBe(0);
  });

  it('დამალული კომენტარის ჯამი 0-ად ჩანს; დაბრუნებისას ხმები ისევ ითვლება', async () => {
    const cid = await say(bob);
    await vote(carol, cid, 1);
    await call(mod, 'moderate_comment', [cid, true, 'სპამი']);
    expect(await one(cid, bob)).toMatchObject({ status: 'hidden', score: 0 });
    await call(mod, 'moderate_comment', [cid, false, null]);
    expect(await one(cid)).toMatchObject({ score: 1 });
  });

  it('ივენთის კომენტარზეც მუშაობს; დამალულ ივენთზე არა', async () => {
    const eid = await event();
    const cid = await call(bob, 'add_event_comment', [eid, 'დარბაზი რა ღირდა?']);
    expect(await vote(carol, cid, 1)).toBe(1);
    await call(admin, 'decide_event', [eid, 'hidden', 'ყალბი ივენთია']);
    await expect(vote(alice, cid, 1)).rejects.toThrow(/not found/);
    await expect(call(bob, 'edit_comment', [cid, 'შესწორებული კითხვა'])).rejects.toThrow(/not found/);
  });
});

describe('შესწორება', () => {
  it('ავტორი ასწორებს; ჩანს, რომ შესწორდა; ხმები და პასუხები რჩება', async () => {
    const cid = await say(bob, 'პირველი ვერსია');
    await say(carol, 'პასუხი', cid);
    await vote(carol, cid, 1);
    expect((await one(cid)).edited_at).toBeNull();
    await call(bob, 'edit_comment', [cid, '  მეორე ვერსია  ']);
    const c = await one(cid);
    expect(c).toMatchObject({ body: 'მეორე ვერსია', score: 1 });
    expect(c.edited_at).not.toBeNull();
    expect(await thread()).toHaveLength(2);
  });

  it('იგივე ტექსტის შენახვა შესწორებად არ ითვლება', async () => {
    const cid = await say(bob, 'ერთი და იგივე');
    await call(bob, 'edit_comment', [cid, ' ერთი და იგივე ']);
    expect((await one(cid)).edited_at).toBeNull();
  });

  it('სხვისას ვერავინ ასწორებს, გუნდიც კი; დამალულს და წაშლილს ავტორიც ვერა', async () => {
    const cid = await say(bob);
    for (const who of [alice, carol, mod, admin]) await expect(call(who, 'edit_comment', [cid, 'გატეხილი ტექსტი'])).rejects.toThrow(/not found/);
    for (const body of ['', 'ა', null, 'ა'.repeat(2001)]) await expect(call(bob, 'edit_comment', [cid, body])).rejects.toThrow(/bad comment/);
    await call(mod, 'moderate_comment', [cid, true, 'სპამი']);
    await expect(call(bob, 'edit_comment', [cid, 'უკან დაბრუნების ცდა'])).rejects.toThrow(/not found/);
    expect((await one(cid, bob)).body).toBe('კარგი კითხვაა.');
    await expect(call(bob, 'edit_comment', [randomUUID(), 'არარსებული'])).rejects.toThrow(/not found/);
  });

  it('დამალულ პოსტზე კომენტარი აღარ სწორდება', async () => {
    const cid = await say(bob);
    await call(mod, 'moderate_post', [pid, true, 'სპამია']);
    await expect(call(bob, 'edit_comment', [cid, 'შესწორების ცდა'])).rejects.toThrow(/not found/);
  });
});

describe('წაშლა', () => {
  it('უპასუხო კომენტარი მთლიანად იშლება, ხმებთან და შეტყობინებებთან ერთად', async () => {
    const cid = await say(bob);
    await vote(carol, cid, 1);
    await call(carol, 'flag_content', [null, cid, 'სპამია აქ']);
    expect(await call(bob, 'delete_comment', [cid])).toBe(true);
    expect(await thread()).toEqual([]);
    for (const table of ['post_comments', 'comment_votes', 'content_flags']) expect(await count(table), table).toBe(0);
  });

  it('პასუხებიანი კომენტარი ცარიელ ადგილად რჩება: ტექსტი და ავტორი აღარ ჩანს, პასუხები რჩება', async () => {
    const cid = await say(bob, 'საიდუმლო ტექსტი');
    const reply = await say(carol, 'პასუხი', cid);
    await vote(carol, cid, 1);
    await call(carol, 'flag_content', [null, cid, 'სპამია აქ']);
    expect(await call(bob, 'delete_comment', [cid])).toBe(true);
    for (const who of [null, carol, bob, mod]) {
      expect(await one(cid, who), String(who)).toMatchObject({ status: 'deleted', body: null, username: null, display_name: null, hidden_reason: null, score: 0, edited_at: null });
    }
    expect((await one(reply)).parent_id).toBe(cid);
    expect((await get()).comments).toBe(1);
    expect(JSON.stringify(await t.admin('select * from public.post_comments where id = $1', [cid]))).not.toContain('საიდუმლო');
    expect(await count('comment_votes')).toBe(0);
    expect(await count('content_flags')).toBe(0);
    expect(await call(bob, 'delete_comment', [cid])).toBe(false);
  });

  it('როცა ბოლო პასუხიც იშლება, ცარიელი ადგილიც ქრება, მთელ ჯაჭვზე', async () => {
    const a = await say(bob, 'პირველი');
    const b = await say(carol, 'მეორე', a);
    const c = await say(alice, 'მესამე', b);
    await call(bob, 'delete_comment', [a]);
    await call(carol, 'delete_comment', [b]);
    expect(byId((await thread()).map((x) => [x.id, x.status]))).toEqual(byId([[a, 'deleted'], [b, 'deleted'], [c, 'published']]));
    await call(alice, 'delete_comment', [c]);
    expect(await thread()).toEqual([]);
    expect(await count('post_comments')).toBe(0);
  });

  it('წაშლილზე აღარაფერი მოქმედებს: არც ხმა, არც შეტყობინება, არც დამალვა, არც შესწორება', async () => {
    const cid = await say(bob);
    await say(carol, 'პასუხი', cid);
    await call(bob, 'delete_comment', [cid]);
    await expect(vote(carol, cid, 1)).rejects.toThrow(/not found/);
    await expect(call(carol, 'flag_content', [null, cid, 'სპამია აქ'])).rejects.toThrow(/not found/);
    await expect(call(mod, 'moderate_comment', [cid, true, 'სპამი'])).rejects.toThrow(/not found/);
    await expect(call(mod, 'moderate_comment', [cid, false, null])).rejects.toThrow(/not found/);
    await expect(call(bob, 'edit_comment', [cid, 'დაბრუნების ცდა'])).rejects.toThrow(/not found/);
  });

  it('სხვისას ვერავინ შლის', async () => {
    const cid = await say(bob);
    for (const who of [alice, carol, mod, admin]) expect(await call(who, 'delete_comment', [cid])).toBe(false);
    expect(await thread()).toHaveLength(1);
  });

  it('პოსტის წაშლა მთელ ხეს და ხმებს შლის', async () => {
    const a = await say(bob);
    const b = await say(carol, 'პასუხი', a);
    await vote(alice, b, 1);
    await call(alice, 'delete_post', [pid]);
    expect(await count('post_comments')).toBe(0);
    expect(await count('comment_votes')).toBe(0);
  });
});

describe('დამალული კომენტარი ხეში', () => {
  it('პასუხებიანი დამალული კომენტარი სხვებს ცარიელ ადგილად უჩანს; ავტორი და გუნდი ხედავს ტექსტს და მიზეზს', async () => {
    const cid = await say(bob, 'უხეში ტექსტი');
    const reply = await say(carol, 'პასუხი', cid);
    await call(mod, 'moderate_comment', [cid, true, 'შეურაცხყოფა']);
    for (const who of [null, carol, alice]) {
      expect(await one(cid, who), String(who)).toMatchObject({ status: 'hidden', body: null, username: null, hidden_reason: null, score: 0 });
    }
    for (const who of [bob, mod, admin]) {
      expect(await one(cid, who), String(who)).toMatchObject({ status: 'hidden', body: 'უხეში ტექსტი', username: 'bob', hidden_reason: 'შეურაცხყოფა' });
    }
    expect((await one(reply)).body).toBe('პასუხი');
  });

  it('უპასუხო დამალული კომენტარი სხვებს საერთოდ არ უჩანს', async () => {
    const cid = await say(bob);
    await call(mod, 'moderate_comment', [cid, true, 'სპამი']);
    expect(await thread()).toEqual([]);
    expect(await thread(carol)).toEqual([]);
    expect(await thread(bob)).toHaveLength(1);
  });
});

describe('ანგარიშის წაშლა', () => {
  it('წევრის კომენტარები იშლება; სხვების პასუხები ცარიელი ადგილის ქვეშ რჩება; მისი ხმები იშლება', async () => {
    const withReply = await say(bob, 'ბობის კომენტარი პასუხით');
    const reply = await say(carol, 'ქეროლის პასუხი', withReply);
    const lonely = await say(bob, 'ბობის უპასუხო კომენტარი');
    const chainTop = await say(bob, 'ბობის ჯაჭვი');
    await say(bob, 'ბობი თავის თავს პასუხობს', chainTop);
    const carols = await say(carol, 'ქეროლის კომენტარი');
    const bobReply = await say(bob, 'ბობის პასუხი ქეროლს', carols);
    await vote(bob, carols, 1);
    await vote(carol, withReply, 1);
    await call(carol, 'flag_content', [null, withReply, 'სპამია აქ']);
    await t.as(bob, 'select public.delete_my_account()');
    const rows = await thread();
    expect(byId(rows.map((c) => [c.id, c.status, c.body, c.username]))).toEqual(byId([
      [withReply, 'deleted', null, null], [reply, 'published', 'ქეროლის პასუხი', 'carol'], [carols, 'published', 'ქეროლის კომენტარი', 'carol'],
    ]));
    expect(rows.find((c) => c.id === carols).score).toBe(0);
    expect(rows.map((c) => c.id)).not.toContain(lonely);
    expect(rows.map((c) => c.id)).not.toContain(bobReply);
    expect(await count('comment_votes')).toBe(0);
    expect(await count('content_flags')).toBe(0);
    expect(JSON.stringify((await t.admin('select * from public.post_comments')).rows)).not.toContain('ბობის');
    expect((await get()).comments).toBe(2);
  });

  it('ცარიელი ადგილი, რომლის ქვეშაც მხოლოდ წაშლილი წევრის პასუხები იყო, ქრება', async () => {
    const top = await say(carol, 'ქეროლის კომენტარი');
    await say(bob, 'ბობის პასუხი', top);
    await call(carol, 'delete_comment', [top]);
    expect(await thread()).toHaveLength(2);
    await t.as(bob, 'select public.delete_my_account()');
    expect(await thread()).toEqual([]);
    expect(await count('post_comments')).toBe(0);
  });
});

describe('ძველი ბაზა', () => {
  it('009-მდე პასუხი და ხმა არ არსებობს; 010 მათ ამატებს და ძველ კომენტარებს არ აზიანებს', async () => {
    const old = await createDb({ upTo: '009_events.sql' });
    const [ann, ben, staff] = [await old.signUp(), await old.signUp(), await old.signUp()];
    await old.admin('update public.profiles set username = $2 where id = $1', [ann, 'ann']);
    await old.admin('update public.profiles set username = $2 where id = $1', [ben, 'ben']);
    await old.admin(`update public.profiles set role = 'moderator' where id = $1`, [staff]);
    const p = (await old.as(ann, 'select public.create_post($1, $2, $3, null) as r', ['talk', 'როგორ დავიწყო Godot-ით?', LONG])).rows[0].r;
    const shown = (await old.as(ben, 'select public.add_comment($1, $2) as r', [p, 'ძველი კომენტარი'])).rows[0].r;
    const hidden = (await old.as(ben, 'select public.add_comment($1, $2) as r', [p, 'ძველი დამალული'])).rows[0].r;
    await old.as(staff, 'select public.moderate_comment($1, true, $2)', [hidden, 'სპამი']);
    await expect(old.as(ann, 'select public.vote_comment($1, 1)', [shown])).rejects.toThrow(/does not exist/);
    const before = (await old.as(null, 'select username, points from public.leaderboard($1, 50)', ['all'])).rows;
    await old.db.exec(fs.readFileSync(new URL('../../supabase/migrations/010_comment_threads.sql', import.meta.url), 'utf8'));
    expect((await old.as(null, 'select id, parent_id, body, username, status, score, edited_at from public.comment_list($1)', [p])).rows)
      .toEqual([{ id: shown, parent_id: null, body: 'ძველი კომენტარი', username: 'ben', status: 'published', score: 0, edited_at: null }]);
    expect((await old.as(ben, 'select id, hidden_reason from public.comment_list($1)', [p])).rows).toContainEqual({ id: hidden, hidden_reason: 'სპამი' });
    expect((await old.as(ann, 'select public.vote_comment($1, 1) as r', [shown])).rows[0].r).toBe(1);
    expect((await old.as(ann, 'select public.add_comment($1, $2, $3) as r', [p, 'პასუხი ძველ კომენტარს', shown])).rows[0].r).toMatch(/^[0-9a-f-]{36}$/);
    expect((await old.as(null, 'select username, points from public.leaderboard($1, 50)', ['all'])).rows).toEqual(before);
    // ძველი წესებიც ძალაშია.
    await expect(old.as(null, 'select public.add_comment($1, $2)', [p, 'სტუმრის კომენტარი'])).rejects.toThrow(/permission denied/);
    await expect(old.as(ben, 'select public.moderate_comment($1, false, null)', [hidden])).rejects.toThrow(/forbidden/);
  });
});
