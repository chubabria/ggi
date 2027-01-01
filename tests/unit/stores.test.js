import { describe, it, expect } from 'vitest';
import { storeKey, storeOf, findingId, studioStorePages, studioGameLinks, playDeveloperApps, playGame, itchProfileGames, itchGame, sameGame, editionOf, sameTitle, siteGenre } from '../../scripts/lib/stores.mjs';
import { GENRES } from '../../src/lib/cards.js';

const ld = (o) => `<script type="application/ld+json" nonce="x">${JSON.stringify(o)}</script>`;
const play = (over = {}) => ld({ '@type': 'SoftwareApplication', name: 'Rally Flow', description: 'Read the hills &amp; hold the throttle.', applicationCategory: 'GAME_RACING', image: 'https://play-lh.googleusercontent.com/abc', author: { name: 'AKV Studio' }, offers: [{ price: '0' }], ...over });
const itch = ({ name = 'Inklination', status = 'In development', first = 'https://itch.io/games', free = true, platforms = '<a href="x">HTML5</a>, <a href="y">Windows</a>' } = {}) => `
<meta content="https://img.itch.zone/a.png" property="og:image"/>
${ld({ '@type': 'BreadcrumbList', itemListElement: [{ item: { '@id': first } }, { item: { '@id': 'https://itch.io/games/genre-platformer' } }, ...(free ? [{ item: { '@id': 'https://itch.io/games/free' } }] : [])] })}
${ld({ '@type': 'Product', name, description: 'A one-button ink platformer.' })}
<table><tbody><tr><td>Status</td><td><a href="s">${status}</a></td></tr><tr><td>Platforms</td><td>${platforms}</td></tr><tr><td>Author</td><td><a href="a">NeBITula</a></td></tr><tr><td>Genre</td><td><a href="g">Platformer</a></td></tr></tbody></table>`;

describe('მაღაზიის გასაღები', () => {
  it('Steam-ზე აპის ნომერია, სხვაგან პრეფიქსიანი', () => {
    expect(storeKey('https://store.steampowered.com/app/2393580/The_Dead_Await/')).toBe('2393580');
    expect(storeKey('https://play.google.com/store/apps/details?id=com.akvdev.rallyflow&hl=en')).toBe('gp:com.akvdev.rallyflow');
    expect(storeKey('https://NeBITula.itch.io/Inklination/')).toBe('itch:nebitula.itch.io/inklination');
  });
  it('რაც თამაშის გვერდი არ არის, გასაღებს არ იღებს', () => {
    expect(storeKey('https://nebitula.itch.io/')).toBe(null);
    expect(storeKey('https://play.google.com/store/apps/developer?id=AKV+Studio')).toBe(null);
    expect(storeKey('https://apps.apple.com/app/id1')).toBe(null);
    expect(storeKey('not a url')).toBe(null);
  });
  it('მაღაზიის სახელი და ფაილისთვის უსაფრთხო id', () => {
    expect([storeOf('123'), storeOf('gp:a.b'), storeOf('itch:x.itch.io/y'), storeOf(null)]).toEqual(['Steam', 'Google Play', 'itch.io', null]);
    expect(findingId('gp:com.akvdev.rallyflow')).toBe('game-gp-com-akvdev-rallyflow');
    expect(findingId('itch:x.itch.io/../../etc')).toMatch(/^game-[a-z0-9-]+$/);
  });
});

describe('სტუდიის გვერდები მაღაზიებში', () => {
  it('იღებს დეველოპერის გვერდს და itch-ის პროფილს, თამაშის გვერდს არა', () => {
    const md = 'links:\n  "Google Play": "https://play.google.com/store/apps/dev?id=486930&hl=en"\n  "itch.io": "https://beka-bitara.itch.io/"\n  "Game": "https://beka-bitara.itch.io/some-game"\n';
    expect(studioStorePages(md)).toEqual({ play: ['https://play.google.com/store/apps/dev?id=486930'], itch: ['https://beka-bitara.itch.io/'] });
  });
  it('სტუდიის ფაილში ჩაწერილი თამაშის გვერდები: პროფილი, დეველოპერი და ტექსტში ნახსენები ბმული არ ითვლება', () => {
    const md = '---\nlinks:\n  "Google Play": "https://play.google.com/store/apps/details?id=com.RERO.KutaisiGame&hl=en"\n  "Dev": "https://play.google.com/store/apps/dev?id=1"\n  "itch.io": "https://a.itch.io/"\n  "Game": "https://a.itch.io/some-game"\n  "App Store": "https://apps.apple.com/us/app/id1"\n---\nhttps://b.itch.io/other\n';
    expect(studioGameLinks(md)).toEqual([{ key: 'gp:com.RERO.KutaisiGame', url: 'https://play.google.com/store/apps/details?id=com.RERO.KutaisiGame&hl=en' }, { key: 'itch:a.itch.io/some-game', url: 'https://a.itch.io/some-game' }]);
    expect(studioGameLinks('')).toEqual([]);
  });
});

describe('მაღაზიის ჟანრი საიტის ჟანრად', () => {
  it('საიტის სიაში არსებული ჟანრი უცვლელია, მაღაზიის სიტყვა ითარგმნება', () => {
    for (const g of GENRES) expect(siteGenre(g)).toEqual({ genre: g });
    for (const [shop, site] of [['Card Game', 'Card'], ['Music', 'Rhythm'], ['Education', 'Educational'], ['Family', 'Casual'], ['BOARD', 'Casual'], ['Interactive Fiction', 'Adventure'], ['Role Playing', 'RPG'], ['TRIVIA', 'Puzzle']]) expect(siteGenre(shop), shop).toEqual({ genre: site });
  });
  it('სიიდან პირველი, რომელსაც საიტი იცნობს', () => {
    expect(siteGenre(['Free To Play', 'Massively Multiplayer', 'RPG', 'Action'])).toEqual({ genre: 'RPG' });
    expect(siteGenre(['Early Access', 'Indie'])).toEqual({ genre: 'Indie' });
  });
  it('უცნობი ან ცარიელი ჟანრი Indie-ა და ჩანს, რა ეწერა მაღაზიაში', () => {
    expect(siteGenre(['Free To Play', 'Early Access'])).toEqual({ genre: 'Indie', shopGenre: 'Free To Play, Early Access' });
    expect(siteGenre('Other')).toEqual({ genre: 'Indie', shopGenre: 'Other' });
    for (const none of [[], undefined, [undefined], '']) expect(siteGenre(none)).toEqual({ genre: 'Indie', shopGenre: 'არ წერია' });
  });
  it('Google Play-ის ყველა კატეგორია და itch.io-ს ყველა ჟანრი საიტის სიაში ხვდება', () => {
    for (const c of ['ACTION', 'ADVENTURE', 'ARCADE', 'BOARD', 'CARD', 'CASUAL', 'EDUCATIONAL', 'FAMILY', 'MUSIC', 'PUZZLE', 'RACING', 'ROLE_PLAYING', 'SIMULATION', 'SPORTS', 'STRATEGY', 'TRIVIA', 'WORD']) {
      const g = playGame(play({ applicationCategory: `GAME_${c}` }), 'a.b');
      expect(GENRES, c).toContain(g.genre); expect(g.shopGenre, c).toBeUndefined();
    }
    const genre = (g) => itchGame(itch().replace(/(<td>Genre<\/td><td>)[\s\S]*?(<\/td>)/, `$1${g}$2`), 'https://nebitula.itch.io/x');
    for (const g of ['Action', 'Adventure', 'Card Game', 'Educational', 'Fighting', 'Interactive Fiction', 'Platformer', 'Puzzle', 'Racing', 'Rhythm', 'Role Playing', 'Shooter', 'Simulation', 'Sports', 'Strategy', 'Survival', 'Visual Novel']) {
      const r = genre(`<a href="#">${g}</a>`);
      expect(GENRES, g).toContain(r.genre); expect(r.shopGenre, g).toBeUndefined();
    }
    expect(genre('<a href="#">Other</a>, <a href="#">Card Game</a>').genre).toBe('Card');
    expect(genre('<a href="#">Other</a>')).toMatchObject({ genre: 'Indie', shopGenre: 'Other' });
  });
});

describe('Google Play', () => {
  it('დეველოპერის გვერდიდან პაკეტები, გამეორების გარეშე', () => {
    expect(playDeveloperApps('<a href="/store/apps/details?id=a.b"></a><a href="/store/apps/details?id=a.b"></a><a href="/store/apps/details?id=c.d_e">')).toEqual(['a.b', 'c.d_e']);
  });
  it('თამაშის ფაქტები გვერდიდან მოდის', () => {
    expect(playGame(play(), 'com.akvdev.rallyflow')).toMatchObject({ key: 'gp:com.akvdev.rallyflow', store: 'Google Play', name: 'Rally Flow', genre: 'Racing', platforms: ['Android'], status: 'released', free: true, developers: ['AKV Studio'], summaryEn: 'Read the hills & hold the throttle.', storeUrl: 'https://play.google.com/store/apps/details?id=com.akvdev.rallyflow' });
  });
  it('აპი, რომელიც თამაში არ არის, და კაზინო არ გადის; დემო თავისი ნიშნით გადის', () => {
    expect(playGame(play({ applicationCategory: 'FINANCE' }), 'a.b')).toBe(null);
    expect(playGame(play({ applicationCategory: 'GAME_CASINO' }), 'a.b')).toBe(null);
    expect(playGame(play({ name: 'Rally Flow Demo' }), 'a.b')).toMatchObject({ name: 'Rally Flow Demo', edition: 'demo' });
    expect(playGame(play(), 'a.b').edition).toBeUndefined();
    expect(playGame('<html></html>', 'a.b')).toBe(null);
  });
  it('ფასიანი და უცნობი ფასი; ჟანრის სახელი', () => {
    expect(playGame(play({ offers: [{ price: '2.99' }] }), 'a.b')).toMatchObject({ free: false, priceUnknown: false });
    expect(playGame(play({ offers: undefined }), 'a.b')).toMatchObject({ free: false, priceUnknown: true });
    expect(playGame(play({ applicationCategory: 'GAME_ROLE_PLAYING' }), 'a.b').genre).toBe('RPG');
  });
});

describe('itch.io', () => {
  it('პროფილიდან მხოლოდ ამავე ავტორის გვერდები', () => {
    const html = '<a class="thumb_link game_link" href="https://nebitula.itch.io/inklination"></a><a href="https://nebitula.itch.io/inklination" class="title game_link">x</a><a class="game_link" href="https://other.itch.io/thing"></a>';
    expect(itchProfileGames(html, 'https://nebitula.itch.io/')).toEqual(['https://nebitula.itch.io/inklination']);
  });
  it('თამაშის ფაქტები', () => {
    expect(itchGame(itch(), 'https://nebitula.itch.io/inklination/')).toMatchObject({ key: 'itch:nebitula.itch.io/inklination', store: 'itch.io', name: 'Inklination', genre: 'Platformer', platforms: ['Web', 'Windows'], status: 'in-development', free: true, developers: ['NeBITula'], image: 'https://img.itch.zone/a.png', storeUrl: 'https://nebitula.itch.io/inklination' });
    const bare = itch().replace('A one-button ink platformer.', '') + '<div class="formatted_description user_formatted"><p>A mini solar system that I didn&#x27;t finish.<br></p></div><div>Comments</div>';
    expect(itchGame(bare, 'https://nebitula.itch.io/inklination').summaryEn).toBe("A mini solar system that I didn't finish.");
    expect(itchGame(itch().replace('A one-button ink platformer.', ''), 'https://nebitula.itch.io/inklination').summaryEn).toBe('');
    expect(itchGame(itch({ status: 'Released', free: false }), 'https://nebitula.itch.io/inklination')).toMatchObject({ status: 'released', free: false });
  });
  it('დემო და პროლოგი თავისი ნიშნით გადის', () => {
    expect(itchGame(itch({ name: 'Rock &mdash; Roll&nbsp;2 &#8211; It&#39;s' }), 'https://nebitula.itch.io/x').name).toBe("Rock — Roll 2 – It's");
    expect(itchGame(itch({ name: 'Inklination (Demo)' }), 'https://nebitula.itch.io/x').edition).toBe('demo');
    expect(itchGame(itch({ name: 'Inklination: Prologue' }), 'https://nebitula.itch.io/x').edition).toBe('prologue');
  });
  it('ასეტი, გაუქმებული პროექტი და სატესტო ნამუშევარი არ გადის', () => {
    const u = 'https://nebitula.itch.io/x';
    expect(itchGame(itch({ first: 'https://itch.io/game-assets' }), u)).toBe(null);
    expect(itchGame(itch({ status: 'Canceled' }), u)).toBe(null);
    expect(itchGame(itch({ name: 'Boss Test' }), u)).toBe(null);
    expect(itchGame(itch({ name: 'Character Controller Prototype' }), u)).toBe(null);
    expect(itchGame(itch({ name: 'Contest of Kings' }), u)).not.toBe(null); // „test“ სიტყვის ნაწილია
  });
});

describe('იგივე თამაში სხვა მაღაზიაში', () => {
  it('ერთი სახელი მეორით იწყება', () => {
    expect(sameGame('Legends Forge', 'Legends Forge PC')).toBe(true);
    expect(sameGame('Mainframe Defenders: Meltdown', 'Mainframe Defenders')).toBe(true);
    expect(sameGame('Coalheart', 'Coal')).toBe(false); // ძალიან მოკლეა
    expect(sameGame('REM Rush', 'Hourglass Rush')).toBe(false);
  });
});

describe('ერთი თამაშის ვერსიები', () => {
  it('ვერსიის სახელი სიტყვად იცნობა', () => {
    expect(['X Demo', 'X: Prologue', 'X Playtest', 'X (demo)', 'Demolition X', 'Democracy', 'X'].map(editionOf)).toEqual(['demo', 'prologue', 'playtest', 'demo', null, null, null]);
  });
  it('ერთი თამაშია: დემო, პროლოგი, PC; სხვა თამაშია: გაგრძელება და ქვესათაური', () => {
    for (const x of ['Kolkhi Quest Demo', 'Kolkhi Quest: Prologue', 'Kolkhi Quest - Playtest', 'KOLKHI QUEST (Demo)', 'Kolkhi Quest: Free Prologue', 'Kolkhi Quest PC']) expect(sameTitle(x, 'Kolkhi Quest'), x).toBe(true);
    for (const x of ['Kolkhi Quest 2', 'Kolkhi Quest: Origins', 'Kolkhi', 'Demolition Quest', '']) expect(sameTitle(x, 'Kolkhi Quest'), x).toBe(false);
    expect(sameTitle('Demo', 'Demo')).toBe(true);
  });
});
