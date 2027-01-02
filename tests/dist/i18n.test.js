// ორენოვანი საიტი აწყობის შემდეგ: ინგლისური გვერდები (/en/…), hreflang, გადამრთველი, ქართული ტექსტის არარსებობა.
// ეშვება `npm run build`-ის შემდეგ (როგორც tests/dist/site.test.js).
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import YAML from 'yaml';
import { TRANSLATED, LOCALES, hasVersion } from '../../src/i18n/routes.js';
import en from '../../src/i18n/en.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const dist = path.join(root, 'dist');
const BASE = (process.env.BASE_PATH || '/').replace(/\/?$/, '/'); // '/' ან '/ggi/'
const ORIGIN = 'https://ggi.ge';
const GEO = /[Ⴀ-ჿᲐ-Ჿⴀ-⴯]/;

if (!fs.existsSync(path.join(dist, 'index.html'))) throw new Error('dist/ არ არსებობს. ჯერ გაუშვი: npm run build');

const walk = (dir) => fs.readdirSync(dir, { withFileTypes: true })
  .flatMap((e) => (e.isDirectory() ? walk(path.join(dir, e.name)) : [path.join(dir, e.name)]));
const all = walk(dist).filter((f) => f.endsWith('.html')).map((file) => ({ rel: path.relative(dist, file).replace(/\\/g, '/'), html: fs.readFileSync(file, 'utf8') }));
const enPages = all.filter((p) => p.rel.startsWith('en/'));
const html = (rel) => all.find((p) => p.rel === rel)?.html;
const attrs = (h, re) => [...h.matchAll(re)].map((m) => m[1].replace(/&amp;/g, '&'));
const tagsOf = (h, name) => h.match(new RegExp(`<${name}\\b[^>]*>`, 'g')) || [];
const attr = (tag, name) => tag.match(new RegExp(`\\s${name}="([^"]*)"`))?.[1]?.replace(/&amp;/g, '&');

function resolves(href) {
  const clean = decodeURIComponent(href.split('#')[0].split('?')[0]);
  if (!clean.startsWith(BASE)) return false;
  const p = path.join(dist, clean.slice(BASE.length));
  return fs.existsSync(p) && (fs.statSync(p).isFile() || fs.existsSync(path.join(p, 'index.html')));
}
// ინგლისური გვერდები, რომლებიც უნდა არსებობდეს (TRANSLATED.en, ვარსკვლავის გარეშე).
const expected = TRANSLATED.en.filter((p) => !p.endsWith('*')).map((p) => `en${p}index.html`);
// ვარსკვლავიანი ჩანაწერი ('/games/*'): მის ქვეშ ყველა ქართულ გვერდს ინგლისურიც აქვს და პირიქით.
const starred = TRANSLATED.en.filter((p) => p.endsWith('*')).map((p) => p.slice(1, -1)); // 'games/'
const under = (rel, dir) => rel.startsWith(dir) && rel !== `${dir}index.html`;
// ქართული გვერდები, რომლებსაც ინგლისური ვერსია ჯერ არ აქვთ (მაგ. login/index.html).
const kaOnly = all.map((p) => p.rel).filter((rel) => !rel.startsWith('en/') && rel.endsWith('/index.html') && !hasVersion('en', `/${rel.replace(/index\.html$/, '')}`)).sort();

// კონტენტის ფაილები (frontmatter): სახელები და სათაურები ორიგინალის ენაზე რჩება.
const frontmatter = (dir) => fs.readdirSync(path.join(root, dir)).filter((x) => x.endsWith('.md'))
  .map((f) => YAML.parse(fs.readFileSync(path.join(root, dir, f), 'utf8').replace(/\r\n/g, '\n').match(/^---\n([\s\S]*?)\n---/)[1]));
const esc = (s) => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
// სიახლეები, რომლებსაც ინგლისური ვერსია აქვს: titleEn / summaryEn და ტექსტი src/content/en/news/<id>.md-ში.
const newsEn = fs.readdirSync(path.join(root, 'src/content/news')).filter((f) => f.endsWith('.md')).map((f) => {
  const raw = fs.readFileSync(path.join(root, 'src/content/news', f), 'utf8').replace(/\r\n/g, '\n');
  const fm = YAML.parse(raw.match(/^---\n([\s\S]*?)\n---/)[1]);
  const enFile = path.join(root, 'src/content/en/news', f);
  return { id: f.replace(/\.md$/, ''), ...fm, kaBody: raw.replace(/^---\n[\s\S]*?\n---\n/, '').trim(), enBody: fs.existsSync(enFile) ? fs.readFileSync(enFile, 'utf8').trim() : null };
}).filter((n) => !n.draft && n.titleEn && n.enBody);
// ატრიბუტებსა და <title>-ში ენის ნიშანს ვერ დავსვამთ, ამიტომ იქ ქართულად დარჩენილი საკუთარი სახელები
// (თამაში, დეველოპერი, სტუდია) და ჯერ უთარგმნელი სიახლის სათაური ცალკე სიითაა დაშვებული.
const CONTENT = [...new Set([
  ...frontmatter('src/content/games').flatMap((g) => [g.name, g.developer, g.publisher]),
  ...frontmatter('src/content/studios').map((s) => s.name),
  ...frontmatter('src/content/news').filter((n) => !n.titleEn).map((n) => n.title),
].filter((s) => typeof s === 'string' && GEO.test(s)))]
  .flatMap((s) => [s, esc(s), s.replace(/'/g, '&#39;'), JSON.stringify(s).slice(1, -1).replace(/"/g, '&quot;')])
  .sort((a, b) => b.length - a.length);

// მონიშნული ელემენტი (data-content ან lang="ka") მთლიანად, შიგნით ჩადგმული ტეგებითაც.
function stripMarked(h) {
  const open = /<(\w+)\b[^>]*\s(?:data-content(?:=""|(?=[\s>]))|lang="ka")[^>]*>/g;
  let out = '';
  let i = 0;
  for (let m = open.exec(h); m; m = open.exec(h)) {
    out += h.slice(i, m.index);
    const close = new RegExp(`<(/?)${m[1]}\\b[^>]*>`, 'g');
    close.lastIndex = m.index + m[0].length;
    let depth = 1;
    let end = h.length;
    for (let t = close.exec(h); t; t = close.exec(h)) {
      depth += t[1] ? -1 : 1;
      if (!depth) { end = t.index + t[0].length; break; }
    }
    i = end;
    open.lastIndex = end;
  }
  return out + h.slice(i);
}

// დასაშვები ქართული ინგლისურ გვერდზე: მონიშნული შიგთავსი (data-content / lang="ka": სიახლის ტექსტი, სტუდიის
// აღწერა, სახელები…), კონტენტის სახელები ატრიბუტებში (CONTENT) და გადამრთველის „ქართული“. დანარჩენი შეცდომაა.
function leftoverGeorgian(h) {
  let rest = stripMarked(h.replace(/<script type="application\/json" data-i18n>[\s\S]*?<\/script>/g, ''))
    .replace(/<a\b[^>]*\sdata-lang-link="ka"[^>]*>/g, '');
  for (const s of CONTENT) rest = rest.split(s).join('');
  return [...new Set(rest.match(/[^<>"]{0,40}[Ⴀ-ჿᲐ-Ჿⴀ-⴯][^<>"]{0,40}/g) || [])];
}

describe('ინგლისური გვერდები არსებობს', () => {
  it.each(expected)('%s', (rel) => expect(html(rel), rel).toBeTruthy());
  it('ინგლისურად მხოლოდ ის გვერდებია, რაც routes.js-შია', () => {
    const extra = enPages.map((p) => p.rel).filter((rel) => !expected.includes(rel) && !starred.some((d) => under(rel, `en/${d}`)));
    expect(extra).toEqual([]);
  });
  it.each(starred)('%s*: ყოველ ქართულ გვერდს ინგლისური წყვილი აქვს', (dir) => {
    const ka = all.filter((p) => under(p.rel, dir)).map((p) => p.rel);
    const enRel = enPages.filter((p) => under(p.rel, `en/${dir}`)).map((p) => p.rel.slice(3));
    expect(ka.length).toBeGreaterThan(0);
    expect(enRel.sort()).toEqual(ka.sort());
  });
});

describe.each(enPages.map((p) => [p.rel, p]))('%s', (rel, p) => {
  it('ენა, სათაური, აღწერა, ერთი h1', () => {
    expect(p.html).toMatch(/<html[^>]*lang="en"/);
    expect(p.html).toMatch(/<title>[^<]{3,}<\/title>/);
    expect(p.html).toMatch(/<meta name="description" content="[^"]{20,}"/);
    expect([...p.html.matchAll(/<h1[\s>]/g)]).toHaveLength(1);
  });

  it('ქართული ასო არ არის, გარდა მონიშნული შიგთავსისა და გადამრთველის „ქართული“-სა', () => {
    expect(leftoverGeorgian(p.html)).toEqual([]);
    // მონიშნული შიგთავსი ჩვეულებრივი ტექსტური ან ბლოკის ელემენტია: ფორმა, ღილაკი ან ბმული მთლიანად არ გამოიტოვება.
    for (const m of p.html.matchAll(/<(\w+)\b[^>]*\s(?:data-content[\s>=]|lang="ka")[^>]*>/g)) {
      if (m[0].includes('data-lang-link=')) continue; // გადამრთველის „KA“
      expect(['span', 'strong', 'b', 'em', 'p', 'time', 'div', 'h1', 'h2', 'h3', 'li', 'blockquote', 'option'], m[0]).toContain(m[1]);
    }
  });

  it('ბრაუზერის ტექსტი (data-i18n) მხოლოდ ინგლისურია და ლექსიკონს ემთხვევა', () => {
    const blocks = [...p.html.matchAll(/<script type="application\/json" data-i18n>([\s\S]*?)<\/script>/g)].map((m) => JSON.parse(m[1]));
    expect(blocks.length).toBeGreaterThan(0);
    for (const b of blocks) {
      expect(Object.keys(b).length).toBeGreaterThan(5);
      expect(Object.keys(b).length).toBeLessThan(Object.keys(en).length); // ნაწილი და არა მთელი ლექსიკონი
      for (const [k, v] of Object.entries(b)) expect(v, k).toEqual(en[k]);
    }
  });

  it('შიდა ბმული ან ინგლისურ გვერდზე მიდის, ან განზრახ ქართულზე (hreflang="ka")', () => {
    const bad = [];
    for (const a of tagsOf(p.html, 'a')) {
      const href = attr(a, 'href');
      if (!href || !href.startsWith('/') || href.startsWith('//')) continue;
      if (!resolves(href)) { bad.push(`არ არსებობს: ${href}`); continue; }
      if (href.startsWith(`${BASE}img/`)) continue; // ჩამოსატვირთი ფაილი (პრესის გვერდი): ენა არ აქვს
      const isEn = href.startsWith(`${BASE}en/`);
      const lang = attr(a, 'hreflang');
      if (isEn && lang && lang !== 'en') bad.push(`hreflang ${lang}: ${href}`);
      if (!isEn && lang !== 'ka') bad.push(`ქართულ გვერდზე hreflang="ka"-ს გარეშე: ${href}`);
    }
    for (const src of [...attrs(p.html, /\ssrc="([^"]+)"/g), ...tagsOf(p.html, 'link').map((l) => attr(l, 'href'))].filter((h) => h?.startsWith('/') && !h.startsWith('//'))) {
      if (!resolves(src)) bad.push(`ფაილი არ არსებობს: ${src}`);
    }
    expect(bad).toEqual([]);
  });

  it('მთავარი მენიუ და ტელეფონის ზოლი: ხატულები, ინგლისური სახელები, ერთნაირი ბმულები', () => {
    const menu = p.html.match(/<nav id="main-menu" aria-label="Main menu" data-main-menu>[\s\S]*?<\/nav>/)?.[0];
    const strip = p.html.match(/<nav class="navstrip" aria-label="Main navigation" data-nav-strip>[\s\S]*?<\/nav>/)?.[0];
    expect(menu).toBeTruthy();
    expect(strip).toBeTruthy();
    const links = menu.match(/<a [\s\S]*?<\/a>/g);
    expect(links.length).toBeGreaterThanOrEqual(7);
    for (const a of links) expect(a).toMatch(/^<a href="[^"]+"( hreflang="ka" title="[^"]+")?( aria-current="page")?><svg aria-hidden="true"[^>]*>(<(path|rect|circle)[^>]*\/>)+<\/svg>[A-Z][a-z]+<\/a>$/);
    expect(strip.match(/<a [\s\S]*?<\/a>/g)).toEqual(links);
    expect(p.html).toContain('aria-label="Menu"');
  });

  it('მხარდაჭერის ზოლი ორჯერ, ინგლისური სახელით', () => {
    const bars = p.html.match(/<a class="don [^>]*>/g) || [];
    expect(bars).toHaveLength(2);
    for (const bar of bars) expect(bar).toMatch(/aria-label="Support: [^"]+\. Donate"/);
    expect(p.html).toMatch(/data-don-title[^>]*>[^<]+<\/b>/);
  });

  it('og:url, canonical და og:locale ინგლისური მისამართისაა', () => {
    const own = `${BASE}${p.rel.replace(/index\.html$/, '')}`;
    expect(p.html).toContain(`<link rel="canonical" href="${ORIGIN}/${p.rel.replace(/index\.html$/, '')}"`);
    expect(attrs(p.html, /<meta property="og:url" content="([^"]+)"/g)[0]).toMatch(new RegExp(`^https://[^/]+${own.replace(/[/.]/g, '\\$&')}$`));
    expect(p.html).toContain('<meta property="og:locale" content="en_GB"');
  });
});

describe('hreflang და გადამრთველი', () => {
  // ყველა სია და ვარსკვლავიანი ჩანაწერის ქვეშ თითო პირველი გვერდი (მაგ. /games/<slug>/).
  const one = starred.map((d) => all.find((p) => under(p.rel, d))?.rel.replace(/index\.html$/, '')).filter(Boolean).map((r) => `/${r}`);
  const pairs = [...TRANSLATED.en.filter((x) => !x.endsWith('*')), ...one].map((x) => [x, html(`${x.slice(1)}index.html`), html(`en${x}index.html`)]);

  it.each(pairs)('%s: ორივე ვერსიას ერთი და იგივე alternate ბმულები აქვს (ka, en, x-default)', (x, ka, enHtml) => {
    const want = [`ka|${ORIGIN}${x}`, `en|${ORIGIN}/en${x}`, `x-default|${ORIGIN}${x}`];
    for (const h of [ka, enHtml]) {
      const got = tagsOf(h, 'link').filter((l) => attr(l, 'rel') === 'alternate').map((l) => `${attr(l, 'hreflang')}|${attr(l, 'href')}`);
      expect(got).toEqual(want);
    }
    expect(ka).toContain(`<link rel="canonical" href="${ORIGIN}${x}"`);
    expect(ka).toContain('<meta property="og:locale" content="ka_GE"');
    expect(ka).toContain('<meta property="og:locale:alternate" content="en_GB"');
  });

  it('მხოლოდ ქართულად არსებულ გვერდზე hreflang არ არის', () => {
    for (const rel of kaOnly.slice(0, 5)) {
      expect(html(rel), rel).not.toMatch(/hreflang="x-default"/);
      expect(html(rel), rel).not.toMatch(/og:locale:alternate/);
    }
  });

  it('გადამრთველი: ყველა გვერდზე ორი ბმული, მიმდინარე ენა მონიშნულია, ბმული იმავე გვერდზეა (ან ინგლისურ მთავარზე)', () => {
    let fallback = 0;
    for (const p of all) {
      const nav = p.html.match(/<div class="langs" role="navigation"[^>]*data-lang-switch>[\s\S]*?<\/div>/)?.[0];
      expect(nav, p.rel).toBeTruthy();
      const links = tagsOf(nav, 'a');
      expect(links.map((a) => attr(a, 'data-lang-link')), p.rel).toEqual(LOCALES);
      const lang = p.rel.startsWith('en/') ? 'en' : 'ka';
      const current = links.filter((a) => attr(a, 'aria-current') === 'page');
      expect(current.map((a) => attr(a, 'data-lang-link')), p.rel).toEqual([lang]);
      for (const a of links) {
        expect(resolves(attr(a, 'href')), `${p.rel} → ${attr(a, 'href')}`).toBe(true);
        expect(attr(a, 'lang'), p.rel).toBe(attr(a, 'data-lang-link'));
      }
      const other = links.find((a) => attr(a, 'data-lang-link') !== lang);
      const otherHref = attr(other, 'href');
      const page = p.rel.replace(/^en\//, '').replace(/index\.html$/, '').replace(/^404\.html$/, '404/');
      if (lang === 'ka' && otherHref === `${BASE}en/` && page !== '') {
        fallback += 1;
        expect(attr(other, 'title'), p.rel).toMatch(/ინგლისურად ჯერ არ არის/);
      } else {
        expect(otherHref, p.rel).toBe(lang === 'ka' ? `${BASE}en/${page}` : `${BASE}${page}`);
      }
    }
    // ეტაპი 3-ის შემდეგ უთარგმნელი მხოლოდ გუნდის გვერდები რჩება (/admin/ და სხვ.), მაგრამ ისინიც ითვლება.
    expect(fallback).toBeGreaterThan(0);
  });

  it('ენის ზოლი: ქართულ მთავარზე არის (დამალული, ინგლისურად), ინგლისური ვერსიის არმქონე გვერდზე და ინგლისურ გვერდზე არა', () => {
    const bar = html('index.html').match(/<aside class="langbar"[^>]*>[\s\S]*?<\/aside>/)?.[0];
    expect(bar).toBeTruthy();
    expect(bar).toMatch(/^<aside class="langbar" data-langbar hidden lang="en" aria-label="Language">/);
    expect(bar).toContain('This page is available in English.');
    expect(bar).toContain(`href="${BASE}en/"`);
    expect(bar).toMatch(/<button class="langbar-x" type="button" data-langbar-close aria-label="Close">/);
    for (const rel of ['games/index.html', 'news/index.html']) expect(html(rel), rel).toContain('data-langbar-go');
    for (const rel of [...kaOnly.slice(0, 5), 'en/index.html', 'en/games/index.html']) expect(html(rel), rel).not.toContain('data-langbar');
  });
});

// ეტაპი 2B: საჯარო გვერდები (კალენდარი, ივენთები, ლიდერბორდი, გამომცემლები, წესები, მხარდაჭერა, ფინანსები, კონფიდენციალურობა).
describe('ეტაპი 2B: გვერდები', () => {
  const PAGES = ['calendar/', 'events/', 'events/view/', 'leaderboard/', 'publishers/', 'publishers/view/', 'publishers/join/', 'publishers/answer/',
    'publishers/manage/', 'how-we-work/', 'press/', 'support/', 'finances/', 'privacy/'];

  it.each(PAGES)('%s: ინგლისური ვერსია არსებობს და routes.js-შია', (p) => {
    expect(TRANSLATED.en).toContain(`/${p}`);
    expect(html(`en/${p}index.html`)).toBeTruthy();
    expect(html(`${p}index.html`)).toMatch(/<html[^>]*lang="ka"/);
  });

  it('გამომცემლების ძველი KA / EN ღილაკი აღარ არის (ენას საიტის გადამრთველი ცვლის)', () => {
    for (const p of ['publishers/', 'publishers/view/', 'publishers/join/', 'publishers/answer/', 'publishers/manage/']) {
      for (const h of [html(`${p}index.html`), html(`en/${p}index.html`)]) {
        expect(h, p).not.toContain('class="pub-lang"');
        expect(h, p).not.toMatch(/<button[^>]*\sdata-lang="(ka|en)"/);
        expect(h.match(/data-lang-switch/g), p).toHaveLength(1); // მხოლოდ საიტის გადამრთველი
      }
    }
    // ინგლისური ფორმა სერვერზევე ინგლისურია (სკრიპტის გარეშეც)
    expect(html('en/publishers/join/index.html')).toMatch(/<h1[^>]*>Join as a publisher<\/h1>/);
    expect(html('publishers/join/index.html')).toMatch(/<h1[^>]*>დაემატე როგორც გამომცემელი<\/h1>/);
    // უბმულოდ (და სკრიპტის გარეშე) ფორმა დამალულია და ჩანს, რომ შემოსვლა მოწვევითაა
    for (const [rel, text] of [['en/publishers/join/index.html', 'Publishers join by invitation'], ['publishers/join/index.html', 'გამომცემლებს ჩვენ ვიწვევთ']]) {
      expect(html(rel)).toMatch(/<form[^>]*data-form[^>]*\shidden/);
      expect(html(rel)).toContain(text);
    }
    expect(html('en/publishers/index.html')).toContain('Publishers join by invitation');
    expect(html('publishers/index.html')).toContain('გამომცემლებს ჩვენ ვიწვევთ');
  });

  it('ინგლისური გვერდის ბმულები ინგლისურ ვერსიებზე მიდის (თუ ისინი არსებობს)', () => {
    const hrefs = (rel) => tagsOf(html(rel), 'a').map((a) => attr(a, 'href')).filter(Boolean);
    expect(hrefs('en/finances/index.html')).toContain(`${BASE}en/how-we-work/#money`);
    expect(hrefs('en/finances/index.html')).toContain(`${BASE}en/support/`);
    expect(hrefs('en/support/index.html')).toContain(`${BASE}en/finances/`);
    expect(hrefs('en/publishers/index.html')).toContain(`${BASE}en/publishers/join/`);
    expect(hrefs('en/how-we-work/index.html')).toContain(`${BASE}en/leaderboard/`);
    expect(hrefs('en/calendar/index.html').some((h) => h.startsWith(`${BASE}en/`))).toBe(true);
    // მენიუ: ინგლისური ვერსიის მქონე გვერდი /en/-ზე მიდის
    const menu = html('en/index.html').match(/<nav id="main-menu"[\s\S]*?<\/nav>/)[0];
    for (const p of ['publishers/', 'finances/', 'support/']) expect(menu).toContain(`href="${BASE}en/${p}">`);
  });

  it('404: ერთი ფაილი, ქართული და ინგლისური ბლოკით (GitHub Pages /en/-ისთვის ცალკე 404-ს არ აჩვენებს)', () => {
    const h = html('404.html');
    expect([...h.matchAll(/<h1[\s>]/g)]).toHaveLength(1);
    expect(h).toMatch(/<h1 data-en="Page not found">გვერდი ვერ მოიძებნა<\/h1>/);
    expect(h).toMatch(/<p class="small muted" lang="en" data-nf-alt>Page not found\. <a href="[^"]*en\/" hreflang="en">/); // სკრიპტის გარეშეც
    expect(html('en/404.html')).toBeUndefined();
  });
});

// ეტაპი 3A: ანგარიში (შესვლა, პროფილი, შეტყობინებები, გამოწერის გაუქმება), ჯილდოები, ტესტები, პოსტები.
describe('ეტაპი 3A: ანგარიშის გვერდები', () => {
  const PAGES = ['login/', 'profile/', 'notifications/', 'unsubscribe/', 'rewards/', 'playtests/', 'posts/', 'posts/new/', 'posts/view/'];
  const hrefs = (rel) => tagsOf(html(rel), 'a').map((a) => attr(a, 'href')).filter(Boolean);

  it.each(PAGES)('%s: ინგლისური ვერსია არსებობს, ქართული უცვლელად ქართულია', (p) => {
    expect(TRANSLATED.en).toContain(`/${p}`);
    expect(html(`en/${p}index.html`)).toMatch(/<html[^>]*lang="en"/);
    expect(html(`${p}index.html`)).toMatch(/<html[^>]*lang="ka"/);
  });

  it('ზედა ზოლი: შესვლა, პროფილი და შეტყობინებები ინგლისურ გვერდზე /en/-ზე მიდის', () => {
    for (const rel of ['en/index.html', 'en/games/index.html', 'en/posts/index.html']) {
      const h = html(rel);
      expect(hrefs(rel), rel).toContain(`${BASE}en/login/`);
      expect(h, rel).toContain(`data-profile-url="${BASE}en/profile/"`);
      expect(h, rel).toContain(`data-bell-url="${BASE}en/notifications/"`);
    }
    expect(html('index.html')).toContain(`data-profile-url="${BASE}profile/"`);
    expect(hrefs('index.html')).toContain(`${BASE}login/`);
  });

  it('ბმულები ინგლისურ ვერსიებზე: ლენტა, წერა, წესები, ტესტები', () => {
    expect(hrefs('en/posts/index.html')).toContain(`${BASE}en/posts/new/`);
    expect(hrefs('en/posts/index.html')).toContain(`${BASE}en/how-we-work/#posts`);
    expect(hrefs('en/posts/new/index.html')).toContain(`${BASE}en/login/`);
    expect(hrefs('en/login/index.html')).toContain(`${BASE}en/privacy/`);
    expect(hrefs('en/profile/index.html')).toContain(`${BASE}en/rewards/`);
    expect(hrefs('en/rewards/index.html')).toContain(`${BASE}en/how-we-work/#rewards`);
    expect(hrefs('en/leaderboard/index.html')).toContain(`${BASE}en/rewards/`);
    expect(hrefs('en/games/index.html')).toContain(`${BASE}en/playtests/`);
    // ბრაუზერში აწყობილი ბმულების საფუძველი (data-*-url) ინგლისურია
    expect(html('en/posts/view/index.html')).toContain(`data-login-url="${BASE}en/login/"`);
    expect(html('en/profile/index.html')).toContain(`data-login-url="${BASE}en/login/"`);
    expect(html('en/notifications/index.html')).toContain(`data-games-url="${BASE}en/games/"`);
  });

  it('ინგლისური ტექსტი სერვერზევე (სკრიპტის გარეშე), ქართული იგივეა', () => {
    expect(html('en/login/index.html')).toMatch(/<h1[^>]*>Sign in or join<\/h1>/);
    expect(html('login/index.html')).toMatch(/<h1[^>]*>შესვლა და რეგისტრაცია<\/h1>/);
    expect(html('en/posts/index.html')).toMatch(/<h1[^>]*>Posts<\/h1>/);
    expect(html('en/rewards/index.html')).toMatch(/<h1[^>]*>Rewards<\/h1>/);
    expect(html('en/playtests/index.html')).toMatch(/<h1[^>]*>Playtest a game<\/h1>/);
    // თამაშების სიაში სახელი ორიგინალის ენაზეა და მონიშნულია
    expect(html('en/posts/new/index.html')).toMatch(/<option value="[^"]+" data-content[\s>]/);
  });
});

// ეტაპი 3B: ფორმები და კაბინეტები (ივენთის დამატება და ანგარიში, დეველოპერის კაბინეტი, pitch, პასუხები, გამომცემლის კაბინეტი).
// ადმინის გვერდები (/admin/, /admin/analytics/) მფლობელის გადაწყვეტილებით მხოლოდ ქართულადაა.
describe('ეტაპი 3B: ფორმები და კაბინეტები', () => {
  const PAGES = ['events/new/', 'events/manage/', 'dev/', 'dev/pitch/', 'dev/replies/', 'publishers/cabinet/'];
  const H1 = { 'events/new/': ['Add an event', 'დაამატე ივენთი'], 'events/manage/': ['Financial report', 'ფინანსური ანგარიში'],
    'dev/': ['Developer dashboard', 'დეველოპერის კაბინეტი'], 'dev/pitch/': ['Find a publisher', 'გამომცემელს ვეძებ'],
    'dev/replies/': ['Replies', 'პასუხები'], 'publishers/cabinet/': ['Publisher dashboard', 'გამომცემლის კაბინეტი'] };
  const h1 = (h) => h.match(/<h1[^>]*>([^<]*)</)?.[1];

  it.each(PAGES)('%s: ორივე ენაზე არსებობს, სათაური სერვერზევე ითარგმნება, hreflang წყვილია', (p) => {
    expect(TRANSLATED.en).toContain(`/${p}`);
    const enHtml = html(`en/${p}index.html`);
    const ka = html(`${p}index.html`);
    expect(enHtml).toMatch(/<html[^>]*lang="en"/);
    expect(ka).toMatch(/<html[^>]*lang="ka"/);
    expect(h1(enHtml)).toBe(H1[p][0]);
    expect(h1(ka)).toBe(H1[p][1]);
    for (const h of [enHtml, ka]) {
      expect(h).toContain(`<link rel="alternate" hreflang="en" href="${ORIGIN}/en/${p}">`);
      expect(h).toContain(`<link rel="alternate" hreflang="ka" href="${ORIGIN}/${p}">`);
    }
  });

  it('ადმინის გვერდები მხოლოდ ქართულადაა', () => {
    for (const p of ['admin/', 'admin/analytics/', 'admin/games/']) {
      expect(html(`${p}index.html`), p).toBeTruthy();
      expect(html(`en/${p}index.html`), p).toBeUndefined();
    }
  });

  it('გამომცემლის კაბინეტს საკუთარი KA / EN ღილაკი აღარ აქვს: ენა მისამართიდანაა', () => {
    for (const h of [html('publishers/cabinet/index.html'), html('en/publishers/cabinet/index.html')]) {
      expect(h).not.toContain('pc-lang');
      expect(h).not.toContain('data-lang-key');
      expect(h).not.toContain('ggi:pub-lang');
      expect(h.match(/data-lang-switch/g)).toHaveLength(1);
    }
    expect(html('en/publishers/cabinet/index.html')).toContain('Games that match your criteria.');
  });

  it('ბრაუზერის სკრიპტის მისამართები ინგლისურ ვერსიაზე მიდის; ბმულები /en/-ზე ან hreflang="ka"', () => {
    const en = (rel) => html(rel);
    expect(en('en/events/new/index.html')).toContain(`data-view-url="${BASE}en/events/view/"`);
    expect(en('en/events/manage/index.html')).toContain(`data-view-url="${BASE}en/events/view/"`);
    expect(en('en/dev/index.html')).toContain(`data-games-url="${BASE}en/games/"`);
    expect(en('en/dev/index.html')).toContain(`data-cards-url="${BASE}dev/cards.json"`); // მონაცემი ერთია
    expect(en('en/dev/pitch/index.html')).toContain(`data-replies-url="${BASE}en/dev/replies/"`);
    expect(en('en/dev/replies/index.html')).toContain(`data-pitch-url="${BASE}en/dev/pitch/"`);
    expect(en('en/publishers/cabinet/index.html')).toContain(`data-join-url="${BASE}en/publishers/join/"`);
    const hrefs = (rel) => tagsOf(html(rel), 'a').map((a) => attr(a, 'href')).filter(Boolean);
    expect(hrefs('en/dev/index.html')).toContain(`${BASE}en/dev/pitch/`);
    expect(hrefs('en/dev/pitch/index.html')).toContain(`${BASE}en/dev/`);
    expect(hrefs('en/events/new/index.html')).toContain(`${BASE}en/how-we-work/#events`);
    // ქართული მხარე იგივე რჩება
    expect(html('dev/index.html')).toContain(`data-games-url="${BASE}games/"`);
    expect(hrefs('dev/index.html')).toContain(`${BASE}dev/pitch/`);
  });

  it('ფორმის ჩამონათვალები ინგლისურად: ივენთის ტიპი, სტრიქონის ტიპი, ეტაპი, ფასი, AI', () => {
    const opts = (rel, name) => [...html(rel).match(new RegExp(`<select[^>]*name="${name}"[\\s\\S]*?</select>`))[0].matchAll(/<option[^>]*>([^<]*)</g)].map((m) => m[1]);
    expect(opts('en/events/new/index.html', 'kind')).toContain('Game jam');
    expect(opts('en/events/manage/index.html', 'type')).toEqual(['Income', 'Expense']);
    expect(opts('en/dev/index.html', 'status')).toEqual(['Choose', 'Released', 'In development', 'Prototype']);
    expect(opts('en/dev/index.html', 'price')).toContain('Free');
    expect(opts('en/dev/index.html', 'ai')[0]).toBe('Not declared');
    expect(opts('dev/index.html', 'status')).toEqual(['აირჩიე', 'გამოშვებულია', 'მზადდება', 'პროტოტიპი']);
  });
});

// ეტაპი 4A: სტუდიის ტექსტი ინგლისურ გვერდზე ინგლისურია (summaryEn, sourceEn, src/content/en/studios/<id>.md) და
// ენის ნიშანი აღარ აქვს; ქართულ გვერდზე ორიგინალი იგივე რჩება.
describe('ეტაპი 4A: სტუდიები ინგლისურად', () => {
  const dir = path.join(root, 'src/content/studios');
  const enDir = path.join(root, 'src/content/en/studios');
  const studios = fs.readdirSync(dir).filter((f) => f.endsWith('.md')).map((f) => ({
    ...YAML.parse(fs.readFileSync(path.join(dir, f), 'utf8').replace(/\r\n/g, '\n').match(/^---\n([\s\S]*?)\n---/)[1]),
    slug: f.replace(/\.md$/, ''),
    mirror: fs.existsSync(path.join(enDir, f)),
  }));
  const hero = (h) => h.match(/<\/h1><p([^>]*)>([^<]*)<\/p>/);
  const prose = (h) => h.match(/<div class="prose"([^>]*)>([\s\S]*?)<\/div>\s*<section id="games"/);
  const srcLine = (h) => h.match(/<p class="small muted src"[^>]*>([\s\S]*?)<\/p>/)[1];

  it('ყველა სტუდიას ინგლისური გვერდი აქვს', () => {
    expect(studios.length).toBeGreaterThan(40);
    for (const s of studios) expect(html(`en/studios/${s.slug}/index.html`), s.slug).toBeTruthy();
  });

  it.each(studios.map((s) => [s.slug, s]))('%s: აღწერა, ტექსტი და წყარო ინგლისურად, lang="ka"-ს გარეშე', (slug, s) => {
    const page = html(`en/studios/${slug}/index.html`);
    const [, attrsP, text] = hero(page);
    expect(text).toBe(esc(s.summaryEn));
    expect(attrsP).not.toMatch(/lang=|data-content/);
    expect(attr(tagsOf(page, 'meta').find((t) => attr(t, 'name') === 'description'), 'content')).toContain(s.summaryEn.replace(/&/g, '&amp;'));
    const [, attrsBody, body] = prose(page);
    expect(attrsBody).not.toMatch(/lang=|data-content/);
    if (s.mirror) expect(body).not.toMatch(GEO);
    expect(srcLine(page)).toContain(`Source: ${esc(s.sourceEn)}.`);
    expect(srcLine(page)).not.toContain('lang="ka"');
    // ქართული გვერდი: ორიგინალი.
    const kaPage = html(`studios/${slug}/index.html`);
    expect(hero(kaPage)[2]).toBe(esc(s.summary));
    expect(srcLine(kaPage)).toContain(esc(s.source));
  });

  it('/en/studios/: სტუდიის ბარათებზე ქართული ტექსტი მონიშნული არ არის (მხოლოდ სახელები)', () => {
    expect(html('en/studios/index.html')).not.toMatch(/\slang="ka"[^>]*>(?!(?:<svg[^]*?<\/svg>)?KA<)/);
  });
});

describe('საიტის რუკა და მონაცემი', () => {
  it('sitemap-ში /en/ არის და ორივე ვერსიას alternate ბმულები აქვს', () => {
    const maps = fs.readdirSync(dist).filter((f) => /^sitemap-\d+\.xml$/.test(f)).map((f) => fs.readFileSync(path.join(dist, f), 'utf8')).join('');
    expect(maps).toContain(`<loc>${ORIGIN}${BASE}en/</loc>`);
    const home = maps.match(new RegExp(`<url><loc>${ORIGIN}${BASE}</loc>[\\s\\S]*?</url>`))[0];
    expect(home).toContain(`hreflang="en" href="${ORIGIN}${BASE}en/"`);
    expect(maps).toMatch(/hreflang="en" href="[^"]*\/en\/games\/"/);
    for (const rel of kaOnly) expect(maps, rel).not.toContain(`hreflang="en" href="${ORIGIN}${BASE}en/${rel.replace(/index\.html$/, '')}"`); // არარსებულ ინგლისურ გვერდზე არ მიუთითებს
  });

  it('სლაიდების მასალაში თამაშის ინგლისური აღწერაა (summaryEn)', () => {
    const data = JSON.parse(fs.readFileSync(path.join(dist, 'news', 'slides.json'), 'utf8'));
    const dir = path.join(root, 'src/content/games');
    const blocked = JSON.parse(fs.readFileSync(path.join(root, 'src/data/blocked-games.json'), 'utf8')); // დაბლოკილი თამაში სლაიდებშიც არ არის
    for (const f of fs.readdirSync(dir).filter((x) => x.endsWith('.md') && !blocked.includes(x.slice(0, -3)))) {
      const fm = YAML.parse(fs.readFileSync(path.join(dir, f), 'utf8').replace(/\r\n/g, '\n').match(/^---\n([\s\S]*?)\n---/)[1]);
      expect(data.games[f.replace(/\.md$/, '')].summaryEn, f).toBe(fm.summaryEn ?? '');
    }
  });

  it('სლაიდების მასალაში სიახლის ინგლისური სათაური და შეჯამებაა (titleEn, summaryEn)', () => {
    const data = JSON.parse(fs.readFileSync(path.join(dist, 'news', 'slides.json'), 'utf8'));
    for (const n of newsEn) {
      expect(data.news[n.id].titleEn, n.id).toBe(n.titleEn);
      expect(data.news[n.id].summaryEn, n.id).toBe(n.summaryEn);
    }
  });

  it('ინგლისური მთავარი: ციფრები ქართულს ემთხვევა, ამბები და თამაშები იგივეა', () => {
    const ka = html('index.html');
    const enHtml = html('en/index.html');
    const stats = (h) => [...h.matchAll(/<a class="stat[^"]*"[^>]*><b[^>]*>(\d+)<\/b><span>([^<]+)</g)].map((m) => [Number(m[1]), m[2]]);
    expect(stats(enHtml).map((s) => s[0])).toEqual(stats(ka).map((s) => s[0]));
    const forms = [en['home.stat.games'], en['home.stat.studios'], en['home.stat.news'], en['home.stat.jobs']];
    expect(stats(enHtml).map((s) => s[1])).toEqual(stats(enHtml).map(([n], i) => (n === 1 ? forms[i].one : forms[i].other)));
    const rows = (h) => attrs(h, /<a class="hrow"[^>]*href="([^"]+)"/g).map((x) => x.replace(`${BASE}en/`, BASE));
    expect(rows(enHtml)).toEqual(rows(ka));
    expect(enHtml.match(/data-store-rating[^>]*>(?:<i[^>]*><\/i>)?Steam: \d+% positive · [\d,]+ reviews?/g)).toHaveLength(4);
    expect(enHtml).toMatch(/<h1[^>]*>Built in <em[^>]*>Georgia<\/em>\./);
    expect(enHtml).not.toContain('<!--');
  });
});

// ეტაპი 4B: სიახლეები ინგლისურად. სათაური, შეჯამება და ტექსტი ინგლისურია და lang="ka" აღარ აქვს; ქართული გვერდი უცვლელია.
describe('სიახლეები ინგლისურად', () => {
  const GEO_KA = /[Ⴀ-ჿ]/;
  const escAttr = (x) => x.replace(/&/g, '&amp;').replace(/"/g, '&quot;'); // ატრიბუტში აპოსტროფი არ იცვლება
  const bodyOf = (h) => h.match(/<div class="body"[^>]*>([\s\S]*?)<\/div>/);
  // ტექსტის პირველი სიტყვები (Markdown-ის ნიშნებისა და ბრჭყალების გარეშე: smartypants მათ ცვლის).
  const opening = (md) => (md.replace(/^[-*\s]+/, '').replace(/\*\*/g, '').match(/^[A-Za-z0-9 ,]+/)?.[0] ?? '').trim();

  it('სიახლეების უმეტესობას ინგლისური ვერსია აქვს', () => expect(newsEn.length).toBeGreaterThan(30));

  it.each(newsEn.map((n) => [n.id, n]))('/en/news/%s/', (id, n) => {
    const h = html(`en/news/${id}/index.html`);
    expect(h, id).toBeTruthy();
    const h1 = h.match(/<h1\b[^>]*>([\s\S]*?)<\/h1>/);
    expect(h1[0]).not.toMatch(/\slang=|data-content/);
    expect(h1[1]).toBe(esc(n.titleEn));
    expect(h).toMatch(new RegExp(`<p class="deck"(?![^>]*lang=)[^>]*>${esc(n.summaryEn).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}</p>`));
    const body = bodyOf(h);
    expect(body[0]).not.toMatch(/^<div class="body"[^>]*\slang=/);
    expect(body[1]).not.toMatch(GEO_KA);
    const first = opening(n.enBody);
    if (first.length >= 20) expect(body[1]).toContain(first);
    // ქართული ტექსტი და სათაური ინგლისურ გვერდზე აღარ ჩანს.
    expect(h).not.toContain(esc(n.title));
    expect(h).toContain(`<meta name="description" content="${escAttr(n.summaryEn)}"`);
    expect(h).toContain(`<meta property="og:title" content="${escAttr(n.titleEn)}`);
    expect(h).toContain(`<title>${esc(n.titleEn)}`);
  });

  it('ქართული ამბის გვერდი უცვლელია: ქართული სათაური და ტექსტი, ინგლისურის გარეშე', () => {
    for (const n of newsEn) {
      const h = html(`news/${n.id}/index.html`);
      expect(h.match(/<h1\b[^>]*>([\s\S]*?)<\/h1>/)[1], n.id).toBe(esc(n.title));
      expect(bodyOf(h)[1], n.id).toMatch(GEO_KA);
      expect(h, n.id).not.toContain(esc(n.titleEn));
    }
  });

  it('/en/news/ და ინგლისური მთავარი: სათაურები და შეჯამებები ინგლისურია, lang="ka"-ს გარეშე', () => {
    const list = html('en/news/index.html');
    for (const n of newsEn) expect(list, n.id).toContain(esc(n.titleEn));
    expect(list).not.toMatch(/class="(ttl|nrow-sum|nlead-sum|ngeo-sum)"[^>]*lang="ka"/);
    expect(list).not.toContain(en['news.langNote']);
    const home = html('en/index.html');
    expect(home).not.toMatch(/class="(ttl|sum)"[^>]*lang="ka"/);
    expect(home.match(/<a class="tick"/g)?.length).toBeGreaterThan(0);
  });

  it('ინგლისური ტექსტის ფაილები ცალკე გვერდად ან ამბად არ ჩნდება (სია და ციფრები ორჯერ არ ითვლის)', () => {
    const ka = fs.readdirSync(path.join(root, 'src/content/news')).filter((f) => f.endsWith('.md')).length;
    const pagesKa = all.filter((p) => /^news\/[^/]+\/index\.html$/.test(p.rel)).length;
    expect(pagesKa).toBeLessThanOrEqual(ka);
    expect(all.some((p) => p.rel.startsWith('en/news/en/') || p.rel.startsWith('news/en/'))).toBe(false);
  });
});

// ეტაპი 5B: ბაზა კოდებს აბრუნებს (შეტყობინების kind, გამომცემლის პასუხი, ბეჯი; სია: tests/unit/db-codes.test.js).
// ინგლისურ გვერდს მათი ტექსტი ბრაუზერისთვის ინგლისურად უნდა ჩაედოს, ქართულ გვერდს ქართულად.
describe('ეტაპი 5B: ბაზის კოდების ტექსტი გვერდზეა', () => {
  const dictOf = (rel) => Object.assign({}, ...[...html(rel).matchAll(/<script type="application\/json" data-i18n>([\s\S]*?)<\/script>/g)].map((m) => JSON.parse(m[1])));
  const NOTICE = ['review_hidden', 'review_restored', 'pitch_approved', 'pitch_sent', 'pitch_returned', 'interested', 'more_info', 'declined', 'other'].map((k) => `nt.k.${k}`);
  const BADGE = ['first_review', 'tester'].flatMap((b) => [`badge.${b}.name`, `badge.${b}.text`]);
  const check = (rel, keys, lang) => {
    const d = dictOf(rel);
    for (const k of keys) {
      expect(d[k], `${rel} ${k}`).toBeTruthy();
      const v = JSON.stringify(d[k]);
      if (lang === 'en') expect(v, `${rel} ${k}`).not.toMatch(GEO); else expect(v, `${rel} ${k}`).toMatch(GEO);
    }
  };
  it('შეტყობინებები: ყველა ტიპის სათაური', () => {
    check('en/notifications/index.html', NOTICE, 'en');
    check('notifications/index.html', NOTICE, 'ka');
  });
  it('პროფილი: ბაზის მიცემული ბეჯები და 🎲-ის შეცდომა', () => {
    check('en/profile/index.html', [...BADGE, 'prof.roll', 'prof.rollFail'], 'en');
    check('profile/index.html', [...BADGE, 'prof.roll', 'prof.rollFail'], 'ka');
  });
});
