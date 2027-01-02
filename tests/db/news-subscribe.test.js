// 030: GGI-ის სიახლეების გამოწერა ხელმოწერილი ბმულით.
import { createHmac } from 'node:crypto';
import { describe, it, expect, beforeAll, beforeEach } from 'vitest';
import { createDb, SERVICE } from './helpers.js';

let t; let admin; let mod; let user;
const call = async (who, fn, args = []) => (await t.as(who, `select public.${fn}(${args.map((_, i) => `$${i + 1}`).join(', ')}) as r`, args)).rows[0].r;
const links = (emails, lang = 'en', days = 60) => call(admin, 'create_news_links', [emails, lang, days]);
const link = async (email = 'team@acme.example') => (await links([email])).links[0].token;
const open = (token, lang = 'en') => call(null, 'news_link', [token, lang]);
const picked = (o, ids = ['news']) => JSON.stringify(o.topics.filter((x) => ids.includes(x.id)).map(({ id, sentence }) => ({ id, sentence })));
const join = async (token, lang = 'en', ids) => call(null, 'news_subscribe', [token, lang, picked(await open(token, lang), ids)]);
const rows = async () => (await t.admin('select * from public.mail_consents order by id')).rows;
const recipients = async (topic = 'news') => (await t.as(SERVICE, 'select * from public.news_recipients($1)', [topic])).rows;

beforeAll(async () => {
  t = await createDb();
  admin = await t.signUp({ name: 'ადმინი' }, 'admin@ggi.example');
  mod = await t.signUp({ name: 'მოდი' }, 'mod@ggi.example');
  user = await t.signUp({ name: 'წევრი' }, 'user@ggi.example');
  await t.admin(`update public.profiles set role = 'admin' where id = $1`, [admin]);
  await t.admin(`update public.profiles set role = 'moderator' where id = $1`, [mod]);
});
beforeEach(async () => {
  await t.admin('delete from public.mail_consents');
  await t.admin('delete from public.mod_log');
  await t.admin(`delete from public.mail_topics where id <> 'news'`);
});

describe('ბმულები', () => {
  it('სია იმავე რიგით; არასწორი, გამეორებული, გამოწერილი და გაუქმებული ბმულს არ იღებს', async () => {
    const done = await join(await link('on@acme.example'));
    expect(done.state).toBe('ok');
    const gone = await join(await link('left@acme.example'));
    await call(null, 'unsubscribe', [gone.leave.news]);
    const { links: l, expires_at } = await links([' Team@Acme.example ', 'nope', 'team@acme.example', 'on@acme.example', 'left@acme.example', 'a|b@acme.example', '']);
    expect(l.map((x) => [x.email, x.state, Boolean(x.token)])).toEqual([
      ['team@acme.example', 'new', true], ['nope', 'bad', false], ['team@acme.example', 'repeat', false],
      ['on@acme.example', 'subscribed', false], ['left@acme.example', 'left', false], ['a|b@acme.example', 'bad', false], ['', 'bad', false]]);
    expect(Math.round((new Date(expires_at) - Date.now()) / 864e5)).toBe(60);
  });
  it('ბმულის შექმნა და გახსნა კომპანიაზე არაფერს ინახავს; ჟურნალში მხოლოდ რაოდენობაა', async () => {
    const token = await link('silent@acme.example');
    for (let i = 0; i < 3; i += 1) expect((await open(token)).state).toBe('open');
    expect(await rows()).toEqual([]);
    const log = (await t.admin('select action, detail from public.mod_log')).rows;
    expect(log).toEqual([{ action: 'news_links', detail: { n: 1 } }]);
  });
  it('ხელმოწერა ნამდვილი HMAC-SHA256-ია', async () => {
    const [body, sig] = (await link()).split('.');
    const key = (await t.admin('select key from public.mail_link_key')).rows[0].key;
    expect(sig).toBe(createHmac('sha256', Buffer.from(key)).update(`subscribe:${body}`).digest('hex').slice(0, 32));
    expect(Buffer.from(body, 'base64url').toString()).toMatch(/^en\|\d{10}\|team@acme\.example$/);
  });
  it('შეცვლილი მისამართი, ვადა ან ხელმოწერა არ მუშაობს', async () => {
    const [body, sig] = (await link()).split('.');
    const other = Buffer.from(Buffer.from(body, 'base64url').toString().replace('team@', 'boss@')).toString('base64url');
    for (const bad of [`${other}.${sig}`, `${body}.${'0'.repeat(32)}`, `${body}`, `${body}.${sig}0`, '', null, `${body}=.${sig}`, 'x'.repeat(5000)]) {
      expect(await open(bad), String(bad).slice(0, 30)).toEqual({ state: 'invalid' });
      expect(await call(null, 'news_subscribe', [bad, 'en', '[]'])).toEqual({ state: 'invalid' });
    }
    expect(await rows()).toEqual([]);
  });
  it('ვადაგასული ბმული არ იწერს', async () => {
    const { rows: [{ k }] } = await t.admin(`select public.mail_link_make('team@acme.example', 'en', now() - interval '1 second') k`);
    expect(await open(k)).toEqual({ state: 'expired' });
    expect(await call(null, 'news_subscribe', [k, 'en', '[]'])).toEqual({ state: 'expired' });
  });
  it('სხვადასხვა სიგრძის და უცხოანბანიანი მისამართი სწორად იკითხება', async () => {
    for (const e of ['a@b.co', 'ab@b.co', 'abc@b.co', 'სახელი@მაგალითი.გე', `${'x'.repeat(150)}@acme.example`]) expect((await open(await link(e))).email).toBe(e);
  });
  it('გასაღების შეცვლა ყველა ძველ ბმულს აუქმებს', async () => {
    const token = await link();
    const { rows: [{ key }] } = await t.admin('select key from public.mail_link_key');
    await t.admin(`update public.mail_link_key set key = sha256('a'::bytea) || sha256('b'::bytea)`);
    expect(await open(token)).toEqual({ state: 'invalid' });
    await t.admin('update public.mail_link_key set key = $1', [key]);
    expect((await open(token)).state).toBe('open');
  });
});

describe('გამოწერა', () => {
  it('ინახება მისამართი, დრო, ენა და ზუსტად ნაჩვენები წინადადება', async () => {
    const token = await link();
    const shown = (await open(token, 'ka')).topics[0].sentence;
    expect((await join(token, 'ka')).state).toBe('ok');
    const [r, ...rest] = await rows();
    expect(rest).toEqual([]);
    expect(r).toMatchObject({ email: 'team@acme.example', topic: 'news', lang: 'ka', sentence: shown, withdrawn_at: null });
    expect(shown).toMatch(/GGI.*თვეში მაქსიმუმ ერთხელ/);
    expect(Math.abs(Date.now() - new Date(r.consented_at))).toBeLessThan(60000);
  });
  it('მეორედ დაჭერა მეორე ჩანაწერს არ ქმნის', async () => {
    const token = await link();
    const a = await join(token);
    expect(await join(token)).toEqual(a);
    expect(await rows()).toHaveLength(1);
    expect((await open(token)).topics[0].leave).toBe(a.leave.news);
  });
  it('სხვა ტექსტი, უცნობი თემა ან ცარიელი არჩევანი არ იწერება', async () => {
    const token = await link();
    for (const x of [[{ id: 'news', sentence: 'სხვა' }], [{ id: 'news' }], [{ id: 'game', sentence: 'x' }], ['news']]) {
      expect(await call(null, 'news_subscribe', [token, 'en', JSON.stringify(x)])).toEqual({ state: 'changed' });
    }
    // ქართული ტექსტი ნაჩვენები, ენა ინგლისური: ჩანაწერი არ ემთხვევა ნანახს
    expect(await call(null, 'news_subscribe', [token, 'en', picked(await open(token, 'ka'))])).toEqual({ state: 'changed' });
    for (const [lang, x] of [['en', '[]'], ['en', '{}'], ['en', null], ['de', picked(await open(token))]]) {
      await expect(call(null, 'news_subscribe', [token, lang, x])).rejects.toThrow('bad topics');
    }
    expect(await rows()).toEqual([]);
  });
  it('ახალ თემას თავისი თანხმობა სჭირდება', async () => {
    const token = await link();
    await join(token);
    await t.admin(`insert into public.mail_topics values ('game', 1, true, 'თამაში', 'Game', 'წერილები ერთ თამაშზე, თვეში ერთხელ, GGI-სგან.', 'Letters about one game, once a month, from GGI.')`);
    expect((await open(token)).topics.map((x) => [x.id, Boolean(x.leave)])).toEqual([['news', true], ['game', false]]);
    expect(await recipients('game')).toEqual([]);
    await join(token, 'en', ['game']);
    expect((await recipients('game')).map((r) => r.email)).toEqual(['team@acme.example']);
    expect(await rows()).toHaveLength(2);
  });
  it('ერთ მისამართზე ჩანაწერების რაოდენობა შეზღუდულია', async () => {
    const token = await link();
    for (let i = 0; i < 30; i += 1) await call(null, 'unsubscribe', [(await join(token)).leave.news]);
    await expect(join(token)).rejects.toThrow('too many');
  });
});

describe('გაუქმება და მიმღებები', () => {
  it('გაუქმება მაშინვე მოქმედებს, ჩანაწერი რჩება; ხელახლა გამოწერა ახალი ჩანაწერია', async () => {
    const token = await link();
    const { leave } = await join(token);
    expect(await recipients()).toEqual([{ email: 'team@acme.example', lang: 'en', token: leave.news }]);
    expect(await call(null, 'unsubscribe', [leave.news])).toBe(true);
    expect(await recipients()).toEqual([]);
    expect(await call(null, 'unsubscribe', [leave.news])).toBe(false);
    expect((await rows())[0].withdrawn_at).not.toBeNull();
    const again = await join(token);
    expect(again.leave.news).not.toBe(leave.news);
    expect(await recipients()).toHaveLength(1);
    expect(await rows()).toHaveLength(2);
  });
  it('გაუქმებიდან ერთ საათში იგივე ბმული მუშაობს, მერე ამ თემაზე აღარ; სხვა თემა რჩება', async () => {
    const token = await link();
    const state = async () => (await call(null, 'news_link', [token, 'en'])).state;
    await call(null, 'unsubscribe', [(await join(token)).leave.news]);
    await t.admin(`update public.mail_consents set withdrawn_at = now() - interval '59 minutes'`);
    expect(await state()).toBe('open');
    await t.admin(`update public.mail_consents set withdrawn_at = now() - interval '61 minutes'`);
    expect(await state()).toBe('expired');
    const sentence = (await t.admin(`select sentence_en from public.mail_topics where id = 'news'`)).rows[0].sentence_en;
    expect(await call(null, 'news_subscribe', [token, 'en', JSON.stringify([{ id: 'news', sentence }])])).toEqual({ state: 'expired' });
    expect(await rows()).toHaveLength(1);
    await t.admin(`insert into public.mail_topics (id, title_ka, title_en, sentence_ka, sentence_en, sort) values ('other', 'სხვა', 'Other', 'სხვა თემის წინადადება, საკმარისად გრძელი.', 'A sentence about another topic, long enough.', 2)`);
    expect((await call(null, 'news_link', [token, 'en'])).topics.map((x) => x.id)).toEqual(['other']);
    await join(token, 'en', ['other']);
    expect((await recipients('other')).map((r) => r.email)).toEqual(['team@acme.example']);
    expect(await recipients()).toEqual([]);
    await t.admin(`delete from public.mail_consents where topic = 'other'`);
    await t.admin(`delete from public.mail_topics where id = 'other'`);
  });
  it('სტუდიის გამოწერის გაუქმება ისევ მუშაობს', async () => {
    await t.as(user, `insert into public.studio_follows (studio_slug) values ('anti-gaming')`);
    const { rows: [{ token }] } = await t.admin('select token from public.studio_follows');
    expect(await call(null, 'unsubscribe', [token])).toBe(true);
    expect((await t.admin('select 1 from public.studio_follows')).rows).toEqual([]);
  });
  it('გაუქმებული ჩანაწერი ერთ წელში იშლება', async () => {
    await call(null, 'unsubscribe', [(await join(await link())).leave.news]);
    await t.admin(`update public.mail_consents set withdrawn_at = now() - interval '364 days'`);
    await recipients();
    expect(await rows()).toHaveLength(1);
    await t.admin(`update public.mail_consents set withdrawn_at = now() - interval '366 days'`);
    await recipients();
    expect(await rows()).toEqual([]);
  });
});

describe('უფლებები', () => {
  it('ბმულებს და სიას მხოლოდ ადმინი ხედავს; სიაში მხოლოდ თანხმობის ჩანაწერია', async () => {
    await join(await link('user@ggi.example')); // ეს მისამართი წევრსაც აქვს: სია ამას არ ამბობს
    for (const who of [null, user, mod]) {
      await expect(call(who, 'create_news_links', [['x@acme.example'], 'en', 60])).rejects.toThrow(/forbidden|permission denied/);
      await expect(call(who, 'staff_news_consents')).rejects.toThrow(/forbidden|permission denied/);
    }
    const list = await call(admin, 'staff_news_consents');
    expect(list).toHaveLength(1);
    expect(Object.keys(list[0]).sort()).toEqual(['consented_at', 'email', 'lang', 'sentence', 'title', 'topic', 'withdrawn_at']);
  });
  it('ცხრილები, გასაღები და დამხმარე ფუნქციები საიტიდან დახურულია', async () => {
    for (const who of [null, user, admin]) {
      for (const tb of ['mail_consents', 'mail_link_key', 'mail_topics']) await expect(t.as(who, `select * from public.${tb}`), tb).rejects.toThrow('permission denied');
      await expect(call(who, 'mail_sign', ['x'])).rejects.toThrow('permission denied');
      await expect(t.as(who, `select public.mail_link_make('a@b.co', 'en', now())`)).rejects.toThrow('permission denied');
      await expect(call(who, 'mail_link_read', ['x'])).rejects.toThrow('permission denied');
      await expect(t.as(who, 'select * from public.news_recipients()')).rejects.toThrow('permission denied');
    }
  });
  it('სიის ზღვრები', async () => {
    for (const [e, l, d] of [[[], 'en', 60], [Array(201).fill('a@b.co'), 'en', 60], [['a@b.co'], 'de', 60], [['a@b.co'], 'en', 0], [['a@b.co'], 'en', 91], [null, 'en', 60]]) await expect(links(e, l, d)).rejects.toThrow('bad list');
  });
});
