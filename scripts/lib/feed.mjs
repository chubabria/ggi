// RSS/Atom-ის დამუშავების სუფთა ფუნქციები. ქსელს და AI-ს არ ეხება, ამიტომ ტესტებით სრულად მოწმდება.
import { XMLParser } from 'fast-xml-parser';

const ENTITIES = { '&nbsp;': ' ', '&amp;': '&', '&quot;': '"', '&#39;': "'", '&apos;': "'", '&#8217;': '’', '&rsquo;': '’', '&lt;': '<', '&gt;': '>' };

export const strip = (html) =>
  String(html ?? '').replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;|&amp;|&quot;|&#39;|&apos;|&#8217;|&rsquo;/g, (m) => ENTITIES[m])
    .replace(/\s+/g, ' ').trim();

// ველი შეიძლება იყოს სტრიქონი, ობიექტი ატრიბუტებით, ან ჩადგმული ტეგები (<title>A <b>B</b></title>).
const text = (v) => {
  if (v == null) return '';
  if (typeof v !== 'object') return String(v);
  if (Array.isArray(v)) return v.map(text).join(' ');
  const rest = Object.entries(v).filter(([k]) => k !== '#text' && !k.startsWith('@_')).map(([, x]) => text(x));
  return [text(v['#text']), ...rest].join(' ');
};

// XML ტექსტიდან ჩანაწერების სია. უვარგისი ჩანაწერები (ბმულის, სათაურის ან თარიღის გარეშე) იყრება.
export function parseFeed(xmlText, sourceName) {
  const xml = new XMLParser({ ignoreAttributes: false }).parse(xmlText);
  const rss = xml.rss?.channel?.item;
  const atom = xml.feed?.entry;
  const items = [].concat(rss || atom || []);
  return items.map((it) => {
    const link = rss
      ? text(it.link)
      : [].concat(it.link || []).find((l) => !l['@_rel'] || l['@_rel'] === 'alternate')?.['@_href'];
    return {
      source: sourceName,
      url: String(link || '').trim(),
      title: strip(text(it.title)),
      description: strip(text(it.description ?? it.summary ?? it.content)).slice(0, 1500),
      date: new Date(text(it.pubDate ?? it.published ?? it.updated)),
    };
  }).filter((it) => /^https?:\/\//.test(it.url) && it.title && !Number.isNaN(it.date.getTime()));
}

// ჩანაწერის სურათი ფიდიდან: ბმული → სურათის მისამართი. იყენებს media:content / media:thumbnail / enclosure-ს,
// ან ტექსტში ჩასმულ პირველ <img>-ს. გამოსადეგია, როცა გამოცემა სტატიის გვერდს ბოტებს არ უხსნის.
export function feedImages(xmlText) {
  const xml = new XMLParser({ ignoreAttributes: false }).parse(xmlText);
  const out = new Map();
  for (const it of [].concat(xml.rss?.channel?.item || [])) {
    const media = [].concat(it['media:content'] || [], it['media:thumbnail'] || [], it.enclosure || [])
      .find((m) => m?.['@_url'] && !/^(audio|video)\//.test(m['@_type'] ?? ''))?.['@_url'];
    const inline = /<img[^>]*\ssrc=["']([^"']+)["']/i.exec(`${text(it['content:encoded'])} ${text(it.description)}`)?.[1];
    const img = media || inline;
    if (img && /^https:\/\//.test(img)) out.set(text(it.link).trim(), String(img));
  }
  return out;
}

// ახალი ჩანაწერები: ვადაში და ჯერ უნახავი; წყაროზე მაქსიმუმ `max`.
export const freshItems = (items, { seen, cutoff, max = 3 }) =>
  items.filter((it) => it.date.getTime() > cutoff && !seen.has(it.url)).slice(0, max);

export const newestFirst = (items, limit) => [...items].sort((a, b) => b.date - a.date).slice(0, limit);

export const slugify = (s) =>
  String(s).toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60).replace(/-+$/, '') || 'news';

const yaml = (s) => JSON.stringify(String(s)); // JSON სტრიქონი ვალიდური YAML სტრიქონია

export const draftFileName = (item) => `${item.date.toISOString().slice(0, 10)}-${slugify(item.title)}.md`;

// დრაფტის ფაილის შიგთავსი. ყოველთვის draft: true და ai: true: გამოქვეყნებას ადამიანი წყვეტს.
// ინგლისური სათაური და შეჯამება (titleEn, summaryEn) აქვეა, ინგლისური ტექსტი ცალკე ფაილშია (englishBody).
export function draftMarkdown(item, d) {
  return [
    '---',
    `title: ${yaml(d.title)}`,
    `date: ${item.date.toISOString()}`,
    `summary: ${yaml(d.summary)}`,
    ...(d.titleEn ? [`titleEn: ${yaml(d.titleEn)}`] : []),
    ...(d.summaryEn ? [`summaryEn: ${yaml(d.summaryEn)}`] : []),
    `tags: ${JSON.stringify(d.tags.slice(0, 3))}`,
    'ai: true',
    `sourceName: ${yaml(item.source)}`,
    `sourceUrl: ${yaml(item.url)}`,
    'draft: true',
    '---',
    '',
    d.body.trim(),
    '',
  ].join('\n');
}

// ინგლისური ტექსტის ფაილი (src/content/en/news/<იგივე სახელი>): მხოლოდ Markdown ტექსტი, frontmatter-ის გარეშე
// (სათაური და შეჯამება ქართულ ფაილშია, titleEn / summaryEn). null, თუ ინგლისური ტექსტი არ არის.
export const englishBody = (d) => (typeof d?.bodyEn === 'string' && d.bodyEn.trim() ? `${d.bodyEn.trim()}\n` : null);
