// თამაშის ბარათი დეველოპერისგან: ველების შემოწმება (იგივე წესებით, რაც ბაზაში), ყდა, შედარება, კაბინეტისა და
// ადმინის სიები, და რეპოში გადამტანი სკრიპტის ლოგიკა (scripts/lib/cards.mjs).
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import YAML from 'yaml';
import {
  GENRES, PLATFORMS, STATUS, AI, PRICE, CARD_STATUS, KIND, LIMITS, FIELDS, COVER_BUCKET, COVER_TYPES, COVER_LIMITS, FAIL, PHASE_TEXT,
  isSlug, slugify, storeName, cleanCard, cardFromForm, priceOf, cardOf, show, fieldLabel, cardDiff, reviewRows, cardGroups, isCardUrl,
  isCoverPath, coverPath, coverUrl, coverCheck, coverSize, sniffImage, submitArgs, explain, explainCoverUpload, cardPhase, gameCards, transferLine,
} from '../../src/lib/cards.js';
import { feedRequest, coverRequest, readState, pendingOf, gameFile, applyCard, checkCover, coverFile } from '../../scripts/lib/cards.mjs';
import { ACTION_NAMES, describeLog } from '../../src/lib/roles.js';
import { EVENTS } from '../../src/lib/insights.js';

const read = (rel) => fs.readFileSync(new URL(`../../${rel}`, import.meta.url), 'utf8');
const SQL = read('supabase/migrations/015_game_cards.sql');
const U1 = '11111111-1111-4111-8111-111111111111';
const F1 = 'aaaaaaaa-0000-4000-8000-00000000000a';
const S1 = 'bbbbbbbb-0000-4000-8000-00000000000b';
const S2 = 'cccccccc-0000-4000-8000-00000000000c';
const COVER = `${U1}/${F1}.webp`;
const card = (over = {}) => ({
  name: 'Night Shift', genre: 'Puzzle', platforms: ['Windows', 'Linux'], status: 'in-development', storeUrl: 'https://store.steampowered.com/app/123456/Night_Shift/',
  summary: 'ღამის ცვლაში მარტო რჩები საწყობში და უნდა გაარკვიო, რა ხდება.', summaryEn: 'Alone on a night shift in a warehouse.',
  free: false, priceUnknown: true, ai: 'none', aiNote: '', hideRevenue: false, ...over,
});
const form = (over = {}) => ({ name: 'Night Shift', genre: 'Puzzle', status: 'in-development', storeUrl: 'https://store.steampowered.com/app/123456/Night_Shift/',
  summary: 'ღამის ცვლაში მარტო რჩები საწყობში და უნდა გაარკვიო, რა ხდება.', summaryEn: 'Alone on a night shift in a warehouse.',
  ai: 'none', aiNote: '', price: 'unknown', hideRevenue: false, platforms: ['Windows', 'Linux'], ...over });
const games = () => fs.readdirSync(new URL('../../src/content/games/', import.meta.url)).filter((f) => f.endsWith('.md')).map((f) => {
  const m = read(`src/content/games/${f}`).replace(/\r\n/g, '\n').match(/^---\n([\s\S]*?)\n---\n?([\s\S]*)$/);
  return { slug: f.replace(/\.md$/, ''), data: YAML.parse(m[1]), body: m[2] };
});

describe('წესები ბაზასთან ერთია', () => {
  const list = (fn) => SQL.match(new RegExp(`create function public\\.${fn}\\(\\)[\\s\\S]*?select array\\[([\\s\\S]*?)\\]`))[1].match(/'[^']+'/g).map((s) => s.slice(1, -1));

  it('ჟანრებისა და პლატფორმების სია ემთხვევა მიგრაციას', () => {
    expect(list('card_genres')).toEqual(GENRES);
    expect(list('card_platforms')).toEqual(PLATFORMS);
    expect(new Set(GENRES).size).toBe(GENRES.length);
  });

  it('ზღვრები ემთხვევა მიგრაციას', () => {
    expect(SQL).toContain(`char_length(s ->> 'name') not between ${LIMITS.name[0]} and ${LIMITS.name[1]}`);
    expect(SQL).toContain(`char_length(s ->> 'storeUrl') not between ${LIMITS.url[0]} and ${LIMITS.url[1]}`);
    expect(SQL).toContain(`char_length(s ->> 'summary') not between ${LIMITS.summary[0]} and ${LIMITS.summary[1]}`);
    expect(SQL).toContain(`char_length(s ->> 'summaryEn') not between ${LIMITS.summaryEn[0]} and ${LIMITS.summaryEn[1]}`);
    expect(SQL).toContain(`char_length(s ->> 'aiNote') > ${LIMITS.aiNote}`);
    expect(SQL).toContain(`char_length(p_game) not between ${LIMITS.slug[0]} and ${LIMITS.slug[1]}`);
    expect(SQL).toContain(`char_length(why) < ${LIMITS.reason[0]}`);
    expect(SQL).toContain(`char_length(why) > ${LIMITS.reason[1]}`);
    expect(SQL).toContain(`values ('${COVER_BUCKET}', '${COVER_BUCKET}', true, ${COVER_LIMITS.bytes}, array[${Object.keys(COVER_TYPES).map((t) => `'${t}'`).join(', ')}])`);
    expect(SQL).toContain(`interval '24 hours') < ${COVER_LIMITS.perDay}`);
    for (const s of Object.keys(STATUS)) expect(SQL).toContain(`'${s}'`);
    expect(Object.keys(CARD_STATUS)).toEqual(['pending', 'approved', 'rejected']);
    expect(Object.keys(KIND)).toEqual(['new', 'edit']);
  });

  it('კატალოგის ყველა თამაში ჯდება სიებში, მაღაზიის სახელი ბმულიდან იგივე გამოდის', () => {
    const all = games();
    expect(all.length).toBeGreaterThan(50);
    for (const g of all) {
      expect(GENRES, `${g.slug}: ჟანრი`).toContain(g.data.genre);
      for (const p of g.data.platforms) expect(PLATFORMS, `${g.slug}: პლატფორმა`).toContain(p);
      expect(storeName(g.data.storeUrl), `${g.slug}: მაღაზია`).toBe(g.data.storeName);
      // პლატფორმის გარდა, არსებული ბარათი წესებს უნდა აკმაყოფილებდეს: დეველოპერი მას ისე უნდა აგზავნიდეს, როგორც არის.
      const res = cleanCard({ ...cardOf(g.data), platforms: g.data.platforms.length ? g.data.platforms : ['Windows'] });
      expect(res.error, g.slug).toBeUndefined();
    }
  });
});

describe('ბარათის შემოწმება (cleanCard)', () => {
  it('სწორი ბარათი: მოჭრილი ჰარები, პლატფორმები სიის რიგით, ზედმეტი ველების გარეშე', () => {
    const res = cleanCard({ ...card({ name: '  Night Shift ', platforms: ['Linux', 'Windows'], aiNote: 'არ უნდა დარჩეს' }), image: 'https://evil.example/x.png', studio: 'abelix', developer: 'სხვა', added: '2020-01-01', source: 'x' });
    expect(res).toEqual({ card: card() });
  });

  it('არასავალდებულო ველები ცარიელია; AI-ის ახსნა მხოლოდ „გამოვიყენეთ“-ზე რჩება', () => {
    const min = { name: 'Night Shift', genre: 'Puzzle', platforms: ['Web'], status: 'released', storeUrl: 'https://studio.itch.io/night', summary: 'ა'.repeat(20) };
    expect(cleanCard(min).card).toEqual({ ...min, summaryEn: '', free: false, priceUnknown: false, ai: '', aiNote: '', hideRevenue: false });
    expect(cleanCard(card({ ai: 'used', aiNote: ' კონცეპტ არტი ' })).card).toMatchObject({ ai: 'used', aiNote: 'კონცეპტ არტი' });
    expect(cleanCard(card({ ai: '', aiNote: 'x' })).card.aiNote).toBe('');
  });

  // იგივე შემთხვევები, რაც tests/db/game-cards.test.js-ში: საიტი და ბაზა ერთნაირად უარყოფს.
  it.each([
    ['სახელი მოკლეა', { name: 'ა' }], ['სახელი გრძელია', { name: 'ა'.repeat(81) }], ['სახელი ტექსტი არ არის', { name: 5 }], ['სახელი ცარიელია', { name: '   ' }],
    ['სახელში ახალი ხაზია', { name: 'Night\nShift' }], ['უცნობი ჟანრი', { genre: 'MMO' }], ['ჟანრი არ არის', { genre: undefined }], ['ჟანრი „constructor“', { genre: 'constructor' }],
    ['უცნობი მდგომარეობა', { status: 'cancelled' }], ['მდგომარეობა „toString“', { status: 'toString' }], ['ბმული http-ია', { storeUrl: 'http://store.steampowered.com/app/1' }], ['ბმულში ჰარია', { storeUrl: 'https://x.example/a b' }],
    ['ბმულში ბრჭყალია', { storeUrl: 'https://x.example/"onload' }], ['ბმული javascript-ია', { storeUrl: 'javascript:alert(1)' }], ['ბმული გრძელია', { storeUrl: `https://x.example/${'a'.repeat(300)}` }],
    ['აღწერა მოკლეა', { summary: 'მოკლე' }], ['აღწერა გრძელია', { summary: 'ა'.repeat(301) }], ['აღწერაში ახალი ხაზია', { summary: `${'ა'.repeat(30)}\n---\nstatus: x` }],
    ['ინგლისური აღწერა მოკლეა', { summaryEn: 'short' }], ['ინგლისური აღწერა გრძელია', { summaryEn: 'a'.repeat(301) }],
    ['უფასოც და ფასი უცნობიც', { free: true, priceUnknown: true }], ['free ტექსტია', { free: 'true' }], ['hideRevenue რიცხვია', { hideRevenue: 1 }],
    ['უცნობი AI ნიშანი', { ai: 'maybe' }], ['AI ნიშანი „__proto__“', { ai: '__proto__' }], ['AI-ის ახსნა გრძელია', { ai: 'used', aiNote: 'ა'.repeat(201) }],
    ['პლატფორმა არ არის', { platforms: [] }], ['პლატფორმები სია არ არის', { platforms: 'Windows' }], ['უცნობი პლატფორმა', { platforms: ['Windows', 'Amiga'] }],
    ['პლატფორმა მეორდება', { platforms: ['Windows', 'Windows'] }], ['პლატფორმა ტექსტი არ არის', { platforms: [1] }], ['პლატფორმები აკლია', { platforms: undefined }],
  ])('არ გადის: %s', (_name, over) => {
    const res = cleanCard(card(over));
    expect(res.card).toBeUndefined();
    expect(res.error).toMatch(/\S/);
  });

  it('ბარათი ობიექტი უნდა იყოს; სიგრძე სიმბოლოებით ითვლება', () => {
    for (const bad of [null, undefined, [], 'x', 5]) expect(cleanCard(bad).error).toBeTruthy();
    expect(cleanCard(card({ name: '🎮'.repeat(80) })).card).toBeTruthy();
    expect(cleanCard(card({ name: '🎮'.repeat(81) })).error).toBeTruthy();
  });
});

describe('მისამართი და მაღაზია', () => {
  it('სახელიდან მისამართი: ქართული ლათინურად, სიმბოლოები ტირედ', () => {
    expect(slugify('Night Shift')).toBe('night-shift');
    expect(slugify('  ღამის ცვლა! ')).toBe('ghamis-tsvla');
    expect(slugify("Cubert's Clean Sweep: Part 2")).toBe('cuberts-clean-sweep-part-2');
    expect(slugify('Café Über')).toBe('cafe-uber');
    expect(slugify('---')).toBe('');
    expect(slugify(null)).toBe('');
    expect(slugify('a'.repeat(100))).toHaveLength(LIMITS.slug[1]);
    expect(slugify(`${'a'.repeat(59)} b`)).toBe('a'.repeat(59)); // ბოლოში ტირე არ რჩება
    expect(isSlug(slugify('ჯადოსნური ტყე 3'))).toBe(true);
  });

  it('isSlug: მხოლოდ პატარა ლათინური, ციფრი და ერთმაგი ტირე', () => {
    for (const ok of ['ab', 'night-shift', 'game-2', 'a'.repeat(60)]) expect(isSlug(ok), ok).toBe(true);
    for (const bad of ['a', 'Night', 'night shift', '-night', 'night-', 'night--shift', 'a'.repeat(61), 'ღამე', '../x', '', null, 5]) expect(isSlug(bad), String(bad)).toBe(false);
  });

  it('მაღაზიის სახელი ბმულიდან; უცნობ საიტზე მისი მისამართი', () => {
    expect(storeName('https://store.steampowered.com/app/1/')).toBe('Steam');
    expect(storeName('https://studio.itch.io/game')).toBe('itch.io');
    expect(storeName('https://play.google.com/store/apps/details?id=x')).toBe('Google Play');
    expect(storeName('https://apps.apple.com/app/id1')).toBe('App Store');
    expect(storeName('https://store.epicgames.com/p/x')).toBe('Epic Games');
    expect(storeName('https://www.gog.com/game/x')).toBe('GOG');
    expect(storeName('https://www.mygame.ge/play')).toBe('mygame.ge');
    expect(storeName('https://evil-steampowered.com/x')).toBe('evil-steampowered.com');
    expect(storeName('https://itch.io.evil.example/x')).toBe('itch.io.evil.example');
    expect(storeName('not a url')).toBe('ვებსაიტი');
  });

  it('isCardUrl: მხოლოდ https', () => {
    expect(isCardUrl('https://x.example/a')).toBe(true);
    for (const bad of ['http://x.example', 'javascript:alert(1)', 'https://x.example/a b', 'https://x.example/"', '', null]) expect(isCardUrl(bad)).toBe(false);
  });
});

describe('ფორმა, კატალოგის ბარათი და შედარება', () => {
  it('ფორმა ბარათად იქცევა; ფასი ერთ ველშია', () => {
    expect(cardFromForm(form())).toEqual({ card: card() });
    expect(cardFromForm(form({ price: 'free' })).card).toMatchObject({ free: true, priceUnknown: false });
    expect(cardFromForm(form({ price: 'paid' })).card).toMatchObject({ free: false, priceUnknown: false });
    expect(cardFromForm(form({ price: 'toString' })).card).toMatchObject({ free: false, priceUnknown: false });
    expect(cardFromForm(form({ hideRevenue: true })).card.hideRevenue).toBe(true);
    expect(cardFromForm(form({ platforms: 'Windows' })).error).toContain('პლატფორმა');
    expect(cardFromForm(null).error).toBeTruthy();
    for (const p of Object.keys(PRICE)) expect(priceOf(cardFromForm(form({ price: p })).card)).toBe(p);
  });

  it('კატალოგის თამაშიდან ბარათი: მხოლოდ ბარათის ველები', () => {
    const g = { name: 'Hellven', developer: 'Anti', genre: 'Action', platforms: ['Windows'], status: 'released', storeName: 'Steam', storeUrl: 'https://store.steampowered.com/app/1/',
      image: '/img/x.png', summary: 'აღწერა', free: false, studio: 'anti', added: '2026-01-01', ai: 'used', aiNote: 'ხმა' };
    expect(cardOf(g)).toEqual({ name: 'Hellven', genre: 'Action', status: 'released', storeUrl: 'https://store.steampowered.com/app/1/', summary: 'აღწერა', summaryEn: '',
      free: false, priceUnknown: false, ai: 'used', aiNote: 'ხმა', hideRevenue: false, platforms: ['Windows'] });
    expect(cardOf({ ...g, ai: 'none', aiNote: 'x' }).aiNote).toBe('');
    expect(cardOf(null)).toMatchObject({ name: '', platforms: [], ai: '' });
  });

  it('შედარება აჩვენებს მხოლოდ იმას, რაც იცვლება, წარწერებით', () => {
    const before = card();
    expect(cardDiff(before, card())).toEqual([]);
    expect(cardDiff(before, card({ platforms: ['Linux', 'Windows'] }))).toEqual([]); // რიგი ცვლილება არ არის
    const diff = cardDiff(before, card({ name: 'Night Shift 2', status: 'released', priceUnknown: false, free: true, platforms: ['Windows'], hideRevenue: true, ai: 'used', aiNote: 'ხმა' }));
    expect(diff.map((d) => d.key)).toEqual(['name', 'platforms', 'status', 'price', 'ai', 'aiNote', 'hideRevenue']);
    expect(diff.find((d) => d.key === 'status')).toEqual({ key: 'status', label: 'ეტაპი', from: STATUS['in-development'], to: STATUS.released });
    expect(diff.find((d) => d.key === 'price')).toMatchObject({ from: PRICE.unknown, to: PRICE.free });
    expect(diff.find((d) => d.key === 'platforms')).toMatchObject({ from: 'Windows, Linux', to: 'Windows' });
    expect(diff.find((d) => d.key === 'ai')).toMatchObject({ from: AI.none, to: AI.used });
    for (const k of FIELDS) expect(fieldLabel(k)).toMatch(/\S/);
    expect(show(null, 'name')).toBe('');
    expect(show({ platforms: ['Amiga', 'Windows'] }, 'platforms')).toBe('Windows, Amiga');
  });

  it('ადმინის რიგი: შესწორებაზე განსხვავება, ახალზე ყველა შევსებული ველი; ორი ჯგუფი', () => {
    const live = card();
    expect(reviewRows({ kind: 'edit', card: card({ name: 'X2' }) }, live)).toEqual([{ key: 'name', label: 'სახელი', from: 'Night Shift', to: 'X2' }]);
    const rows = reviewRows({ kind: 'new', card: card() }, null);
    expect(rows.map((r) => r.key)).toEqual(['name', 'genre', 'platforms', 'status', 'storeUrl', 'summary', 'summaryEn', 'price', 'ai', 'hideRevenue']);
    expect(reviewRows({ kind: 'edit', card: card() }, null).length).toBe(rows.length); // კატალოგი ვერ ჩაიტვირთა: ყველა ველი
    const list = [{ id: 1, status: 'approved' }, { id: 2, status: 'pending' }, { id: 3, status: 'rejected' }, { id: 4, status: 'odd' }, null];
    expect(cardGroups(list)).toEqual({ pending: [list[1]], decided: [list[0], list[2]] });
    expect(cardGroups(null)).toEqual({ pending: [], decided: [] });
  });
});

describe('ყდის სურათი', () => {
  it('ბილიკი: <წევრი>/<ფაილი>.<გაფართოება>, მხოლოდ ამ ფორმით', () => {
    expect(coverPath(U1, F1, 'webp')).toBe(COVER);
    expect(isCoverPath(COVER)).toBe(true);
    for (const bad of [`${U1}/x.webp`, `${F1}.webp`, `${U1}/${F1}.gif`, `${U1}/${F1}.svg`, `../${COVER}`, `${COVER}?x=1`, `${U1}/../${U1}/${F1}.webp`, '', null, 5]) expect(isCoverPath(bad), String(bad)).toBe(false);
    expect(coverUrl('https://x.supabase.co/', COVER)).toBe(`https://x.supabase.co/storage/v1/object/public/game-covers/${COVER}`);
    expect(coverUrl('https://x.supabase.co', 'https://evil.example/x.png')).toBeNull();
    expect(coverUrl('https://x.supabase.co', null)).toBeNull();
  });

  it('ფაილის შემოწმება არჩევისას', () => {
    expect(coverCheck({ type: 'image/png', size: 1000 })).toEqual({ type: 'image/png' });
    expect(coverCheck({ type: 'image/gif', size: 1000 }).error).toContain('JPG, PNG ან WebP');
    expect(coverCheck({ type: 'image/svg+xml', size: 1000 }).error).toBeTruthy();
    expect(coverCheck({ type: 'toString', size: 1000 }).error).toBeTruthy();
    expect(coverCheck({ type: 'image/png', size: 0 }).error).toBe('ფაილი ცარიელია.');
    expect(coverCheck({ type: 'image/png', size: COVER_LIMITS.sourceBytes + 1 }).error).toContain('ძალიან დიდია');
    expect(coverCheck(null).error).toBeTruthy();
  });

  it('შემცირება პროპორციით; პატარა სურათი არ იზრდება', () => {
    expect(coverSize(3840, 2160)).toEqual({ width: 1280, height: 720 });
    expect(coverSize(720, 2560)).toEqual({ width: 360, height: 1280 });
    expect(coverSize(640, 360)).toEqual({ width: 640, height: 360 });
    expect(coverSize(0, 10)).toBeNull();
  });

  it('ტიპი შიგთავსით დგინდება', () => {
    expect(sniffImage(Uint8Array.from([0xff, 0xd8, 0xff, 0xe0, 0, 0]))).toBe('jpg');
    expect(sniffImage(Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0]))).toBe('png');
    expect(sniffImage(new TextEncoder().encode('RIFF1234WEBPVP8 '))).toBe('webp');
    expect(sniffImage(new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>'))).toBeNull();
    expect(sniffImage(new TextEncoder().encode('GIF89a......'))).toBeNull();
    expect(sniffImage(new TextEncoder().encode('RIFF1234WAVEfmt '))).toBeNull();
    expect(sniffImage(new Uint8Array(0))).toBeNull();
    expect(sniffImage(null)).toBeNull();
  });
});

describe('გაგზავნა', () => {
  it('ახალი თამაში: სტუდია, მისამართი, ბარათი და ყდა', () => {
    expect(submitArgs({ studio: 'anti-gaming', game: ' night-shift ', isNew: true, form: form(), cover: COVER })).toEqual({
      args: { p_studio: 'anti-gaming', p_game: 'night-shift', p_new: true, p_card: card(), p_cover: COVER } });
    expect(submitArgs({ studio: '', game: 'night-shift', isNew: true, form: form(), cover: COVER }).error).toBe('აირჩიე სტუდია.');
    expect(submitArgs({ studio: 'anti-gaming', game: 'Night Shift', isNew: true, form: form(), cover: COVER }).error).toContain('მისამართი');
    expect(submitArgs({ studio: 'anti-gaming', game: 'night-shift', isNew: true, form: form({ name: '' }), cover: COVER }).error).toContain('სახელი');
    expect(submitArgs({ studio: 'anti-gaming', game: 'night-shift', isNew: true, form: form() }).error).toBe('ატვირთე თამაშის ყდა.');
    expect(submitArgs({ studio: 'anti-gaming', game: 'night-shift', isNew: true, form: form(), cover: 'https://evil.example/x.png' }).error).toContain('ყდის სურათი');
    // განსახილველ განაცხადს ყდა უკვე აქვს: ახალი ფაილი არ არის საჭირო.
    expect(submitArgs({ studio: 'anti-gaming', game: 'night-shift', isNew: true, form: form(), hasCover: true }).args.p_cover).toBeNull();
  });

  it('შესწორება: ყდა არასავალდებულოა; ძველი თამაშის მისამართი ისე მიდის, როგორც არის', () => {
    expect(submitArgs({ studio: 'anti-gaming', game: 'slapper-battle-cheek-slap', isNew: false, form: form() }).args).toMatchObject({ p_game: 'slapper-battle-cheek-slap', p_new: false, p_cover: null });
    expect(submitArgs({ studio: 'anti-gaming', game: 'a--b', isNew: false, form: form() }).args).toBeTruthy();
    expect(submitArgs({ studio: 'anti-gaming', game: '../x', isNew: false, form: form() }).error).toBeTruthy();
  });

  it('ბაზისა და Storage-ის უარი გასაგებ ენაზე', () => {
    for (const code of ['forbidden', 'not signed in', 'bad card', 'bad slug', 'slug taken', 'cover required', 'bad cover', 'too many cards', 'already decided', 'stale card', 'reason required', 'bad decision', 'not yourself', 'not found']) {
      expect(SQL, code).toContain(`'${code}'`);
      expect(explain({ message: code }), code).not.toBe(FAIL);
    }
    expect(explain({ message: 'boom' })).toBe(FAIL);
    expect(explain(null)).toBe(FAIL);
    expect(explainCoverUpload({ message: 'new row violates row-level security policy' })).toContain(`${COVER_LIMITS.perDay}`);
    expect(explainCoverUpload({ statusCode: '413', message: 'x' })).toBe('სურათი ძალიან დიდია.');
    expect(explainCoverUpload({ message: 'mime type image/gif is not supported' })).toContain('JPG, PNG ან WebP');
    expect(explainCoverUpload({ message: 'boom' })).toBe('ყდა ვერ აიტვირთა. სცადე თავიდან.');
  });
});

describe('კაბინეტის სიები', () => {
  const sub = (over = {}) => ({ id: S1, studio_slug: 'anti-gaming', kind: 'edit', game_slug: 'hellven', card: card({ name: 'Hellven 2' }), cover: null, status: 'pending', reason: '', decided_at: null, ...over });

  it('განაცხადის ეტაპი: განიხილება → დამტკიცებულია (ჯერ არ ჩანს) → საიტზეა', () => {
    const live = card();
    expect(cardPhase(sub(), live)).toBe('pending');
    expect(cardPhase(sub({ status: 'rejected' }), live)).toBe('rejected');
    expect(cardPhase(sub({ status: 'approved' }), live)).toBe('queued');
    expect(cardPhase(sub({ status: 'approved' }), card({ name: 'Hellven 2' }))).toBe('live');
    expect(cardPhase(sub({ status: 'approved', kind: 'new' }), null)).toBe('queued');
    expect(cardPhase(null, null)).toBe('pending');
    for (const p of ['pending', 'rejected', 'queued', 'live']) expect(PHASE_TEXT[p]).toMatch(/\S/);
  });

  it('ერთი თამაშის მდგომარეობა და რით ივსება ფორმა', () => {
    const live = card();
    expect(gameCards([], 'hellven', live)).toEqual({ pending: null, queued: null, failed: null, base: live });
    const p = sub();
    const old = sub({ id: S2, status: 'approved', decided_at: '2026-12-01T10:00:00Z', card: card({ name: 'შუალედური' }) });
    expect(gameCards([p, old, sub({ game_slug: 'other' })], 'hellven', live)).toMatchObject({ pending: p, queued: old, base: p.card });
    expect(gameCards([old], 'hellven', live)).toMatchObject({ pending: null, queued: old, base: old.card });
    // დამტკიცებული უკვე საიტზეა: ფორმა საიტის ბარათით ივსება.
    expect(gameCards([old], 'hellven', card({ name: 'შუალედური' }))).toMatchObject({ queued: null, base: card({ name: 'შუალედური' }) });
    // ორი დამტკიცებულიდან ბოლო ითვლება.
    const newer = sub({ id: S1, status: 'approved', decided_at: '2026-12-05T10:00:00Z' });
    expect(gameCards([old, newer], 'hellven', live).queued).toBe(newer);
    expect(gameCards(null, 'hellven', null)).toEqual({ pending: null, queued: null, failed: null, base: null });
  });

  it('ჟურნალი და ანალიტიკა იცნობს ბარათებს', () => {
    expect(ACTION_NAMES.card_approve).toMatch(/\S/);
    expect(ACTION_NAMES.card_reject).toMatch(/\S/);
    expect(describeLog({ action: 'card_approve', detail: { game: 'night-shift', name: 'Night Shift', kind: 'new' } }, {})).toBe(' — Night Shift (ახალი თამაში)');
    expect(describeLog({ action: 'card_reject', detail: { game: 'hellven', kind: 'edit', reason: 'რეკლამაა' } }, {})).toBe(' — hellven (შესწორება) — მიზეზი: რეკლამაა');
    expect(EVENTS.card_submit).toMatch(/\S/);
  });
});

describe('რეპოში გადატანა (scripts/lib/cards.mjs)', () => {
  const feedRow = (over = {}) => ({ id: S1, kind: 'new', game_slug: 'night-shift', studio_slug: 'anti-gaming', card: card(), cover: COVER, decided_at: '2026-12-09T10:00:00Z', ...over });
  const studio = { name: 'Anti-Gaming Studio', website: 'https://antigaming.example' };
  const existing = () => ({ body: 'ხელით დაწერილი ტექსტი.', data: { name: 'Hellven', developer: 'Anti-Gaming', developerUrl: 'https://old.example', genre: 'Action', platforms: ['Windows'], status: 'released', storeName: 'Steam',
    storeUrl: 'https://store.steampowered.com/app/1/', image: 'https://cdn.example/h.jpg', summary: 'ძველი აღწერა, საკმარისად გრძელი.', summaryEn: 'Old text here.', free: false, priceUnknown: true,
    source: 'https://source.example', ai: 'used', aiNote: 'ხმა', studio: 'anti-gaming', hideRevenue: true, added: '2026-01-15', custom: 'რჩება' } });

  it('მოთხოვნა საჯარო გასაღებით; გაუმართავზე null', () => {
    const req = feedRequest({ PUBLIC_SUPABASE_URL: 'https://x.supabase.co/', PUBLIC_SUPABASE_ANON_KEY: 'k' });
    expect(req).toMatchObject({ base: 'https://x.supabase.co', url: 'https://x.supabase.co/rest/v1/rpc/approved_cards' });
    expect(req.init.headers).toMatchObject({ apikey: 'k', authorization: 'Bearer k' });
    expect(feedRequest({ SUPABASE_URL: 'https://y.supabase.co', SUPABASE_ANON_KEY: 'k2', PUBLIC_SUPABASE_URL: 'https://x.supabase.co' }).base).toBe('https://y.supabase.co');
    for (const env of [{}, { SUPABASE_URL: 'https://x.supabase.co' }, { SUPABASE_URL: 'http://x.supabase.co', SUPABASE_ANON_KEY: 'k' }, { SUPABASE_URL: 'https://x.supabase.co/path', SUPABASE_ANON_KEY: 'k' }]) expect(feedRequest(env)).toBeNull();
    expect(coverRequest('https://x.supabase.co', COVER)).toBe(`https://x.supabase.co/storage/v1/object/public/game-covers/${COVER}`);
    expect(coverRequest('https://x.supabase.co', 'https://evil.example/x.png')).toBeNull();
  });

  it('მდგომარეობის ფაილი და რიგი: გადატანილი და გამოტოვებული მეორედ არ მიდის', () => {
    expect(readState(null)).toEqual({ done: [], skipped: {} });
    expect(readState({ done: [S1, 'x', 5], skipped: { [S2]: 'მიზეზი', bad: 'x' } })).toEqual({ done: [S1], skipped: { [S2]: 'მიზეზი' } });
    expect(JSON.parse(read('scripts/cards-imported.json'))).toMatchObject({ done: expect.any(Array), skipped: expect.any(Object) });
    const a = feedRow({ id: S1, decided_at: '2026-12-09T12:00:00Z' });
    const b = feedRow({ id: S2, decided_at: '2026-12-09T10:00:00Z' });
    const c = feedRow({ id: F1, decided_at: '2026-12-09T11:00:00Z' });
    expect(pendingOf([a, b, c, null, { id: 'x' }], { done: [], skipped: {} }).map((r) => r.id)).toEqual([S2, F1, S1]);
    expect(pendingOf([a, b, c], { done: [S2], skipped: { [F1]: 'x' } }).map((r) => r.id)).toEqual([S1]);
    expect(pendingOf({ message: 'error' }, { done: [], skipped: {} })).toEqual([]);
  });

  it('ახალი თამაში: სრული ფაილი, დეველოპერი სტუდიიდან, თარიღი დღევანდელი', () => {
    const res = applyCard(feedRow(), { studio, image: '/img/games/night-shift.webp', today: '2026-12-09' });
    expect(res).toMatchObject({ slug: 'night-shift', isNew: true, body: '' });
    expect(res.data).toEqual({ name: 'Night Shift', genre: 'Puzzle', platforms: ['Windows', 'Linux'], status: 'in-development', storeName: 'Steam',
      storeUrl: 'https://store.steampowered.com/app/123456/Night_Shift/', summary: card().summary, free: false, developer: 'Anti-Gaming Studio', developerUrl: 'https://antigaming.example',
      image: '/img/games/night-shift.webp', studio: 'anti-gaming', added: '2026-12-09', summaryEn: card().summaryEn, priceUnknown: true, ai: 'none' });
    const text = gameFile(res.data, res.body);
    expect(text.startsWith('---\nname: "Night Shift"\ndeveloper: "Anti-Gaming Studio"\n')).toBe(true);
    expect(text).toContain('\nplatforms: ["Windows","Linux"]\n');
    expect(text).toContain('\nadded: 2026-12-09\n---\n');
    expect(YAML.parse(text.match(/^---\n([\s\S]*?)\n---/)[1])).toEqual(res.data);
  });

  it('შესწორება: იცვლება მხოლოდ ბარათის ველები; გამორთული არასავალდებულო ველი ფაილიდან ქრება', () => {
    const sub = feedRow({ kind: 'edit', game_slug: 'hellven', cover: null, card: card({ name: 'Hellven: Reborn', summaryEn: '', priceUnknown: false, ai: '', storeUrl: 'https://anti.itch.io/hellven' }) });
    const res = applyCard(sub, { existing: existing(), studio, today: '2026-12-09' });
    expect(res).toMatchObject({ slug: 'hellven', isNew: false, body: 'ხელით დაწერილი ტექსტი.' });
    expect(res.data).toMatchObject({ name: 'Hellven: Reborn', developer: 'Anti-Gaming', developerUrl: 'https://old.example', image: 'https://cdn.example/h.jpg', added: '2026-01-15',
      storeName: 'itch.io', storeUrl: 'https://anti.itch.io/hellven', custom: 'რჩება', studio: 'anti-gaming' });
    for (const gone of ['summaryEn', 'priceUnknown', 'ai', 'aiNote', 'hideRevenue', 'source']) expect(res.data, gone).not.toHaveProperty(gone);
    expect(gameFile(res.data, res.body)).toMatch(/\n---\n\nხელით დაწერილი ტექსტი\.\n$/);
    // ახალი ყდა ცვლის სურათს.
    expect(applyCard({ ...sub, cover: COVER }, { existing: existing(), studio, image: '/img/games/hellven.png', today: '2026-12-09' }).data.image).toBe('/img/games/hellven.png');
    // თარიღი Date-ადაც რომ წაიკითხოს, ფაილში დღედ იწერება.
    const dated = existing(); dated.data.added = new Date('2026-01-15T00:00:00Z');
    expect(applyCard(sub, { existing: dated, studio, today: '2026-12-09' }).data.added).toBe('2026-01-15');
  });

  it('გამოტოვება მიზეზით: არაფერი იწერება, თუ რამე არ ემთხვევა', () => {
    const today = '2026-12-09';
    const skip = (sub, ctx) => applyCard(sub, { studio, today, image: '/img/games/night-shift.webp', ...ctx }).skip;
    expect(skip(feedRow({ kind: 'delete' }))).toBe('უცნობი ტიპი');
    expect(skip(feedRow({ game_slug: '../etc' }))).toBe('არასწორი მისამართი');
    expect(skip(feedRow({ game_slug: 'Night' }))).toBe('არასწორი მისამართი');
    expect(skip(feedRow(), { studio: null })).toContain('სტუდია კატალოგში არ არის');
    expect(skip(feedRow({ studio_slug: '../x' }))).toContain('სტუდია კატალოგში არ არის');
    expect(skip(feedRow({ card: card({ storeUrl: 'javascript:alert(1)' }) }))).toContain('ბარათი არასწორია');
    expect(skip(feedRow({ card: card({ summary: `${'ა'.repeat(30)}\n---\nx: y` }) }))).toContain('ბარათი არასწორია');
    expect(skip(feedRow({ cover: 'https://evil.example/x.png' }))).toBe('ყდის მისამართი არასწორია');
    expect(skip(feedRow(), { image: null })).toBe('ახალ თამაშს ყდა არ აქვს');
    expect(skip(feedRow({ kind: 'edit', game_slug: 'hellven', cover: null }), { existing: null })).toBe('შესასწორებელი თამაში კატალოგში არ არის');
    const foreign = existing(); foreign.data.studio = 'abelix';
    expect(skip(feedRow({ kind: 'edit', game_slug: 'hellven' }), { existing: foreign })).toContain('სხვა სტუდიისაა');
    expect(skip(feedRow({ game_slug: 'hellven' }), { existing: foreign })).toContain('სხვა სტუდიისაა'); // „ახალი“ არსებულს ვერ გადაწერს
    const orphan = existing(); delete orphan.data.studio;
    expect(skip(feedRow({ kind: 'edit', game_slug: 'hellven' }), { existing: orphan })).toContain('სტუდიის გარეშე');
    expect(skip(feedRow(), { today: 'დღეს' })).toBe('თარიღი არასწორია');
    // „ახალი“ იმავე სტუდიის არსებულ თამაშზე შესწორებად ითვლება.
    expect(applyCard(feedRow({ game_slug: 'hellven' }), { existing: existing(), studio, image: '/img/games/hellven.webp', today })).toMatchObject({ isNew: false });
  });

  it('ფაილში ტექსტი ყოველთვის ბრჭყალებშია: სტრუქტურას ვერაფერი ცვლის', () => {
    const nasty = { name: 'A "quoted": name # not a comment', developer: "O'Brien \\ Co", summary: '{ not: yaml } [x] & *y | > - ? !tag %', storeUrl: 'https://x.example/?a=1&b=2#c', platforms: ['Windows'], free: false, added: '2026-12-09' };
    const text = gameFile(nasty);
    expect(YAML.parse(text.match(/^---\n([\s\S]*?)\n---\n$/)[1])).toEqual(nasty);
    expect(text.split('\n').filter((l) => l === '---')).toHaveLength(2);
    expect(gameFile({ name: 'x', added: 'not-a-date' })).toContain('added: "not-a-date"');
  });

  it('არსებული ფაილები უცვლელად იკითხება და იწერება: შესწორება ვერაფერს დააზიანებს', () => {
    const sorted = (o) => Object.fromEntries(Object.entries(o).sort(([a], [b]) => a.localeCompare(b)));
    for (const g of games()) {
      const text = gameFile(g.data, g.body);
      const m = text.match(/^---\n([\s\S]*?)\n---\n?([\s\S]*)$/);
      expect(sorted(YAML.parse(m[1])), g.slug).toEqual(sorted(g.data));
      expect(m[2].trim(), g.slug).toBe(g.body.trim());
    }
  });

  it('გადმოწერილი ყდა: ზომა და ნამდვილი ტიპი', () => {
    // PNG-ის თავსართი 1280×720 ზომით.
    const png = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52, 0, 0, 5, 0, 0, 0, 2, 0xd0, 8, 2, 0, 0, 0]);
    expect(checkCover(png)).toEqual({ ext: 'png' });
    expect(checkCover(new Uint8Array(0)).error).toBe('ყდა ცარიელია');
    expect(checkCover(new Uint8Array(COVER_LIMITS.bytes + 1)).error).toBe('ყდა ზღვარზე დიდია');
    expect(checkCover(new TextEncoder().encode('<html><script>alert(1)</script></html>')).error).toBe('ყდა სურათი არ არის');
    expect(coverFile('night-shift', 'webp')).toBe('/img/games/night-shift.webp');
  });
});

// QA 4: დამტკიცებული ბარათის ეტაპი გადამტანი სკრიპტის ჩანაწერით (scripts/cards-imported.json).
describe('ეტაპი გადატანის ჩანაწერით', async () => {
  const { importState, failReason, SOON } = await import('../../src/lib/cards.js');
  const { statusLabels } = await import('../../src/config.js');
  const A = 'aaaaaaaa-2222-4000-8000-00000000000a';
  const B = 'bbbbbbbb-2222-4000-8000-00000000000b';
  const base = { name: 'Hellven', genre: 'Action', platforms: ['Windows'], status: 'released', storeUrl: 'https://store.steampowered.com/app/1/', summary: 'ა'.repeat(30), summaryEn: '',
    free: false, priceUnknown: false, ai: '', aiNote: '', hideRevenue: false };
  const approved = (id, over = {}, at = '2026-12-09T10:00:00Z') => ({ id, game_slug: 'hellven', kind: 'edit', status: 'approved', decided_at: at, card: { ...base, ...over } });

  it('importState: უცნობ ფორმას ცარიელ ჩანაწერად კითხულობს', () => {
    expect(importState(null)).toEqual({ done: [], skipped: {} });
    expect(importState([])).toEqual({ done: [], skipped: {} });
    expect(importState({ done: 'x', skipped: [] })).toEqual({ done: [], skipped: {} });
    expect(importState({ done: [A, 5, null], skipped: { [B]: 'ყდა ცარიელია', x: null } })).toEqual({ done: [A], skipped: { [B]: 'ყდა ცარიელია', x: '' } });
    expect(importState({ skipped: { [B]: 'ა'.repeat(500) } }).skipped[B]).toHaveLength(200);
  });

  it('გადატანილი ბარათი საიტზეა, თუნდაც მერე სხვა შესწორებამ ჩაანაცვლოს', () => {
    const first = approved(A, { name: 'Hellven 2' }, '2026-12-08T10:00:00Z');
    const second = approved(B, { name: 'Hellven 3' });
    const live = { ...base, name: 'Hellven 3' };
    const state = importState({ done: [A, B] });
    // ჩანაწერის გარეშე ძველი ვერსია სამუდამოდ „რიგში“ რჩებოდა: ტექსტი საიტისას აღარ ემთხვევა.
    expect(cardPhase(first, live)).toBe('queued');
    expect(cardPhase(first, live, state)).toBe('live');
    expect(cardPhase(second, live, state)).toBe('live');
    expect(gameCards([first, second], 'hellven', live, state)).toMatchObject({ queued: null, failed: null, base: live });
  });

  it('გამოტოვებული ბარათი: „ვერ გადავიდა“ მიზეზით, რიგში აღარ ითვლება', () => {
    const s = approved(A, { name: 'Hellven 2' });
    const state = importState({ skipped: { [A]: 'ყდის ფაილი საცავში აღარ არის' } });
    expect(cardPhase(s, base, state)).toBe('failed');
    expect(cardPhase({ ...s, kind: 'new' }, null, state)).toBe('failed');
    expect(failReason(s, state)).toBe('ყდის ფაილი საცავში აღარ არის');
    expect(failReason(s, importState({}))).toBe('');
    expect(failReason(s, null)).toBe('');
    expect(gameCards([s], 'hellven', base, state)).toMatchObject({ queued: null, failed: s, base });
    expect(PHASE_TEXT.failed).toMatch(/ვერ გადავიდა/);
  });

  it('ჩანაწერში არ არის: ეტაპი ისევ საიტის ბარათთან შედარებით დგინდება', () => {
    const state = importState({ done: [B] });
    expect(cardPhase(approved(A, { name: 'Hellven 2' }), base, state)).toBe('queued');
    expect(cardPhase(approved(A), base, state)).toBe('live');
    expect(cardPhase({ ...approved(A), status: 'pending' }, base, importState({ done: [A] }))).toBe('pending');
    expect(cardPhase({ ...approved(A), status: 'rejected' }, base, importState({ skipped: { [A]: 'x' } }))).toBe('rejected');
  });

  it('„ერთ საათს“ არსად ვპირდებით: განრიგი აგვიანებს', () => {
    expect(SOON).toBe('რამდენიმე საათში');
    expect(PHASE_TEXT.queued).toContain(SOON);
    for (const f of ['src/pages/dev.astro', 'src/pages/admin.astro', 'src/pages/how-we-work.astro', 'src/lib/cards.js']) {
      expect(fs.readFileSync(f, 'utf8'), f).not.toMatch(/ერთ საათში/);
    }
  });

  it('ეტაპის წარწერები ფორმაში იგივეა, რაც კატალოგში', () => {
    expect(STATUS).toEqual(statusLabels);
  });
});

// QA 4.1: გუნდის გვერდის ხაზი, ბაზა დამტკიცებისთანავე უშვებს თუ არა გადატანას (transfer_status).
describe('transferLine', () => {
  it('ფუნქცია არ არის ან ვერ წაიკითხა: ხაზი არ ჩანს', () => {
    for (const st of [null, undefined, 'x', 3]) expect(transferLine(st)).toBe('');
  });
  it('გასაღების გარეშე ამბობს, რომ გამორთულია და განრიგით ეშვება', () => {
    expect(transferLine({ enabled: false, last_dispatch_at: '2026-12-12T10:00:00Z', code: 204 })).toMatch(/გამორთულია.*განრიგით/);
  });
  it('ჩართულია: ბოლო გაშვების დრო და GitHub-ის პასუხი', () => {
    expect(transferLine({ enabled: true, last_dispatch_at: null, code: null })).toMatch(/ჩართულია; ჯერ არ გაშვებულა/);
    expect(transferLine({ enabled: true, last_dispatch_at: '2026-12-12T10:00:00Z', code: null }, '5 წუთის წინ')).toBe('დამტკიცებისთანავე გაშვება ჩართულია. ბოლო ავტომატური გაშვება: 5 წუთის წინ.');
    expect(transferLine({ enabled: true, last_dispatch_at: '2026-12-12T10:00:00Z', code: 204 }, 'ახლახან')).toMatch(/ახლახან \(GitHub-მა მიიღო\)\.$/);
    expect(transferLine({ enabled: true, last_dispatch_at: '2026-12-12T10:00:00Z', code: 401 }, 'ახლახან')).toMatch(/კოდი 401: შეამოწმე გასაღები/);
    expect(transferLine({ enabled: true, last_dispatch_at: '2026-12-12T10:00:00Z' })).toMatch(/გაშვება: —\.$/);
  });
});
