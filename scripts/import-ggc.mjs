// ერთჯერადი გადმოტანა GGC-ის საჯარო ბაზიდან (myggc.ge/data/*.json).
// გაშვება: node scripts/import-ggc.mjs companies.json games.json
// არ გადმოაქვს: იურიდიული სახელი, საიდენტიფიკაციო ნომერი, ელფოსტა, საკონტაქტო პირი. არსებულ ფაილებს არ ცვლის.
import fs from 'node:fs';
const [cFile, gFile] = process.argv.slice(2);
const items = (f) => { const j = JSON.parse(fs.readFileSync(f, 'utf8')); return j.items || j; };
const companies = items(cFile), games = items(gFile);
const TODAY = '2026-12-08';
const KA = { ა:'a',ბ:'b',გ:'g',დ:'d',ე:'e',ვ:'v',ზ:'z',თ:'t',ი:'i',კ:'k',ლ:'l',მ:'m',ნ:'n',ო:'o',პ:'p',ჟ:'zh',რ:'r',ს:'s',ტ:'t',უ:'u',ფ:'p',ქ:'k',ღ:'gh',ყ:'q',შ:'sh',ჩ:'ch',ც:'ts',ძ:'dz',წ:'ts',ჭ:'ch',ხ:'kh',ჯ:'j',ჰ:'h' };
const slug = (s) => [...s.toLowerCase()].map((c) => KA[c] ?? c).join('').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 80);
const isUrl = (u) => { try { return /^https?:$/.test(new URL(u).protocol); } catch { return false; } };
const cut = (s, n) => { s = (s || '').replace(/\s+/g, ' ').trim(); if (s.length <= n) return s; const t = s.slice(0, n); const dot = Math.max(t.lastIndexOf('. '), t.lastIndexOf('! '), t.lastIndexOf('? ')); return dot > n * 0.5 ? t.slice(0, dot + 1) : t.slice(0, t.lastIndexOf(' ')) + '…'; };
const yaml = (o) => '---\n' + Object.entries(o).filter(([, v]) => v !== undefined && v !== '' && !(Array.isArray(v) && !v.length && false)).map(([k, v]) => {
  if (v && typeof v === 'object' && !Array.isArray(v)) return Object.keys(v).length ? `${k}:\n` + Object.entries(v).map(([a, b]) => `  ${JSON.stringify(a)}: ${JSON.stringify(b)}`).join('\n') : null;
  if (k === 'added') return `${k}: ${v}`;
  return `${k}: ${JSON.stringify(v)}`;
}).filter(Boolean).join('\n') + '\n---\n';

const SIZE = { '1-2': '1-5', '3-5': '1-5', '6-10': '6-20', '11-20': '6-20', '21-50': '21-50', '51-200': '51-200' };
const ROLE = { developer: 'დეველოპმენტი', publisher: 'გამომცემლობა', porting: 'პორტირება', outsourcing: 'აუთსორსი', art: 'არტი', codev: 'თანადეველოპმენტი', audio: 'აუდიო' };
const LINK = { steam: 'Steam', itch: 'itch.io', instagram: 'Instagram', linkedin: 'LinkedIn', facebook: 'Facebook', youtube: 'YouTube', twitter: 'X', x: 'X', discord: 'Discord', tiktok: 'TikTok', googleplay: 'Google Play', appstore: 'App Store', telegram: 'Telegram', github: 'GitHub', artstation: 'ArtStation' };
const PLATFORM = { Steam: 'Windows', GOG: 'Windows', 'Epic Games': 'Windows', 'Google Play': 'Android', 'App Store': 'iOS', Web: 'Web', Switch: 'Switch', Xbox: 'Xbox', PlayStation: 'PlayStation' };
const STORE = [['steam', 'Steam'], ['gog', 'GOG'], ['epic', 'Epic Games'], ['googleplay', 'Google Play'], ['appstore', 'App Store'], ['itch', 'itch.io'], ['switch', 'Nintendo eShop'], ['xbox', 'Xbox'], ['playstation', 'PlayStation Store'], ['web', 'ვებსაიტი']];
const GENRE_SKIP = new Set(['indie', 'early access', 'gore', '2.5d', 'entertainment', 'family']);
const GENRE = { 'role playing': 'RPG', rpg: 'RPG' };
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const platformsOf = (g) => [...new Set((g.platforms || []).map((p) => PLATFORM[p]).filter(Boolean))];

const existingStudios = new Set(fs.readdirSync('src/content/studios').map((f) => f.replace(/\.md$/, '')));
const existingGames = new Set(fs.readdirSync('src/content/games').map((f) => f.replace(/\.md$/, '')));
const studioSlug = new Map([['შპს-ანტი-გეიმინგ-სტუდიო', 'anti-gaming-studio']]);
const report = { studios: 0, games: 0, skippedStudios: [], skippedGames: [] };

for (const c of companies) {
  if (studioSlug.has(c.id)) continue;
  if (c.id === 'შპს-ჯორჯიან-გეიმ-ქომიუნითი') { report.skippedStudios.push(`${c.name}: ორგანიზაციაა, არა სტუდია`); continue; }
  if (!c.active) continue;
  const s = slug(c.name);
  if (!s || !c.about) { report.skippedStudios.push(`${c.name}: აღწერა ან სახელი აკლია`); continue; }
  studioSlug.set(c.id, s);
  if (existingStudios.has(s)) continue;
  const mine = games.filter((g) => g.studioId === c.id);
  const focus = [...new Set([...(c.roles || []).map((r) => ROLE[r]).filter(Boolean), ...(mine.some((g) => g.mobile) ? ['მობილური'] : []), ...(mine.some((g) => (g.platforms || []).some((p) => PLATFORM[p] === 'Windows')) ? ['PC თამაშები'] : [])])];
  const links = {};
  for (const [k, v] of Object.entries(c.links || {})) if (isUrl(v)) links[LINK[k] || cap(k)] = v;
  fs.writeFileSync(`src/content/studios/${s}.md`, yaml({
    name: c.name.trim(), origin: 'georgian', kind: ['company', 'team', 'solo'].includes(c.kind) ? c.kind : undefined,
    city: c.city || undefined, founded: c.founded > 1900 ? c.founded : undefined, size: SIZE[c.size],
    focus, platforms: [...new Set(mine.flatMap(platformsOf))],
    website: isUrl(c.website) ? c.website : undefined, links,
    // summaryEn ხელით ემატება (ინგლისური ვერსია, src/content.config.ts): მის გარეშე tests/data ვერ გაივლის.
    summary: cut(c.about, 420), source: 'GGC-ის საჯარო ბაზა (myggc.ge)', sourceEn: 'GGC public database (myggc.ge)', added: TODAY,
  }));
  report.studios++;
}

for (const g of games) {
  const id = g.id;
  if (existingGames.has(id)) continue;
  const studio = studioSlug.get(g.studioId);
  const dev = companies.find((c) => c.id === g.studioId);
  const fail = (why) => report.skippedGames.push(`${g.name}: ${why}`);
  if (!studio) { fail('სტუდია არ გადმოტანილა'); continue; }
  if (!/^[a-z0-9-]{1,80}$/.test(id)) { fail('მისამართი'); continue; }
  const store = STORE.map(([k, label]) => [label, g.stores?.[k]]).find(([, u]) => isUrl(u));
  if (!store) { fail('მაღაზიის ბმული აკლია'); continue; }
  if (!isUrl(g.art?.capsule)) { fail('სურათი აკლია'); continue; }
  const about = g.about || g.aboutEn;
  if (!about) { fail('აღწერა აკლია'); continue; }
  const genre = (g.genres || []).map((x) => x.toLowerCase()).filter((x) => !GENRE_SKIP.has(x)).map((x) => GENRE[x] || cap(x))[0] || 'Indie';
  const free = /უფასო|free/i.test(g.price || '');
  fs.writeFileSync(`src/content/games/${id}.md`, yaml({
    name: g.name.trim(), developer: dev.name.trim(), genre, platforms: platformsOf(g),
    status: g.status === 'released' ? 'released' : 'in-development',
    storeName: store[0], storeUrl: store[1], image: g.art.capsule,
    summary: cut(about, 260), free, priceUnknown: !free && !g.price ? true : undefined,
    studio, source: 'GGC-ის საჯარო ბაზა (myggc.ge)', added: TODAY,
  }));
  report.games++;
}
console.log(JSON.stringify(report, null, 1));
