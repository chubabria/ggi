// GGI-ის სიახლეების წერილი, გაუქმება ერთი დაჭერით და გუნდის გვერდის სიები (მიგრაცია 030).
import { describe, it, expect } from 'vitest';
import { newsMail } from '../../scripts/lib/news-mail.mjs';
import { handle } from '../../supabase/functions/unsubscribe/index.ts';
import { parseEmails, newsLink, readToken, linkRows, linkSummary, linksCsv, linksText, consentsCsv, consentRow, activeEmails, toCsv } from '../../src/lib/news-list.js';
import { logSubject, ACTION_NAMES } from '../../src/lib/roles.js';

const T = 'aaaaaaaa-0000-4000-8000-000000000001';
const SIGNED = `ZW58MTc5OTk5OTk5OXxhQGIuY28.${'0a'.repeat(16)}`;
const CFG = { from: 'GGI <news@ggi.ge>', siteUrl: 'https://ggi.ge/', supabaseUrl: 'https://db.example/' };
const LETTER = { ka: { subject: 'სათაური', text: 'პირველი\n\nმეორე <b>' }, en: { subject: 'Subject', text: 'First\n\nSecond' } };

describe('წერილი', () => {
  it('ერთი დაჭერით გაუქმება თავში და ბმული ტექსტში, გამომწერის ენაზე', () => {
    const m = newsMail({ email: 'a@b.co', lang: 'en', token: T }, LETTER, CFG);
    expect(m).toMatchObject({ from: CFG.from, to: ['a@b.co'], subject: 'Subject' });
    expect(m.headers).toEqual({ 'List-Unsubscribe': `<https://db.example/functions/v1/unsubscribe?t=${T}&l=en>`, 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' });
    for (const body of [m.text, m.html]) expect(body).toContain(`https://ggi.ge/en/unsubscribe/?t=${T}`);
    const ka = newsMail({ email: 'a@b.co', lang: 'ka', token: T }, LETTER, CFG);
    expect(ka.text).toContain(`გამოწერის გაუქმება: https://ggi.ge/unsubscribe/?t=${T}`);
    expect(ka.html).toContain('მეორე &lt;b&gt;');
  });
  it('გასაღების, ენის ვერსიის ან პარამეტრის გარეშე წერილი არ აიწყობა', () => {
    expect(() => newsMail({ email: 'a@b.co', lang: 'en' }, LETTER, CFG)).toThrow('no unsubscribe token');
    expect(() => newsMail({ email: 'a@b.co', lang: 'ka', token: T }, { en: LETTER.en }, CFG)).toThrow('no ka text');
    expect(() => newsMail({ email: 'a@b.co', lang: 'en', token: T }, LETTER, { ...CFG, supabaseUrl: '' })).toThrow('not configured');
  });
});

describe('ფუნქცია unsubscribe', () => {
  const ENV = { SUPABASE_URL: 'https://db.example/', SUPABASE_ANON_KEY: 'anon' };
  const run = async (method, qs, { status = 200, env = ENV, broken = false } = {}) => {
    const calls = [];
    const r = await handle(new Request(`https://db.example/functions/v1/unsubscribe${qs}`, { method, ...(method === 'POST' ? { body: 'List-Unsubscribe=One-Click' } : {}) }), env,
      async (url, init) => { calls.push({ url, body: JSON.parse(init.body) }); if (broken) throw new Error('net'); return new Response('true', { status }); });
    return { r, calls };
  };
  it('POST მაშინვე აუქმებს, ცარიელი პასუხით', async () => {
    const { r, calls } = await run('POST', `?t=${T}&l=en`);
    expect([r.status, await r.text()]).toEqual([200, '']);
    expect(calls).toEqual([{ url: 'https://db.example/rest/v1/rpc/unsubscribe', body: { t: T } }]);
  });
  it('GET არაფერს აუქმებს და გვერდზე გადაჰყავს', async () => {
    const { r, calls } = await run('GET', `?t=${T}&l=en`);
    expect([r.status, r.headers.get('location'), calls]).toEqual([302, `https://ggi.ge/en/unsubscribe/?t=${T}`, []]);
    expect((await run('GET', `?t=${T}&l=ka`)).r.headers.get('location')).toBe(`https://ggi.ge/unsubscribe/?t=${T}`);
    expect((await run('GET', '?t=https://evil.example&l=en')).r.headers.get('location')).toBe('https://ggi.ge/en/unsubscribe/');
  });
  it('არასწორი გასაღები, მეთოდი და შეცდომა', async () => {
    expect((await run('POST', '?t=x')).r.status).toBe(400);
    expect((await run('DELETE', `?t=${T}`)).r.status).toBe(405);
    expect((await run('POST', `?t=${T}`, { env: {} })).r.status).toBe(503);
    expect((await run('POST', `?t=${T}`, { status: 500 })).r.status).toBe(502);
    expect((await run('POST', `?t=${T}`, { broken: true })).r.status).toBe(502);
  });
});

describe('გუნდის გვერდის სიები', () => {
  it('მისამართები ჩასმული ტექსტიდან', () => {
    expect(parseEmails('A@b.co\nAcme <info@acme.example>, x@y.example; \t"z@y.example"\nmailto:m@y.example\nსიტყვა')).toEqual(['a@b.co', 'info@acme.example', 'x@y.example', 'z@y.example', 'm@y.example']);
    expect(parseEmails('')).toEqual([]);
  });
  it('ბმული: გასაღები #-ის მერეა და უკან იკითხება', () => {
    expect(newsLink('https://ggi.ge/', SIGNED, 'en')).toBe(`https://ggi.ge/en/subscribe/#t=${SIGNED}`);
    expect(newsLink('https://ggi.ge', SIGNED, 'ka')).toBe(`https://ggi.ge/subscribe/#t=${SIGNED}`);
    expect(readToken(`#t=${SIGNED}`)).toBe(SIGNED);
    for (const bad of ['', '#t=', `#t=${SIGNED}x`, `#x=${SIGNED}`, null]) expect(readToken(bad)).toBe('');
  });
  it('ბმულების ცხრილი, ფაილი და ასლი', () => {
    const rows = linkRows([{ email: 'a@b.co', state: 'new', token: SIGNED }, { email: 'l@b.co', state: 'left' }], 'https://ggi.ge', 'en');
    expect(rows[1]).toEqual({ email: 'l@b.co', state: 'left', stateText: 'გააუქმა, აღარ მისწერო', link: '' });
    expect(linkSummary(rows)).toBe('ბმული: 1 · გააუქმა, აღარ მისწერო: 1');
    expect(linksText(rows)).toBe(`a@b.co\thttps://ggi.ge/en/subscribe/#t=${SIGNED}`);
    expect(linksCsv(rows).split('\r\n')[2]).toBe('"l@b.co","left",""');
  });
  it('თანხმობების სია: მოქმედი, გაუქმებული, ფაილი; ფორმულა არ ეშვება', () => {
    const list = [{ email: '=a@b.co', topic: 'news', title: 'GGI', lang: 'en', sentence: 'We "send"', consented_at: 'X' }, { email: 'o@b.co', topic: 'news', title: 'GGI', lang: 'ka', sentence: 'ს', consented_at: 'X', withdrawn_at: 'Y' }];
    expect(activeEmails(list)).toEqual(['=a@b.co']);
    expect(consentRow(list[1], (d) => `<${d}>`)).toMatchObject({ active: false, stateText: 'გააუქმა', meta: 'GGI · ქართული · გამოიწერა <X> · გააუქმა <Y>' });
    expect(consentsCsv(list)).toBe('\ufeff"email","topic","language","subscribed_at","unsubscribed_at","sentence"\r\n"\'=a@b.co","news","en","X","","We ""send"""\r\n"o@b.co","news","ka","X","Y","ს"\r\n');
    expect(toCsv(['a'], [[null]])).toBe('\ufeff"a"\r\n""\r\n');
  });
  it('ჟურნალი: მხოლოდ რაოდენობა', () => {
    expect(ACTION_NAMES.news_links).toBeTruthy();
    expect(logSubject({ action: 'news_links', target_user: null, detail: { n: 12 } })).toBe('12 ბმული');
  });
});
