// ვაკანსიების წყაროების კანდიდატების შემოწმება. სუფთა ფუნქციები: ქსელს და დისკს არ ეხება.
// აგენტი (AI) მხოლოდ იმას გვთავაზობს, სად არის სტუდიის კარიერის გვერდი. ვაკანსიებს გვერდიდან კოდი კითხულობს
// (scripts/lib/jobs.mjs), ამიტომ ვაკანსიის სათაურს ან ბმულს AI ვერ გამოიგონებს. აქ მოწმდება ორი რამ:
// გვერდი მართლა ამ სტუდიისაა, და წყარო მართლა ვაკანსიებს იძლევა და არა მენიუს ბმულებს.
import { isUrl, site, urlKey, compact, pageText } from './candidates.mjs';
import { parseSource, keepLocal, normalize } from './jobs.mjs';

const TYPES = ['jsonld', 'greenhouse', 'lever', 'links'];
const CAREER_WORDS = /careers?\b|\bjobs?\b|vacanc|hiring|open positions?|work with us|join (our|the) team|ვაკანს|კარიერ|დასაქმ/i;
// პლატფორმები, რომლებზეც სტუდიას მხოლოდ პროფილი აქვს: ასეთი „საიტი“ სტუდიის საკუთარი არ არის და კუთვნილებას ვერ ადასტურებს.
export const PLATFORMS = new Set(['linktr.ee', 'artstation.com', 'steamdeck.com', 'steampowered.com', 'steamcommunity.com', 'itch.io', 'facebook.com', 'instagram.com', 'linkedin.com', 'youtube.com', 'x.com', 'twitter.com', 'discord.gg', 'google.com', 'apple.com', 'github.com', 'carrd.co', 'behance.net']);
export const ownSite = (website) => isUrl(website) && !PLATFORMS.has(site(website));
// მენიუს და სოციალური ბმულების სათაურები: თუ „ვაკანსიებში“ ესენი მოხვდა, linkPattern ზედმეტად ფართოა.
const NOT_A_JOB = /^(home|about( us)?|contact( us)?|careers?|jobs?|blog|news|games?|privacy( policy)?|terms.*|cookie.*|press|support|login|sign ?in|apply( now)?|read more|learn more|see all|view all|back|next|previous|facebook|instagram|linkedin|twitter|x|youtube|discord|tiktok|მთავარი|ჩვენ შესახებ|კონტაქტი|კარიერა|ვაკანსიები|სიახლეები|თამაშები)$/i;

// ATS-ის API მისამართიდან დაფის სახელი: ის კარიერის ბმულშიც უნდა ეწეროს.
export function atsToken(src) {
  let u; try { u = new URL(src.url); } catch { return null; }
  if (src.type === 'greenhouse') return /^boards-api\.greenhouse\.io$/.test(u.hostname) ? u.pathname.match(/^\/v1\/boards\/([^/]+)\/jobs\/?$/)?.[1] ?? null : null;
  if (src.type === 'lever') return /^api(\.eu)?\.lever\.co$/.test(u.hostname) ? u.pathname.match(/^\/v0\/postings\/([^/]+)\/?$/)?.[1] ?? null : null;
  return null;
}

// 1) ფორმა. studio: { slug, origin, website, careersUrl } ან undefined; configured: სტუდიები, რომლებსაც წყარო უკვე აქვთ.
export function checkShape(c, studio, configured = []) {
  const p = [];
  if (!c || typeof c !== 'object') return ['ფაილი ობიექტი არ არის'];
  if (!studio) return [`სტუდია საიტზე არ არის: ${c.studio}`];
  if (c.studio !== studio.slug) p.push('studio ფაილის სახელს უნდა ემთხვეოდეს');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(c.found ?? '')) p.push('found: თარიღი YYYY-MM-DD');
  if (!ownSite(studio.website)) return [...p, 'სტუდიას საკუთარი საიტი არ უწერია (ან პლატფორმის პროფილია): კარიერის გვერდის კუთვნილებას ვერ შევამოწმებთ'];
  if (!isUrl(c.careersUrl) || !c.careersUrl.startsWith('https://')) return [...p, 'careersUrl: https ბმული'];
  const own = site(c.careersUrl) === site(studio.website);
  if (!own) {
    if (!isUrl(c.foundVia)) p.push('careersUrl სტუდიის საიტზე არ არის: foundVia-ში მიუთითე სტუდიის საიტის გვერდი, რომელიც მასზე აბმულებს');
    else if (site(c.foundVia) !== site(studio.website)) p.push('foundVia სტუდიის საკუთარ საიტზე უნდა იყოს');
  }
  const sources = Array.isArray(c.sources) ? c.sources : null;
  if (!sources) return [...p, 'sources: სია (შეიძლება ცარიელი)'];
  if (sources.length && configured.includes(studio.slug)) p.push('ამ სტუდიას წყარო უკვე აქვს scripts/job-sources.json-ში');
  if (!sources.length && studio.careersUrl) p.push('ახალი არაფერია: careersUrl უკვე უწერია და წყაროს არ ამატებ');
  sources.forEach((s, i) => {
    const at = `sources[${i}]`;
    if (!TYPES.includes(s?.type)) return p.push(`${at}.type: ${TYPES.join(' | ')}`);
    if (!isUrl(s.url) || !s.url.startsWith('https://')) return p.push(`${at}.url: https ბმული`);
    for (const k of Object.keys(s)) if (!['type', 'url', 'linkPattern', 'match'].includes(k)) p.push(`${at}.${k}: ასეთი ველი არ არსებობს`);
    if (s.type === 'links' || s.type === 'jsonld') {
      if (site(s.url) !== site(c.careersUrl)) p.push(`${at}.url: იმავე საიტზე უნდა იყოს, რაც careersUrl`);
    } else {
      const token = atsToken(s);
      if (!token) p.push(`${at}.url: ${s.type}-ის API მისამართი არ არის`);
      else if (!new URL(c.careersUrl).pathname.toLowerCase().split('/').includes(token.toLowerCase())) p.push(`${at}: დაფის სახელი „${token}“ careersUrl-ში არ წერია`);
    }
    if (s.type === 'links') {
      try {
        const re = new RegExp(s.linkPattern);
        if (!s.linkPattern || re.test(c.careersUrl) || re.test(studio.website)) p.push(`${at}.linkPattern: ზედმეტად ფართოა (თვითონ კარიერის გვერდს ან მთავარ გვერდსაც ემთხვევა)`);
      } catch { p.push(`${at}.linkPattern: არასწორი regex`); }
    } else if (s.linkPattern !== undefined) p.push(`${at}.linkPattern მხოლოდ links ტიპზეა`);
    if (s.match !== undefined) { try { new RegExp(s.match); } catch { p.push(`${at}.match: არასწორი regex`); } }
    if (studio.origin === 'foreign' && !s.match) p.push(`${at}.match სავალდებულოა უცხოურ სტუდიაზე (მაგ. "Tbilisi|Georgia|თბილისი"), რომ მხოლოდ ადგილობრივი ვაკანსიები მოხვდეს`);
  });
  return p;
}

// 2) გვერდებზე შემოწმება. pages: Map<url, { html } | { error }>. აბრუნებს { problems, jobs }.
export function checkPages(c, studio, pages) {
  const p = [];
  const careers = pages.get(c.careersUrl);
  if (!careers || careers.error) p.push(`careersUrl: ვერ წაიკითხა (${careers?.error ?? 'არ გადმოწერილა'})`);
  if (site(c.careersUrl) === site(studio.website)) {
    if (careers?.html && !CAREER_WORDS.test(pageText(careers.html.replace(/<!--[\s\S]*?-->/g, '')))) p.push('careersUrl: გვერდზე ვაკანსიებზე ან კარიერაზე არაფერი წერია');
  } else {
    const via = pages.get(c.foundVia);
    if (!via || via.error) p.push(`foundVia: ვერ წაიკითხა (${via?.error ?? 'არ გადმოწერილა'})`);
    else if (!compact(via.html.replace(/https?:\/\/(www\.)?/gi, ' ')).includes(compact(urlKey(c.careersUrl)))) p.push('foundVia: სტუდიის საიტის ეს გვერდი careersUrl-ზე არ აბმულებს');
  }
  const jobs = [];
  const dropped = new Set();
  (c.sources ?? []).forEach((s, i) => {
    const at = `sources[${i}]`;
    const page = pages.get(s.url);
    if (!page || page.error) return p.push(`${at}: ვერ წაიკითხა (${page?.error ?? 'არ გადმოწერილა'})`);
    let all;
    try { all = parseSource(s, page.html); } catch (err) { return p.push(`${at}: ვერ გაირჩა (${err.message})`); }
    const kept = normalize(studio.slug, keepLocal(all, s.match));
    // რა ადგილები გაიფილტრა: აქ ჩანს, თუ match-მა ნამდვილი ადგილობრივი ვაკანსია დაკარგა (მაგ. „Tblisi“).
    const keptUrls = new Set(kept.map((j) => j.url));
    for (const j of all) if (!keptUrls.has(j.url)) dropped.add(j.location || '(ადგილის გარეშე)');
    if (s.type === 'links') {
      // ბმულებით ამოკრეფა ყველაზე მყიფეა: შაბლონი მხოლოდ მაშინ მიიღება, თუ ახლავე ნამდვილ ვაკანსიებს იძლევა.
      if (!all.length) p.push(`${at}: შაბლონს ახლა არცერთი ბმული არ ემთხვევა, ამიტომ ვერ შემოწმდება. თუ ვაკანსია არ არის, წყაროს ნუ ამატებ (sources: [])`);
      // ერთ ვაკანსიაზე ხშირად რამდენიმე ბმულია (სურათი, სათაური, „Read more“). საიტზე პირველი ხვდება, ამიტომ პირველს ვამოწმებთ.
      for (const j of normalize(studio.slug, all, Infinity)) {
        if (site(j.url) !== site(c.careersUrl)) p.push(`${at}: ბმული სხვა საიტზე გადის: ${j.url}`);
        if (NOT_A_JOB.test(j.title.trim())) p.push(`${at}: „${j.title}“ ვაკანსია არ არის, შაბლონი დაავიწროვე`);
      }
      if (all.length > 40) p.push(`${at}: ${all.length} ბმული ემთხვევა, შაბლონი ზედმეტად ფართოა`);
    }
    jobs.push(...kept);
  });
  return { problems: p, jobs, dropped: [...dropped].sort() };
}

// 3) careersUrl-ის ჩაწერა სტუდიის ფაილში (სხვა არაფერი იცვლება).
export function setCareersUrl(md, url) {
  const line = `careersUrl: ${JSON.stringify(url)}`;
  if (/^careersUrl:.*$/m.test(md)) return md.replace(/^careersUrl:.*$/m, () => line);
  const anchor = /^website:.*$/m.test(md) ? /^(website:.*)$/m : /^(name:.*)$/m;
  return md.replace(anchor, (m) => `${m}\n${line}`);
}

// HTML-ის ბმულები (სრული მისამართი + ტექსტი): აგენტს უჩვენებს, სად არის კარიერის ბმული და რა შაბლონი აქვთ ვაკანსიებს.
export function pageLinks(html, baseUrl) {
  const out = [];
  for (const m of String(html).replace(/<!--[\s\S]*?-->/g, '').matchAll(/<a\b[^>]*?href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi)) {
    let url; try { url = new URL(m[1], baseUrl); } catch { continue; }
    if (/^https?:$/.test(url.protocol)) out.push({ url: url.href, text: pageText(m[2]).slice(0, 100) });
  }
  return out;
}
