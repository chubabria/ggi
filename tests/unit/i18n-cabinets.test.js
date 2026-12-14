// ეტაპი 3B: ფორმები და კაბინეტები ინგლისურად. ბიბლიოთეკების ტექსტი ლექსიკონიდანაა (ბოლო არგუმენტი loc); ქართული უცვლელი რჩება,
// ინგლისურში ქართული ასო არ არის. ქართული სიები (STATUS, KIND…) გუნდის გვერდსაც სჭირდება და ლექსიკონს უნდა ემთხვეოდეს.
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import ka from '../../src/i18n/ka.js';
import en from '../../src/i18n/en.js';
import { locale } from '../../src/i18n/index.js';
import { KINDS, LINE_TYPES, LIMITS as EV, eventArgs, lineArgs, docArgs, docCheck, noteText, extrasArgs, explainUpload } from '../../src/lib/events.js';
import { STATUS, PRICE, AI, KIND, PHASE_TEXT, SOON, submitArgs, coverCheck, explain as explainCard, explainCoverUpload, cardDiff, transferLine, statusText } from '../../src/lib/cards.js';
import { CLAIM_STATUS, claimStatus, claimArgs, claimAnswer, explain as explainDev } from '../../src/lib/dev.js';
import { openArgs, minutesText, digest } from '../../src/lib/playtests.js';
import { PITCH_STATUS, REPLY_STATUS, pitchArgs, deckCheck, explain as explainPub } from '../../src/lib/publishers.js';
import { matchRow, matchSummary, replyView, pitchTotals, pitchStatusText, emptyReplies, errorField } from '../../src/lib/dev-pitch.js';
import { t as ct } from '../../src/lib/pub-cabinet.js';

const EN = locale('en');
const KA = locale('ka');
const GEO = /[Ⴀ-ჿᲐ-Ჿⴀ-⴯]/;
const noGeo = (s) => expect(String(s), String(s)).not.toMatch(GEO);
const day = (n) => new Date(Date.UTC(2030, 0, 1) + n * 864e5).toISOString().slice(0, 10);
const TODAY = day(0);

describe('ქართული სიები ლექსიკონს ემთხვევა', () => {
  it('ერთი და იგივე სიტყვა ორ ადგილას', () => {
    for (const [k, v] of Object.entries(KINDS)) expect(ka[`ev.kind.${k}`], k).toBe(v);
    for (const [k, v] of Object.entries(LINE_TYPES)) expect(ka[`evm.lineType.${k}`], k).toBe(v);
    for (const [k, v] of Object.entries(STATUS)) expect(ka[`game.status.${k}`], k).toBe(v);
    for (const [k, v] of Object.entries(PRICE)) expect(ka[`dcard.price.${k}`], k).toBe(v);
    for (const [k, v] of Object.entries(AI)) expect(ka[`dcard.ai.${k || 'undeclared'}`], k).toBe(v);
    for (const [k, v] of Object.entries(KIND)) expect(ka[`dcard.kind.${k}`], k).toBe(v);
    for (const [k, v] of Object.entries(PHASE_TEXT)) expect(KA.t(`dcard.phase.${k}`, { soon: SOON }), k).toBe(v);
    for (const [k, v] of Object.entries(CLAIM_STATUS)) expect(ka[`dash.claimStatus.${k}`], k).toBe(v);
    for (const [k, v] of Object.entries(PITCH_STATUS)) expect(ka[`pitch.status.${k}`], k).toBe(v);
    for (const [k, v] of Object.entries(REPLY_STATUS)) expect(ka[`pitch.reply.${k}`], k).toBe(v);
    expect(ka['dcard.soon']).toBe(SOON);
  });

  it('ეტაპის ბლოკის ყველა გასაღები ორივე ენაზეა და ინგლისური ქართულ ასოს არ შეიცავს', () => {
    const PREFIX = /^(evx|evf|evm|dcard|dash|pitch|reply)\./;
    const keys = Object.keys(ka).filter((k) => PREFIX.test(k));
    expect(keys.length).toBeGreaterThan(400);
    for (const k of keys) {
      expect(en[k], k).toBeTruthy();
      for (const v of typeof en[k] === 'string' ? [en[k]] : Object.values(en[k])) noGeo(v);
    }
    for (const k of Object.keys(en).filter((x) => PREFIX.test(x))) expect(ka[k], k).toBeTruthy();
  });

  it('გვერდებზე გამოყენებული ყველა გასაღები ლექსიკონშია', () => {
    const views = ['EventNew', 'EventManage', 'Dev', 'DevPitch', 'DevReplies'].map((v) => fs.readFileSync(`src/views/${v}.astro`, 'utf8'));
    const used = new Set(views.flatMap((src) => [...src.matchAll(/\bt\(\s*'([a-zA-Z0-9_.-]+)'/g)].map((m) => m[1])));
    expect(used.size).toBeGreaterThan(150);
    for (const k of used) {
      expect(ka[k], k).toBeDefined();
      expect(en[k], k).toBeDefined();
    }
  });
});

describe('ივენთის ფორმები ინგლისურად', () => {
  const f = { kind: 'jam', title: 'Spring jam', organizer: 'GGI', starts: day(10), ends: '', place: 'Tbilisi', about: 'A three-day jam for everyone who makes games.', link: '', openBooks: false };
  it('ფორმის შეცდომები', () => {
    const cases = [{ kind: 'x' }, { title: 'a' }, { title: 'a\nb' }, { organizer: '' }, { place: '' }, { starts: 'x' }, { ends: day(5) }, { ends: day(200) }, { about: 'short' }, { link: 'ftp://x' }];
    for (const over of cases) {
      const en1 = eventArgs({ ...f, ...over }, TODAY, EN).error;
      const ka1 = eventArgs({ ...f, ...over }, TODAY).error;
      expect(en1, JSON.stringify(over)).toBeTruthy();
      noGeo(en1);
      expect(ka1).toMatch(GEO);
    }
    expect(eventArgs({ ...f, ends: day(5) }, TODAY, EN).error).toBe('An event cannot end before it starts.');
    expect(eventArgs(f, TODAY, EN).args).toEqual(eventArgs(f, TODAY).args);
  });
  it('ანგარიშის სტრიქონი, დოკუმენტი, შენიშვნა, ბილეთი, ატვირთვა', () => {
    const id = 'aaaaaaaa-0000-4000-8000-000000000001';
    const line = { type: 'income', amount: '250,50', currency: 'GEL', party: '', purpose: 'Venue', date: TODAY };
    for (const over of [{ type: 'x' }, { amount: 'abc' }, { currency: 'BTC' }, { purpose: '' }, { date: day(30) }]) noGeo(lineArgs(id, { ...line, ...over }, TODAY, EN).error);
    expect(lineArgs(id, { ...line, amount: 'abc' }, TODAY, EN).error).toBe('The amount must be a positive number with at most two decimal places.');
    noGeo(docCheck(null, EN).error);
    noGeo(docCheck({ type: 'text/plain', size: 10, name: 'a.txt' }, EN).error);
    noGeo(docCheck({ type: 'application/pdf', size: EV.fileBytes + 1, name: 'a.pdf' }, EN).error);
    noGeo(docArgs(id, '', 'bad', 'Invoice', EN).error);
    noGeo(noteText('x'.repeat(EV.note + 1), EN).error);
    noGeo(extrasArgs(id, { ticketUrl: 'http://x', ticketPrice: '', links: [] }, EN).error);
    noGeo(extrasArgs(id, { ticketUrl: '', ticketPrice: '', links: [{ label: '', url: 'https://x.example' }] }, EN).error);
    for (const m of ['maximum allowed size', 'mime type', 'row-level security', 'boom']) noGeo(explainUpload({ message: m }, EN));
  });
});

describe('დეველოპერის კაბინეტი ინგლისურად', () => {
  const form = { name: 'Night Shift', genre: 'Puzzle', status: 'released', storeUrl: 'https://store.steampowered.com/app/1/', summary: 'A short puzzle game about a night shift.', summaryEn: '',
    ai: '', aiNote: '', price: 'paid', hideRevenue: false, platforms: ['Windows'] };
  it('ბარათის ფორმა, ყდა და ბაზის შეცდომები', () => {
    expect(submitArgs({ studio: '', game: 'night-shift', isNew: true, form, hasCover: true, loc: EN }).error).toBe('Choose a studio.');
    for (const over of [{ name: '' }, { genre: 'x' }, { status: 'x' }, { storeUrl: 'x' }, { summary: 'x' }, { platforms: [] }, { ai: 'x' }]) {
      noGeo(submitArgs({ studio: 'anti-gaming-studio', game: 'night-shift', isNew: true, form: { ...form, ...over }, hasCover: true, loc: EN }).error);
    }
    noGeo(submitArgs({ studio: 'anti-gaming-studio', game: 'night-shift', isNew: true, form, hasCover: false, loc: EN }).error);
    noGeo(coverCheck({ type: 'image/gif', size: 10 }, 'cover', EN).error);
    noGeo(coverCheck({ type: 'image/png', size: 0 }, 'cover', EN).error);
    for (const m of ['forbidden', 'not signed in', 'bad card', 'bad slug', 'slug taken', 'cover required', 'bad cover', 'too many cards', 'already decided', 'stale card', 'reason required', 'not found', 'boom']) {
      noGeo(explainCard({ message: m }, EN));
    }
    for (const m of ['row-level security', 'maximum allowed size', 'boom']) noGeo(explainCoverUpload({ message: m }, EN));
    expect(statusText('in-development', EN)).toBe('In development');
    const diff = cardDiff({ ...form, status: 'released' }, { ...form, status: 'prototype', price: 'free', free: true }, EN);
    expect(diff.find((d) => d.key === 'status')).toMatchObject({ from: 'Released', to: 'Prototype' });
    for (const d of diff) noGeo(`${d.label}${d.from}${d.to}`);
    for (const st of [null, { enabled: false }, { last: '2030-01-01T10:00:00Z', ok: true }]) noGeo(transferLine(st, '1 Jan', EN));
  });
  it('სტუდიის მოთხოვნა, პასუხი, ბაზის შეცდომები', () => {
    expect(claimArgs({ studio: '', note: '' }, EN).error).toBe('Choose a studio.');
    expect(claimArgs({ studio: 'a', note: 'short' }, EN).error).toContain('at least 20 characters');
    expect(claimArgs({ studio: 'a', note: 'x'.repeat(601) }, EN).error).toContain('600 characters at most');
    expect(claimAnswer('exists', EN).text).toBe('You already have a request for this studio.');
    noGeo(claimAnswer('weird', EN).text);
    for (const m of ['forbidden', 'not signed in', 'bad claim', 'too many claims', 'bad playtest', 'already open', 'already closed', 'already decided', 'reason required', 'not yourself', 'not found', 'boom']) {
      noGeo(explainDev({ message: m }, EN));
    }
    expect(explainDev({ message: 'too many claims' })).toMatch(GEO); // ქართული უცვლელია
    for (const s of Object.keys(CLAIM_STATUS)) noGeo(claimStatus(s, EN));
  });
  it('ტესტის ფორმა, წუთები და ანგარიშების ასლი', () => {
    const now = Date.parse('2030-01-01T10:00:00Z');
    for (const f of [{ game: '' }, { game: 'hellven', url: 'x' }, { game: 'hellven', url: 'https://x.itch.io/game', focus: 'x' }, { game: 'hellven', url: 'https://x.itch.io/game', focus: 'Check the first level.', closes: '2020-01-01' }]) {
      noGeo(openArgs(f, now, EN).error);
    }
    expect(minutesText(90, EN)).toBe('1 h 30 min');
    expect(minutesText(90)).toBe('1 სთ 30 წთ');
    expect(minutesText(45, EN)).toBe('45 min');
    const text = digest({ game_slug: 'hellven', focus: 'Level 1' }, [{ username: 'u', display_name: 'U', device: 'PC', minutes: 60, liked: 'Sound', problems: 'Door', ideas: 'Map', status: 'new' }], 'Hellven', EN);
    noGeo(text);
    expect(text).toContain('Hellven: playtest reports (GGI)');
  });
});

describe('pitch და პასუხები ინგლისურად', () => {
  const base = { game: 'hellven', stage: 'demo', needs: ['funding'], trailer: 'https://www.youtube.com/watch?v=1', build: '', note: '', deck: null };
  it('ფორმის შეცდომები ველით, deck, ბაზის შეცდომები', () => {
    for (const over of [{ game: '' }, { stage: '' }, { needs: [] }, { trailer: '' }, { build: 'ftp://x' }, { deck: 'bad.pdf' }, { note: 'x'.repeat(601) }, {}]) {
      const res = pitchArgs({ ...base, ...over }, 'en');
      noGeo(res.error);
      expect(errorField(res.error), res.error).toBe(res.field); // ინგლისური ტექსტიც სწორ ველს ეკუთვნის
      expect(errorField(pitchArgs({ ...base, ...over }).error)).toBe(res.field);
    }
    expect(pitchArgs({ ...base, stage: '' }, 'en').error).toBe('Choose a stage.');
    for (const file of [null, { type: 'image/png', name: 'a.png', size: 1 }, { type: 'application/pdf', name: 'a.pdf', size: 0 }, { type: 'application/pdf', name: 'a.pdf', size: 11e6 }]) noGeo(deckCheck(file, 'en'));
    for (const m of ['forbidden', 'bad pitch', 'bad deck', 'deck or build required', 'game meta unknown', 'pitch exists', 'too many pitches', 'already decided', 'reason required', 'not yourself', 'email in use', 'not found', 'boom']) {
      const s = explainPub({ message: m }, 'en');
      expect(s, m).toBeTruthy();
      noGeo(s);
    }
  });
  it('„ვის მიუვა“, პასუხები, ჯამები, სტატუსები', () => {
    const m = { publisher_id: 'p1', name: 'Quietfox', is_demo: false, genre_hits: ['Puzzle'], platform_hits: ['pc'], offer_hits: ['marketing'], already_sent: false, will_receive: true };
    noGeo(JSON.stringify(matchRow(m, 'demo', EN)));
    expect(matchRow(m, 'demo', EN).offers).toBe('Offers: Marketing');
    expect(matchSummary([m], 'Hellven', EN).text).toBe('“Hellven” currently matches 1 publisher:');
    expect(matchSummary([m, { ...m, will_receive: false }], 'Hellven', EN).text).toContain('matches 2 publishers: 1 will receive it');
    noGeo(matchSummary([], 'Hellven', EN).text);
    const r = { delivery_id: 'd', publisher_name: 'Quietfox', status: 'declined', reason: 'genre', note: '', created_at: '2030-01-01T10:00:00Z', answered_at: '2030-01-02T10:00:00Z' };
    expect(replyView({ status: 'live' }, r, (d) => d.slice(0, 10), EN)).toMatchObject({ label: 'Not a fit', note: 'Reason: Genre not a fit.', when: 'Replied 2030-01-02' });
    expect(replyView({ status: 'live' }, { ...r, status: 'more_info', reason: '' }, undefined, EN).note).toBe('They want more information: write to them and clarify.');
    expect(pitchTotals({ sent: 4, seen: 3, interested: 1 }, EN)).toBe('sent to 4 · seen by 3 · interested 1');
    for (const s of Object.keys(PITCH_STATUS)) {
      noGeo(pitchStatusText(s, EN));
      const e = emptyReplies({ status: s }, 'Hellven', EN);
      noGeo(e.title + e.text);
    }
  });
  it('გამომცემლის კაბინეტი: ტერმინები (dashboard, catalogue)', () => {
    expect(ct('title', 'en')).toBe('Publisher dashboard');
    expect(ct('title', 'ka')).toBe('გამომცემლის კაბინეტი');
    for (const k of ['loadFail', 'offline', 'guest', 'pauseNote']) expect(ct(k, 'en'), k).not.toMatch(/cabinet|catalog\b/i);
    noGeo(ct('pageDesc', 'en'));
  });
});
