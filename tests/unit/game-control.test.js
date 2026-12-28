import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import { placeGame, dropOwnDemos } from '../../scripts/lib/one-card.mjs';
import { decisionsRequest, decisionFiles } from '../../scripts/lib/game-control.mjs';
import { RULES, RULE_NUMBERS, MIN_REASONS, NOTE_MAX, BLOCK_REASONS, pickReasons, groupId, groupRejected, storePage } from '../../src/lib/game-rules.js';
import { CHANNELS, channelOk, isEmail, answerLink, letterProblems, mailState, letterMail, LETTER_LIMITS, REMIND_AFTER } from '../../src/lib/studio-letters.js';

const SQL = fs.readFileSync(new URL('../../supabase/migrations/027_game_control.sql', import.meta.url), 'utf8');
const read = (f) => JSON.parse(fs.readFileSync(new URL(`../../${f}`, import.meta.url), 'utf8'));

describe('ერთი თამაში, ერთი ბარათი', () => {
  const card = (o) => ({ slug: 'kolkhi', name: 'Kolkhi Quest', studio: 'kolkhi-games', appId: '10', edition: null, auto: true, ...o });
  const find = (facts, o = {}) => ({ studio: 'kolkhi-games', facts: { name: 'Kolkhi Quest', ...facts }, ...o });
  it('ახალი თამაში და ახალი დემო ბარათს იღებს', () => {
    expect(placeGame(find({ appId: '10' }), {})).toEqual({});
    expect(placeGame(find({ name: 'Kolkhi Quest Demo', edition: 'demo', fullGame: '10' }), { games: [] })).toEqual({});
  });
  it('იგივე თამაში სხვა მაღაზიიდან და მისი დემო მეორე ბარათს არ ქმნის', () => {
    expect(placeGame(find({ key: 'gp:a.b' }), { games: [card()] }).skip).toBeTruthy();
    expect(placeGame(find({ name: 'Other Name', edition: 'demo', fullGame: '10' }), { games: [card()] }).skip).toBeTruthy();
    expect(placeGame(find({ name: 'Kolkhi Quest Demo', edition: 'demo' }), { games: [card()] }).skip).toBeTruthy();
  });
  it('სხვა სტუდიის იგივე სახელი და გაგრძელება ცალკე თამაშია', () => {
    expect(placeGame(find({ appId: '11' }), { games: [card({ studio: 'other' })] })).toEqual({});
    expect(placeGame(find({ name: 'Kolkhi Quest 2', appId: '12' }), { games: [card()] })).toEqual({});
  });
  it('სრული თამაში დემოს ბარათს ცვლის; ხელით დაწერილს არ ეხება', () => {
    expect(placeGame(find({ appId: '10' }), { games: [card({ name: 'Kolkhi Quest Demo', edition: 'demo' })] })).toEqual({ replaces: 'kolkhi' });
    expect(placeGame(find({ appId: '10' }), { games: [card({ name: 'Kolkhi Quest Demo', edition: 'demo', auto: false })] }).skip).toBeTruthy();
  });
  it('დაბლოკილი თამაში დემოს სახით უკან არ შემოდის, დაბრუნებული კი შემოდის', () => {
    const rejected = [{ key: '10', name: 'Kolkhi Quest', studio: 'kolkhi-games' }];
    const demo = { name: 'Kolkhi Quest Demo', edition: 'demo', fullGame: '10' };
    expect(placeGame(find(demo), { rejected }).skip).toBeTruthy();
    expect(placeGame(find(demo, { returnedAt: '2026-12-28T00:00:00Z' }), { rejected })).toEqual({});
  });
  it('ერთ გაშვებაში ნაპოვნი დემო სრულ თამაშს უთმობს, ორი დემოდან კი ერთი რჩება', () => {
    const full = find({ appId: '10' }); const demo = find({ name: 'Kolkhi Quest Demo', edition: 'demo', appId: '11', fullGame: '10' }); const lone = find({ name: 'Alone Demo', edition: 'demo', appId: '12' });
    expect(dropOwnDemos([demo, full, lone])).toEqual({ keep: [full, lone], dropped: [demo] });
    const twin = find({ name: 'Alone Demo', edition: 'demo', key: 'gp:x.y' });
    expect(dropOwnDemos([lone, twin])).toEqual({ keep: [lone], dropped: [twin] });
  });
});

describe('ადმინის გადაწყვეტილებები რეპოში', () => {
  const feed = { blocked: ['b', 'a', 'a'], returned: [{ key: '20', studio: 's', at: '2026-12-28T00:00:00Z', x: 1 }, { key: '10', studio: 's', at: '2026-12-28T00:00:00Z' }], names: [{ studio: 's', developer: 'DIG Games' }] };
  it('სწორი პასუხი დალაგებული ფაილები ხდება', () => {
    expect(decisionFiles(feed)).toEqual({ blocked: ['a', 'b'], returned: { games: [{ key: '10', studio: 's', at: '2026-12-28T00:00:00Z' }, { key: '20', studio: 's', at: '2026-12-28T00:00:00Z' }], names: [{ studio: 's', developer: 'DIG Games' }] } });
    expect(decisionFiles({ blocked: [], returned: [], names: [] })).toEqual({ blocked: [], returned: { games: [], names: [] } });
  });
  it('გატეხილი პასუხი არაფერს წერს: დაბლოკილი თამაში შეცდომით არ ბრუნდება', () => {
    for (const bad of [null, {}, [], { ...feed, blocked: null }, { ...feed, blocked: ['../x'] }, { ...feed, returned: [{ key: 'https://x', studio: 's', at: '2026-12-28' }] }, { ...feed, returned: [{ key: '10', studio: 's', at: 'x' }] }, { ...feed, names: [{ studio: 's', developer: '<b>' }] }]) expect(decisionFiles(bad)).toBe(null);
  });
  it('მოთხოვნა მხოლოდ გამართულ https მისამართზე', () => {
    expect(decisionsRequest({ SUPABASE_URL: 'https://x.supabase.co/', SUPABASE_ANON_KEY: 'k' }).url).toBe('https://x.supabase.co/rest/v1/rpc/game_decisions');
    for (const env of [{}, { SUPABASE_URL: 'http://x.co', SUPABASE_ANON_KEY: 'k' }, { SUPABASE_URL: 'https://x.co' }]) expect(decisionsRequest(env)).toBe(null);
  });
});

describe('კრიტერიუმები და მიზეზები', () => {
  it('მიზეზების სია ბაზისას ემთხვევა', () => {
    const list = /game_block_reasons\(\)[\s\S]*?array\[([^\]]*)\]/.exec(SQL)[1].match(/'[^']+'/g).map((s) => s.slice(1, -1));
    expect(list).toEqual(BLOCK_REASONS.map((r) => r.id));
    expect(SQL).toContain(`char_length(note) <= ${NOTE_MAX}`); expect(SQL).toContain(`cardinality(picked) < ${MIN_REASONS}`);
  });
  it('ექვსი კრიტერიუმი; ორ მიზეზზე ნაკლებით დაბლოკვა არ შეიძლება', () => {
    expect(RULE_NUMBERS).toEqual([1, 2, 3, 4, 5, 6]); expect(RULES.every((r) => r.title && r.text && r.who)).toBe(true);
    expect(pickReasons(['not_game']).error).toBeTruthy(); expect(pickReasons(['not_game', 'not_game', 'zzz']).error).toBeTruthy();
    expect(pickReasons(['duplicate', 'not_game'])).toEqual({ reasons: ['not_game', 'duplicate'] });
  });
  it('რეპოს სია: საბოლოოდ უარყოფილს ორი მიზეზი აქვს, კრიტერიუმის ნომრით', () => {
    const list = read('agents/watch/rejected.json');
    for (const r of list) {
      expect(new Set(r.reasons.map((x) => x.text)).size, r.key).toBeGreaterThanOrEqual(r.tries >= 2 ? MIN_REASONS : 1);
      for (const x of r.reasons) expect(RULE_NUMBERS).toContain(x.rule);
      expect(storePage(r.key), r.key).toMatch(/^https:/);
    }
  });
  it('ჯგუფი: სტუდია და სახელი მაღაზიაში; მიზეზი არ მეორდება', () => {
    const r = (key, name, matched = 'DIG Games') => ({ key, name, studio: 'happy-bat-games', matched, reasons: [{ rule: 2, text: 'ერთი და იგივე' }] });
    const g = groupRejected([r('2', 'B'), r('1', 'A'), r('3', 'C', 'X')]);
    expect(g.map((x) => [x.id, x.games.map((y) => y.name), x.reasons.length])).toEqual([['happy-bat-games--dig-games', ['A', 'B'], 1], ['happy-bat-games--x', ['C'], 1]]);
    expect(groupId('s', 'ქართული')).toMatch(/^[a-z0-9-]{3,140}$/); expect(storePage('javascript:1')).toBe(null);
  });
});

describe('წერილი სტუდიას', () => {
  const letter = { subject: 'კითხვა თამაშებზე', lang: 'ka', body: 'გამარჯობა!\n\nპასუხი: {link}\n\n<b>GGI</b>', token: 'a'.repeat(64), kind: 'first' };
  it('ბმულის ადგილის გარეშე წერილი არ გადის', () => {
    expect(letterProblems(letter)).toEqual([]);
    expect(letterProblems({ ...letter, body: 'ბმულის გარეშე წერილი, საკმარისად გრძელი' })).toHaveLength(1);
    expect(letterProblems({})).toHaveLength(4);
    expect(SQL).toContain(`char_length(subject) between ${LETTER_LIMITS.subjectMin} and ${LETTER_LIMITS.subject}`); expect(SQL).toContain(`char_length(body) between ${LETTER_LIMITS.bodyMin} and ${LETTER_LIMITS.body}`);
  });
  it('მეილი: ბმული ჩასმულია, HTML escape-დება, შეხსენებას თავისი თემა აქვს', () => {
    const m = letterMail(letter, 'https://ggi.ge/');
    const link = `https://ggi.ge/studio-answer/?t=${letter.token}`;
    expect(m.text).toContain(link); expect(m.text).not.toContain('{link}'); expect(m.html).toContain(`<a href="${link}">`); expect(m.html).toContain('&lt;b&gt;GGI'); expect(m.html).not.toContain('<b>');
    expect(m.subject).toBe(letter.subject);
    expect(letterMail({ ...letter, lang: 'en', kind: 'reminder' }, 'https://ggi.ge')).toMatchObject({ subject: `Reminder: ${letter.subject}` });
    expect(answerLink('https://ggi.ge', 'x', 'en')).toBe('https://ggi.ge/en/studio-answer/?t=x');
  });
  it('არხი თავის საიტზე უნდა იყოს', () => {
    expect(channelOk({ kind: 'facebook', value: 'https://www.facebook.com/HappyBatGames/' })).toBe(true); expect(channelOk({ kind: 'x', value: 'https://x.com/a' })).toBe(true);
    for (const c of [null, { kind: 'facebook', value: 'https://evil.com/facebook.com' }, { kind: 'facebook', value: 'https://notfacebook.com/' }, { kind: 'form', value: 'http://a.b' }, { kind: 'form', value: 'javascript:alert(1)' }, { kind: 'sms', value: 'https://a.b' }, { kind: 'email', value: 'a@b' }]) expect(channelOk(c)).toBe(false);
    expect(isEmail('info@happybat.com')).toBe(true); expect(isEmail('a b@c.de')).toBe(false);
    const db = /p_channel not in \(([^)]*)\)/.exec(SQL)[1].match(/'[^']+'/g).map((s) => s.slice(1, -1));
    expect(['email', ...db]).toEqual(Object.keys(CHANNELS));
  });
  it('ღილაკი: პირველი წერილი, 7 დღის მერე ერთი შეხსენება, პასუხის მერე არაფერი', () => {
    const now = Date.parse('2026-12-28T12:00:00Z'); const ago = (ms) => new Date(now - ms).toISOString();
    expect(mailState(null, now).button).toBe('გაგზავნე'); expect(mailState({}, now).button).toBe('გაგზავნე');
    expect(mailState({ email_state: 'queued' }, now)).toEqual({ state: 'queued', button: null });
    expect(mailState({ email_state: 'failed' }, now).button).toBe('სცადე თავიდან');
    const sent = { email_state: 'sent', first_sent_at: ago(REMIND_AFTER - 1000) };
    expect(mailState(sent, now)).toEqual({ state: 'sent', button: null });
    expect(mailState({ ...sent, first_sent_at: ago(REMIND_AFTER) }, now)).toEqual({ state: 'remind', button: 'შეახსენე' });
    expect(mailState({ ...sent, first_sent_at: ago(3 * REMIND_AFTER), reminded_at: ago(1) }, now).button).toBe(null);
    expect(mailState({ ...sent, answered_at: ago(1) }, now)).toEqual({ state: 'answered', button: null });
  });
});
