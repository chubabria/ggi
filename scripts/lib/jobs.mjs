// ვაკანსიების ამოკრეფა სტუდიების საკუთარი საიტებიდან. სუფთა ფუნქციები: ქსელს არ ეხება, ტესტებით მოწმდება.
// ვინახავთ მხოლოდ სათაურს, ადგილს და ბმულს. ვაკანსიის ტექსტს არ ვაკოპირებთ.
import crypto from 'node:crypto';

const decode = (s) => String(s ?? '')
  .replace(/<[^>]*>/g, ' ')
  .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#0?39;|&apos;/g, "'")
  .replace(/\s+/g, ' ').trim();

function absolute(href, base) {
  try {
    const u = new URL(href, base);
    return /^https?:$/.test(u.protocol) ? u.href : null;
  } catch { return null; }
}

const job = (title, url, location = '') => ({ title: decode(title).slice(0, 140), url, location: decode(location).slice(0, 80) });

// 1) schema.org JobPosting (<script type="application/ld+json">) — ყველაზე სანდო წყარო.
export function parseJsonLd(html, baseUrl) {
  const out = [];
  for (const m of String(html).matchAll(/<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)) {
    let data;
    try { data = JSON.parse(m[1]); } catch { continue; }
    const walk = (node) => {
      if (Array.isArray(node)) return node.forEach(walk);
      if (!node || typeof node !== 'object') return;
      if ([].concat(node['@type'] || []).includes('JobPosting')) {
        const loc = [].concat(node.jobLocation || [])[0]?.address;
        const place = typeof loc === 'string' ? loc : [loc?.addressLocality, loc?.addressCountry?.name ?? loc?.addressCountry].filter((x) => typeof x === 'string' && x).join(', ');
        const url = absolute(node.url || baseUrl, baseUrl);
        if (node.title && url) out.push(job(node.title, url, place || (node.jobLocationType === 'TELECOMMUTE' ? 'დისტანციური' : '')));
      }
      if (node['@graph']) walk(node['@graph']);
      if (node.itemListElement) walk([].concat(node.itemListElement).map((x) => x.item ?? x));
    };
    walk(data);
  }
  return out;
}

// 2) Greenhouse-ის საჯარო API: https://boards-api.greenhouse.io/v1/boards/<token>/jobs
export function parseGreenhouse(data) {
  return (data?.jobs || []).filter((j) => j.title && /^https?:\/\//.test(j.absolute_url || ''))
    .map((j) => job(j.title, j.absolute_url, j.location?.name));
}

// 3) Lever-ის საჯარო API: https://api.lever.co/v0/postings/<company>?mode=json
export function parseLever(data) {
  return (Array.isArray(data) ? data : []).filter((j) => j.text && /^https?:\/\//.test(j.hostedUrl || ''))
    .map((j) => job(j.text, j.hostedUrl, j.categories?.location));
}

// ბმულის სათაური. მოკლე ბმული მთლიანად სათაურია. ზოგ საიტზე ბმული მთელი ბარათია (სათაური, ქალაქი, აღწერა ერთად):
// მაშინ ვიღებთ სათაურის ტეგს (h1–h6), ან თუ არ არის, ტექსტის პირველ ნაწილს.
const LONG_LINK = 90;
function linkTitle(inner, full) {
  if (full.length <= LONG_LINK) return full;
  const heading = decode(String(inner).match(/<h[1-6]\b[^>]*>([\s\S]*?)<\/h[1-6]>/i)?.[1]);
  if (heading.length >= 3) return heading;
  const first = String(inner).replace(/<(svg|style|script)\b[\s\S]*?<\/\1>/gi, ' ').split(/<[^>]*>/).map(decode).find((t) => t.length >= 3);
  return first || full;
}

// 4) ჩვეულებრივი გვერდი: ბმულები, რომელთა მისამართი ემთხვევა `linkPattern`-ს (მაგ. "/careers/.+").
export function parseLinks(html, baseUrl, linkPattern) {
  const re = new RegExp(linkPattern);
  const out = [];
  // კომენტარში ჩასმული (გამორთული) ბმულები გვერდზე არ ჩანს და არც ჩვენ ვკითხულობთ.
  for (const m of String(html).replace(/<!--[\s\S]*?-->/g, '').matchAll(/<a\b[^>]*?href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi)) {
    const url = absolute(m[1], baseUrl);
    const full = decode(m[2]);
    const title = linkTitle(m[2], full);
    if (!url || !re.test(url) || title.length < 3) continue;
    const j = job(title, url);
    // როცა ბმული მთელი ბარათია, ქალაქი სათაურში აღარ რჩება: მთელ ტექსტს ვინახავთ მხოლოდ ფილტრისთვის (keepLocal), ფაილში არ იწერება.
    if (title !== full) Object.defineProperty(j, 'context', { value: full.slice(0, 400), enumerable: false });
    out.push(j);
  }
  return out;
}

export function parseSource(src, body) {
  switch (src.type) {
    case 'jsonld': return parseJsonLd(body, src.url);
    case 'greenhouse': return parseGreenhouse(JSON.parse(body));
    case 'lever': return parseLever(JSON.parse(body));
    case 'links': return parseLinks(body, src.url, src.linkPattern);
    default: throw new Error(`უცნობი ტიპი: ${src.type}`);
  }
}

// უცხოური სტუდიისთვის ვტოვებთ მხოლოდ ადგილობრივ ვაკანსიებს: `match` ადგილს ან სათაურს უნდა ემთხვეოდეს.
export function keepLocal(jobs, match) {
  if (!match) return jobs;
  const re = new RegExp(match, 'i');
  return jobs.filter((j) => re.test(j.location) || re.test(j.title) || re.test(j.context ?? ''));
}

export const jobId = (studio, url) => crypto.createHash('sha1').update(`${studio}|${url}`).digest('hex').slice(0, 12);

export function normalize(studio, jobs, limit = 40) {
  const seen = new Set();
  return jobs.filter((j) => (seen.has(j.url) ? false : seen.add(j.url))).slice(0, limit)
    .map((j) => ({ id: jobId(studio, j.url), studio, ...j }));
}

// ძველ სიას ვაერთებთ ახალთან:
//  • წარმატებით წაკითხულ სტუდიაზე რჩება მხოლოდ ის, რაც ახლა ვიპოვეთ (გამქრალი ვაკანსია ქრება);
//  • firstSeen ინახება, რომ „ნანახია“ თარიღი არ შეიცვალოს;
//  • სტუდიაზე, რომელიც ვერ წავიკითხეთ (failed), ძველი ჩანაწერები ხელუხლებელია;
//  • სტუდია, რომელიც წყაროებიდან ამოვიღეთ, სიიდან ქრება.
export function mergeJobs(old, found, { today, fetched, failed = [], configured }) {
  const prev = new Map(old.map((j) => [j.id, j]));
  const kept = old.filter((j) => failed.includes(j.studio) && configured.includes(j.studio));
  const fresh = found.filter((j) => fetched.includes(j.studio))
    .map((j) => ({ ...j, firstSeen: prev.get(j.id)?.firstSeen || today }));
  return [...kept, ...fresh].sort((a, b) => a.studio.localeCompare(b.studio) || a.title.localeCompare(b.title) || a.id.localeCompare(b.id));
}
