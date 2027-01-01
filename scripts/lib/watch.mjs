// კვირეული მეთვალყურე: რა შეიცვალა მაღაზიაში იმ სტუდიებზე და თამაშებზე, რომლებიც უკვე კატალოგშია.
// სუფთა ფუნქციები: ქსელს და დისკს არ ეხება. ყველა ფაქტი (სახელი, ჟანრი, პლატფორმა, სტატუსი, თარიღი, ბმული)
// მაღაზიის პასუხიდან კოდს გადმოაქვს. AI წერს მხოლოდ ქართულ ტექსტს, და ისიც აქ მოწმდება.
import { slugify, draftFileName, draftMarkdown, englishBody } from './feed.mjs';
import { editionOf, siteGenre } from './stores.mjs';
import { LIMITS } from '../../src/lib/cards.js';
import { MIN_REASONS, RULE_NUMBERS } from '../../src/lib/game-rules.js';

// Steam-ის ძებნის პასუხიდან (json=1) აპების ნომრები: ნომერი სურათის მისამართშია.
export function searchAppIds(json) {
  const ids = (json?.items ?? []).map((x) => /\/apps\/(\d+)\//.exec(x?.logo ?? '')?.[1]).filter(Boolean);
  return [...new Set(ids)];
}

const clean = (s, n) => String(s ?? '').replace(/<[^>]*>/g, ' ').replace(/\[\/?[a-z*][^\]]*\]/gi, ' ').replace(/\{STEAM_CLAN_IMAGE\}\S*/g, ' ')
  .replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#0?39;/g, "'").replace(/\s+/g, ' ').trim().slice(0, n);

// Steam-ის appdetails → კატალოგის თამაშის ფაქტები. null, თუ თამაში არ არის (DLC, საუნდტრეკი, პროგრამა): DLC თამაშის გვერდზე ჩანს.
// დემო, პროლოგი და სატესტო ვერსია თამაშია თავისი ნიშნით (edition). fullGame: სრული თამაშის ნომერი, თუ Steam მას ასახელებს.
export function steamGame(json, appId) {
  const d = json?.[appId]?.success ? json[appId].data : null;
  if (!d || !['game', 'demo'].includes(d.type) || !d.name || !d.header_image) return null;
  const edition = editionOf(d.name) ?? (d.type === 'demo' ? 'demo' : null);
  const full = /^\d{1,10}$/.test(String(d.fullgame?.appid ?? '')) ? String(d.fullgame.appid) : null;
  const p = d.platforms ?? {};
  const free = d.is_free === true;
  return {
    appId: String(appId),
    name: clean(d.name, 120),
    developers: (d.developers ?? []).map((x) => clean(x, 80)),
    ...siteGenre((d.genres ?? []).map((g) => g?.description)),
    platforms: [p.windows && 'Windows', p.mac && 'macOS', p.linux && 'Linux'].filter(Boolean),
    status: d.release_date?.coming_soon ? 'in-development' : 'released',
    released: d.release_date?.coming_soon ? null : clean(d.release_date?.date, 40) || null,
    storeUrl: `https://store.steampowered.com/app/${appId}/`,
    image: String(d.header_image),
    summaryEn: clean(d.short_description, 400),
    free: free || edition === 'demo',
    priceUnknown: !free && edition !== 'demo' && !d.price_overview,
    ...(edition ? { edition } : {}),
    ...(full ? { fullGame: full } : {}),
  };
}

// ერთი დეველოპერის სახელი ორ თამაშზე: ასოების რეგისტრის და ჰარების მიუხედავად.
const same = (a, b) => String(a).trim().toLowerCase() === String(b).trim().toLowerCase();
// Steam-ზე დეველოპერის ველში ხშირად სხვებიც წერიან (თანადეველოპერი, გამომცემელი), ამიტომ სახელი სტუდიისად ითვლება მხოლოდ მაშინ,
// თუ სტუდიის სახელს ჰგავს („Happy Bat“ ~ „Happy Bat Games“) ან ადამიანმა დაადასტურა (config.watch.developerAliases).
const squash = (s) => String(s).toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
export function ownDeveloperNames(studioName, seenNames, aliases = []) {
  const s = squash(studioName);
  const like = (n) => { const x = squash(n); return x.length >= 4 && (s.includes(x) || x.includes(s)); };
  return { own: seenNames.filter((n) => like(n) || aliases.some((a) => same(a, n))), unconfirmed: seenNames.filter((n) => !like(n) && !aliases.some((a) => same(a, n))) };
}
// უცნობი სახელი სტუდიის თამაშზე: რომელზე ღირს ადამიანის კითხვა და რომელზე არა. „იგივე სტუდიაა?“ მხოლოდ მაშინ ისმის, როცა თამაშზე
// სტუდიის საკუთარი სახელი საერთოდ არ წერია. თუ წერია, უცხო სახელი სხვა ვინმეა:
//   coAuthors:      სტუდიაც დეველოპერია, ანუ ეს თანაავტორია (Klukva Games, HeadKeeper);
//   wrongDeveloper: სტუდია მხოლოდ გამომცემელია, ანუ თამაში სხვისია (SkyRiver Studios, A.I.M. War Protocol).
// games: [{ name, developers, publishers }] სტუდიის უკვე ცნობილი თამაშები; others: სახელები, რომლებზეც უკვე გადაწყდა, რომ სხვაა.
export function judgeNames(studioName, games, aliases = [], others = []) {
  const { own, unconfirmed } = ownDeveloperNames(studioName, [...new Set(games.flatMap((g) => [...g.developers, ...(g.publishers ?? [])]))], aliases);
  const isOwn = (n) => own.some((o) => same(o, n));
  const devs = [...new Set(games.flatMap((g) => g.developers))];
  const out = { own: devs.filter(isOwn), ask: [], coAuthors: [], wrongDeveloper: [] };
  for (const n of unconfirmed.filter((x) => devs.includes(x))) {
    const on = games.filter((g) => g.developers.some((d) => same(d, n)));
    if (on.some((g) => g.developers.some(isOwn))) out.coAuthors.push({ developer: n, games: on.map((g) => g.name) });
    else if (on.some((g) => (g.publishers ?? []).some(isOwn))) out.wrongDeveloper.push({ developer: n, games: on.map((g) => g.name) });
    else if (!others.some((o) => same(o, n))) out.ask.push({ developer: n, games: on.map((g) => g.name) });
  }
  return out;
}
// სტუდიის სახელის სხვანაირი დაწერა მაღაზიაში: „Happy Bat Games“ → „HappyBat Games“, „Happy Bat“. Steam-ის ძებნა მხოლოდ ზუსტ სახელს პოულობს.
const SUFFIX = /\s+(games?|studios?|interactive|entertainment)$/i;
export function nameVariants(studioName) {
  const full = String(studioName).trim().replace(/\s+/g, ' ');
  const tail = SUFFIX.exec(full)?.[0].trim() ?? '';
  const base = full.replace(SUFFIX, '');
  const joined = base.replace(/\s+/g, '');
  return [...new Set([full, base, tail && `${joined} ${tail}`, joined])].filter((x) => x && squash(x).length >= 4);
}
// საკონტაქტო მაღაზიის გვერდიდან (საიტი, მხარდაჭერის ელფოსტა). ერთი და იგივე საკონტაქტო ორ თამაშზე ნიშნავს, რომ ერთი სტუდიისაა.
// საერთო სერვისები (gmail, facebook, discord) არაფერს ამტკიცებს: gmail-ზე მთელი მისამართი დარდება, დანარჩენი არ ითვლება.
const FREE_MAIL = /^(gmail|googlemail|outlook|hotmail|live|yahoo|icloud|proton|protonmail|mail|yandex|gmx)\./i;
const SHARED_HOST = /(^|\.)(facebook|fb|instagram|twitter|x|discord|discordapp|youtube|youtu|tiktok|linkedin|linktr|t|telegram|vk|reddit|github|google|goo|bit|itch|steampowered|steamcommunity|carrd|wixsite|wordpress|blogspot|notion|patreon)\.[a-z]+$/i;
const siteHost = (u) => { try { return new URL(/^https?:/i.test(u) ? u : `https://${u}`).hostname.toLowerCase().replace(/^www\./, ''); } catch { return null; } };
export function contactsOf(...values) {
  const out = new Set();
  for (const v of values.map((x) => String(x ?? '').trim()).filter(Boolean)) {
    if (v.includes('@') && !v.includes('/')) { const d = v.toLowerCase().split('@')[1]; if (d) out.add(FREE_MAIL.test(d) ? v.toLowerCase() : d); continue; }
    const h = siteHost(v);
    if (h && !SHARED_HOST.test(h)) out.add(h);
  }
  return [...out];
}
export const steamContacts = (json, appId) => { const d = json?.[appId]?.data; return contactsOf(d?.website, d?.support_info?.url, d?.support_info?.email); };

export const sharesDeveloper = (game, names) => game.developers.some((d) => names.some((n) => same(d, n)));

// Steam-ის განცხადებები ერთ თამაშზე: მხოლოდ დეველოპერის საკუთარი, ვადაში, ჯერ უნახავი, და არა წვრილი შესწორებების სია.
export function steamNews(json, { since, seen = [] }) {
  return (json?.appnews?.newsitems ?? [])
    .filter((n) => n.feedname === 'steam_community_announcements' && n.gid && n.title && n.date * 1000 > since
      && !seen.includes(String(n.gid)) && !(n.tags ?? []).includes('patchnotes'))
    .map((n) => ({ gid: String(n.gid), title: clean(n.title, 200), date: new Date(n.date * 1000).toISOString(), text: clean(n.contents, 1500), url: `https://store.steampowered.com/news/app/${n.appid}/view/${n.gid}` }));
}

// რიცხვი ქართულ ტექსტში მხოლოდ ის შეიძლება იყოს, რაც წყაროში წერია.
const strayNumbers = (ka, source) => {
  const known = String(source).match(/\d+/g) ?? [];
  return [...new Set((String(ka).match(/\d+/g) ?? []).filter((n) => !known.includes(n)))];
};
const hype = /!|საუკეთესო|უნიკალურ|გასაოცარ|არნახულ|შეუდარებელ/;

// AI-ის დაწერილი ტექსტის შემოწმება. finding: { kind: 'game' | 'news', ... }; text: { summary } | { title, summary, body, tags, titleEn, summaryEn, bodyEn } | { skip, reason }.
// სიახლეს ქართულთან ერთად ინგლისური ვერსიაც სჭირდება (checkEnglish), თამაშის აღწერას არა (summaryEn მაღაზიიდან მოდის).
// თამაშის ზღვრები საიტისაა (src/lib/cards.js, LIMITS); აღწერაზე აგენტს თავისი, უფრო მოკლე ზედა ზღვარი აქვს.
const GAME_SUMMARY_MAX = Math.min(260, LIMITS.summary[1]);
const size = (s) => [...String(s ?? '').trim()].length; // ისე, როგორც საიტი და ბაზა ითვლის: ემოჯი ერთი სიმბოლოა
export function checkText(finding, text, { bodyMax = 700 } = {}) {
  if (!text || typeof text !== 'object') return ['ტექსტი ჯერ არ არის'];
  if (text.skip === true && finding.kind === 'game') return ['თამაშს ვერ გამოტოვებ: skip მხოლოდ სიახლეზეა'];
  if (text.skip === true) return typeof text.reason === 'string' && text.reason.trim() ? [] : ['skip-ს მიზეზი (reason) სჭირდება'];
  const p = [];
  const ka = (k, max, min = 0) => {
    const v = text[k];
    if (typeof v !== 'string' || !v.trim()) return p.push(`${k} აკლია`);
    if (v.length > max) p.push(`${k}: ${max} სიმბოლოზე მეტია`);
    if (size(v) < min) p.push(`${k}: მოკლეა, მინიმუმ ${min} სიმბოლო`);
    if (!/[ა-ჰ]/.test(v)) p.push(`${k}: ქართულად`);
    if (hype.test(v)) p.push(`${k}: შეფასება ან ძახილის ნიშანი`);
    if (/\p{Extended_Pictographic}/u.test(v)) p.push(`${k}: სმაილი`);
  };
  const source = finding.kind === 'game' ? `${finding.facts.name} ${finding.facts.summaryEn}` : `${finding.game} ${finding.title} ${finding.text}`;
  if (finding.kind === 'game') {
    const [min, max] = LIMITS.name;
    if (size(finding.facts.name) < min || size(finding.facts.name) > max) p.push(`თამაშის სახელი მაღაზიაში ${size(finding.facts.name)} სიმბოლოა, საიტზე კი ${min}-${max}: ტექსტით ვერ გასწორდება, თამაში არ ემატება, ანგარიშში დაწერე`);
    ka('summary', GAME_SUMMARY_MAX, LIMITS.summary[0]);
    for (const k of Object.keys(text)) if (k !== 'summary') p.push(`${k}: თამაშზე მხოლოდ summary იწერება, დანარჩენი მაღაზიიდან მოდის`);
  } else {
    ka('title', 90); ka('summary', 200); ka('body', bodyMax);
    if (!Array.isArray(text.tags) || text.tags.length < 1 || text.tags.length > 3 || !text.tags.every((t) => typeof t === 'string' && t.trim())) p.push('tags: 1-3 თეგი');
  }
  const stray = strayNumbers([text.title, text.summary, text.body].filter(Boolean).join(' '), source);
  if (stray.length) p.push(`რიცხვი წყაროში არ წერია: ${stray.join(', ')}`);
  if (finding.kind !== 'game') p.push(...checkEnglish(text, source, { bodyMax }));
  return p;
}

// სიახლის ინგლისური ვერსია (/en/news/…): titleEn, summaryEn, bodyEn. იგივე წესები, რაც ქართულზე, ოღონდ ინგლისურად.
const hypeEn = /!|\b(amazing|incredible|unmissable|groundbreaking|mind-blowing)\b/i;
export function checkEnglish(text, source, { bodyMax = 700 } = {}) {
  const p = [];
  const en = (k, max) => {
    const v = text[k];
    if (typeof v !== 'string' || !v.trim()) return p.push(`${k} აკლია (ინგლისური ვერსია)`);
    if (v.length > max) p.push(`${k}: ${max} სიმბოლოზე მეტია`);
    if (/[Ⴀ-ჿ]/.test(v) || !/[a-z]{3}/i.test(v)) p.push(`${k}: ინგლისურად, ქართული ასოების გარეშე`);
    if (hypeEn.test(v)) p.push(`${k}: შეფასება ან ძახილის ნიშანი`);
    if (/\p{Extended_Pictographic}/u.test(v)) p.push(`${k}: სმაილი`);
  };
  en('titleEn', 110); en('summaryEn', 220); en('bodyEn', bodyMax);
  const stray = strayNumbers([text.titleEn, text.summaryEn, text.bodyEn].filter((x) => typeof x === 'string').join(' '), source);
  if (stray.length) p.push(`ინგლისურში რიცხვი წყაროში არ წერია: ${stray.join(', ')}`);
  return p;
}

const y = (v) => JSON.stringify(v);
// მაღაზიის ინგლისური აღწერა ფაილში: ზღვარი საიტისაა (src/lib/cards.js, LIMITS.summaryEn), მაღაზიები კი უფრო გრძელს იძლევა.
// გრძელი ტექსტი ბოლო სრულ წინადადებაზე წყდება, თუ ასე ზღვრის ნახევარზე მეტი რჩება; სხვა შემთხვევაში ბოლო სრულ სიტყვაზე, სამი წერტილით
// (ერთი მოკლე წინადადების დატოვება თამაშის ჟანრს და არსს კარგავს).
export const SUMMARY_EN_MAX = LIMITS.summaryEn[1];
export function fitSummaryEn(text, max = SUMMARY_EN_MAX) {
  const s = String(text ?? '').trim();
  if (s.length <= max) return s;
  const head = s.slice(0, max + 1);
  const ends = [...head.matchAll(/[.!?](?=\s)/g)].map((m) => m.index + 1).filter((i) => i > max / 2);
  if (ends.length) return head.slice(0, ends.at(-1));
  const cut = head.slice(0, max - 1);
  return `${cut.slice(0, Math.max(cut.lastIndexOf(' '), 1)).replace(/[\s,;:–-]+$/, '')}…`;
}
// ახალი თამაშის ფაილი. studio: { slug, name }. ინგლისური აღწერა, რომელიც საიტის მინიმუმზე მოკლეა, საერთოდ არ იწერება: ველი არასავალდებულოა.
export function gameFile(facts, studio, summary, today) {
  const en = fitSummaryEn(facts.summaryEn);
  return ['---',
    `name: ${y(facts.name)}`, `developer: ${y(studio.name)}`, `genre: ${y(facts.genre)}`, `platforms: ${y(facts.platforms)}`,
    `status: ${y(facts.status)}`, `storeName: ${y(facts.store ?? 'Steam')}`, `storeUrl: ${y(facts.storeUrl)}`, `image: ${y(facts.image)}`,
    `summary: ${y(summary.trim())}`, ...(size(en) >= LIMITS.summaryEn[0] ? [`summaryEn: ${y(en)}`] : []),
    `free: ${facts.free}`, ...(facts.priceUnknown ? ['priceUnknown: true'] : []), ...(facts.edition ? [`edition: ${y(facts.edition)}`] : []),
    `studio: ${y(studio.slug)}`, `source: ${y(`${facts.store ?? 'Steam'}, ავტომატური შემოწმება`)}`, `added: ${today}`, '---', ''].join('\n');
}
export const gameSlug = (name, taken) => { const base = slugify(name); let s = base, i = 2; while (taken.has(s)) s = `${base}-${i++}`; return s; };

// სტატუსის ხაზის შეცვლა თამაშის ფაილში (სხვა არაფერი იცვლება).
export const setStatus = (md, status) => md.replace(/^status:.*$/m, () => `status: ${y(status)}`);

// სიახლის დრაფტი: ყოველთვის draft: true და ai: true, გამოქვეყნებას ადამიანი წყვეტს.
// en: ინგლისური ტექსტი, იწერება src/content/en/news/<file>-ში.
export function newsDraft(finding, text) {
  const item = { title: finding.title, date: new Date(finding.date), source: `Steam: ${finding.game}`, url: finding.url };
  return { file: draftFileName(item), content: draftMarkdown(item, text), en: englishBody(text) };
}

// სტუდიის ფაილის თავში (frontmatter) ჩაწერილი Steam-ის თამაშების ნომრები.
export function studioSteamApps(md) {
  const head = String(md).split('---')[1] ?? '';
  const re = /https?:\/\/store\.steampowered\.com\/app\/(\d+)/g;
  return [...new Set([...head.matchAll(re)].map((m) => m[1]))];
}

// ── უარნათქვამი თამაშები (agents/watch/rejected.json) ─────────────────────
// პირველ უარზე თამაში ერთხელ ბრუნდება უარის მიზეზით, რომ აღწერა თავიდან დაიწეროს; მეორე უარი საბოლოოა (თამაში დაბლოკილია) და
// მას მინიმუმ ორი მიზეზი აქვს. დაბლოკილს აბრუნებს ადმინი /admin/games/-დან (agents/watch/returned.json).
export const REJECT_FINAL = 2;
export const gameKey = (facts) => facts.key ?? facts.appId;

// რევიუს მიზეზები → [{ rule, text }]. rule: კრიტერიუმის ნომერი (src/lib/game-rules.js). ერთნაირი ტექსტი ერთხელ რჩება.
export function rejectReasons(review) {
  const raw = Array.isArray(review?.reasons) ? review.reasons : [{ rule: 6, text: review?.reason }];
  const out = [];
  for (const r of raw) {
    const text = String(r?.text ?? '').trim().slice(0, 500);
    if (text.length >= 10 && RULE_NUMBERS.includes(r?.rule) && !out.some((x) => x.text === text)) out.push({ rule: r.rule, text });
  }
  return out;
}
// რატომ ვერ ჩაიწერება უარი ჯერ: მეორე უარი თამაშს ბლოკავს, ბლოკს კი ორი მიზეზი სჭირდება.
export function rejectProblems(finding, review) {
  const n = rejectReasons(review).length;
  if (finding.retry && n < MIN_REASONS) return [`მეორე უარი თამაშს ბლოკავს: reasons-ში მინიმუმ ${MIN_REASONS} სხვადასხვა მიზეზი უნდა ეწეროს ({ rule, text }), არის ${n}`];
  return n ? [] : ['უარს მიზეზი სჭირდება: reasons: [{ rule: კრიტერიუმის ნომერი, text }]'];
}
export function addRejection(list, finding, review, date) {
  const key = gameKey(finding.facts);
  const old = list.find((x) => x.key === key);
  const at = finding.returnedAt ?? old?.returnedAt;
  // ადმინის დაბრუნების მერე ანგარიში თავიდან იწყება: კიდევ ორი ცდა.
  const tries = finding.returnedAt && old?.returnedAt !== finding.returnedAt ? 1 : (old?.tries ?? 0) + 1;
  return [...list.filter((x) => x.key !== key), { key, name: finding.facts.name, studio: finding.studio, matched: finding.matchedDeveloper,
    tries, reasons: rejectReasons(review), date, ...(at ? { returnedAt: at } : {}) }];
}
export const dropRejection = (list, facts) => list.filter((x) => x.key !== gameKey(facts));
// ადმინის დაბრუნებული თამაშები, რომლებიც ამ დაბრუნების მერე საბოლოოდ ჯერ არ უარყოფილა. returned: [{ key, studio, at }].
export const activeReturns = (returned, list) => (Array.isArray(returned) ? returned : []).filter((r) => {
  const x = list.find((e) => e.key === r.key);
  return !x || x.returnedAt !== r.at || x.tries < REJECT_FINAL;
});
export function rejectedForGood(list, returned = []) {
  const back = new Set(activeReturns(returned, list).map((r) => r.key));
  return list.filter((x) => x.tries >= REJECT_FINAL && !back.has(x.key)).map((x) => x.key);
}
// ერთხელ უარნათქვამ ნაპოვნს უარის მიზეზი ემატება. ადმინის ახლახან დაბრუნებული თამაში პირველ ცდას თავიდან იწყებს.
export function withRetry(finding, list) {
  const r = list.find((x) => x.key === gameKey(finding.facts));
  if (!r || (finding.returnedAt && r.returnedAt !== finding.returnedAt)) return finding;
  return { ...finding, retry: { reason: (r.reasons ?? []).map((x) => x.text).join(' ') || 'მიზეზი არ წერია' } };
}
