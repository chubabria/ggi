import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import { searchAppIds, steamGame, sharesDeveloper, ownDeveloperNames, judgeNames, nameVariants, contactsOf, steamContacts, steamNews, checkText, gameFile, gameSlug, setStatus, newsDraft, studioSteamApps, addRejection, dropRejection, rejectedForGood, withRetry, activeReturns, rejectReasons, rejectProblems, fitSummaryEn, SUMMARY_EN_MAX } from '../../scripts/lib/watch.mjs';
import { LIMITS } from '../../src/lib/cards.js';

const details = (o = {}) => ({ 10: { success: true, data: { type: 'game', name: 'Kolkhi Quest', header_image: 'https://cdn.example/h.jpg', developers: ['Kolkhi'], genres: [{ description: 'Adventure' }], platforms: { windows: true, linux: true }, release_date: { coming_soon: false, date: 'Dec 1, 2026' }, short_description: 'Explore <b>3</b> islands.', is_free: false, price_overview: { final_formatted: '$9.99' }, ...o } } });

describe('Steam-ის პასუხების გარჩევა', () => {
  it('ძებნიდან აპების ნომრები', () => {
    expect(searchAppIds({ items: [{ logo: 'https://x/steam/apps/10/capsule.jpg' }, { logo: 'https://x/steam/apps/22/abc/capsule.jpg' }, { logo: 'https://x/steam/apps/10/c.jpg' }, { logo: 'bad' }] })).toEqual(['10', '22']);
  });
  it('თამაშის ფაქტები მაღაზიიდან', () => {
    const g = steamGame(details(), '10');
    expect(g).toMatchObject({ name: 'Kolkhi Quest', genre: 'Adventure', platforms: ['Windows', 'Linux'], status: 'released', released: 'Dec 1, 2026', storeUrl: 'https://store.steampowered.com/app/10/', summaryEn: 'Explore 3 islands.', free: false, priceUnknown: false });
    expect(steamGame(details({ release_date: { coming_soon: true, date: 'Coming soon' }, price_overview: undefined }), '10')).toMatchObject({ status: 'in-development', released: null, priceUnknown: true });
  });
  it('ჟანრი მაღაზიის სიიდან პირველი, რომელსაც საიტი იცნობს', () => {
    const genres = (...list) => steamGame(details({ genres: list.map((description) => ({ description })) }), '10');
    expect(genres('Free To Play', 'Massively Multiplayer', 'Strategy').genre).toBe('Strategy');
    expect(genres('Adventure', 'RPG').genre).toBe('Adventure');
    expect(genres('Adventure', 'RPG').shopGenre).toBeUndefined();
    expect(genres('Massively Multiplayer', 'Early Access')).toMatchObject({ genre: 'Indie', shopGenre: 'Massively Multiplayer, Early Access' });
    expect(steamGame(details({ genres: undefined }), '10')).toMatchObject({ genre: 'Indie', shopGenre: 'არ წერია' });
  });
  it('დემო, პროლოგი და playtest თავისი ნიშნით ემატება; დემო უფასოა და სრულ თამაშს ასახელებს', () => {
    expect(steamGame(details({ type: 'demo', name: 'Kolkhi Quest', price_overview: undefined, fullgame: { appid: '99' } }), '10')).toMatchObject({ edition: 'demo', fullGame: '99', free: true, priceUnknown: false });
    expect(steamGame(details({ name: 'Kolkhi Quest - Prologue' }), '10')).toMatchObject({ edition: 'prologue' });
    expect(steamGame(details({ name: 'Kolkhi Quest Playtest' }), '10')).toMatchObject({ edition: 'playtest' });
    expect(steamGame(details(), '10').edition).toBeUndefined();
    expect(gameFile({ ...steamGame(details({ name: 'Kolkhi Quest Demo' }), '10') }, { slug: 'kolkhi-games', name: 'Kolkhi Games' }, 'აღწერა.', '2026-12-28')).toContain('edition: "demo"');
  });
  it('DLC, საუნდტრეკი და წარუმატებელი პასუხი თამაში არ არის', () => {
    expect(steamGame(details({ type: 'music' }), '10')).toBe(null);
    expect(steamGame(details({ type: 'dlc' }), '10')).toBe(null);
    expect(steamGame({ 10: { success: false } }, '10')).toBe(null);
    expect(steamGame(details({ name: 'Demolition Kolkhi' }), '10').edition).toBeUndefined();
  });
});

describe('ვისი თამაშია', () => {
  it('დეველოპერის სახელი სტუდიისაა, თუ სახელს ჰგავს ან ადამიანმა დაადასტურა', () => {
    expect(ownDeveloperNames('Happy Bat Games', ['Happy Bat', 'DIG Games'])).toEqual({ own: ['Happy Bat'], unconfirmed: ['DIG Games'] });
    expect(ownDeveloperNames('Abelix Games', ['Giorgi Abelashvili'], ['giorgi abelashvili'])).toEqual({ own: ['Giorgi Abelashvili'], unconfirmed: [] });
    expect(ownDeveloperNames('LisiSoft', ['Lisisoft', 'LisiSoft']).own).toEqual(['Lisisoft', 'LisiSoft']);
  });
  it('უცხო სახელი: თანაავტორზე და სხვის თამაშზე აღარ კითხულობს, კითხულობს მხოლოდ გაურკვეველზე', () => {
    const g = (name, developers, publishers = developers) => ({ name, developers, publishers });
    // HeadKeeper: სტუდია თვითონაც დეველოპერია, ამიტომ მეორე სახელი თანაავტორია.
    expect(judgeNames('Synthetic Domain', [g('HeadKeeper', ['Klukva Games', 'Synthetic Domain'], ['Klukva Games'])]))
      .toEqual({ own: ['Synthetic Domain'], ask: [], coAuthors: [{ developer: 'Klukva Games', games: ['HeadKeeper'] }], wrongDeveloper: [] });
    // SLICE: ადამიანის დადასტურებული სახელიც სტუდიისაა.
    expect(judgeNames('Abelix Games', [g('SLICE', ['Giorgi Abelashvili', 'Nukri Zhvania'])], ['Giorgi Abelashvili'])).toMatchObject({ ask: [], coAuthors: [{ developer: 'Nukri Zhvania' }] });
    // A.I.M. War Protocol: სტუდია მხოლოდ გამომცემელია.
    expect(judgeNames('Synthetic Domain', [g('A.I.M.', ['SkyRiver Studios'], ['SkyRiver Studios', 'Synthetic Domain'])], [], ['SkyRiver Studios']))
      .toEqual({ own: [], ask: [], coAuthors: [], wrongDeveloper: [{ developer: 'SkyRiver Studios', games: ['A.I.M.'] }] });
    const vr = [g('VR Table Sports', ['DIG Games']), g('Mad Farm VR', ['Happy Bat'])];
    expect(judgeNames('Happy Bat Games', vr)).toMatchObject({ own: ['Happy Bat'], ask: [{ developer: 'DIG Games', games: ['VR Table Sports'] }] });
    expect(judgeNames('Happy Bat Games', vr, [], ['dig games']).ask).toEqual([]); // უკვე გადაწყვეტილზე აღარ კითხულობს
  });
  it('სახელის სხვა დაწერა და საერთო საკონტაქტო', () => {
    expect(nameVariants('Happy Bat Games')).toEqual(['Happy Bat Games', 'Happy Bat', 'HappyBat Games', 'HappyBat']);
    expect(nameVariants('Shotx')).toEqual(['Shotx']);
    expect(nameVariants('Ab Games')).toEqual(['Ab Games']); // ძალიან მოკლე სახელი სხვისასაც დაემთხვევა
    expect(contactsOf('http://www.happybat.com/index.php?game=vts', 'admin@happybat.com')).toEqual(['happybat.com']);
    expect(contactsOf('someone@gmail.com', 'https://discord.gg/x', 'https://www.facebook.com/y', 'https://x.com/z', '', null)).toEqual(['someone@gmail.com']);
    expect(contactsOf('https://box.com', 'https://klukvagames.com')).toEqual(['box.com', 'klukvagames.com']);
    expect(steamContacts(details({ website: null, support_info: { url: '', email: 'admin@happybat.com' } }), '10')).toEqual(['happybat.com']);
    expect(steamContacts({ 10: { success: false } }, '10')).toEqual([]);
  });
  it('ერთი სახელი დადასტურებულიც და უარყოფილიც ვერ იქნება', () => {
    const read = (f) => JSON.parse(fs.readFileSync(f, 'utf8'));
    const others = read('agents/watch/other-names.json');
    const aliases = read('agents/config.json').watch.developerAliases;
    for (const [studio, names] of Object.entries(others)) {
      expect(fs.existsSync(`src/content/studios/${studio}.md`), studio).toBe(true);
      for (const n of names) expect((aliases[studio] ?? []).map((x) => x.toLowerCase()), n).not.toContain(n.toLowerCase());
    }
  });
  it('თამაში ითვლება მხოლოდ მაშინ, თუ მის გვერდზე იგივე დეველოპერი წერია', () => {
    const g = steamGame(details(), '10');
    expect(sharesDeveloper(g, ['kolkhi'])).toBe(true);
    expect(sharesDeveloper(g, ['Kolkhi Publishing'])).toBe(false);
  });
});

describe('განცხადებები', () => {
  const now = Date.parse('2026-12-09T00:00:00Z');
  const item = (o) => ({ gid: '1', title: 'Big update', date: (now - 864e5) / 1000, feedname: 'steam_community_announcements', contents: '[b]Hello[/b] <i>all</i>', appid: 10, ...o });
  const json = { appnews: { newsitems: [item(), item({ gid: '2', tags: ['patchnotes'] }), item({ gid: '3', feedname: 'PC Gamer' }), item({ gid: '4', date: (now - 30 * 864e5) / 1000 }), item({ gid: '5' })] } };
  it('მხოლოდ დეველოპერის, ვადაში, უნახავი და არა შესწორებების სია', () => {
    const r = steamNews(json, { since: now - 8 * 864e5, seen: ['5'] });
    expect(r.map((n) => n.gid)).toEqual(['1']);
    expect(r[0]).toMatchObject({ text: 'Hello all', url: 'https://store.steampowered.com/news/app/10/view/1' });
  });
});

describe('ქართული ტექსტის შემოწმება', () => {
  const game = { kind: 'game', facts: steamGame(details(), '10') };
  const news = { kind: 'news', game: 'Kolkhi Quest', title: 'Demo out on 12 December', text: 'The demo has 3 levels.', date: '2026-12-08T10:00:00.000Z', url: 'https://store.steampowered.com/news/app/10/view/1' };
  const ka = { title: 'Kolkhi Quest-ის დემო 12 დეკემბერს გამოდის', summary: 'დემოში 3 დონეა.', body: 'დეველოპერმა გამოაცხადა, რომ დემო 12 დეკემბერს გამოვა. მასში 3 დონეა.', tags: ['Kolkhi Quest'],
    titleEn: 'Kolkhi Quest demo out on 12 December', summaryEn: 'The demo has 3 levels.', bodyEn: 'The developer announced that the demo comes out on 12 December. It has 3 levels.' };
  it('სწორი ტექსტები გადის', () => {
    expect(checkText(game, { summary: 'სათავგადასავლო თამაში 3 კუნძულზე.' })).toEqual([]);
    expect(checkText(news, ka)).toEqual([]);
    expect(checkText(news, { skip: true, reason: 'წვრილი შესწორებებია' })).toEqual([]);
  });
  it('რიცხვი, რომელიც წყაროში არ წერია, ვარდება', () => {
    expect(checkText(game, { summary: 'სათავგადასავლო თამაში 5 კუნძულზე.' }).join()).toMatch(/რიცხვი წყაროში არ წერია: 5/);
    expect(checkText(news, { ...ka, body: 'დემოში 30 დონეა.' }).join()).toMatch(/30/);
  });
  it('შეფასება, ძახილი, არაქართული და აკლებული ველი', () => {
    expect(checkText(game, { summary: 'საუკეთესო თამაში კუნძულებზე.' }).join()).toMatch(/შეფასება/);
    expect(checkText(game, { summary: 'An adventure game.' }).join()).toMatch(/ქართულად/);
    expect(checkText(news, { ...ka, tags: [] }).join()).toMatch(/tags/);
    expect(checkText(news, null).join()).toMatch(/ტექსტი ჯერ არ არის/);
    expect(checkText(news, { skip: true }).join()).toMatch(/მიზეზი/);
    expect(checkText(game, { skip: true, reason: 'x' }).join()).toMatch(/თამაშს ვერ გამოტოვებ/);
    expect(checkText(game, { summary: 'სათავგადასავლო თამაში 🌟' }).join()).toMatch(/სმაილი/);
  });
  it('სიახლეს ინგლისური ვერსიაც სჭირდება; თამაშის აღწერას არა', () => {
    expect(checkText(news, { ...ka, bodyEn: undefined }).join()).toMatch(/bodyEn აკლია/);
    expect(checkText(news, { ...ka, titleEn: 'Kolkhi Quest-ის დემო' }).join()).toMatch(/titleEn: ინგლისურად/);
    expect(checkText(news, { ...ka, summaryEn: 'The demo has 30 levels.' }).join()).toMatch(/ინგლისურში რიცხვი წყაროში არ წერია: 30/);
    expect(checkText(news, { ...ka, titleEn: 'Demo out now!' }).join()).toMatch(/titleEn: შეფასება/);
    expect(checkText(game, { summary: 'სათავგადასავლო თამაში 3 კუნძულზე.' })).toEqual([]);
  });
  it('თამაშზე AI მხოლოდ აღწერას წერს', () => {
    expect(checkText(game, { summary: 'სათავგადასავლო თამაში.', genre: 'RPG' }).join()).toMatch(/genre: თამაშზე მხოლოდ summary/);
  });
  it('ფაილები: თამაში მაღაზიის ფაქტებით, სიახლე ყოველთვის დრაფტად', () => {
    const md = gameFile(game.facts, { slug: 'kolkhi-games', name: 'Kolkhi Games' }, 'სათავგადასავლო თამაში.', '2026-12-09');
    expect(md).toContain('developer: "Kolkhi Games"'); expect(md).toContain('status: "released"'); expect(md).toContain('studio: "kolkhi-games"'); expect(md).toContain('added: 2026-12-09');
    const d = newsDraft(news, ka);
    expect(d.file).toBe('2026-12-08-demo-out-on-12-december.md');
    expect(d.content).toContain('draft: true'); expect(d.content).toContain('ai: true'); expect(d.content).toContain('sourceName: "Steam: Kolkhi Quest"');
    expect(d.content).toContain('titleEn: "Kolkhi Quest demo out on 12 December"');
    expect(d.en).toBe(`${ka.bodyEn}\n`);
  });
  it('მაღაზიის გრძელი ინგლისური აღწერა ფაილში საიტის ზღვარში ჯდება', () => {
    expect(SUMMARY_EN_MAX).toBe(LIMITS.summaryEn[1]);
    expect(fitSummaryEn('Short one.')).toBe('Short one.');
    const blurb = 'Command a 3-rig convoy in tactical action raids blending Tower Defense, FTL-like, and RPG elements! Build a killer lineup, upgrade your V8 horses, and ram through three Wasteland clans on the Fury Road! Mix and match weapons and modules, and blast raiders into scrap. May no scorpion sting you on the road, Mad Dog! VROOOM-m...';
    expect(blurb.length).toBeGreaterThan(300);
    expect(fitSummaryEn(blurb)).toBe(blurb.slice(0, blurb.indexOf(' May no scorpion')));
    const lateEnd = `A short opening sentence. ${'word '.repeat(80)}end`;
    expect(fitSummaryEn(lateEnd).length).toBeGreaterThan(280); expect(fitSummaryEn(lateEnd)).toMatch(/word…$/);
    const run = `${'word '.repeat(80)}end`;
    const cut = fitSummaryEn(run);
    expect(cut.length).toBeLessThanOrEqual(300); expect(cut).toMatch(/word…$/);
    const md = gameFile({ ...game.facts, summaryEn: blurb }, { slug: 'kolkhi-games', name: 'Kolkhi Games' }, 'სათავგადასავლო თამაში.', '2026-12-09');
    const en = JSON.parse(/^summaryEn: (.*)$/m.exec(md)[1]);
    expect(en.length).toBeLessThanOrEqual(LIMITS.summaryEn[1]); expect(en).toMatch(/into scrap\.$/);
  });
  it('სიგრძის ზღვრები საიტისაა: რასაც აგენტის შემოწმება უშვებს, ბარათის წესებშიც ეტევა', () => {
    const named = (name) => ({ kind: 'game', facts: { ...game.facts, name } });
    const ok = { summary: 'სათავგადასავლო თამაში 3 კუნძულზე.' };
    expect(checkText(named('K'.repeat(LIMITS.name[1])), ok)).toEqual([]);
    expect(checkText(named('K'.repeat(LIMITS.name[1] + 1)), ok).join()).toMatch(/სახელი მაღაზიაში 81 სიმბოლოა, საიტზე კი 2-80/);
    expect(checkText(game, { summary: 'ა'.repeat(LIMITS.summary[0]) })).toEqual([]);
    expect(checkText(game, { summary: `  ${'ა'.repeat(LIMITS.summary[0] - 1)}  ` }).join()).toMatch(/მოკლეა, მინიმუმ 20/);
    expect(checkText(game, { summary: 'ა'.repeat(260) })).toEqual([]);
    expect(checkText(game, { summary: 'ა'.repeat(261) }).join()).toMatch(/260 სიმბოლოზე მეტია/);
    const file = (summaryEn) => gameFile({ ...game.facts, summaryEn }, { slug: 'kolkhi-games', name: 'Kolkhi Games' }, ok.summary, '2026-12-09');
    expect(file('Too short')).not.toContain('summaryEn'); expect(file('Ten chars.')).toContain('summaryEn: "Ten chars."'); expect(file('')).not.toContain('summaryEn');
  });
  it('სახელი არ მეორდება; სტატუსი იცვლება მხოლოდ თავის ხაზზე', () => {
    expect(gameSlug('Kolkhi Quest', new Set(['kolkhi-quest']))).toBe('kolkhi-quest-2');
    expect(setStatus('---\nname: "X"\nstatus: "in-development"\nfree: false\n---\n', 'released')).toBe('---\nname: "X"\nstatus: "released"\nfree: false\n---\n');
  });
});

describe('უარნათქვამი თამაშები', () => {
  const f = { id: 'game-10', kind: 'game', studio: 'kolkhi-games', matchedDeveloper: 'Kolkhi', facts: { appId: '10', name: 'Kolkhi Quest' } };
  const gp = { ...f, id: 'game-gp-a-b', facts: { key: 'gp:a.b', name: 'Other' } };
  it('პირველი უარი: ერთხელ ბრუნდება მიზეზით; მეორე: აღარ მოდის', () => {
    const one = addRejection([], f, { reasons: [{ rule: 6, text: 'დეტალი წყაროში არ არის' }] }, '2026-12-27');
    expect(one).toEqual([{ key: '10', name: 'Kolkhi Quest', studio: 'kolkhi-games', matched: 'Kolkhi', tries: 1, reasons: [{ rule: 6, text: 'დეტალი წყაროში არ არის' }], date: '2026-12-27' }]);
    expect(rejectedForGood(one)).toEqual([]);
    expect(withRetry(f, one).retry).toEqual({ reason: 'დეტალი წყაროში არ არის' });
    const two = addRejection(one, f, { reasons: [{ rule: 2, text: 'დეველოპერი სხვაა' }, { rule: 6, text: 'აღწერა არ ემთხვევა' }] }, '2027-01-04');
    expect(two).toHaveLength(1); expect(rejectedForGood(two)).toEqual(['10']);
  });
  it('სხვა თამაშს არ ეხება; გამოქვეყნებული სიიდან იშლება', () => {
    const l = addRejection(addRejection([], f, { reason: 'ძველი ფორმის მიზეზი' }, '2026-12-27'), gp, {}, '2026-12-27');
    expect(l.map((x) => x.key)).toEqual(['10', 'gp:a.b']); expect(l[0].reasons).toEqual([{ rule: 6, text: 'ძველი ფორმის მიზეზი' }]); expect(l[1].reasons).toEqual([]);
    expect(withRetry({ ...f, facts: { appId: '11' } }, l).retry).toBeUndefined();
    expect(dropRejection(l, f.facts).map((x) => x.key)).toEqual(['gp:a.b']);
  });
  it('მეორე უარი თამაშს ბლოკავს, ამიტომ ორი სხვადასხვა მიზეზი სჭირდება', () => {
    const a = { rule: 2, text: 'დეველოპერი სხვაა' };
    const b = { rule: 1, text: 'სტუდია ქართული არ არის' };
    expect(rejectReasons({ reasons: [a, a, { rule: 9, text: 'არასწორი ნომერი' }, { rule: 1, text: 'მოკლე' }, b] })).toEqual([a, b]);
    expect(rejectProblems(f, { reasons: [a] })).toEqual([]);
    expect(rejectProblems(f, {})).toHaveLength(1);
    const again = { ...f, retry: { reason: 'x' } };
    expect(rejectProblems(again, { reasons: [a, a] })).toHaveLength(1);
    expect(rejectProblems(again, { reasons: [a, b] })).toEqual([]);
  });
  it('ადმინის დაბრუნებული თამაში თავიდან იწყებს ორ ცდას და მერე ისევ შეიძლება დაიბლოკოს', () => {
    const why = { reasons: [{ rule: 2, text: 'დეველოპერი სხვაა' }, { rule: 6, text: 'აღწერა არ ემთხვევა' }] };
    let l = addRejection(addRejection([], f, why, '2026-12-01'), f, why, '2026-12-08');
    const back = [{ key: '10', studio: 'kolkhi-games', at: '2026-12-28T10:00:00Z' }];
    expect(rejectedForGood(l)).toEqual(['10']); expect(rejectedForGood(l, back)).toEqual([]);
    expect(activeReturns(back, l)).toEqual(back); expect(activeReturns(undefined, l)).toEqual([]);
    const fresh = { ...f, returnedAt: back[0].at };
    expect(withRetry(fresh, l).retry).toBeUndefined(); // ძველი უარი აღარ ითვლება
    l = addRejection(l, fresh, why, '2027-01-04');
    expect(l[0]).toMatchObject({ tries: 1, returnedAt: back[0].at }); expect(rejectedForGood(l, back)).toEqual([]);
    expect(withRetry(fresh, l).retry.reason).toContain('დეველოპერი სხვაა');
    l = addRejection(l, fresh, why, '2027-01-11');
    expect(rejectedForGood(l, back)).toEqual(['10']); expect(activeReturns(back, l)).toEqual([]);
    expect(activeReturns([{ ...back[0], at: '2027-02-01T00:00:00Z' }], l)).toHaveLength(1); // მეორედ დაბრუნება
  });
});

describe('სტუდიის ფაილში ჩაწერილი თამაში', () => {
  it('Steam-ის ნომრები მხოლოდ ფაილის თავიდან, გამეორების გარეშე', () => {
    const md = '---\nname: "X"\nlinks:\n  "Steam": "https://store.steampowered.com/app/2412280/"\n  "Demo": "https://store.steampowered.com/app/2412280/Valiant"\n  "YouTube": "https://www.youtube.com/@x"\n---\nტექსტი https://store.steampowered.com/app/999/\n';
    expect(studioSteamApps(md)).toEqual(['2412280']);
    expect(studioSteamApps('---\nname: "Y"\n---\n')).toEqual([]);
  });
});
