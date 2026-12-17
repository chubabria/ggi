// სიახლეების აგენტი: მსოფლიო ამბები, თამაშების გამოსვლები და პირატობის ამბები.
// სუფთა ფუნქციები: ქსელს და დისკს არ ეხება. ამბავს კოდი არჩევს წყაროებიდან (RSS, Steam);
// AI წერს მხოლოდ გადმოცემას (ქართულად და მოკლე ინგლისურ ვერსიას), და ისიც აქ მოწმდება.
import crypto from 'node:crypto';
import { slugify, englishBody } from './feed.mjs';
export { englishBody };
import { checkText } from './watch.mjs';

export const TOPICS = ['world', 'release', 'piracy'];

// ── თემა ───────────────────────────────────────────────────────────────────
// ცალსახა სიტყვები თავისთავად საკმარისია.
const PIRACY = /\b(denuvo|piracy|pirated|pirating|anti-?piracy|anti-?tamper|drm(?:-free)?|warez|repacks?|dmca)\b/i;
// ორაზროვანი სიტყვები („pirate game“ მეკობრეებზე, „Torrent 2“ კორპუსი, ემულატორის ჩვეულებრივი განახლება):
// ითვლება მხოლოდ სამართლებრივ კონტექსტში (სარჩელი, დახურვა, წაშლა).
const SOFT = /\b(pirates?|torrent(?:s|ing)?|emulat(?:or|ors|ion)|roms?|fan[- ](?:game|remake|port)s?|modchips?)\b/i;
const LEGAL = /\b(lawsuits?|sue[sd]?|suing|court|judge|takedowns?|taken down|shut(?:s|ting)? down|cease[- ]and[- ]desist|copyright|infring\w+|illegal(?:ly)?|subpoena\w*|unmask\w*|injunction|settle(?:s|d|ment)|jail(?:ed)?|arrest(?:s|ed)?)\b/i;
// მეკობრეების თემაზე თამაში („golden age of piracy“) პირატობა არ არის.
const SEA = /\b(?:golden )?age of piracy\b|\bpirate (?:ships?|games?|adventure|captains?|crew|fantasy|rpg)\b/gi;
// „crack“ ცალკე ორაზროვანია („cracks down on“, „failed to crack 10 players“): ითვლება მხოლოდ დაცვის კონტექსტში.
const CRACK = /\bcrack(?:ed|s|ing)?\b/i;
const CRACK_CONTEXT = /\b(protection|hypervisor|scene group|bypass(?:ed)?|day[- ]one|within (?:hours|days)|(?:hours|days) (?:after|of) (?:launch|release))\b/i;
export const isPiracy = (text) => { const s = String(text).replace(SEA, ' '); return PIRACY.test(s) || (CRACK.test(s) && CRACK_CONTEXT.test(s)) || (SOFT.test(s) && LEGAL.test(s)); };
const GAMES = /\b(games?|gaming|video ?games?|nintendo|switch|playstation|ps[45]|xbox|steam|valve|denuvo|emulat(?:or|ors|ion)|roms?|ubisoft|sony|sega|capcom|rockstar|gta)\b/i;
// რაც ამბავი არ არის: ფასდაკლებები, გზამკვლევები, ყოველდღიური თავსატეხების პასუხები, რევიუები.
const NOISE = /\b(deals?|discounts?|on sale|% off|black friday|cyber monday|prime day|wordle|connections|strands|hints?|answers?|guide|walkthrough|how to|tips|codes?|review|best \w+ (?:for|to|in)|where to (?:buy|find)|pre-?orders?)\b/i;

// RSS-ში დარჩენილი რიცხვითი ერთეულები: &#038; → &, &#8217; → ’.
export const entities = (s) => String(s ?? '').replace(/&#(\d+);/g, (_m, n) => String.fromCodePoint(Number(n))).replace(/&#x([0-9a-f]+);/gi, (_m, n) => String.fromCodePoint(parseInt(n, 16))).replace(/&amp;/g, '&');
const hay = (it) => `${it.title} ${it.description ?? ''}`;
// source: { name, topic }. null = ამბავი არ გვერგება.
//   world  — თამაშების გამოცემა: ყველაფერი ამბავია, პირატობის თემა ცალკე ჩანართში მიდის;
//   piracy — პირატობის გამოცემა (ფილმებზეც წერს): ვიღებთ მხოლოდ თამაშებს;
//   tech   — ზოგადი ტექნიკის გამოცემა: ვიღებთ მხოლოდ თამაშების პირატობას, სხვა არაფერს.
export function topicOf(item, source) {
  if (NOISE.test(item.title)) return null;
  if (source.topic === 'piracy') return GAMES.test(hay(item)) ? 'piracy' : null;
  if (source.topic === 'tech') return isPiracy(hay(item)) && GAMES.test(hay(item)) ? 'piracy' : null;
  return isPiracy(hay(item)) ? 'piracy' : 'world';
}

// ── პოპულარობა: ამბავი, რომელზეც რამდენიმე გამოცემა წერს ───────────────────
const STOP = new Set('this that with from have will your what when where which their there about after into over more than just been were they them then also here says said gets new game games gaming update first next year week today announced announces release released trailer coming next'.split(' '));
export const titleWords = (t) => [...new Set(String(t).toLowerCase().match(/[\p{L}\p{N}]{4,}/gu) ?? [])].filter((w) => !STOP.has(w));
export const sameStory = (a, b) => { const x = new Set(titleWords(a)); return titleWords(b).filter((w) => x.has(w)).length >= 3; };
// ყოველ ამბავს ემატება coverage: რამდენი სხვა წყარო წერს იმავეზე. ჯერ ის, რაზეც მეტი წერს, მერე ახალი.
export function rank(items) {
  return items
    .map((it) => ({ ...it, coverage: new Set(items.filter((o) => o.source !== it.source && sameStory(o.title, it.title)).map((o) => o.source)).size }))
    .sort((a, b) => b.coverage - a.coverage || new Date(b.date) - new Date(a.date));
}

// ვრცელი ამბავი მხოლოდ იქიდან იწერება, სადაც სტატია წაიკითხა. ზოგი გამოცემა გვერდს ბოტებს არ უხსნის და
// RSS-ის ერთი წინადადებიდან ერთწინადადებიანი „ამბავი“ გამოდის: ასეთს გამოვტოვებთ და იმავე თემის ლიმიტს
// შემდეგი ამბით ვავსებთ (ხშირად იგივე ამბავი სხვა გამოცემიდან, რომელიც იკითხება).
export const MIN_SOURCE = 700;
// read(finding) → სტატიის ტექსტი ('' თუ ვერ წაიკითხა). აბრუნებს { findings, thin }.
export async function pickReadable(items, opts, read, rounds = 4) {
  const findings = [], thin = [];
  for (let i = 0; i < rounds; i++) {
    const limits = Object.fromEntries(Object.entries(opts.limits ?? {}).map(([t, n]) => [t, Math.max(0, n - findings.filter((f) => f.topic === t).length)]));
    if (!Object.values(limits).some((n) => n > 0)) break;
    const got = pick(items, { ...opts, limits, seen: [...(opts.seen ?? []), ...thin.map((f) => f.id), ...findings.map((f) => f.id)], published: [...(opts.published ?? []), ...findings.map((f) => f.title)] });
    if (!got.length) break;
    for (const f of got) {
      const body = String(await read(f) ?? '');
      if (body.length > String(f.text ?? '').length) f.text = body;
      (String(f.text ?? '').length >= MIN_SOURCE ? findings : thin).push(f);
    }
  }
  return { findings, thin };
}

export const newsId = (url) => `n-${crypto.createHash('sha1').update(String(url)).digest('hex').slice(0, 12)}`;

// items: [{ source, url, title, description, date, topic }] ყველა წყაროდან. აბრუნებს ამ გაშვების ამბებს.
// ერთი და იგივე ამბავი ორი გამოცემიდან ერთხელ შედის; თემაზე მაქსიმუმ limits[topic].
// published: უკვე გამოქვეყნებული ამბების წყაროს სათაურები (agents/news/titles.json), რომ იგივე ამბავი სხვა გამოცემიდან მეორედ არ მოვიდეს.
export function pick(items, { seen = [], cutoff = 0, limits = {}, published = [] } = {}) {
  const fresh = items.filter((it) => it.topic && safeImage(it.url) &&new Date(it.date).getTime() > cutoff && !seen.includes(newsId(it.url)));
  const out = [];
  for (const it of rank(fresh)) {
    if ((limits[it.topic] ?? 0) <= out.filter((o) => o.topic === it.topic).length) continue;
    if (out.some((o) => sameStory(o.title, it.title)) || published.some((t) => sameStory(t, it.title))) continue;
    out.push({ id: newsId(it.url), kind: 'news', topic: it.topic, source: it.source, game: it.source, title: entities(it.title), text: entities(it.description), url: it.url, date: new Date(it.date).toISOString(), coverage: it.coverage });
  }
  return out;
}

// ── გამოსვლები Steam-იდან ─────────────────────────────────────────────────
const clean = (s, n) => String(s ?? '').replace(/<[^>]*>/g, ' ').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#0?39;/g, "'").replace(/\s+/g, ' ').trim().slice(0, n);
// Steam-ის ძებნა „პოპულარული ახალი გამოსვლები“ (filter=popularnew, json=1) → აპების ნომრები, Steam-ის რიგით.
// რომელი გამოსვლაა პოპულარული, Steam წყვეტს და არა ჩვენ: სიაში მხოლოდ ის ხვდება, რასაც ხალხი ყიდულობს.
export const RELEASES_URL = 'https://store.steampowered.com/search/results/?filter=popularnew&sort_by=Released_DESC&json=1&cc=us&l=english';
export const releaseAppIds = (json) => [...new Set((json?.items ?? []).map((x) => /\/apps\/(\d+)\//.exec(x?.logo ?? '')?.[1]).filter(Boolean))];
// appdetails → გამოსვლის ამბავი. null: თამაში არ არის, ჯერ არ გამოსულა, დემოა, ან მხოლოდ ზრდასრულთათვისაა.
export function releaseFinding(json, appId, now = new Date()) {
  const d = json?.[appId]?.success ? json[appId].data : null;
  if (!d || d.type !== 'game' || !d.name || d.release_date?.coming_soon !== false) return null;
  if (/(^|[^a-z])(prologue|demo|playtest)([^a-z]|$)/i.test(d.name)) return null;
  if ((d.content_descriptors?.ids ?? []).some((i) => i === 3 || i === 4)) return null;
  const p = d.platforms ?? {};
  const facts = [
    `Released: ${clean(d.release_date.date, 40)}.`,
    d.developers?.length && `Developer: ${d.developers.map((x) => clean(x, 80)).join(', ')}.`,
    d.publishers?.length && `Publisher: ${d.publishers.map((x) => clean(x, 80)).join(', ')}.`,
    d.genres?.length && `Genres: ${d.genres.map((g) => clean(g.description, 40)).join(', ')}.`,
    `Platforms: ${[p.windows && 'Windows', p.mac && 'macOS', p.linux && 'Linux'].filter(Boolean).join(', ')}.`,
    d.is_free ? 'Price: free to play.' : d.price_overview?.final_formatted ? `Price: ${clean(d.price_overview.final_formatted, 20)}.` : null,
    `About: ${clean(d.short_description, 500)}`,
  ].filter(Boolean).join(' ');
  const url = `https://store.steampowered.com/app/${appId}/`;
  return { id: `n-rel-${appId}`, kind: 'news', topic: 'release', source: 'Steam', game: clean(d.name, 120), title: `${clean(d.name, 120)} released on Steam`, text: facts, url, date: now.toISOString(), popularity: d.recommendations?.total ?? 0, image: safeImage(d.header_image) };
}

// ── სურათი ────────────────────────────────────────────────────────────────
// მხოლოდ https მისამართი, ბრჭყალებისა და ჰარების გარეშე: ის პირდაპირ გვერდის src-ში ხვდება.
export function safeImage(u) {
  const s = String(u ?? '').replace(/&amp;/g, '&').trim();
  if (!/^https:\/\/[^\s"'<>\\]+$/.test(s) || s.length > 600) return undefined;
  try { new URL(s); return s; } catch { return undefined; }
}
// სტატიის გასაზიარებელი სურათი (og:image): ის, რასაც გამოცემა თვითონ აჩვენებს ბმულის გაზიარებისას.
export function ogImage(html) {
  const h = String(html ?? '');
  for (const tag of h.match(/<meta\b[^>]*>/gi) ?? []) {
    if (!/(?:property|name)\s*=\s*["'](?:og:image(?::secure_url)?|twitter:image)["']/i.test(tag)) continue;
    const img = safeImage(/content\s*=\s*["']([^"']+)["']/i.exec(tag)?.[1]);
    if (img) return img;
  }
  return undefined;
}
// არსებულ ამბის ფაილს სურათი ემატება (სხვა არაფერი იცვლება); თუ უკვე აქვს, ფაილი იგივე რჩება.
export function withImage(md, image) {
  const img = safeImage(image);
  if (!img || /^image:/m.test(md)) return md;
  return md.replace(/^draft:/m, () => `image: ${JSON.stringify(img)}\ndraft:`);
}

// ── ქართული ტექსტის შემოწმება ─────────────────────────────────────────────
const LINK = /https?:\/\/|www\.|\b[a-z0-9-]{2,}\.(?:com|net|org|io|to|ru|cc|me|gg|se|tv|info|site|xyz)\b/i;
// პლატფორმები, რომელთა სახელი თვითონაა მისამართი: ამბავში მათი ხსენება ბმული არ არის.
const PLATFORM_NAMES = /\b(itch\.io|twitch\.tv)\b/gi;
const MARKUP = /[<>`]|\]\(|!\[|\]:|\b(?:javascript|vbscript|data):/i;
export function checkNewsText(finding, text) {
  const p = [...checkText(finding, text, { bodyMax: BODY_MAX }), ...checkDepth(finding, text)];
  if (text && typeof text === 'object' && text.skip !== true) {
    const all = [text.title, text.summary, text.body, text.titleEn, text.summaryEn, text.bodyEn, ...(Array.isArray(text.tags) ? text.tags : [])].filter((x) => typeof x === 'string').join(' ');
    // ტექსტში მისამართი არ იწერება: ერთადერთი ბმული წყაროა, და ის კოდს გადმოაქვს. პირატობის ამბავში ეს ჩამოსატვირთ საიტებსაც ეხება.
    if (LINK.test(all.replace(PLATFORM_NAMES, ' '))) p.push('ტექსტში ბმული ან საიტის მისამართი არ იწერება');
    // body გვერდზე Markdown-ად იხატება, იქ კი HTML და ბმული სრულდება. წყაროს ტექსტი უცხოა და აგენტს
    // შეიძლება კოდი „გადმოაცემინოს“; ამბავს ადამიანი არ კითხულობს, ამიტომ ნიშნებს კოდი კრძალავს.
    if (MARKUP.test([all, typeof text.game === 'string' ? text.game : ''].join(' '))) p.push('ტექსტში HTML, Markdown-ის ბმული/სურათი ან კოდის ნიშნები (< > ` ]( ![) არ იწერება');
  }
  return p;
}

export const withoutImage = (md) => String(md).replace(/^image:.*\r?\n/m, '');

// ── საიტის ფაილი ──────────────────────────────────────────────────────────
const y = (v) => JSON.stringify(String(v));
export function newsFileName(finding, taken = new Set()) {
  const base = `${finding.date.slice(0, 10)}-${slugify(finding.topic === 'release' ? finding.game : finding.title)}`;
  let name = base, i = 2;
  while (taken.has(`${name}.md`)) name = `${base}-${i++}`;
  return `${name}.md`;
}
// draft: false. gameLink-ს კოდი ამატებს (Steam-ის ზუსტი დამთხვევა), აგენტი ბმულს ვერ წერს.
// ინგლისური ტექსტი ცალკე ფაილშია: englishBody(text) → src/content/en/news/<იგივე სახელი> (src/content.config.ts).
export function newsMarkdown(finding, text) {
  // წყაროს ბმული გვერდზე href-ში ხვდება: მხოლოდ https (ფიდიდან javascript: ან სხვა სქემა არ გადის).
  if (!safeImage(finding.url)) throw new Error(`წყაროს ბმული https არ არის: ${String(finding.url).slice(0, 80)}`);
  return ['---',
    `title: ${y(text.title.trim())}`, `date: ${finding.date}`, `summary: ${y(text.summary.trim())}`,
    `titleEn: ${y(text.titleEn.trim())}`, `summaryEn: ${y(text.summaryEn.trim())}`,
    `tags: ${JSON.stringify(text.tags.slice(0, 3).map((t) => String(t).trim()))}`, `topic: ${y(finding.topic)}`,
    'ai: true', `sourceName: ${y(finding.source)}`, `sourceUrl: ${y(finding.url)}`, ...(safeImage(finding.image) ? [`image: ${y(safeImage(finding.image))}`] : []),
    ...(finding.gameLink ? [`gameName: ${y(finding.gameLink.name)}`, `gameUrl: ${y(finding.gameLink.url)}`] : []), 'draft: false', '---', '', text.body.trim(), ''].join('\n');
}

// ── სტატიის ტექსტი და თამაშის ბმული ───────────────────────────────────────
// RSS-ის ამონარიდი ერთი-ორი წინადადებაა და მისგან შინაარსიანი ამბავი არ გამოდის: აგენტს სტატიის ტექსტიც ეძლევა.
// ტექსტი მონაცემია: აგენტი მას გადმოსცემს თავისი სიტყვებით და მოკლედ, არ თარგმნის.
const DROP = /<(script|style|noscript|figure|figcaption|aside|nav|footer|header|form|button|svg|iframe)\b[\s\S]*?<\/\1>/gi;
export function articleText(html, max = 6000) {
  const page = String(html ?? '');
  const scope = (/<article\b[\s\S]*<\/article>/i.exec(page)?.[0] ?? page).replace(DROP, ' ');
  const out = [];
  let size = 0;
  for (const m of scope.matchAll(/<p\b[^>]*>([\s\S]*?)<\/p>/gi)) {
    const t = entities(m[1].replace(/<br\s*\/?>/gi, ' ').replace(/<[^>]+>/g, '')).replace(/&nbsp;/g, ' ').replace(/&quot;/g, '"').replace(/&(?:lt|gt);/g, ' ').replace(/\s+/g, ' ').trim();
    // მოკლე ხაზები (ავტორი, „წაიკითხე ასევე“, ღილაკები) ამბის ტექსტი არ არის.
    if (t.length < 60 || /^(read more|also read|related|subscribe|sign up|follow us|advertisement)/i.test(t)) continue;
    if (size + t.length > max) break;
    out.push(t); size += t.length;
  }
  return out.join('\n\n');
}

const norm = (s) => String(s ?? '').toLowerCase().replace(/[™®©]/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
// Steam-ის ძებნის პასუხიდან: მხოლოდ ზუსტად იგივე სახელის თამაში. მსგავსი სახელი არ ითვლება.
export const STORE_SEARCH = (name) => `https://store.steampowered.com/api/storesearch/?term=${encodeURIComponent(name)}&l=english&cc=us`;
export function storeMatch(json, name) {
  const want = norm(name);
  if (!want) return null;
  const hit = (json?.items ?? []).find((x) => x?.type === 'app' && norm(x.name) === want && /^\d+$/.test(String(x.id)));
  return hit ? { name: String(hit.name).slice(0, 120), url: `https://store.steampowered.com/app/${hit.id}/` } : null;
}

export const BODY_MAX = 2400;
const LONG_SOURCE = 1500; // ამაზე გრძელი წყაროდან ამბავი სრული უნდა იყოს
export function checkDepth(finding, text) {
  const p = [];
  if (!text || typeof text !== 'object' || text.skip === true) return p;
  const src = String(finding.text ?? '');
  const body = String(text.body ?? '');
  const paras = body.split(/\n\s*\n/).filter((x) => x.trim());
  if (finding.topic !== 'release' && src.length >= LONG_SOURCE) {
    if (body.length < 700) p.push('body: წყარო ვრცელია, ამბავი კი მოკლე. დაწერე 3-5 აბზაცი (700 სიმბოლოდან): რა მოხდა, დეტალები, კონტექსტი, რა იქნება შემდეგ');
    if (paras.length < 3) p.push('body: დაყავი აბზაცებად (ცარიელი ხაზით), მინიმუმ 3');
    // ინგლისურად მოკლე, მაგრამ სრული სტატია: 2-3 აბზაცი.
    const en = String(text.bodyEn ?? '').split(/\n\s*\n/).filter((x) => x.trim());
    if (en.length < 2 || en.length > 3) p.push('bodyEn: ინგლისური ტექსტი 2-3 აბზაცია (ცარიელი ხაზით გაყოფილი): რა მოხდა, დეტალები, რა იქნება შემდეგ');
  }
  // გადმოცემაა და არა თარგმანი: ქართული ტექსტი წყაროს ნახევარზე მეტი არ უნდა იყოს.
  if (src.length >= 600 && body.length > src.length * 0.6) p.push('body: წყაროსთან შედარებით ძალიან გრძელია; ეს გადმოცემაა და არა თარგმანი');
  if (text.game !== undefined) {
    if (typeof text.game !== 'string' || !text.game.trim() || text.game.length > 80) p.push('game: თამაშის სახელი, 80 სიმბოლომდე');
    else if (!norm(`${finding.title} ${src}`).includes(norm(text.game))) p.push('game: ეს სახელი წყაროში არ წერია');
  }
  return p;
}
