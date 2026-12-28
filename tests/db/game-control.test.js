// თამაშების კონტროლი (027): ვინ ბლოკავს და აბრუნებს, რა ჩანს საჯაროდ, როდის იგზავნება წერილი და როგორ პასუხობს სტუდია.
import { describe, it, expect, beforeEach } from 'vitest';
import { createDb, SERVICE } from './helpers.js';
import { BLOCK_REASONS } from '../../src/lib/game-rules.js';

let t, member, mod, admin;
const call = async (user, fn, params = []) => (await t.as(user, `select public.${fn}(${params.map((_, i) => `$${i + 1}`).join(', ')}) as r`, params)).rows[0].r;
const sent = async () => (await t.admin('select url from net.sent order by id')).rows.map((r) => r.url.split('/').at(-2));
const block = (user = admin, reasons = ['not_studio', 'wrong_data'], note = '') => call(user, 'block_game', ['hellven', 'Hellven', reasons, note]);
const LETTER = ['happy-bat-games--dig-games', 'Happy Bat Games', 'DIG Games', ['Dust On Wheels', 'Danger Gazers'], 'ka', 'კითხვა GGI-დან', 'გამარჯობა! ეს თამაშები თქვენია? პასუხი აქ: {link}'];
const save = (user = admin, over = {}) => call(user, 'save_studio_letter', LETTER.map((v, i) => (i in over ? over[i] : v)));
const MAIL = 'support@studio.example';

beforeEach(async () => {
  t = await createDb();
  [member, mod, admin] = await Promise.all(Array.from({ length: 3 }, () => t.signUp()));
  await t.admin(`update public.profiles set role = 'moderator' where id = $1`, [mod]);
  await t.admin(`update public.profiles set role = 'admin' where id = $1`, [admin]);
});

describe('სია იგივეა კოდში და ბაზაში', () => {
  it('დაბლოკვის მიზეზები', async () => {
    expect((await t.admin('select public.game_block_reasons() as r')).rows[0].r).toEqual(BLOCK_REASONS.map((r) => r.id));
  });
});

describe('უფლებები', () => {
  it('ცხრილებს პირდაპირ ვერავინ ეხება', async () => {
    for (const who of [null, member, mod, admin]) {
      for (const table of ['game_blocks', 'game_returns', 'owner_names', 'studio_letters']) {
        await expect(t.as(who, `select * from public.${table}`)).rejects.toThrow(/permission denied/);
        await expect(t.as(who, `delete from public.${table}`)).rejects.toThrow(/permission denied/);
      }
    }
  });

  it('სტუმარი, წევრი და მოდერატორი ვერაფერს ცვლის და ვერ კითხულობს', async () => {
    const l = await save();
    const tries = [['game_control'], ['block_game', ['hellven', 'Hellven', ['not_studio', 'unfit'], '']], ['unblock_game', ['hellven']],
      ['return_games', ['happy-bat-games', JSON.stringify([{ key: '1', name: 'A' }]), null]], ['undo_return', [['1'], null, null]],
      ['save_studio_letter', LETTER], ['send_studio_letter', [l.id, MAIL]], ['mark_letter_channel', [l.id, 'discord', true]]];
    for (const who of [null, member, mod]) for (const [fn, args] of tries) await expect(call(who, fn, args), fn).rejects.toThrow(/permission denied|forbidden/);
    for (const who of [null, member, mod, admin]) {
      await expect(call(who, 'letters_queued')).rejects.toThrow(/permission denied/);
      await expect(call(who, 'letter_emailed', [l.id, true])).rejects.toThrow(/permission denied/);
      await expect(call(who, 'request_workflow', ['game-control.yml'])).rejects.toThrow(/permission denied/);
    }
  });
});

describe('დაბლოკვა', () => {
  it('ორ მიზეზზე ნაკლებით არ იბლოკება; ერთი და იგივე მიზეზი ორჯერ ერთია', async () => {
    for (const reasons of [[], ['not_studio'], ['not_studio', 'not_studio'], null]) await expect(block(admin, reasons)).rejects.toThrow(/need two reasons/);
    await expect(block(admin, ['not_studio', 'because'])).rejects.toThrow(/bad reason/);
    expect((await call(null, 'game_decisions')).blocked).toEqual([]);
  });

  it('საჯაროდ მხოლოდ მისამართი ჩანს; მიზეზი და შენიშვნა ადმინთანაა; ჟურნალში იწერება; უკან ბრუნდება', async () => {
    await block(admin, ['unfit', 'dev_request'], 'მოითხოვა მეილით');
    expect(await call(null, 'game_decisions')).toEqual({ blocked: ['hellven'], returned: [], names: [] });
    const [b] = (await call(admin, 'game_control')).blocks;
    expect(b).toMatchObject({ slug: 'hellven', name: 'Hellven', note: 'მოითხოვა მეილით' });
    expect([...b.reasons].sort()).toEqual(['dev_request', 'unfit']);
    expect(await block()).toBe('already');
    await call(admin, 'unblock_game', ['hellven']);
    expect(await call(admin, 'unblock_game', ['hellven'])).toBe('already');
    expect((await call(null, 'game_decisions')).blocked).toEqual([]);
    expect((await t.admin(`select action, detail->>'note' as note from public.mod_log order by id`)).rows).toEqual([{ action: 'game_block', note: null }, { action: 'game_unblock', note: null }]);
  });

  it('გასაღებით GitHub-ს ეგზავნება თხოვნა, გასაღების გარეშე ან შეცდომაზე გადაწყვეტილება მაინც ინახება', async () => {
    expect(await block()).toBe('no-token');
    await t.admin(`insert into vault.secrets (name, secret) values ('github_dispatch_token', 'github_pat_TEST')`);
    expect(await call(admin, 'unblock_game', ['hellven'])).toBe('sent');
    expect(await sent()).toEqual(['game-control.yml']);
    await t.admin('drop schema net cascade');
    expect(await block()).toBe('failed');
    expect((await call(null, 'game_decisions')).blocked).toEqual(['hellven']);
  });
});

describe('აგენტის უარნათქვამის დაბრუნება', () => {
  const games = (...keys) => JSON.stringify(keys.map((key) => ({ key, name: `თამაში ${key}` })));
  it('ერთი თამაში ბრუნდება სახელის დადასტურების გარეშე', async () => {
    await call(admin, 'return_games', ['happy-bat-games', games('1043020'), null]);
    const d = await call(null, 'game_decisions');
    expect(d.returned).toMatchObject([{ key: '1043020', studio: 'happy-bat-games' }]);
    expect(d.names).toEqual([]);
  });
  it('ყველა ერთად: სახელიც დასტურდება და გაუქმება ორივეს შლის', async () => {
    await call(admin, 'return_games', ['happy-bat-games', games('1', 'gp:com.dasi.neon', 'itch:nebi.itch.io/one'), 'DIG Games']);
    let d = await call(null, 'game_decisions');
    expect(d.returned.map((r) => r.key)).toEqual(['1', 'gp:com.dasi.neon', 'itch:nebi.itch.io/one']);
    expect(d.names).toEqual([{ studio: 'happy-bat-games', developer: 'DIG Games' }]);
    await call(admin, 'undo_return', [['1', 'gp:com.dasi.neon', 'itch:nebi.itch.io/one'], 'happy-bat-games', 'DIG Games']);
    d = await call(null, 'game_decisions');
    expect(d).toEqual({ blocked: [], returned: [], names: [] });
  });
  it('არასწორი გასაღები ან სტუდია არ ინახება', async () => {
    for (const [s, g] of [['happy-bat-games', games('../x')], ['happy-bat-games', '[]'], ['Happy Bat', games('1')], ['happy-bat-games', games('1', 'javascript:1')]]) {
      await expect(call(admin, 'return_games', [s, g, null])).rejects.toThrow(/bad game/);
    }
    expect((await call(null, 'game_decisions')).returned).toEqual([]);
  });
});

describe('წერილი: მხოლოდ ადმინის დაჭერით', () => {
  it('შენახვა არაფერს აგზავნის; მეორე შენახვა ბმულს არ ცვლის', async () => {
    const a = await save();
    expect(a.token).toMatch(/^[0-9a-f]{64}$/);
    const b = await save(admin, { 6: 'შეცვლილი ტექსტი, პასუხი აქ: {link}' });
    expect(b).toMatchObject({ id: a.id, token: a.token, body: 'შეცვლილი ტექსტი, პასუხი აქ: {link}', email_state: null });
    expect(await call(SERVICE, 'letters_queued')).toEqual([]);
    expect(await sent()).toEqual([]);
    await expect(save(admin, { 6: 'ტექსტი პასუხის ბმულის გარეშე არ გამოდგება.' })).rejects.toThrow(/no link/);
    await expect(save(admin, { 5: 'თემა\r\nBcc: x@y.z' })).rejects.toThrow(/bad subject/);
  });

  it('დაჭერა რიგში აყენებს, სკრიპტი ერთხელ აგზავნის; შეხსენება მხოლოდ 7 დღის მერე, ისევ დაჭერით და ერთხელ', async () => {
    const l = await save();
    for (const bad of ['', 'x', 'a@b', 'a@b.ge, c@d.ge', 'a@b.ge\nBcc:c@d.ge']) await expect(call(admin, 'send_studio_letter', [l.id, bad])).rejects.toThrow(/bad email/);
    await call(admin, 'send_studio_letter', [l.id, ` ${MAIL.toUpperCase()} `]);
    expect(await call(admin, 'send_studio_letter', [l.id, MAIL])).toBe('already');
    expect(await call(SERVICE, 'letters_queued')).toMatchObject([{ id: l.id, to: MAIL, kind: 'first', token: l.token }]);
    await call(SERVICE, 'letter_emailed', [l.id, true]);
    expect(await call(SERVICE, 'letters_queued')).toEqual([]);
    await expect(call(admin, 'send_studio_letter', [l.id, MAIL])).rejects.toThrow(/too soon/);
    await t.admin(`update public.studio_letters set first_sent_at = now() - interval '8 days'`);
    expect(await call(SERVICE, 'letters_queued'), 'თავისით შეხსენება არ იგზავნება').toEqual([]);
    await call(admin, 'send_studio_letter', [l.id, MAIL]);
    expect(await call(SERVICE, 'letters_queued')).toMatchObject([{ kind: 'reminder' }]);
    await call(SERVICE, 'letter_emailed', [l.id, true]);
    await expect(call(admin, 'send_studio_letter', [l.id, MAIL])).rejects.toThrow(/already reminded/);
  });

  it('ვერგაგზავნილი თავიდან იგზავნება; დღეში 20-ზე მეტი ვერა', async () => {
    const l = await save();
    await call(admin, 'send_studio_letter', [l.id, MAIL]);
    await call(SERVICE, 'letter_emailed', [l.id, false]);
    expect((await call(admin, 'game_control')).letters[0]).toMatchObject({ email_state: 'failed', first_sent_at: null });
    await call(admin, 'send_studio_letter', [l.id, MAIL]);
    await call(SERVICE, 'letter_emailed', [l.id, false]);
    await t.admin(`insert into public.mod_log (actor_id, action, detail) select $1, 'letter_send', '{}' from generate_series(1, 18)`, [admin]);
    await expect(call(admin, 'send_studio_letter', [l.id, MAIL])).rejects.toThrow(/rate limited/);
  });

  it('სხვა პლატფორმაზე მიწერა ინიშნება და იხსნება', async () => {
    const l = await save();
    expect(Object.keys((await call(admin, 'mark_letter_channel', [l.id, 'discord', true])).channels)).toEqual(['discord']);
    expect((await call(admin, 'mark_letter_channel', [l.id, 'discord', false])).channels).toEqual({});
    await expect(call(admin, 'mark_letter_channel', [l.id, 'fax', true])).rejects.toThrow(/bad channel/);
  });
});

describe('სტუდიის პასუხი', () => {
  it('სტუმარი ბმულით ხედავს კითხვას და პასუხობს; წერილი, მისამართი და შენიშვნა არ ჩანს', async () => {
    const l = await save();
    const q = await call(null, 'studio_question', [l.token]);
    expect(q).toEqual({ state: 'open', studio: 'Happy Bat Games', developer: 'DIG Games', games: ['Dust On Wheels', 'Danger Gazers'], answer: null });
    expect(await call(null, 'answer_studio_question', [l.token, 'part', ['Danger Gazers', 'სხვისი თამაში'], ' ეს ერთი ჩვენია '])).toBe('ok');
    expect((await call(admin, 'game_control')).letters[0]).toMatchObject({ answer: 'part', answer_games: ['Danger Gazers'], answer_note: 'ეს ერთი ჩვენია' });
    expect((await call(null, 'studio_question', [l.token])).state).toBe('answered');
    expect((await call(null, 'game_decisions')).returned, 'პასუხი კატალოგს თავისით არ ცვლის').toEqual([]);
    await expect(call(admin, 'send_studio_letter', [l.id, MAIL])).rejects.toThrow(/answered/);
  });

  it('პასუხის შეცვლა 30 დღე შეიძლება', async () => {
    const l = await save();
    await call(null, 'answer_studio_question', [l.token, 'all', [], '']);
    expect(await call(null, 'answer_studio_question', [l.token, 'none', [], ''])).toBe('ok');
    await t.admin(`update public.studio_letters set answered_at = now() - interval '31 days'`);
    expect(await call(null, 'answer_studio_question', [l.token, 'all', [], ''])).toBe('expired');
    expect((await call(admin, 'game_control')).letters[0].answer).toBe('none');
  });

  it('არასწორი ბმული და ცარიელი პასუხი', async () => {
    const l = await save();
    for (const bad of [null, '', 'x', 'a'.repeat(64)]) {
      expect(await call(null, 'studio_question', [bad])).toEqual({ state: 'invalid' });
      expect(await call(null, 'answer_studio_question', [bad, 'all', [], ''])).toBe('invalid');
    }
    await expect(call(null, 'answer_studio_question', [l.token, 'maybe', [], ''])).rejects.toThrow(/bad answer/);
    await expect(call(null, 'answer_studio_question', [l.token, 'part', [], ''])).rejects.toThrow(/which games/);
    await expect(call(null, 'answer_studio_question', [l.token, 'none', [], 'x'.repeat(1001)])).rejects.toThrow(/too long/);
  });
});
