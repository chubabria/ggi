// სტუდიების კანდიდატების შემოწმება. სუფთა ფუნქციები: ქსელს და დისკს არ ეხება, ტესტებით მოწმდება.
// აზრი: აგენტი (AI) მხოლოდ კანდიდატს წერს მტკიცებულებებით. საიტზე ხვდება მხოლოდ ის, რაც ამ კოდმა
// თვითონ ნახა გვერდზე. AI-ის ნათქვამს აქ არავინ ენდობა.

export const FIELDS = ['origin', 'kind', 'city', 'hqCountry', 'founded', 'size', 'focus', 'platforms', 'website', 'links', 'summary', 'summaryEn'];
// ველები, რომლებსაც საკუთარი მტკიცებულება სჭირდება (supports-ში ველის სახელით). მტკიცებულების გარეშე ველი არ იწერება.
export const NEEDS_EVIDENCE = ['kind', 'city', 'hqCountry', 'founded', 'size', 'focus', 'platforms'];
const ENUMS = { origin: ['georgian', 'foreign'], kind: ['company', 'team', 'solo'], size: ['1-5', '6-20', '21-50', '51-200', '200+'] };
const SUPPORTS = new Set(['georgia', 'games', ...NEEDS_EVIDENCE]);

const GEO = /georgia|tbilisi|batumi|kutaisi|rustavi|sakartvelo|საქართველო|თბილის|ბათუმ|ქუთაის|რუსთავ|ქართულ|ქართველ/i;
// აშშ-ის შტატი ჯორჯია: ყველაზე ადვილი შეცდომა ამ საქმეში.
const US_STATE = /\b(Atlanta|Savannah|Alpharetta|Georgia Tech|State of Georgia|Georgia,? (USA|U\.S\.A?\.?|United States))\b|, GA\b/;

// გვერდები, რომლებიც მაღაზიის აღწერას იმეორებენ: დამოუკიდებელ მეორე წყაროდ არ ითვლება.
const MIRRORS = new Set(['rawg.io', 'vgdb.co', 'steampeaks.com', 'gamepressure.com', 'steamdb.info', 'steambase.io', 'igdb.com', 'mobygames.com', 'gg.deals', 'isthereanydeal.com', 'steamcharts.com']);
const CITY = { 'თბილისი': /tbilisi|თბილის/i, 'ბათუმი': /batumi|ბათუმ/i, 'ქუთაისი': /kutaisi|ქუთაის/i, 'რუსთავი': /rustavi|რუსთავ/i,
  'ზუგდიდი': /zugdidi|ზუგდიდ/i, 'გორი': /\bgori\b|(?<![ა-ჰ])გორ(ი|ში|ის|ელ)/i, 'ფოთი': /\bpoti\b|(?<![ა-ჰ])ფოთ(ი|ში|ის|ელ)/i, 'თელავი': /telavi|თელავ/i,
  'ქობულეთი': /kobuleti|ქობულეთ/i, 'ახალციხე': /akhaltsikhe|ახალციხ/i, 'ოზურგეთი': /ozurgeti|ოზურგეთ/i, 'ზესტაფონი': /zesta(f|ph|p)oni|ზესტაფონ/i, 'მარნეული': /marneuli|მარნეულ/i };

// საიტის ლექსიკონი (src/lib/studio-terms.js): თემა, ქალაქი და ქვეყანა კატალოგში მხოლოდ აქედანაა, თორემ ინგლისურ გვერდზე ქართული სიტყვა
// ჩანს და ტესტი მთელ PR-ს აჩერებს. აქ მოწმდება, რომ უცნობი სიტყვა მხოლოდ თავის სტუდიას აჩერებდეს. სია აგენტს `known`-ში მისდის.
const TERM_KIND = { focus: 'focus', city: 'city', hqCountry: 'country' };
export const siteTerms = () => Object.fromEntries(Object.entries(TERM_KIND).map(([field, kind]) => [field, Object.keys(STUDIO_TERMS[kind])]));
export function unknownTerms(fields) {
  return Object.entries(TERM_KIND).flatMap(([field, kind]) => [fields?.[field] ?? []].flat()
    .filter((v) => typeof v === 'string' && v.trim() && !hasTerm(kind, v)).map((value) => ({ field, value })));
}

export const isUrl = (u) => { try { return /^https?:$/.test(new URL(u).protocol); } catch { return false; } };

const ENTITIES = { nbsp: ' ', amp: '&', quot: '"', apos: "'", lt: '<', gt: '>', ndash: '-', mdash: '-', rsquo: "'", lsquo: "'", rdquo: '"', ldquo: '"' };
// HTML → ხილული ტექსტი (სკრიპტების და სტილების გარეშე).
export function pageText(html) {
  return String(html ?? '')
    .replace(/<(script|style|noscript|template)\b[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<[^>]*>/g, ' ')
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)))
    .replace(/&([a-z]+);/gi, (m, n) => ENTITIES[n.toLowerCase()] ?? m)
    .replace(/\s+/g, ' ').trim();
}

// შედარებისთვის: მხოლოდ ასოები და ციფრები, პატარა ასოებით. სასვენი ნიშნების და ჰარების სხვაობა ციტატას არ აფუჭებს,
// მაგრამ სიტყვა ან ციფრი თუ განსხვავდება, არ დაემთხვევა.
export const compact = (s) => String(s ?? '').normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
// სახელი მთლიანი სიტყვებით: „Error Games“ არ ემთხვევა „Terror Games“-ს.
const words = (s) => ` ${String(s ?? '').normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()} `;
export const hasName = (text, name) => words(name).trim().length > 0 && words(text).includes(words(name));
// სახელის სხვა ფორმა (aliases): პრესა წერს „Shotx Studio“, Steam „Shotx“; „reroDev“ და „Rero“.
// ნებადართულია მხოლოდ ფორმა, რომელიც სახელისგან ზოგადი დაბოლოებით განსხვავდება; სხვა სახელს აგენტი ვერ მიაწერს.
const GENERIC = ['entertainment', 'interactive', 'productions', 'software', 'studios', 'studio', 'digital', 'gaming', 'games', 'game', 'labs', 'team', 'dev', 'ltd', 'llc', 'inc'];
export function nameCore(s) {
  let c = compact(s);
  for (let cut = true; cut;) {
    cut = false;
    for (const g of GENERIC) if (c.endsWith(g) && c.length - g.length >= 3) { c = c.slice(0, -g.length); cut = true; break; }
  }
  return c;
}
export const isNameForm = (name, alias) => compact(alias) !== compact(name) && nameCore(alias).length >= 4 && nameCore(alias) === nameCore(name);
export const candidateNames = (c) => [c?.name, ...(Array.isArray(c?.aliases) ? c.aliases : [])].filter((n) => typeof n === 'string' && n.trim());
export const hasAnyName = (text, names) => names.some((n) => hasName(text, n));
// ორი ციტატა ერთი და იგივე ტექსტია (პრესრელიზი, გადმოწერილი აღწერა), თუ 30 ასო-ციფრი ზედიზედ ემთხვევა.
export function sameText(a, b) {
  [a, b] = [compact(a), compact(b)].sort((x, y) => x.length - y.length);
  if (a.length < 30) return b.includes(a);
  for (let i = 0; i + 30 <= a.length; i++) if (b.includes(a.slice(i, i + 30))) return true;
  return false;
}
export const hasQuote = (text, quote) => { const q = compact(quote); return q.length > 0 && compact(text).includes(q); };

// საიტი „ორი დამოუკიდებელი წყაროს“ დასათვლელად: store.steampowered.com → steampowered.com, x.itch.io → itch.io.
export function site(url) {
  const labels = new URL(url).hostname.toLowerCase().replace(/^www\./, '').split('.');
  const three = labels.length >= 3 && labels.at(-1).length === 2 && ['com', 'co', 'org', 'net', 'gov', 'edu', 'ac'].includes(labels.at(-2));
  return labels.slice(three ? -3 : -2).join('.');
}

// ბმულის გასაღები დუბლიკატების საპოვნელად: პროტოკოლის, www-ს, ბოლო დახრილი ხაზის და ?query-ს გარეშე.
// Google Play-ზე აპს და დეველოპერს მხოლოდ ?id= განასხვავებს: მის გარეშე ყველა აპი ერთი ბმული გამოდის.
export function urlKey(url) {
  const u = new URL(url);
  const host = u.hostname.replace(/^www\./, '');
  const id = host === 'play.google.com' ? u.searchParams.get('id') : null;
  return (host + u.pathname.replace(/\/+$/, '') + (id ? `?id=${id}` : '')).toLowerCase();
}

// website სტუდიის საკუთარი საიტია. მაღაზია, სოციალური ქსელი და ბმულების გვერდი links-ში იწერება
// (კატალოგში ასე მოხვდა steamdeck.com და linktr.ee ვებგვერდად).
const NOT_OWN_SITE = ['steampowered.com', 'steamcommunity.com', 'steamdeck.com', 'play.google.com', 'apps.apple.com', 'facebook.com', 'instagram.com',
  'youtube.com', 'youtu.be', 'x.com', 'twitter.com', 'tiktok.com', 'linkedin.com', 't.me', 'discord.gg', 'discord.com', 'linktr.ee', 'bit.ly', 'beacons.ai', 'patreon.com'];
export function notOwnSite(url) {
  try {
    const host = new URL(url).hostname.toLowerCase().replace(/^www\./, '');
    return NOT_OWN_SITE.some((d) => host === d || host.endsWith(`.${d}`));
  } catch { return false; }
}

// კატალოგში სტუდია რაღაცით უნდა ჩანდეს: საკუთარი საიტით ან მაღაზიის გვერდით, საიდანაც მისი თამაში წამოვა.
export const hasShowcase = (f) => (isUrl(f?.website) && !notOwnSite(f.website)) || Object.values(f?.links ?? {}).some((u) => STORE_PAGE.test(String(u)));

import { STORE_PAGE } from '../../src/lib/studio-catalog.js';
import { STUDIO_TERMS, hasTerm } from '../../src/lib/studio-terms.js';
export const candidateUrls = (c) => [c.fields?.website, ...Object.values(c.fields?.links ?? {})].filter(isUrl);

// 1) ფორმის შემოწმება, ქსელის გარეშე. existing: [{ slug, name, urls: [] }], rejected: [{ name }].
export function checkShape(slug, c, { existing = [], rejected = [], include = {} } = {}) {
  const p = [];
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug) || slug.length > 80) p.push('ფაილის სახელი: მხოლოდ a-z, 0-9 და ტირე');
  if (!c || typeof c !== 'object') return ['ფაილი ობიექტი არ არის'];
  if (typeof c.name !== 'string' || !c.name.trim()) p.push('name აკლია');
  if (c.aliases !== undefined) {
    if (!Array.isArray(c.aliases) || c.aliases.length > 3 || c.aliases.some((a) => typeof a !== 'string')) p.push('aliases: მაქსიმუმ სამი სახელი, სიად');
    else for (const a of c.aliases) if (!isNameForm(c.name ?? '', a)) p.push(`aliases: „${a}“ არ არის „${c.name}“-ის ფორმა (განსხვავება მხოლოდ ზოგად დაბოლოებაში შეიძლება იყოს: Games, Studio, Dev…)`);
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(c.found ?? '')) p.push('found: თარიღი YYYY-MM-DD');
  const f = c.fields;
  if (!f || typeof f !== 'object') return [...p, 'fields აკლია'];
  const ev = Array.isArray(c.evidence) ? c.evidence : [];
  if (!ev.length) p.push('evidence აკლია');

  for (const k of Object.keys(f)) if (!FIELDS.includes(k)) p.push(`fields.${k}: ასეთი ველი არ არსებობს`);
  for (const [k, allowed] of Object.entries(ENUMS)) if (f[k] !== undefined && !allowed.includes(f[k])) p.push(`fields.${k}: დასაშვებია ${allowed.join(' | ')}`);
  if (!f.origin) p.push('fields.origin აკლია');
  // პარამეტრებით გამორთული ტიპები (agents/config.json).
  if (include.foreign === false && f.origin === 'foreign') p.push('უცხოური სტუდიები პარამეტრებში გამორთულია (studios.include.foreign)');
  if (include.solo === false && f.kind === 'solo') p.push('სოლო დეველოპერები პარამეტრებში გამორთულია (studios.include.solo)');
  if (f.origin === 'foreign' && !f.hqCountry) p.push('უცხოურ სტუდიას hqCountry სჭირდება (მტკიცებულებით)');
  if (f.founded !== undefined && !(Number.isInteger(f.founded) && f.founded >= 1980 && f.founded <= new Date().getFullYear())) p.push('fields.founded: წელი');
  for (const k of ['focus', 'platforms']) if (f[k] !== undefined && !(Array.isArray(f[k]) && f[k].every((x) => typeof x === 'string' && x.trim()))) p.push(`fields.${k}: სტრიქონების სია`);
  for (const k of ['city', 'hqCountry']) if (f[k] !== undefined && (typeof f[k] !== 'string' || !f[k].trim())) p.push(`fields.${k}: ტექსტი`);
  for (const { field, value } of unknownTerms(f)) p.push(`fields.${field}: „${value}“ საიტის სიაში არ არის (known → terms.${field})`);
  if (!hasShowcase(f)) p.push('სტუდიას არც საკუთარი საიტი აქვს და არც მაღაზიის გვერდი (Steam, Google Play, App Store, itch.io): კატალოგში ცარიელი ბარათი გამოვა. გუნდი, რომელსაც ჯერ არაფერი აქვს გამოქვეყნებული, კატალოგში არ ემატება.');
  if (f.website !== undefined && !isUrl(f.website)) p.push('fields.website: ბმული არ არის');
  else if (f.website !== undefined && notOwnSite(f.website)) p.push('fields.website: ეს სტუდიის საკუთარი საიტი არ არის (მაღაზია, სოციალური ქსელი ან ბმულების გვერდი): გადაიტანე fields.links-ში');
  if (f.links !== undefined) {
    if (!f.links || typeof f.links !== 'object' || Array.isArray(f.links)) p.push('fields.links: სახელი → ბმული');
    else for (const [n, u] of Object.entries(f.links)) if (!isUrl(u)) p.push(`fields.links.${n}: ბმული არ არის`);
  }
  // summary ქართულად, summaryEn იგივე ინგლისურად (საიტის ინგლისური ვერსიისთვის, ეტაპი 4A). ორივე სავალდებულოა.
  const known = [c.name, ...ev.map((e) => e?.quote)].join(' ').match(/\d+/g) ?? [];
  for (const [k, max] of [['summary', 200], ['summaryEn', 240]]) {
    const v = f[k];
    if (typeof v !== 'string' || !v.trim()) { p.push(`fields.${k} აკლია`); continue; }
    if (v.length > max) p.push(`fields.${k}: ${max} სიმბოლოზე მეტია`);
    if (k === 'summary' && !/[ა-ჰ]/.test(v)) p.push('fields.summary: ქართულად');
    if (k === 'summaryEn' && /[\u10A0-\u10FF\u1C90-\u1CBF]/.test(v.split(c.name ?? '').join(''))) p.push('fields.summaryEn: ინგლისურად (ქართული ასო მხოლოდ სახელში)');
    // აღწერაში რიცხვი მხოლოდ ის შეიძლება იყოს, რაც სახელში, ციტატებში ან დადასტურებულ დაარსების წელში წერია.
    for (const n of v.match(/\d+/g) ?? []) if (Number(n) !== f.founded && !known.includes(n)) p.push(`fields.${k}: რიცხვი ${n} არც ციტატებში წერია, არც დაარსების წელია`);
  }

  ev.forEach((e, i) => {
    const at = `evidence[${i}]`;
    if (!isUrl(e?.url)) p.push(`${at}.url: ბმული არ არის`);
    if (typeof e?.quote !== 'string' || compact(e.quote).length < 20) p.push(`${at}.quote: მოკლეა (სულ ცოტა 20 ასო-ციფრი)`);
    else if (e.quote.length > 300) p.push(`${at}.quote: 300 სიმბოლოზე მეტია`);
    const s = Array.isArray(e?.supports) ? e.supports : [];
    if (!s.length) p.push(`${at}.supports აკლია`);
    for (const x of s) if (!SUPPORTS.has(x)) p.push(`${at}.supports: უცნობი მნიშვნელობა ${x}`);
    if (s.includes('georgia') && typeof e?.quote === 'string' && !GEO.test(e.quote)) p.push(`${at}: ციტატაში საქართველო, ქალაქი ან „ქართული“ არ წერია`);
  });
  const of = (k) => ev.filter((e) => Array.isArray(e?.supports) && e.supports.includes(k) && isUrl(e.url));
  // დამოუკიდებელი წყაროები: სხვადასხვა საიტი, არა სარკე-აგრეგატორი და არა ერთი და იგივე ტექსტი ორ ადგილას.
  const indep = [];
  for (const e of of('georgia')) {
    if (MIRRORS.has(site(e.url)) || typeof e.quote !== 'string') continue;
    if (!indep.some((k) => site(k.url) === site(e.url) || sameText(k.quote, e.quote))) indep.push(e);
  }
  if (indep.length < 2) p.push('საქართველოსთან კავშირს ორი დამოუკიდებელი მტკიცებულება სჭირდება (supports: georgia): ორი სხვადასხვა საიტი, სხვადასხვა ტექსტით; აგრეგატორი (rawg და მსგავსი) და გადაბეჭდილი პრესრელიზი მეორე წყაროდ არ ითვლება');
  // მნიშვნელობა თვითონ ციტატაში უნდა ეწეროს, სადაც ამის შემოწმება შეიძლება.
  const quoted = (k, test) => of(k).some((e) => typeof e.quote === 'string' && test(e.quote));
  if (Number.isInteger(f.founded) && of('founded').length && !quoted('founded', (q) => q.includes(String(f.founded)))) p.push(`fields.founded: წელი ${f.founded} არცერთ founded-ციტატაში არ წერია`);
  if (typeof f.city === 'string' && of('city').length && !quoted('city', (q) => (CITY[f.city] ?? { test: (x) => x.toLowerCase().includes(f.city.toLowerCase()) }).test(q))) p.push(`fields.city: „${f.city}“ არცერთ city-ციტატაში არ წერია`);
  if (!of('games').length) p.push('მტკიცებულება აკლია, რომ თამაშებს აკეთებს (supports: games)');
  for (const k of NEEDS_EVIDENCE) {
    const set = f[k] !== undefined && !(Array.isArray(f[k]) && !f[k].length);
    if (set && !of(k).length) p.push(`fields.${k}: მტკიცებულება არ აქვს. ან დაამატე (supports: ${k}), ან ველი წაშალე`);
  }

  // დუბლიკატები: უკვე საიტზეა ან ადრე უარყოფილია.
  const name = compact(c.name);
  const urls = new Set(candidateUrls(c).map(urlKey));
  for (const s of existing) {
    if (s.slug === slug || compact(s.name) === name) p.push(`უკვე საიტზეა: ${s.slug}`);
    else if ((s.urls ?? []).filter(isUrl).some((u) => urls.has(urlKey(u)))) p.push(`იგივე ბმული აქვს არსებულ სტუდიას: ${s.slug}`);
  }
  if (rejected.some((r) => compact(r.name) === name)) p.push('ადრე უარყოფილია (agents/studios/rejected.json)');
  return p;
}

// 2) მტკიცებულებების შემოწმება გადმოწერილ გვერდებზე. pages: Map<url, { html } | { error }>.
export function checkEvidence(c, pages) {
  const p = [];
  const name = c.name;
  const names = candidateNames(c);
  let exact = 0; // რამდენ გვერდზე წერია ზუსტად name (და არა მხოლოდ მისი სხვა ფორმა)
  const htmls = [];
  (c.evidence ?? []).forEach((e, i) => {
    const at = `evidence[${i}]`;
    const page = pages.get(e.url);
    if (!page || page.error) return p.push(`${at}: გვერდი ვერ წაიკითხა (${page?.error ?? 'არ გადმოწერილა'}): ${e.url}`);
    htmls.push(page.html);
    const text = pageText(page.html);
    if (!hasQuote(text, e.quote)) return p.push(`${at}: ციტატა გვერდზე არ არის: ${e.url}`);
    if (!hasAnyName(text, names)) p.push(`${at}: გვერდზე სტუდიის სახელი „${c.name}“ არ წერია: ${e.url}`);
    if (hasName(text, name)) exact += 1;
    if (e.supports?.includes('georgia') && US_STATE.test(text)) p.push(`${at}: გვერდი აშშ-ის შტატ ჯორჯიას ახსენებს, სხვა წყარო აირჩიე: ${e.url}`);
  });
  if (names.length > 1 && (c.evidence ?? []).length && !exact) p.push(`არცერთ გვერდზე არ წერია ზუსტად „${c.name}“: name უნდა იყოს ფორმა, რომელსაც ერთი წყარო მაინც იყენებს`);
  // ბმული სტუდიისაა, თუ მის გვერდზე სტუდიის სახელი წერია, ან თუ მასზე უკვე შემოწმებული გვერდი (ან სტუდიის საიტი) აბმულებს.
  const site_ = c.fields?.website;
  const sitePage = isUrl(site_) ? pages.get(site_) : null;
  if (isUrl(site_)) {
    if (!sitePage || sitePage.error) p.push(`fields.website: ვერ წაიკითხა (${sitePage?.error ?? 'არ გადმოწერილა'})`);
    else if (!hasAnyName(pageText(sitePage.html) + ' ' + (sitePage.html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] ?? ''), names)) p.push('fields.website: საიტზე სტუდიის სახელი არ წერია');
    else htmls.push(sitePage.html);
  }
  const linked = compact(htmls.join(' ').replace(/https?:\/\/(www\.)?/gi, ' '));
  for (const [n, u] of Object.entries(c.fields?.links ?? {})) {
    if (!isUrl(u)) continue;
    const page = pages.get(u);
    const own = page && !page.error && hasAnyName(pageText(page.html), names);
    if (!own && !linked.includes(compact(urlKey(u)))) p.push(`fields.links.${n}: ვერ დადასტურდა, რომ ამ სტუდიისაა (არც მის გვერდზე წერია სახელი, არც შემოწმებული გვერდი აბმულებს)`);
  }
  return p;
}

// 3) საიტის ფაილი. იწერება მხოლოდ შემოწმებაგავლილი კანდიდატიდან.
export function toStudioFile(c, today) {
  const f = c.fields;
  const sources = [...new Set(c.evidence.map((e) => site(e.url)))].join(', ');
  const o = {
    name: c.name.trim(), origin: f.origin, kind: f.kind, city: f.city, hqCountry: f.hqCountry, founded: f.founded, size: f.size,
    focus: f.focus ?? [], platforms: f.platforms ?? [], website: f.website, links: f.links,
    summary: f.summary.trim(), summaryEn: f.summaryEn.trim(),
    source: `ავტომატური ძიება, შემოწმებული წყაროები: ${sources}`, sourceEn: `automated search, verified sources: ${sources}`,
  };
  const lines = [];
  for (const [k, v] of Object.entries(o)) {
    if (v === undefined || v === '') continue;
    if (v && typeof v === 'object' && !Array.isArray(v)) {
      if (Object.keys(v).length) lines.push(`${k}:`, ...Object.entries(v).map(([a, b]) => `  ${JSON.stringify(a)}: ${JSON.stringify(b)}`));
    } else lines.push(`${k}: ${JSON.stringify(v)}`);
  }
  return `---\n${lines.join('\n')}\nadded: ${today}\n---\n`;
}
