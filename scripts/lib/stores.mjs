// მეთვალყურე Steam-ის გარეთ: Google Play და itch.io.
// სუფთა ფუნქციები: გვერდის HTML → ფაქტები. ქსელს და დისკს არ ეხება. ყველა ფაქტი მაღაზიის გვერდიდან მოდის.
import { GENRES } from '../../src/lib/cards.js';

const NAMED = { nbsp: ' ', mdash: '—', ndash: '–', hellip: '…', rsquo: '’', lsquo: '‘', rdquo: '”', ldquo: '“', bull: '•', trade: '™', copy: '©', reg: '®' };
const decode = (s) => String(s ?? '').replace(/&amp;/g, '&').replace(/&([a-z]+);/g, (m, k) => NAMED[k] ?? m).replace(/&#(\d{2,5});/g, (m, n) => String.fromCodePoint(Number(n))).replace(/&quot;/g, '"').replace(/&#0?39;|&#x27;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>');
const clean = (s, n) => decode(String(s ?? '').replace(/<[^>]*>/g, ' ')).replace(/\s+/g, ' ').trim().slice(0, n);
// ვერსია, რომელიც სრული თამაში არ არის, სახელიდან: „X Demo“, „X: Prologue“, „X Playtest“ (src/lib/game-rules.js → EDITIONS).
export const editionOf = (name) => /(?:^|[^a-z])(prologue|demo|playtest)(?:[^a-z]|$)/i.exec(String(name ?? ''))?.[1].toLowerCase() ?? null;
// itch.io-ზე ავტორები სატესტო ნამუშევრებსაც დებენ: ისინი კატალოგის თამაში არ არის.
const ITCH_SCRAP = /(^|[^a-z])(test|prototype|template|tutorial|asset pack|assets)([^a-z]|$)/i;

// მაღაზიის ჟანრი → საიტის ჟანრი (src/lib/cards.js, GENRES). მაღაზიას თავისი სიტყვები აქვს (Board, Card Game, Free To Play), საიტის ფილტრი,
// თარგმანი და ბაზა კი მხოლოდ თავის სიას იცნობს. მაღაზიის სიიდან რჩება პირველი, რომელსაც საიტი იცნობს; თუ ვერცერთს, მაშინ Indie,
// და shopGenre ინახავს, რა ეწერა მაღაზიაში: scan და apply ამას ბეჭდავს, რომ ანგარიშში მოხვდეს.
const SHOP_GENRE = { 'role playing': 'RPG', 'card game': 'Card', board: 'Casual', family: 'Casual', music: 'Rhythm', education: 'Educational',
  word: 'Puzzle', trivia: 'Puzzle', 'interactive fiction': 'Adventure' };
const SITE_GENRE = new Map([...GENRES.map((g) => [g.toLowerCase(), g]), ...Object.entries(SHOP_GENRE)]);
export function siteGenre(shop) {
  const words = (Array.isArray(shop) ? shop : [shop]).map((x) => clean(x, 40)).filter(Boolean);
  const hit = words.find((w) => SITE_GENRE.has(w.toLowerCase()));
  return hit ? { genre: SITE_GENRE.get(hit.toLowerCase()) } : { genre: 'Indie', shopGenre: words.join(', ') || 'არ წერია' };
}

// იგივე თამაში სხვა მაღაზიაში: „Legends Forge PC“ ~ „Legends Forge“. სახელები ერთი სტუდიის ფარგლებში დარდება.
const squash = (s) => String(s ?? '').normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
export function sameGame(a, b) {
  const [x, y] = [squash(a), squash(b)].sort((p, q) => p.length - q.length);
  return x.length >= 5 && y.startsWith(x);
}

// „X Demo“ და „X: Prologue“ → „X“: ერთი თამაშის ვერსიები ერთ ბარათზე ჩანს. „PC“ მაღაზიის დანამატია და არა სახელი.
const EXTRA = /[\s:–—-]*[([]?\b(?:(?:free|public|open|official|early)\s+)?(?:prologue|demo|playtest|pc)\b(?:\s+(?:version|edition))?[)\]]?/gi;
export const baseTitle = (name) => squash(String(name ?? '').replace(EXTRA, ' ')) || squash(name);
// ზუსტი დამთხვევა: „X 2“ ან „X: Origins“ სხვა თამაშია.
export const sameTitle = (a, b) => baseTitle(a) !== '' && baseTitle(a) === baseTitle(b);

// გვერდში ჩადებული schema.org-ის ბლოკები (application/ld+json).
export function ldBlocks(html) {
  const out = [];
  for (const m of String(html ?? '').matchAll(/<script[^>]*type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/gi)) {
    try { out.push(JSON.parse(m[1])); } catch { /* გაფუჭებული ბლოკი გამოტოვებულია */ }
  }
  return out;
}

// მაღაზიის მისამართი → გასაღები, რომლითაც თამაშს ვცნობთ (კატალოგში, seen.json-ში).
// Steam-ზე გასაღები აპის ნომერია, როგორც აქამდე იყო.
export function storeKey(url) {
  let u;
  try { u = new URL(String(url)); } catch { return null; }
  const host = u.hostname.toLowerCase().replace(/^www\./, '');
  if (host === 'store.steampowered.com') return /^\/app\/(\d+)/.exec(u.pathname)?.[1] ?? null;
  if (host === 'play.google.com') { const id = u.searchParams.get('id'); return u.pathname === '/store/apps/details' && /^[A-Za-z0-9_.]+$/.test(id ?? '') ? `gp:${id}` : null; }
  if (host.endsWith('.itch.io')) { const slug = u.pathname.replace(/^\/+|\/+$/g, '').toLowerCase(); return slug && !slug.includes('/') ? `itch:${host}/${slug}` : null; }
  return null;
}
export const storeOf = (key) => (key?.startsWith('gp:') ? 'Google Play' : key?.startsWith('itch:') ? 'itch.io' : key ? 'Steam' : null);
// ფაილის სახელში ჩასასმელი ფორმა: game-gp-com-akvdev-rallyflow.
export const findingId = (key) => `game-${String(key).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')}`;

// სტუდიის ფაილის ტექსტიდან: მისი დეველოპერის გვერდები მაღაზიებში.
export function studioStorePages(md) {
  const text = String(md ?? '');
  const play = [...text.matchAll(/https:\/\/play\.google\.com\/store\/apps\/(?:developer|dev)\?id=[^"'\s&]+/g)].map((m) => m[0]);
  const itch = [...text.matchAll(/https:\/\/([a-z0-9-]+)\.itch\.io\/?(?=["'\s]|$)/gm)].map((m) => `https://${m[1]}.itch.io/`);
  return { play: [...new Set(play)], itch: [...new Set(itch)] };
}

// სტუდიის ფაილის თავში (frontmatter) ჩაწერილი თამაშის გვერდები Google Play-ზე და itch.io-ზე. Steam-ისთვის: studioSteamApps (watch.mjs).
export function studioGameLinks(md) {
  const head = String(md ?? '').split('---')[1] ?? '';
  const keys = [...head.matchAll(/https:\/\/[^"'\s]+/g)].map((m) => [storeKey(m[0]), m[0]]).filter(([k]) => /^(gp|itch):/.test(k ?? ''));
  return [...new Map(keys)].map(([key, url]) => ({ key, url }));
}

// ── Google Play ────────────────────────────────────────────────────────────
export const playUrl = (pkg) => `https://play.google.com/store/apps/details?id=${pkg}`;
// დეველოპერის გვერდი → აპების პაკეტის სახელები.
export function playDeveloperApps(html) {
  return [...new Set([...String(html ?? '').matchAll(/\/store\/apps\/details\?id=([A-Za-z0-9_.]+)/g)].map((m) => m[1]))];
}
// აპის გვერდი → ფაქტები. null, თუ თამაში არ არის (კატეგორია GAME_ არ იწყება) ან აზარტულია.
export function playGame(html, pkg) {
  const d = ldBlocks(html).find((x) => x?.['@type'] === 'SoftwareApplication');
  const cat = /^GAME_([A-Z_]+)$/.exec(d?.applicationCategory ?? '')?.[1];
  if (!d?.name || !d.image || !cat || cat === 'CASINO') return null;
  const edition = editionOf(d.name);
  const price = d.offers?.[0]?.price;
  const free = String(price) === '0';
  return {
    key: `gp:${pkg}`, store: 'Google Play',
    name: clean(d.name, 120),
    developers: [clean(d.author?.name, 80)].filter(Boolean),
    ...siteGenre(cat.replace(/_/g, ' ')),
    platforms: ['Android'],
    status: 'released', released: null,
    storeUrl: playUrl(pkg),
    image: String(d.image),
    summaryEn: clean(d.description, 400),
    free,
    priceUnknown: !free && price === undefined,
    ...(edition ? { edition } : {}),
  };
}

// ── itch.io ────────────────────────────────────────────────────────────────
// ავტორის გვერდი → მისი გვერდების მისამართები (მხოლოდ ამავე ავტორის).
export function itchProfileGames(html, profileUrl) {
  const host = new URL(profileUrl).hostname.toLowerCase();
  const urls = [...String(html ?? '').matchAll(/class="[^"]*\bgame_link\b[^"]*"[^>]*href="(https:\/\/[^"]+)"|href="(https:\/\/[^"]+)"[^>]*class="[^"]*\bgame_link\b/g)].map((m) => m[1] ?? m[2]);
  return [...new Set(urls.filter((u) => { try { return new URL(u).hostname.toLowerCase() === host && storeKey(u); } catch { return false; } }).map((u) => u.replace(/\/+$/, '')))];
}
const infoRow = (html, label) => {
  const row = new RegExp(`<tr><td>${label}</td><td>([\\s\\S]*?)</td></tr>`, 'i').exec(String(html ?? ''))?.[1];
  return row ? [...row.matchAll(/<a[^>]*>([^<]+)<\/a>/g)].map((m) => clean(m[1], 60)) : [];
};
const ITCH_STATUS = { released: 'released', 'in development': 'in-development', prototype: 'prototype' };
const ITCH_PLATFORM = { html5: 'Web', windows: 'Windows', macos: 'macOS', linux: 'Linux', android: 'Android', ios: 'iOS' };
// ავტორის დაწერილი აღწერა გვერდზე. მოკლე აღწერის ველი (Product.description) ბევრს ცარიელი აქვს, ტექსტი კი აქ წერია.
const itchBody = (html) => /class="[^"]*\bformatted_description\b[^"]*"[^>]*>([\s\S]*?)<\/div>/i.exec(String(html ?? ''))?.[1];
// თამაშის გვერდი → ფაქტები. null, თუ თამაში არ არის (ასეტი, ხელსაწყო, წიგნი), გაჩერებულია ან გაუქმდა.
export function itchGame(html, url) {
  const blocks = ldBlocks(html);
  const crumbs = (blocks.find((x) => x?.['@type'] === 'BreadcrumbList')?.itemListElement ?? []).map((x) => String(x?.item?.['@id'] ?? ''));
  const product = blocks.find((x) => x?.['@type'] === 'Product');
  const image = /<meta[^>]*property="og:image"[^>]*content="([^"]+)"|<meta[^>]*content="([^"]+)"[^>]*property="og:image"/i.exec(String(html ?? ''));
  const status = ITCH_STATUS[(infoRow(html, 'Status')[0] ?? '').toLowerCase()];
  const key = storeKey(url);
  if (!key || !product?.name || !image || !status || !/^https?:\/\/itch\.io\/games$/.test(crumbs[0] ?? '') || ITCH_SCRAP.test(product.name)) return null;
  const edition = editionOf(product.name);
  const free = crumbs.some((c) => /\/games\/free$/.test(c));
  return {
    key, store: 'itch.io',
    name: clean(product.name, 120),
    developers: infoRow(html, 'Authors?'),
    ...siteGenre(infoRow(html, 'Genre')),
    platforms: [...new Set(infoRow(html, 'Platforms').map((p) => ITCH_PLATFORM[p.toLowerCase()]).filter(Boolean))],
    status, released: null,
    storeUrl: url.replace(/\/+$/, ''),
    image: decode(image[1] ?? image[2]),
    summaryEn: clean(product.description, 400) || clean(itchBody(html), 400),
    free,
    priceUnknown: false,
    ...(edition ? { edition } : {}),
  };
}
