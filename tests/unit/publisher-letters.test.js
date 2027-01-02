// გამომცემლის განაცხადის წერილები: ენა, ბმულები, ესკეიპი, ვის მიდის და რომ გასაღების ან გუნდის მისამართის გარეშე არ იგზავნება.
import { describe, it, expect } from 'vitest';
import { composeLetter, runLetters, sampleLetters, teamList } from '../../scripts/lib/publisher-letters.mjs';

const SITE = 'https://ggi.ge/';
const ENV = { SUPABASE_URL: 'https://db.example', SUPABASE_SERVICE_ROLE_KEY: 'k', SITE_URL: SITE, RESEND_API_KEY: 'r', MAIL_FROM: 'GGI <news@ggi.example>', TEAM_MAIL_TO: 'a@team.example, b@team.example' };
const Q = [
  { id: 1, kind: 'welcome', lang: 'en', to: 'pitch@realfox.example', name: 'Realfox', slug: 'realfox', has_owner: false },
  { id: 2, kind: 'team', lang: 'en', status: 'approved', slug: 'real-fox', name: 'Real <b>fox', country: '', city: '', site: '', genres: ['Puzzle'], platforms: ['pc'] },
  { id: 3, kind: 'welcome', lang: 'ka', to: 'hi@kari.example', name: 'კარი', slug: 'kari', has_owner: true },
];
function net({ queue = Q, mailStatus = () => 200, rpcStatus = 200 } = {}) {
  const mails = []; const done = [];
  const fetch = async (url, init) => {
    const body = JSON.parse(init.body);
    if (url.includes('resend')) { mails.push({ ...body, key: init.headers['idempotency-key'] }); return new Response('{}', { status: mailStatus(body) }); }
    if (url.endsWith('publisher_letter_done')) { done.push([body.p_id, body.p_ok]); return new Response(null, { status: 204 }); }
    return new Response(JSON.stringify(queue), { status: rpcStatus });
  };
  return { fetch, mails, done };
}
const run = async (n, env = ENV) => { const lines = []; const stats = await runLetters({ env, fetch: n.fetch, log: (s) => lines.push(s), wait: 0 }); return { stats, log: lines.join('\n') }; };

describe('წერილის ტექსტი', () => {
  it('მისალმება ფორმის ენაზეა: თავისი გვერდი, კაბინეტი მხოლოდ მფლობელს', () => {
    const own = composeLetter(Q[2], { siteUrl: SITE });
    expect(own.subject).toMatch(/[ა-ჰ]/);
    expect(own.text).toContain('https://ggi.ge/publishers/view/?s=kari');
    expect(own.text).toContain('https://ggi.ge/publishers/cabinet/');
    const mail = composeLetter(Q[0], { siteUrl: SITE });
    expect(mail.subject).toBe('Welcome to GGI');
    expect(mail.html).toContain('lang="en"');
    expect(mail.text).toContain('https://ggi.ge/en/publishers/view/?s=realfox');
    expect(mail.text).not.toMatch(/cabinet|[ა-ჰ]/);
  });
  it('გუნდს: შემოვიდა → გვერდის ბმული, ელოდება → რიგის; ცარიელი ველი არ ჩანს, ტექსტი ესკეიპდება', () => {
    const m = composeLetter(Q[1], { siteUrl: SITE });
    expect(m.text).toContain('https://ggi.ge/publishers/view/?s=real-fox');
    expect(m.text).toContain('https://ggi.ge/admin/#publishers');
    expect(m.text).not.toMatch(/ქვეყანა|საიტი:|#queue/);
    expect(m.html).toContain('Real &lt;b&gt;fox');
    expect(composeLetter({ ...Q[1], status: 'pending' }, { siteUrl: SITE }).text).toContain('https://ggi.ge/admin/#queue/publishers');
  });
  it('„უპასუხე ამ წერილს“ მხოლოდ მაშინ წერია, როცა პასუხის მისამართი არსებობს', () => {
    expect(composeLetter(Q[0], { siteUrl: SITE }).text).not.toContain('Reply to this email');
    expect(composeLetter(Q[0], { siteUrl: SITE, canReply: true }).text).toContain('Reply to this email');
  });
  it('ნიმუშები: სამივე, [test] ნიშნით', () => {
    const list = sampleLetters(SITE);
    expect(list).toHaveLength(3);
    for (const m of list) { expect(m.subject).toMatch(/^\[test\] .*GGI/); expect(m.text + m.html).not.toMatch(/undefined|null/); }
  });
  it('teamList: მძიმით რამდენიმე, უვარგისი იშლება', () => expect(teamList(' a@b.example, x , c@d.example')).toEqual(['a@b.example', 'c@d.example']));
});

describe('გაშვება', () => {
  it('სამივე მიდის თავის მისამართზე და ინიშნება; ლოგში მისამართი და სახელი არ არის', async () => {
    const n = net();
    const { stats, log } = await run(n, { ...ENV, PUBLISHER_REPLY_TO: 'chat@ggi.example' });
    expect(stats).toEqual({ sent: 3, failed: 0, waiting: 0 });
    expect(n.mails.map((m) => m.to)).toEqual([['pitch@realfox.example'], ['a@team.example', 'b@team.example'], ['hi@kari.example']]);
    expect(n.mails.map((m) => m.reply_to)).toEqual(['chat@ggi.example', undefined, 'chat@ggi.example']);
    expect(n.mails[0].key).toBe('publisher-letter-1');
    expect(n.done).toEqual([[1, true], [2, true], [3, true]]);
    expect(log).not.toMatch(/@|realfox|fox|კარი/i);
  });
  it('გუნდის მისამართის გარეშე გუნდის წერილი რიგში რჩება, დანარჩენი მიდის', async () => {
    const n = net();
    const { stats, log } = await run(n, { ...ENV, TEAM_MAIL_TO: '' });
    expect(stats).toEqual({ sent: 2, failed: 0, waiting: 1 });
    expect(n.done.map(([id]) => id)).toEqual([1, 3]);
    expect(log).toContain('TEAM_MAIL_TO');
  });
  it('ერთის შეცდომა სხვას არ აჩერებს', async () => {
    const n = net({ mailStatus: (b) => (b.to[0].startsWith('pitch') ? 422 : 200) });
    expect((await run(n)).stats).toEqual({ sent: 2, failed: 1, waiting: 0 });
    expect(n.done[0]).toEqual([1, false]);
  });
  it('429: გაშვება ჩერდება, ცდად არ ითვლება, დანარჩენი რიგში რჩება', async () => {
    const n = net({ mailStatus: (b) => (b.to.includes('pitch@realfox.example') ? 200 : 429) });
    const { stats } = await run(n);
    expect(stats).toMatchObject({ sent: 1, failed: 0 });
    expect(n.mails).toHaveLength(2);
    expect(n.done).toEqual([[1, true]]);
  });
  it('გასაღების გარეშე, ან სანამ მიგრაცია 029 არ გაშვებულა, არაფერი იგზავნება', async () => {
    const a = net();
    await run(a, { ...ENV, RESEND_API_KEY: '' });
    const b = net({ rpcStatus: 404 });
    await run(b);
    expect([...a.mails, ...b.mails]).toEqual([]);
  });
});
