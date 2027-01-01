// კვირეული მეთვალყურე: ამოწმებს მაღაზიებში (Steam, Google Play, itch.io) იმ სტუდიებს და თამაშებს, რომლებიც უკვე კატალოგშია.
// AI-ს არ იყენებს. პოულობს: ახალ თამაშებს იმავე დეველოპერისგან, გამოსულ თამაშებს, გამქრალ გვერდებს, დეველოპერის განცხადებებს.
//
//   node scripts/watch-catalog.mjs scan         ამოწმებს მაღაზიას და წერს agents/watch/findings.json-ს
//   node scripts/watch-catalog.mjs check        ამოწმებს აგენტის დაწერილ ქართულ ტექსტებს (agents/watch/texts/)
//   node scripts/watch-catalog.mjs for-review   ნაპოვნი + ტექსტი + კითხვები გადამმოწმებლისთვის
//   node scripts/watch-catalog.mjs apply        წერს საიტის ფაილებს: სტატუსის ცვლილებები პირდაპირ, თამაშები და სიახლეები მხოლოდ დადებითი რევიუთი
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { steamAppId } from './lib/stats.mjs';
import { searchAppIds, steamGame, sharesDeveloper, judgeNames, nameVariants, contactsOf, steamContacts, steamNews, checkText, gameFile, gameSlug, setStatus, newsDraft, studioSteamApps, gameKey, addRejection, dropRejection, rejectedForGood, activeReturns, rejectProblems, rejectReasons, withRetry } from './lib/watch.mjs';
import { QUESTIONS, fingerprint, reviewProblems } from './lib/review.mjs';
import { placeGame, dropOwnDemos } from './lib/one-card.mjs';
import { storePage } from '../src/lib/game-rules.js';
import { storeKey, sameGame, findingId, studioStorePages, studioGameLinks, playUrl, playDeveloperApps, playGame, itchProfileGames, itchGame } from './lib/stores.mjs';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const GAMES = path.join(root, 'src/content/games');
const STUDIOS = path.join(root, 'src/content/studios');
const NEWS = path.join(root, 'src/content/news');
const BOX = path.join(root, 'agents/watch');
const FINDINGS = path.join(BOX, 'findings.json');
const SEEN = path.join(BOX, 'seen.json');
const REJECTED = path.join(BOX, 'rejected.json'); // თამაშები, რომლებსაც გადამმოწმებელმა უარი უთხრა
const RETURNED = path.join(BOX, 'returned.json'); // რა დააბრუნა ან დაადასტურა ადმინმა /admin/games/-ზე (scripts/game-control.mjs წერს)
const OTHERS = path.join(BOX, 'other-names.json'); // სახელები, რომლებზეც გადაწყდა, რომ სტუდიის არ არის: აღარ ვკითხულობთ
const TEXTS = path.join(BOX, 'texts');
const REVIEWS = path.join(BOX, 'reviews');
const config = JSON.parse(fs.readFileSync(path.join(root, 'agents/config.json'), 'utf8')).watch;
const [cmd] = process.argv.slice(2);
const today = new Date().toISOString().slice(0, 10);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const readJson = (f, fallback) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return fallback; } };
const fm = (file, k) => { const v = fs.readFileSync(file, 'utf8').match(new RegExp(`^${k}:\\s*(.+?)\\s*$`, 'm'))?.[1]; try { return v && JSON.parse(v); } catch { return v; } };

async function getJson(url, tries = 3) {
  const res = await fetch(url, { headers: { 'user-agent': 'Mozilla/5.0 (compatible; ggi-watch)', accept: 'application/json' }, signal: AbortSignal.timeout(20000) });
  // Steam ბევრ მოთხოვნაზე ცოტა ხნით გვაჩერებს: ვიცდით და თავიდან ვცდით, თორემ სიის ბოლო სტუდიები შეუმოწმებელი რჩება.
  if (res.status === 429 && tries > 1) { await sleep(30000); return getJson(url, tries - 1); }
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return JSON.parse(await res.text());
}

// Google Play და itch.io: მზა API არ აქვთ, ვკითხულობთ გვერდს. status 404 = გვერდი აღარ არსებობს.
async function getPage(url) {
  const res = await fetch(url, { headers: { 'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36', 'accept-language': 'en-US,en;q=0.9' }, signal: AbortSignal.timeout(25000) });
  if (res.status === 404) return { status: 404, html: '' };
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return { status: 200, html: await res.text() };
}
const playPage = (pkg, gl) => getPage(`${playUrl(pkg)}&hl=en&gl=${gl}`);
const MAX_NEW_PER_STUDIO = 5; // ერთ გაშვებაზე ერთი სტუდიიდან: დიდი გამომცემელი კატალოგს არ უნდა ავსებდეს

// ადამიანისთვის: სახელი ფაქტებით, რომ ბრმად არ დაადასტუროს. ეს ტექსტი საჯარო PR-ში ხვდება: პირადი მეილიდან მხოლოდ დომენი ჩანს.
const aliasLine = (a) => `${a.studioName} ← „${a.developer}“: წერია თამაშზე ${(a.games ?? []).join(', ')}; ამ სახელით Steam-ზე სულ ${a.total ?? '?'}; საკონტაქტო: ${a.contacts?.map((c) => c.replace(/^.*@/, '@')).join(', ') || 'არ წერია'}`;
const list = (p) => p.map((x) => `    - ${x}`).join('\n');
const items = (f) => [...f.newGames, ...f.news];
// მაღაზიის ჟანრი საიტის სიაში არ იყო (siteGenre, scripts/lib/stores.mjs): ბარათზე Indie წერია და ადამიანმა უნდა ნახოს.
const indieLine = (n) => `${n.facts.name}: მაღაზიაში ჟანრი „${n.facts.shopGenre}“, საიტზე Indie (${n.facts.storeUrl})`;

if (cmd === 'scan') {
  if (!config.enabled) { console.log('მეთვალყურე პარამეტრებში გამორთულია (watch.enabled).'); process.exit(0); }
  const seen = readJson(SEEN, { news: [], games: [] });
  const rejected = readJson(REJECTED, []);
  const owner = readJson(RETURNED, {});
  const returns = activeReturns(owner.games, rejected); // ადმინმა დააბრუნა: თავიდან მოწმდება, მფლობელობის კითხვის გარეშე
  const blockedForGood = new Set(rejectedForGood(rejected, owner.games));
  const handled = new Set([...seen.games, ...blockedForGood]); // უკვე გადაწყვეტილი: დამატებული ან საბოლოოდ უარყოფილი
  const aliases = (studio) => [...(config.developerAliases?.[studio] ?? []), ...(owner.names ?? []).filter((n) => n.studio === studio).map((n) => n.developer)];
  const studios = new Map(fs.readdirSync(STUDIOS).filter((f) => f.endsWith('.md')).map((f) => [f.slice(0, -3), fm(path.join(STUDIOS, f), 'name')]));
  const games = fs.readdirSync(GAMES).filter((f) => f.endsWith('.md')).map((f) => {
    const file = path.join(GAMES, f);
    return { slug: f.slice(0, -3), name: fm(file, 'name'), studio: fm(file, 'studio'), status: fm(file, 'status'), edition: fm(file, 'edition') ?? null, auto: /ავტომატური შემოწმება$/.test(fm(file, 'source') ?? ''), appId: steamAppId(fm(file, 'storeUrl')), storeUrl: fm(file, 'storeUrl'), key: storeKey(fm(file, 'storeUrl')) };
  });
  const inCatalog = new Set(games.map((g) => g.appId).filter(Boolean));
  const known = new Set(games.map((g) => g.key).filter(Boolean));
  const out = { date: today, statusChanges: [], deadPages: [], newGames: [], news: [], aliasesToConfirm: [], wrongDeveloper: [], noText: [], sameGame: [], unreadable: [] };
  // აღწერის გარეშე თამაშზე ტექსტი გამოგონილი ან უშინაარსო იქნებოდა: ის AI-სთან არ მიდის და თავისით დაბრუნდება, როცა მაღაზიაში აღწერა გაჩნდება.
  const offer = (n) => {
    // ერთი თამაში, ერთი ბარათი: სხვა მაღაზიის იგივე თამაში და თამაშის დემო მეორე ბარათს არ ქმნის (scripts/lib/one-card.mjs).
    const place = placeGame(n, { games, rejected: rejected.filter((x) => blockedForGood.has(x.key)) });
    if (place.skip) { if (!out.sameGame.some((x) => x.url === n.facts.storeUrl)) out.sameGame.push({ studio: n.studio, name: n.facts.name, url: n.facts.storeUrl, why: place.skip }); return false; }
    if (place.replaces) n = { ...n, replaces: place.replaces };
    if (n.facts.summaryEn) { out.newGames.push(withRetry(n, rejected)); return true; }
    if (!out.noText.some((x) => x.url === n.facts.storeUrl)) out.noText.push({ studio: n.studio, name: n.facts.name, url: n.facts.storeUrl });
    return false;
  };
  const devs = new Map(); // სტუდია → მისი უკვე ცნობილი თამაშები Steam-ზე: [{ name, developers, publishers, contacts }]
  const others = readJson(OTHERS, {});
  const note = (studio, json, id, facts) => devs.set(studio, [...(devs.get(studio) ?? []), { name: facts.name, developers: facts.developers, publishers: json[id].data.publishers ?? [], contacts: steamContacts(json, id) }]);

  for (const g of games.filter((x) => x.appId)) {
    try {
      const json = await getJson(`https://store.steampowered.com/api/appdetails?appids=${g.appId}&cc=us&l=english`);
      if (json?.[g.appId]?.success === false) { out.deadPages.push({ game: g.slug, name: g.name, url: `https://store.steampowered.com/app/${g.appId}/` }); continue; }
      const facts = steamGame(json, g.appId);
      if (!facts) continue;
      if (g.studio && studios.has(g.studio)) note(g.studio, json, g.appId, facts);
      if (config.statusChanges && g.status !== 'released' && facts.status === 'released') out.statusChanges.push({ game: g.slug, name: g.name, from: g.status, to: 'released', released: facts.released, url: facts.storeUrl });
      if (config.news) {
        await sleep(300);
        const news = await getJson(`https://api.steampowered.com/ISteamNews/GetNewsForApp/v2/?appid=${g.appId}&count=5&maxlength=1500`);
        for (const n of steamNews(news, { since: Date.now() - config.newsDays * 864e5, seen: seen.news })) out.news.push({ id: `news-${n.gid}`, kind: 'news', studio: g.studio ?? null, game: g.name, gameSlug: g.slug, ...n });
      }
    } catch (err) { out.unreadable.push(`${g.slug}: ${err.message}`); }
    await sleep(400);
  }
  out.news = out.news.sort((a, b) => b.date.localeCompare(a.date)).slice(0, config.maxNewsPerRun);

  if (config.newGames) {
    // ადმინის დაბრუნებული თამაშები: პირდაპირ თავისი გვერდიდან, სახელების შედარების გარეშე.
    for (const r of returns.filter((x) => studios.has(x.studio) && !known.has(x.key) && !inCatalog.has(x.key))) {
      try {
        await sleep(400);
        const facts = /^\d+$/.test(r.key) ? steamGame(await getJson(`https://store.steampowered.com/api/appdetails?appids=${r.key}&cc=us&l=english`), r.key)
          : r.key.startsWith('gp:') ? playGame((await playPage(r.key.slice(3), 'US')).html, r.key.slice(3))
            : itchGame((await getPage(storePage(r.key))).html, storePage(r.key));
        if (!facts) { out.unreadable.push(`${r.studio}: დაბრუნებული თამაში ვერ წაიკითხა ან თამაში არ არის: ${storePage(r.key)}`); continue; }
        if (facts.appId) inCatalog.add(facts.appId);
        offer({ id: facts.key ? findingId(facts.key) : `game-${r.key}`, kind: 'game', studio: r.studio, studioName: studios.get(r.studio),
          matchedDeveloper: rejected.find((x) => x.key === r.key)?.matched ?? facts.developers[0] ?? '', ownerConfirmed: 'საიტის ადმინმა დაადასტურა, რომ თამაში ამ სტუდიისაა', returnedAt: r.at, facts });
      } catch (err) { out.unreadable.push(`${r.studio}: დაბრუნებული ${r.key}: ${err.message}`); }
    }
    // სტუდიის ფაილში ჩაწერილი Steam-ის თამაშის ბმული: სტუდია ამ ბმულით დადასტურდა, ამიტომ თამაში მისია, სახელების შედარების გარეშე.
    // ამის გარეშე აგენტის დამატებული სტუდია კატალოგში თამაშის გარეშე ჩანს.
    for (const studio of studios.keys()) {
      for (const id of studioSteamApps(fs.readFileSync(path.join(STUDIOS, `${studio}.md`), 'utf8')).filter((x) => !inCatalog.has(x) && !handled.has(x))) {
        try {
          await sleep(400);
          const json = await getJson(`https://store.steampowered.com/api/appdetails?appids=${id}&cc=us&l=english`);
          const facts = steamGame(json, id);
          if (!facts) continue;
          inCatalog.add(id);
          offer({ id: `game-${id}`, kind: 'game', studio, studioName: studios.get(studio), matchedDeveloper: 'სტუდიის ფაილში ჩაწერილი ბმული', facts });
          note(studio, json, id, facts);
        } catch (err) { out.unreadable.push(`${studio}: Steam ${id}: ${err.message}`); }
      }
    }
    const search = async (name) => searchAppIds(await getJson(`https://store.steampowered.com/search/results/?developer=${encodeURIComponent(name)}&ndl=1&json=1`));
    for (const [studio, theirs] of devs) {
      const studioName = studios.get(studio);
      const { own, ask, wrongDeveloper } = judgeNames(studioName, theirs, aliases(studio), others[studio]);
      for (const w of wrongDeveloper) for (const name of w.games) {
        const card = games.find((g) => g.studio === studio && g.name === name);
        if (card && fm(path.join(GAMES, `${card.slug}.md`), 'developer') === studioName) out.wrongDeveloper.push({ game: card.slug, name, developer: w.developer, studioName });
      }
      // სახელი, რომელიც სტუდიის სახელს არ ჰგავს და მის გვერდით არ წერია: ადამიანი წყვეტს, ოღონდ ფაქტებით ხელში.
      for (const a of ask) {
        try {
          await sleep(400);
          const total = (await search(a.developer)).length;
          out.aliasesToConfirm.push({ studio, studioName, developer: a.developer, games: a.games, total, contacts: [...new Set(theirs.filter((g) => a.games.includes(g.name)).flatMap((g) => g.contacts))] });
        } catch (err) { out.unreadable.push(`ძებნა ${a.developer}: ${err.message}`); }
      }
      // სტუდიის საკონტაქტო: მისი საიტი და იმ თამაშების გვერდები, რომლებზეც დეველოპერად თვითონ წერია.
      const mineContacts = new Set([...contactsOf(fm(path.join(STUDIOS, `${studio}.md`), 'website')), ...theirs.filter((g) => sharesDeveloper(g, own)).flatMap((g) => g.contacts)]);
      const sure = new Set([...own, ...(owner.names ?? []).filter((n) => n.studio === studio).map((n) => n.developer)]);
      // სახელის სხვა დაწერა („HappyBat Games“) ჯერ სტუდიისად არ ითვლება: თამაში მხოლოდ საერთო საკონტაქტოთი შემოდის, თორემ სხვა სტუდიაა მსგავსი სახელით.
      const guesses = nameVariants(studioName).filter((v) => ![...sure].some((s) => s.toLowerCase() === v.toLowerCase()) && !(others[studio] ?? []).some((o) => o.toLowerCase() === v.toLowerCase()));
      for (const name of [...sure, ...guesses]) {
        try {
          const ids = await search(name);
          for (const id of ids.filter((x) => !inCatalog.has(x) && !handled.has(x) && !out.newGames.some((n) => n.facts.appId === x))) {
            await sleep(400);
            const json = await getJson(`https://store.steampowered.com/api/appdetails?appids=${id}&cc=us&l=english`);
            const facts = steamGame(json, id);
            // ძებნა ზუსტი ფილტრი არ არის: თამაშს ვიღებთ მხოლოდ მაშინ, თუ მის გვერდზე დეველოპერად იგივე სახელი წერია.
            if (!facts || !sharesDeveloper(facts, [name])) continue;
            const contact = sure.has(name) ? null : steamContacts(json, id).find((c) => mineContacts.has(c));
            if (!sure.has(name) && !contact) continue;
            offer({ id: `game-${id}`, kind: 'game', studio, studioName, matchedDeveloper: name, ...(contact ? { sameContact: contact } : {}), facts });
          }
        } catch (err) { out.unreadable.push(`ძებნა ${name}: ${err.message}`); }
        await sleep(400);
      }
    }
  }
  // ── Google Play და itch.io ────────────────────────────────────────────────
  for (const g of games.filter((x) => /^(gp|itch):/.test(x.key ?? ''))) {
    try {
      if (g.key.startsWith('gp:')) {
        const pkg = g.key.slice(3);
        // Play 404-ს იმ ქვეყანაშიც აბრუნებს, სადაც აპი უბრალოდ არ იყიდება: გაქრობად ვთვლით მხოლოდ მაშინ, თუ არც აშშ-ში ჩანს და არც საქართველოში.
        if ((await playPage(pkg, 'US')).status === 404 && (await playPage(pkg, 'GE')).status === 404) out.deadPages.push({ game: g.slug, name: g.name, url: playUrl(pkg) });
      } else {
        const page = await getPage(g.storeUrl);
        if (page.status === 404) { out.deadPages.push({ game: g.slug, name: g.name, url: g.storeUrl }); continue; }
        const facts = itchGame(page.html, g.storeUrl);
        if (config.statusChanges && facts && g.status !== 'released' && facts.status === 'released') out.statusChanges.push({ game: g.slug, name: g.name, from: g.status, to: 'released', released: null, url: facts.storeUrl });
      }
    } catch (err) { out.unreadable.push(`${g.slug}: ${err.message}`); }
    await sleep(400);
  }
  if (config.newGames) {
    // ახალ თამაშს ვეძებთ სტუდიის საკუთარ გვერდზე (ბმული მის ფაილში წერია), თუნდაც კატალოგში მისი თამაში ჯერ არ იყოს.
    const fresh = (key) => !known.has(key) && !handled.has(key) && !out.newGames.some((n) => n.facts.key === key);
    // სტუდიის ფაილში ჩაწერილი თამაშის ბმული, როგორც Steam-ზე: თამაში მისია, თუნდაც კატალოგში მისი სხვა თამაში ჯერ არ იყოს.
    for (const studio of studios.keys()) {
      const mine = games.filter((g) => g.studio === studio && !g.edition).map((g) => g.name);
      for (const link of studioGameLinks(fs.readFileSync(path.join(STUDIOS, `${studio}.md`), 'utf8')).filter((l) => fresh(l.key))) {
        try {
          const pkg = link.key.startsWith('gp:') ? link.key.slice(3) : null;
          const url = pkg ? playUrl(pkg) : link.url;
          const page = pkg ? await playPage(pkg, 'US') : await getPage(url);
          if (page.status === 404) { out.unreadable.push(`${studio}: თამაშის გვერდი აღარ არის: ${url}`); continue; }
          const facts = pkg ? playGame(page.html, pkg) : itchGame(page.html, url);
          if (facts && ![...mine, ...out.newGames.filter((n) => n.studio === studio && !n.facts.edition).map((n) => n.facts.name)].some((n) => sameGame(n, facts.name))) offer({ id: findingId(facts.key), kind: 'game', studio, studioName: studios.get(studio), matchedDeveloper: 'სტუდიის ფაილში ჩაწერილი ბმული', facts });
        } catch (err) { out.unreadable.push(`${studio}: ${link.url}: ${err.message}`); }
        await sleep(400);
      }
    }
    for (const studio of studios.keys()) {
      const pagesOf = studioStorePages(fs.readFileSync(path.join(STUDIOS, `${studio}.md`), 'utf8'));
      let added = 0;
      const mine = games.filter((g) => g.studio === studio && !g.edition).map((g) => g.name);
      const add = (facts, page) => {
        // იგივე თამაში კატალოგში უკვე დევს სხვა მაღაზიის ბმულით: მეორე ბარათი არ იქმნება.
        if (mine.some((n) => sameGame(n, facts.name)) || out.newGames.some((n) => n.studio === studio && !n.facts.edition && sameGame(n.facts.name, facts.name))) return;
        if (offer({ id: findingId(facts.key), kind: 'game', studio, studioName: studios.get(studio), matchedDeveloper: page, facts })) added++;
      };
      for (const dev of pagesOf.play) {
        try {
          const page = await getPage(`${dev}${dev.includes('hl=') ? '' : '&hl=en&gl=US'}`);
          if (page.status === 404) { out.unreadable.push(`${studio}: დეველოპერის გვერდი აღარ არის: ${dev}`); continue; }
          for (const pkg of playDeveloperApps(page.html).filter((p) => fresh(`gp:${p}`))) {
            if (added >= MAX_NEW_PER_STUDIO) { out.unreadable.push(`${studio}: Google Play-ზე კიდევ არის ახალი თამაშები, შემდეგ გაშვებაზე`); break; }
            await sleep(400);
            const facts = playGame((await playPage(pkg, 'US')).html, pkg);
            if (facts) add(facts, dev);
          }
        } catch (err) { out.unreadable.push(`${studio} (Google Play): ${err.message}`); }
        await sleep(400);
      }
      for (const profile of pagesOf.itch) {
        try {
          const page = await getPage(profile);
          if (page.status === 404) { out.unreadable.push(`${studio}: itch.io-ს გვერდი აღარ არის: ${profile}`); continue; }
          for (const url of itchProfileGames(page.html, profile).filter((u) => fresh(storeKey(u)))) {
            if (added >= MAX_NEW_PER_STUDIO) { out.unreadable.push(`${studio}: itch.io-ზე კიდევ არის ახალი თამაშები, შემდეგ გაშვებაზე`); break; }
            await sleep(400);
            const facts = itchGame((await getPage(url)).html, url);
            if (facts) add(facts, profile);
          }
        } catch (err) { out.unreadable.push(`${studio} (itch.io): ${err.message}`); }
        await sleep(400);
      }
    }
  }
  // დემო, რომლის სრული თამაშიც ამავე გაშვებაში მოიძებნა, ცალკე აღარ მიდის.
  const once = dropOwnDemos(out.newGames);
  out.newGames = once.keep;
  for (const n of once.dropped) out.sameGame.push({ studio: n.studio, name: n.facts.name, url: n.facts.storeUrl, why: 'სრული თამაშიც ახლა ემატება' });
  fs.mkdirSync(BOX, { recursive: true });
  fs.writeFileSync(FINDINGS, JSON.stringify(out, null, 2) + '\n');
  console.log(`გამოვიდა: ${out.statusChanges.length} · გვერდი გაქრა: ${out.deadPages.length} · ახალი თამაში: ${out.newGames.length} · სიახლე: ${out.news.length} · ვერ წაიკითხა: ${out.unreadable.length}`);
  for (const s of out.statusChanges) console.log(`  გამოვიდა: ${s.name} (${s.released})`);
  for (const d of out.deadPages) console.log(`  გვერდი გაქრა: ${d.name} ${d.url}`);
  for (const n of out.newGames) console.log(`  ახალი თამაში (${n.facts.store ?? 'Steam'}): ${n.facts.name} — ${n.studioName} [${n.id}]${n.retry ? `\n    მეორე ცდა, უარის მიზეზი: ${n.retry.reason}` : ''}`);
  for (const n of out.newGames.filter((x) => x.facts.shopGenre)) console.log(`  ჟანრი საიტის სიაში არ არის: ${indieLine(n)}`);
  for (const n of out.noText) console.log(`  აღწერის გარეშე, გამოტოვებულია: ${n.name} — ${n.studio} ${n.url}`);
  for (const n of out.sameGame) console.log(`  მეორე ბარათი არ იქმნება: ${n.name} — ${n.studio} (${n.why})`);
  for (const a of out.aliasesToConfirm) console.log(`  დასადასტურებელი სახელი: ${aliasLine(a)}`);
  for (const w of out.wrongDeveloper) console.log(`  ბარათზე დეველოპერი გასასწორებელია: ${w.name} — Steam-ზე ${w.developer}, ${w.studioName} მხოლოდ გამომცემელია`);
  for (const n of out.news) console.log(`  სიახლე: ${n.game}: ${n.title} [${n.id}]`);
} else if (cmd === 'check' || cmd === 'for-review' || cmd === 'apply') {
  const f = readJson(FINDINGS, null);
  if (!f) { console.log('ჯერ scan გაუშვი.'); process.exit(1); }
  const seen = readJson(SEEN, { news: [], games: [] });
  const taken = new Set(fs.readdirSync(GAMES).map((x) => x.replace(/\.md$/, '')));
  let bad = 0, waiting = 0, done = 0, refused = 0;
  let rejected = readJson(REJECTED, []);
  const indie = []; // ჩაწერილი თამაშები, რომელთა ჟანრიც საიტის სიაში არ იყო
  if (cmd === 'apply') {
    for (const s of f.statusChanges) {
      const file = path.join(GAMES, `${s.game}.md`);
      fs.writeFileSync(file, setStatus(fs.readFileSync(file, 'utf8'), s.to));
      console.log(`✓ ${s.name}: ${s.from} → ${s.to}`);
    }
  }
  for (const it of items(f)) {
    const text = readJson(path.join(TEXTS, `${it.id}.json`), null);
    const problems = checkText(it, text);
    if (problems.length) { bad++; console.log(`✗ ${it.id}\n${list(problems)}`); continue; }
    const bundle = { finding: it, text };
    if (cmd === 'check') { console.log(`✓ ${it.id}${text.skip ? ` (გამოტოვებულია: ${text.reason})` : ''}`); continue; }
    if (cmd === 'for-review') { if (!text.skip) console.log(JSON.stringify({ id: it.id, sha: fingerprint(bundle), questions: QUESTIONS.watch, source: { ...it, retry: undefined }, ...(it.retry ? { reasonsNeeded: 2 } : {}), georgianText: text }, null, 1)); continue; }
    const clear = () => { fs.rmSync(path.join(TEXTS, `${it.id}.json`), { force: true }); fs.rmSync(path.join(REVIEWS, `${it.id}.json`), { force: true }); };
    const mark = () => { (it.kind === 'game' ? seen.games : seen.news).push(it.kind === 'game' ? gameKey(it.facts) : it.gid); clear(); };
    if (text.skip) { mark(); console.log(`– ${it.id}: გამოტოვებულია (${text.reason})`); continue; }
    const review = readJson(path.join(REVIEWS, `${it.id}.json`), null);
    // სიახლე, რომელსაც გადამმოწმებელმა უარი უთხრა, ყოველ კვირას თავიდან არ უნდა მოვიდეს.
    if (it.kind === 'news' && review?.verdict === 'no' && review.sha === fingerprint(bundle)) { mark(); console.log(`– ${it.id}: რევიუმ უარი უთხრა (${review.reason})`); continue; }
    // თამაში: ტექსტი იშლება, რომ თავიდან დაიწეროს; უარი ინიშნება, რომ მეორე უარის მერე აღარ მოვიდეს.
    if (it.kind === 'game' && review?.verdict === 'no' && review.sha === fingerprint(bundle)) {
      const missing = rejectProblems(it, review);
      if (missing.length) { waiting++; console.log(`⏸ ${it.id}\n${list(missing)}`); continue; }
      rejected = addRejection(rejected, it, review, today); clear(); refused++;
      console.log(`${it.retry ? '–' : '↻'} ${it.id}: ${it.retry ? 'რევიუმ მეორედაც უარი უთხრა, აღარ მოვა' : 'რევიუმ უარი უთხრა, შემდეგ scan-ზე თავიდან დაიწერება'} (${rejectReasons(review).map((x) => x.text).join(' / ')})`);
      continue;
    }
    const rp = reviewProblems('watch', bundle, review);
    if (rp.length) { waiting++; console.log(`⏸ ${it.id}\n${list(rp)}`); continue; }
    if (it.kind === 'game') {
      // დემოს ბარათი სრულ თამაშად იქცევა იმავე მისამართზე: რევიუები და ბმულები რჩება.
      const slug = it.replaces ?? gameSlug(it.facts.name, taken); taken.add(slug);
      const file = path.join(GAMES, `${slug}.md`);
      const added = it.replaces ? fm(file, 'added') ?? today : today;
      fs.writeFileSync(file, gameFile(it.facts, { slug: it.studio, name: it.studioName }, text.summary, added));
      rejected = dropRejection(rejected, it.facts);
      console.log(`✓ ${it.id} → src/content/games/${slug}.md`);
    } else {
      const d = newsDraft(it, text);
      fs.writeFileSync(path.join(NEWS, d.file), d.content);
      fs.mkdirSync(path.join(NEWS, '..', 'en', 'news'), { recursive: true });
      fs.writeFileSync(path.join(NEWS, '..', 'en', 'news', d.file), d.en); // ინგლისური ტექსტი (checkText ამოწმებს, რომ არის)
      console.log(`✓ ${it.id} → src/content/news/${d.file} (დრაფტი)`);
    }
    if (it.kind === 'game' && it.facts.shopGenre) indie.push(it);
    mark(); done++;
  }
  if (cmd === 'apply') {
    fs.writeFileSync(SEEN, JSON.stringify({ news: seen.news.slice(-2000), games: seen.games.slice(-2000) }, null, 2) + '\n');
    fs.writeFileSync(REJECTED, JSON.stringify(rejected, null, 2) + '\n');
    // ანგარიშისთვის ვტოვებთ მხოლოდ იმას, რაც ადამიანმა უნდა ნახოს; დანარჩენი შემდეგი scan-ით თავიდან მოიძებნება.
    fs.rmSync(FINDINGS);
    console.log(`\nჩაიწერა ${done}, სტატუსი შეიცვალა ${f.statusChanges.length}, უარი ეთქვა ${refused}, რევიუს გარეშე დარჩა ${waiting}, ტექსტის გარეშე ან შეცდომით ${bad}.`);
    if (f.aliasesToConfirm?.length) console.log(`დასადასტურებელი დეველოპერის სახელები (თუ იგივე სტუდიაა, დაამატე გუნდის გვერდზე /admin/#agents ან agents/config.json → watch.developerAliases):
თუ სხვაა, ჩაწერე agents/watch/other-names.json-ში და აღარ იკითხავს.
${list(f.aliasesToConfirm.map(aliasLine))}`);
    if (f.wrongDeveloper?.length) console.log(`ბარათზე დეველოპერი გასასწორებელია (სტუდია მხოლოდ გამომცემელია):\n${list(f.wrongDeveloper.map((w) => `${w.name}: Steam-ზე ${w.developer}`))}`);
    if (indie.length) console.log(`ჟანრი საიტის სიაში არ იყო, ბარათზე Indie წერია (ხელით სანახავია):\n${list(indie.map(indieLine))}`);
    if (f.deadPages.length) console.log(`ყურადღება, მაღაზიის გვერდი გაქრა (ხელით სანახავია):\n${list(f.deadPages.map((d) => `${d.name}: ${d.url}`))}`);
  } else if (cmd === 'check') process.exitCode = bad ? 1 : 0;
} else {
  console.log('გამოყენება: node scripts/watch-catalog.mjs scan | check | for-review | apply');
  process.exit(1);
}
