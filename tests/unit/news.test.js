import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import { topicOf, sameStory, rank, pick, newsId, entities, releaseAppIds, releaseFinding, checkNewsText, newsFileName, pickReadable, MIN_SOURCE, newsMarkdown, englishBody, TOPICS } from '../../scripts/lib/news.mjs';
import { QUESTIONS } from '../../scripts/lib/review.mjs';

const world = { name: 'Eurogamer', topic: 'world' };
const tf = { name: 'TorrentFreak', topic: 'piracy' };
const item = (title, over = {}) => ({ source: 'Eurogamer', url: `https://example.com/${encodeURIComponent(title)}`, title, description: '', date: new Date('2026-12-08T10:00:00Z'), ...over });

describe('თემა', () => {
  it('ჩვეულებრივი ამბავი მსოფლიოა', () => expect(topicOf(item('Valve announces a new Steam Deck'), world)).toBe('world'));
  it('დაცვა, პირატობა, ემულაცია პირატობის თემაა', () => {
    expect(topicOf(item('EA Has Removed Denuvo From Star Wars: Battlefront'), world)).toBe('piracy');
    expect(topicOf(item('Nintendo sues Switch emulator developers'), world)).toBe('piracy');
    expect(topicOf(item('New game cracked within hours of launch'), world)).toBe('piracy');
    expect(topicOf(item('Studio news', { description: 'The publisher blamed piracy for weak sales.' }), world)).toBe('piracy');
  });
  it('„crack“ სხვა მნიშვნელობით პირატობა არ არის', () => {
    expect(topicOf(item('Xbox cracks down on Achievement stacking'), world)).toBe('world');
    expect(topicOf(item('83% of new Steam games failed to crack 10 concurrent players'), world)).toBe('world');
  });
  it('პირატობის საიტიდან მხოლოდ თამაშების ამბავი', () => {
    expect(topicOf(item('Nintendo wins lawsuit against ROM site'), tf)).toBe('piracy');
    expect(topicOf(item('Movie studios target IPTV providers'), tf)).toBe(null);
  });
  it('ფასდაკლება, გზამკვლევი და რევიუ ამბავი არ არის', () => {
    for (const t of ['Best Black Friday gaming deals', 'Wordle hints for today', 'Elden Ring boss guide', 'Hades 2 review', 'How to unlock the secret ending']) expect(topicOf(item(t), world), t).toBe(null);
  });
});

describe('პოპულარობა და არჩევა', () => {
  const items = [
    item('Small studio ships a patch', { date: new Date('2026-12-08T12:00:00Z'), topic: 'world' }),
    item('Leaked Star Wars KOTOR remake screenshots appear', { topic: 'world' }),
    item('Star Wars KOTOR remake screenshots leak online', { source: 'PC Gamer', topic: 'world' }),
    item('KOTOR remake: leaked screenshots of Star Wars RPG', { source: 'VGC', topic: 'world' }),
    item('EA removes Denuvo from Battlefront', { source: 'DSOGaming', topic: 'piracy' }),
    item('Deals of the week', { topic: null }),
  ];
  it('იგივე ამბავი სხვა გამოცემიდან ამოიცნობა', () => {
    expect(sameStory(items[1].title, items[2].title)).toBe(true);
    expect(sameStory(items[0].title, items[1].title)).toBe(false);
  });
  it('ჯერ ის, რაზეც მეტი გამოცემა წერს', () => {
    const r = rank(items.filter((i) => i.topic));
    expect(r[0].title).toMatch(/KOTOR/);
    expect(r[0].coverage).toBe(2);
  });
  it('ერთი ამბავი ერთხელ შედის; ლიმიტი თემაზეა; უთემო არ შედის', () => {
    const out = pick(items, { limits: { world: 5, piracy: 5 } });
    expect(out.filter((o) => /KOTOR/.test(o.title))).toHaveLength(1);
    expect(out.map((o) => o.topic).sort()).toEqual(['piracy', 'world', 'world']);
    expect(pick(items, { limits: { world: 1, piracy: 0 } })).toHaveLength(1);
  });
  it('უკვე გამოქვეყნებული ამბავი სხვა გამოცემიდან აღარ მოდის', () => {
    const out = pick(items, { limits: { world: 5, piracy: 5 }, published: ['leaked star wars kotor remake screenshots appear ahead of ru'] });
    expect(out.some((o) => /KOTOR/.test(o.title))).toBe(false);
    expect(out).toHaveLength(2);
  });
  it('ნანახი და ძველი ამბავი არ ბრუნდება', () => {
    expect(pick(items, { seen: [newsId(items[4].url)], limits: { piracy: 5 } })).toEqual([]);
    expect(pick(items, { cutoff: new Date('2026-12-09').getTime(), limits: { world: 5, piracy: 5 } })).toEqual([]);
  });
  it('ამბავს აქვს ყველაფერი, რაც შემოწმებას და ფაილს სჭირდება', () => {
    const [f] = pick([item('EA Has Removed Denuvo From Battlefront 1 &#038; 2', { source: 'DSOGaming', topic: 'piracy', description: 'It&#8217;s gone.' })], { limits: { piracy: 1 } });
    expect(f).toMatchObject({ kind: 'news', topic: 'piracy', source: 'DSOGaming', title: 'EA Has Removed Denuvo From Battlefront 1 & 2', text: 'It’s gone.', date: '2026-12-08T10:00:00.000Z' });
    expect(f.id).toMatch(/^n-[0-9a-f]{12}$/);
    expect(entities('A &amp; B &#x26; C')).toBe('A & B & C');
  });
});

describe('გამოსვლები Steam-იდან', () => {
  const app = (over = {}) => ({ 10: { success: true, data: { type: 'game', name: 'Deeper Still', release_date: { coming_soon: false, date: 'Dec 5, 2026' }, developers: ['Dev Co'], publishers: ['Pub Co'], genres: [{ description: 'Action' }, { description: 'Indie' }], platforms: { windows: true, linux: true }, price_overview: { final_formatted: '$19.99' }, short_description: 'Dig <b>down</b>.', recommendations: { total: 420 }, ...over } } });
  it('სიიდან აპების ნომრები Steam-ის რიგით, გამეორების გარეშე', () => {
    const logo = (id) => ({ name: 'x', logo: `https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/${id}/capsule_sm_120.jpg` });
    expect(releaseAppIds({ items: [logo(1), logo(1), { name: 'no logo' }, logo(3)] })).toEqual(['1', '3']);
    expect(releaseAppIds({})).toEqual([]);
  });
  it('ფაქტები მაღაზიიდან გადმოდის ტექსტად', () => {
    const f = releaseFinding(app(), '10', new Date('2026-12-09T08:00:00Z'));
    expect(f).toMatchObject({ id: 'n-rel-10', kind: 'news', topic: 'release', source: 'Steam', game: 'Deeper Still', url: 'https://store.steampowered.com/app/10/', popularity: 420, date: '2026-12-09T08:00:00.000Z' });
    expect(f.text).toBe('Released: Dec 5, 2026. Developer: Dev Co. Publisher: Pub Co. Genres: Action, Indie. Platforms: Windows, Linux. Price: $19.99. About: Dig down .');
  });
  it('გამოუსვლელი, დემო, DLC და მხოლოდ ზრდასრულთათვის არ გადის', () => {
    expect(releaseFinding(app({ release_date: { coming_soon: true, date: 'Q1 2027' } }), '10')).toBe(null);
    expect(releaseFinding(app({ name: 'Deeper Still Demo' }), '10')).toBe(null);
    expect(releaseFinding(app({ type: 'dlc' }), '10')).toBe(null);
    expect(releaseFinding(app({ content_descriptors: { ids: [1, 3] } }), '10')).toBe(null);
    expect(releaseFinding({ 10: { success: false } }, '10')).toBe(null);
  });
  it('უფასო თამაში', () => expect(releaseFinding(app({ is_free: true, price_overview: undefined }), '10').text).toMatch(/Price: free to play\./));
});

describe('ქართული ტექსტის შემოწმება', () => {
  const f = { id: 'n-1', kind: 'news', topic: 'piracy', source: 'DSOGaming', game: 'DSOGaming', title: 'EA Has Removed Denuvo From Star Wars: Battlefront 1 & 2', text: 'EA removed the anti-tamper tech from both games on December 8.', url: 'https://www.dsogaming.com/x', date: '2026-12-08T10:00:00.000Z' };
  const good = () => ({ title: 'EA-მ Star Wars: Battlefront-ის ორ თამაშს Denuvo მოხსნა', summary: 'დაცვა ორივე თამაშიდან 8 დეკემბერს მოიხსნა.', body: 'EA-მ Star Wars: Battlefront 1 და 2-დან Denuvo-ს დაცვა მოხსნა. ცვლილება 8 დეკემბერს შევიდა.', tags: ['Denuvo', 'EA'],
    titleEn: 'EA removes Denuvo from two Star Wars: Battlefront games', summaryEn: 'The protection was removed from both games on 8 December.', bodyEn: 'EA has removed Denuvo protection from Star Wars: Battlefront 1 and 2.\n\nThe change went live on 8 December.' });
  it('HTML, Markdown-ის ბმული და კოდის ნიშნები ტექსტში არ გადის (ამბავს ადამიანი არ კითხულობს)', () => {
    for (const bad of ['<img src=x onerror=run()>', '<script>run()</script>', '[დააჭირე](javascript:run())', '![ა](x)', '[ა]: javascript:run()', '`run()`']) {
      expect(checkNewsText(f, { ...good(), body: good().body + ' ' + bad }).join(), bad).toMatch(/HTML/);
    }
    expect(checkNewsText(f, { ...good(), title: 'EA-მ <b>Denuvo</b> მოხსნა' }).join()).toMatch(/HTML/);
    expect(checkNewsText(f, { ...good(), game: '<svg onload=run()>' }).join()).toMatch(/HTML/);
    expect(checkNewsText(f, { ...good(), bodyEn: good().bodyEn + ' [click](javascript:run())' }).join()).toMatch(/HTML/);
  });
  it('ინგლისური ვერსია სავალდებულოა: ინგლისურად, ქართული ასოების, ბმულის და ზედმეტი რიცხვის გარეშე', () => {
    for (const k of ['titleEn', 'summaryEn', 'bodyEn']) expect(checkNewsText(f, { ...good(), [k]: undefined }).join(), k).toMatch(new RegExp(`${k} აკლია`));
    expect(checkNewsText(f, { ...good(), titleEn: 'EA-მ Denuvo მოხსნა' }).join()).toMatch(/titleEn: ინგლისურად/);
    expect(checkNewsText(f, { ...good(), summaryEn: 'Amazing news!' }).join()).toMatch(/summaryEn: შეფასება/);
    expect(checkNewsText(f, { ...good(), bodyEn: 'Sales rose by 40 percent.\n\nMore later.' }).join()).toMatch(/ინგლისურში რიცხვი წყაროში არ წერია: 40/);
    expect(checkNewsText(f, { ...good(), bodyEn: 'Get it at www.example.net.\n\nMore later.' }).join()).toMatch(/ბმული ან საიტის მისამართი/);
  });
  it('წყაროს ბმული მხოლოდ https: სხვა სქემით ამბავი არც აირჩევა და არც ჩაიწერება', () => {
    expect(() => newsMarkdown({ ...f, url: 'javascript:run()' }, good())).toThrow(/https/);
    expect(pick([item('Studio ships a big patch today', { url: 'javascript:run()', topic: 'world' })])).toEqual([]);
  });
  it('სწორი ტექსტი გადის; გამოტოვებას მიზეზი სჭირდება', () => {
    expect(checkNewsText(f, good())).toEqual([]);
    expect(checkNewsText(f, { skip: true, reason: 'თამაშების ამბავი არ არის' })).toEqual([]);
    expect(checkNewsText(f, { skip: true }).join()).toMatch(/reason/);
    expect(checkNewsText(f, null).join()).toMatch(/ტექსტი ჯერ არ არის/);
  });
  it('რიცხვი, რომელიც წყაროში არ წერია, ვარდება', () => {
    const t = good(); t.body += ' გაყიდვები 40 პროცენტით გაიზარდა.';
    expect(checkNewsText(f, t).join()).toMatch(/რიცხვი წყაროში არ წერია: 40/);
  });
  it('ბმული ან საიტის მისამართი ტექსტში არ გადის', () => {
    for (const bad of ['გადმოწერა: https://example.com/crack', 'იხილე www.example.net', 'გატეხილი ვერსია დევს cs.rin.ru-ზე']) {
      const t = good(); t.body = `EA-მ დაცვა მოხსნა. ${bad}`;
      expect(checkNewsText(f, t).join(), bad).toMatch(/ბმული ან საიტის მისამართი/);
    }
  });
  it('შეფასება და ძახილი ვარდება', () => {
    const t = good(); t.title = 'საუკეთესო ამბავი: Denuvo მოიხსნა!';
    expect(checkNewsText(f, t).join()).toMatch(/შეფასება ან ძახილის ნიშანი/);
  });
});

describe('საიტის ფაილი', () => {
  const f = { id: 'n-1', kind: 'news', topic: 'piracy', source: 'DSOGaming', game: 'DSOGaming', title: 'EA Has Removed Denuvo', text: '', url: 'https://www.dsogaming.com/x', date: '2026-12-08T10:00:00.000Z' };
  const t = { title: 'EA-მ Denuvo მოხსნა', summary: 'დაცვა მოიხსნა.', body: 'EA-მ დაცვა მოხსნა.\n', tags: ['Denuvo', 'EA', 'DRM', 'ზედმეტი'], titleEn: 'EA removes Denuvo', summaryEn: 'The protection is gone.', bodyEn: 'EA removed the protection.\n\nThat is all.\n' };
  it('თემა, წყარო და AI ნიშანი ყოველთვის წერია; დრაფტი არ არის', () => {
    const md = newsMarkdown(f, t);
    expect(md).toContain('topic: "piracy"');
    expect(md).toContain('ai: true');
    expect(md).toContain('sourceName: "DSOGaming"');
    expect(md).toContain('sourceUrl: "https://www.dsogaming.com/x"');
    expect(md).toContain('draft: false');
    expect(md).toContain('tags: ["Denuvo","EA","DRM"]');
    expect(md.endsWith('EA-მ დაცვა მოხსნა.\n')).toBe(true);
    // ინგლისური სათაური და შეჯამება frontmatter-შია, ტექსტი ცალკე ფაილში (src/content/en/news/<იგივე სახელი>).
    expect(md).toContain('titleEn: "EA removes Denuvo"\nsummaryEn: "The protection is gone."');
    expect(md).not.toContain('EA removed the protection.');
    expect(englishBody(t)).toBe('EA removed the protection.\n\nThat is all.\n');
    expect(englishBody({ ...t, bodyEn: '  ' })).toBe(null);
  });
  it('ფაილის სახელი: თარიღი და სათაური; გამოსვლაზე თამაშის სახელი; დაკავებულს რიცხვი ემატება', () => {
    expect(newsFileName(f)).toBe('2026-12-08-ea-has-removed-denuvo.md');
    expect(newsFileName(f, new Set(['2026-12-08-ea-has-removed-denuvo.md']))).toBe('2026-12-08-ea-has-removed-denuvo-2.md');
    expect(newsFileName({ ...f, topic: 'release', game: 'Deeper Still', title: 'Deeper Still released on Steam' })).toBe('2026-12-08-deeper-still.md');
  });
});

describe('წყაროები, პარამეტრები და რევიუ', () => {
  const sources = JSON.parse(fs.readFileSync(new URL('../../scripts/news-agent-sources.json', import.meta.url), 'utf8'));
  const config = JSON.parse(fs.readFileSync(new URL('../../agents/config.json', import.meta.url), 'utf8')).news;
  it('ყოველ წყაროს აქვს სახელი, https მისამართი და თემა', () => {
    expect(sources.length).toBeGreaterThan(3);
    for (const s of sources) { expect(s.name).toBeTruthy(); expect(s.url).toMatch(/^https:\/\//); expect(['world', 'piracy', 'tech']).toContain(s.topic); }
    expect(new Set(sources.map((s) => s.url)).size).toBe(sources.length);
  });
  it('პარამეტრებში ყველა თემა ირთვება და ითიშება', () => {
    for (const k of ['enabled', 'world', 'releases', 'piracy']) expect(typeof config[k], k).toBe('boolean');
    for (const k of ['days', 'maxWorld', 'maxReleases', 'maxPiracy']) expect(Number.isInteger(config[k]), k).toBe(true);
    expect(TOPICS).toEqual(['world', 'release', 'piracy']);
  });
  it('გადამმოწმებელს ეკითხება სიზუსტეს და იმას, რომ ტექსტი პირატობას არ ასწავლის', () => {
    expect(Object.keys(QUESTIONS.news)).toEqual(['faithful', 'neutral', 'relevant', 'harmless']);
  });
});

describe('პლატფორმის სახელი ბმული არ არის', () => {
  it('itch.io-ს ხსენება გადის', () => {
    const f = { id: 'n-2', kind: 'news', topic: 'world', source: 'PC Gamer', game: 'PC Gamer', title: 'itch.io changes its payout rules', text: 'The store itch.io updated payouts.', url: 'https://example.com/a', date: '2026-12-08T10:00:00.000Z' };
    expect(checkNewsText(f, { title: 'itch.io-მ გადახდის წესები შეცვალა', summary: 'მაღაზიამ გადახდის წესები განაახლა.', body: 'itch.io-მ დეველოპერებისთვის გადახდის წესები განაახლა.', tags: ['itch.io'], titleEn: 'itch.io changes its payout rules', summaryEn: 'The store updated its payout rules.', bodyEn: 'itch.io has updated its payout rules for developers.' })).toEqual([]);
  });
});

describe('სურათი', () => {
  it('og:image ორივე რიგით იკითხება; არა-https და საეჭვო მისამართი არ გადის', async () => {
    const { ogImage, safeImage, withImage } = await import('../../scripts/lib/news.mjs');
    expect(ogImage('<meta property="og:image" content="https://cdn.example.com/a.jpg?w=1200&amp;h=630">')).toBe('https://cdn.example.com/a.jpg?w=1200&h=630');
    expect(ogImage('<meta content="https://cdn.example.com/b.png" name="twitter:image" />')).toBe('https://cdn.example.com/b.png');
    expect(ogImage('<meta property="og:image" content="http://cdn.example.com/a.jpg">')).toBe(undefined);
    expect(ogImage('<meta property="og:title" content="https://cdn.example.com/a.jpg">')).toBe(undefined);
    expect(ogImage('<p>no meta</p>')).toBe(undefined);
    for (const bad of ['javascript:alert(1)', 'https://x.com/a.jpg" onerror="x', 'https://x.com/a b.jpg', 'data:image/png;base64,AAAA', '', null]) expect(safeImage(bad), String(bad)).toBe(undefined);
    const md = '---\ntitle: "x"\nsourceUrl: "https://e.com/a"\ndraft: false\n---\n\nტექსტი\n';
    const out = withImage(md, 'https://cdn.example.com/a.jpg');
    expect(out).toContain('image: "https://cdn.example.com/a.jpg"\ndraft: false');
    expect(withImage(out, 'https://cdn.example.com/other.jpg')).toBe(out);
    expect(withImage(md, 'http://insecure.example.com/a.jpg')).toBe(md);
  });
  it('ამბის ფაილში სურათი იწერება მხოლოდ მაშინ, როცა არის', async () => {
    const { newsMarkdown } = await import('../../scripts/lib/news.mjs');
    const f = { topic: 'world', source: 'VGC', url: 'https://e.com/a', date: '2026-12-08T10:00:00.000Z' };
    const t = { title: 'სათაური', summary: 'შეჯამება', body: 'ტექსტი', tags: ['a'], titleEn: 'Title', summaryEn: 'Summary', bodyEn: 'Text' };
    expect(newsMarkdown({ ...f, image: 'https://cdn.example.com/a.jpg' }, t)).toContain('image: "https://cdn.example.com/a.jpg"');
    expect(newsMarkdown(f, t)).not.toContain('image:');
  });
  it('ფიდში ჩადებული სურათი: media:content ან ტექსტის პირველი img', async () => {
    const { feedImages } = await import('../../scripts/lib/feed.mjs');
    const xml = `<rss xmlns:media="http://search.yahoo.com/mrss/" xmlns:content="c"><channel>
      <item><link>https://e.com/1</link><media:content url="https://cdn.e.com/1.jpg" type="image/jpeg"/></item>
      <item><link>https://e.com/2</link><content:encoded><![CDATA[<p><img class="x" src="https://cdn.e.com/2.jpg"></p>]]></content:encoded></item>
      <item><link>https://e.com/3</link><description>no image</description></item>
      <item><link>https://e.com/4</link><enclosure url="https://cdn.e.com/4.mp3" type="audio/mpeg"/></item>
    </channel></rss>`;
    expect([...feedImages(xml)]).toEqual([['https://e.com/1', 'https://cdn.e.com/1.jpg'], ['https://e.com/2', 'https://cdn.e.com/2.jpg']]);
  });
});

describe('სურათის მოხსნა', () => {
  it('მხოლოდ image ხაზი იშლება', async () => {
    const { withImage, withoutImage } = await import('../../scripts/lib/news.mjs');
    const md = '---\ntitle: "x"\nsourceUrl: "https://e.com/a"\ndraft: false\n---\n\nტექსტი\n';
    expect(withoutImage(withImage(md, 'https://cdn.example.com/a.jpg'))).toBe(md);
    expect(withoutImage(md)).toBe(md);
  });
});

describe('პირატობის ამოცნობა: ორაზროვანი სიტყვები', () => {
  const world = { name: 'GameSpot', topic: 'world' }; const tech = { name: "Tom's Hardware", topic: 'tech' };
  const it2 = (title, description = '') => ({ title, description });
  it('მეკობრეების თამაში, კორპუსის სახელი და ემულატორის განახლება პირატობა არ არის', async () => {
    const { topicOf } = await import('../../scripts/lib/news.mjs');
    expect(topicOf(it2('Skull and Bones is free this week', 'Set in the golden age of piracy, wage naval war.'), world)).toBe('world');
    expect(topicOf(it2('Fractal Design unveils Torrent 2 with two massive 200 mm fans'), world)).toBe('world');
    expect(topicOf(it2('PS2 emulation comes to Apple TV 4K'), world)).toBe('world');
    expect(topicOf(it2('Injustice 3 may have leaked early'), world)).toBe('world');
  });
  it('სამართლებრივ კონტექსტში იგივე სიტყვები პირატობაა', async () => {
    const { topicOf } = await import('../../scripts/lib/news.mjs');
    expect(topicOf(it2('Nintendo files lawsuit against Switch emulator developers'), world)).toBe('piracy');
    expect(topicOf(it2('Fan remake taken down after copyright claim'), world)).toBe('piracy');
    expect(topicOf(it2('Denuvo removed from another game'), world)).toBe('piracy');
  });
  it('ზოგადი ტექნიკის გამოცემიდან მხოლოდ თამაშების პირატობა მოდის', async () => {
    const { topicOf } = await import('../../scripts/lib/news.mjs');
    expect(topicOf(it2('New GPU breaks benchmark records'), tech)).toBe(null);
    expect(topicOf(it2('CEO admitted authorizing torrenting of books, lawsuit claims'), tech)).toBe(null);
    expect(topicOf(it2('Indie dev fights piracy by making pirated copies of the game brutally difficult'), tech)).toBe('piracy');
  });
});

describe('სტატიის ტექსტი, სიღრმე და თამაშის ბმული', () => {
  it('სტატიიდან მხოლოდ აბზაცები; მენიუ, სკრიპტი და მოკლე ხაზები არა', async () => {
    const { articleText } = await import('../../scripts/lib/news.mjs');
    const long = 'Rockstar confirmed that the online mode will arrive later than the single player campaign, according to the report.';
    const html = `<nav><p>${long} NAV</p></nav><article><p>By Someone</p><p>${long}</p><script>var p = "<p>${long} SCRIPT</p>"</script><figure><figcaption><p>${long} CAPTION</p></figcaption></figure><p>Second <b>paragraph</b> &amp; more details about the release window and the platforms it targets.</p></article><p>${long} OUTSIDE</p>`;
    const t = articleText(html);
    expect(t.split('\n\n')).toHaveLength(2);
    expect(t).toContain('Second paragraph & more details');
    for (const bad of ['NAV', 'SCRIPT', 'CAPTION', 'OUTSIDE', 'By Someone', '<']) expect(t).not.toContain(bad);
    expect(articleText('')).toBe('');
    expect(articleText(`<p>${'x'.repeat(100)}</p><p>${'y'.repeat(100)}</p>`, 150).length).toBe(100);
  });
  it('Steam-ზე მხოლოდ ზუსტი სახელი ითვლება', async () => {
    const { storeMatch } = await import('../../scripts/lib/news.mjs');
    const json = { items: [{ type: 'app', id: 11, name: 'Hades II Soundtrack' }, { type: 'app', id: 12, name: 'Hades II' }, { type: 'bundle', id: 13, name: 'Hades II' }] };
    expect(storeMatch(json, 'hades ii')).toEqual({ name: 'Hades II', url: 'https://store.steampowered.com/app/12/' });
    expect(storeMatch(json, 'Hades')).toBe(null);
    expect(storeMatch({}, 'Hades II')).toBe(null);
    expect(storeMatch(json, '')).toBe(null);
  });
  it('ვრცელი წყაროდან მოკლე ამბავი არ გადის; თარგმანის სიგრძეც არა; game წყაროში უნდა ეწეროს', async () => {
    const { checkDepth, newsMarkdown } = await import('../../scripts/lib/news.mjs');
    const f = { topic: 'world', title: 'Hades II sells 5 million', text: 'Supergiant said Hades II sold well. '.repeat(60) };
    expect(checkDepth(f, { body: 'მოკლე ტექსტი.' }).join()).toMatch(/3-5 აბზაცი/);
    const body = ['პირველი აბზაცი. '.repeat(18), 'მეორე აბზაცი. '.repeat(18), 'მესამე აბზაცი. '.repeat(18)].join('\n\n');
    const bodyEn = ['First paragraph. '.repeat(10), 'Second paragraph. '.repeat(10)].join('\n\n');
    expect(checkDepth(f, { body, bodyEn, game: 'Hades II' })).toEqual([]);
    expect(checkDepth(f, { body, bodyEn: 'One paragraph only.', game: 'Hades II' }).join()).toMatch(/bodyEn: .*2-3 აბზაცი/);
    expect(checkDepth(f, { body, bodyEn: [bodyEn, bodyEn].join('\n\n'), game: 'Hades II' }).join()).toMatch(/bodyEn/);
    expect(checkDepth(f, { body, bodyEn, game: 'Elden Ring' }).join()).toMatch(/წყაროში არ წერია/);
    expect(checkDepth(f, { body: 'გ'.repeat(1400) + '\n\nა\n\nბ' }).join()).toMatch(/თარგმანი/);
    expect(checkDepth({ ...f, text: 'Short excerpt.' }, { body: 'ორი წინადადება. მეტი არ წერია.' })).toEqual([]);
    expect(checkDepth(f, { skip: true, reason: 'x' })).toEqual([]);
    const md = newsMarkdown({ ...f, date: '2026-12-08T10:00:00.000Z', source: 'Eurogamer', url: 'https://e.com/a', gameLink: { name: 'Hades II', url: 'https://store.steampowered.com/app/12/' } }, { title: 'სათაური', summary: 'მოკლედ', body, tags: ['Hades II'], titleEn: 'Title', summaryEn: 'Short', bodyEn });
    expect(md).toContain('gameName: "Hades II"'); expect(md).toContain('gameUrl: "https://store.steampowered.com/app/12/"');
  });
});

describe('მხოლოდ წაკითხვადი სტატია', () => {
  const long = 'x'.repeat(MIN_SOURCE);
  it('რაც არ იკითხება, გამოტოვებულია და ლიმიტი შემდეგი ამბით ივსება', async () => {
    const items = [
      item('FromSoftware reveals Armored Core sequel tonight', { source: 'VGC', topic: 'world' }),
      item('Armored Core sequel revealed by FromSoftware studio', { source: 'PC Gamer', topic: 'world', date: new Date('2026-12-09T09:00:00Z') }),
      item('Capcom confirms Resident Evil Veronica remake date', { source: 'Gematsu', topic: 'world', date: new Date('2026-12-09T08:00:00Z') }),
    ];
    let blocked = null;
    const { findings, thin } = await pickReadable(items, { limits: { world: 2 } }, async (f) => {
      if (/Armored/.test(f.title) && (blocked === null || blocked === f.source)) { blocked = f.source; return ''; }
      return long;
    });
    expect(thin.map((f) => f.source)).toEqual([blocked]);
    // იგივე ამბავი სხვა გამოცემიდან, რომელიც იკითხება, ადგილს იკავებს.
    expect(findings.map((f) => f.source).sort()).toEqual(['Gematsu', blocked === 'VGC' ? 'PC Gamer' : 'VGC'].sort());
    expect(findings.every((f) => f.text.length >= MIN_SOURCE)).toBe(true);
  });
  it('თუ არაფერი იკითხება, ცარიელია და არ ტრიალებს უსასრულოდ', async () => {
    const items = Array.from({ length: 12 }, (_x, i) => item(`Unique headline number ${i} about studio alpha${i} beta${i} gamma${i}`, { topic: 'world' }));
    const { findings, thin } = await pickReadable(items, { limits: { world: 2 } }, async () => '');
    expect(findings).toEqual([]);
    expect(thin.length).toBeLessThanOrEqual(8);
  });
});
