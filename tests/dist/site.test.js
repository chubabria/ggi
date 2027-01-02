// აწყობილი საიტის (dist/) შემოწმება: ეშვება `npm run build`-ის შემდეგ.
// ამოწმებს იმას, რასაც მკითხველი რეალურად მიიღებს: ბმულები, სურათები, სათაურები, დრაფტები.
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import YAML from 'yaml';
import { estimate, span, usd } from '../../src/lib/revenue.js';
import { typeOf, showsSomething, listedStudios } from '../../src/lib/studio-catalog.js';
import { NAV, VIEWS } from '../../src/lib/team.js';
import { GENRES, PLATFORMS, STATUS, AI, PRICE, LIMITS as CARD_LIMITS, cardOf } from '../../src/lib/cards.js';
import { sortGenres, genreLabel } from '../../src/lib/genres.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const dist = path.join(root, 'dist');
const BASE = (process.env.BASE_PATH || '/').replace(/\/?$/, '/'); // '/' ან '/ggi/'

if (!fs.existsSync(path.join(dist, 'index.html'))) throw new Error('dist/ არ არსებობს. ჯერ გაუშვი: npm run build');

const walk = (dir) => fs.readdirSync(dir, { withFileTypes: true })
  .flatMap((e) => (e.isDirectory() ? walk(path.join(dir, e.name)) : [path.join(dir, e.name)]));
// ქართული გვერდები. ინგლისური ვერსია (/en/…) ცალკე მოწმდება: tests/dist/i18n.test.js (იგივე წესები ინგლისური ტექსტით).
const pages = walk(dist).filter((f) => f.endsWith('.html')).map((file) => ({
  file, rel: path.relative(dist, file).replace(/\\/g, '/'), html: fs.readFileSync(file, 'utf8'),
})).filter((p) => !p.rel.startsWith('en/'));
const attrs = (html, re) => [...html.matchAll(re)].map((m) => m[1].replace(/&amp;/g, '&'));

function resolves(href) {
  const clean = decodeURIComponent(href.split('#')[0].split('?')[0]);
  if (!clean.startsWith(BASE)) return false;
  const p = path.join(dist, clean.slice(BASE.length));
  return fs.existsSync(p) && (fs.statSync(p).isFile() || fs.existsSync(path.join(p, 'index.html')));
}

// ადმინის დაბლოკილი თამაში საიტზე არ ჩანს (src/lib/content.js → allGames), ამიტომ მოსალოდნელ სიაშიც არ არის.
const BLOCKED = JSON.parse(fs.readFileSync(path.join(root, 'src/data/blocked-games.json'), 'utf8'));
const frontmatter = (dir) => fs.readdirSync(path.join(root, 'src/content', dir)).filter((f) => f.endsWith('.md') && !(dir === 'games' && BLOCKED.includes(f.slice(0, -3)))).map((f) => ({
  slug: f.replace(/\.md$/, ''),
  data: YAML.parse(fs.readFileSync(path.join(root, 'src/content', dir, f), 'utf8').replace(/\r\n/g, '\n').match(/^---\n([\s\S]*?)\n---/)[1]),
}));
// სტუდიები, რომლებიც /studios/-ის მთავარ სიაში ჩანს.
const listed = () => listedStudios(frontmatter('studios').map((s) => ({ ...s, id: s.slug })), frontmatter('games')).length;

describe('გვერდები', () => {
  it.each(['index.html', 'news/index.html', 'games/index.html', 'studios/index.html', 'jobs/index.html', 'finances/index.html',
    'support/index.html', 'how-we-work/index.html', 'press/index.html', 'privacy/index.html', 'login/index.html', 'profile/index.html', 'unsubscribe/index.html', 'subscribe/index.html', 'admin/index.html', 'admin/analytics/index.html', 'admin/games/index.html', 'studio-answer/index.html', 'videos/index.html', 'leaderboard/index.html', 'rewards/index.html', 'playtests/index.html', 'dev/index.html', '404.html'])('არსებობს %s', (rel) => {
    expect(pages.some((p) => p.rel === rel)).toBe(true);
  });

  it.each(pages.map((p) => [p.rel, p]))('%s: სათაური, ენა, აღწერა, ერთი h1', (_r, p) => {
    expect(p.html).toMatch(/<html[^>]*lang="ka"/);
    expect(p.html).toMatch(/<title>[^<]{3,}<\/title>/);
    expect(p.html).toMatch(/<meta name="description" content="[^"]{20,}"/);
    expect(p.html).toMatch(/<meta name="viewport"/);
    expect([...p.html.matchAll(/<h1[\s>]/g)]).toHaveLength(1);
  });

  it('სათაურები არ მეორდება', () => {
    const titles = pages.map((p) => p.html.match(/<title>([^<]*)<\/title>/)[1]);
    expect(titles.filter((t, i) => titles.indexOf(t) !== i)).toEqual([]);
  });
});

describe('ბმულები და ფაილები', () => {
  it.each(pages.map((p) => [p.rel, p]))('%s: შიდა ბმულები და ფაილები ადგილზეა', (_r, p) => {
    const refs = [...attrs(p.html, /\shref="([^"]+)"/g), ...attrs(p.html, /\ssrc="([^"]+)"/g)]
      .filter((h) => h.startsWith('/') && !h.startsWith('//'));
    expect(refs.length).toBeGreaterThan(0);
    expect(refs.filter((h) => !resolves(h))).toEqual([]);
  });

  it.each(pages.map((p) => [p.rel, p]))('%s: გვერდშიდა # ბმულები არსებულ id-ზე მიუთითებს', (_r, p) => {
    const ids = new Set(attrs(p.html, /\sid="([^"]+)"/g));
    const broken = attrs(p.html, /\shref="#([^"]+)"/g).filter((id) => !ids.has(id));
    expect(broken).toEqual([]);
  });

  it('სხვა გვერდის # ბმულები არსებულ id-ზე მიუთითებს', () => {
    const idsOf = Object.fromEntries(pages.map((p) => [p.rel, new Set(attrs(p.html, /\sid="([^"]+)"/g))]));
    const broken = [];
    for (const p of pages) for (const h of attrs(p.html, /\shref="(\/[^"#]*#[^"]+)"/g)) {
      const [to, id] = h.split('#');
      const rel = `${to.slice(BASE.length)}index.html`.replace(/^\//, '');
      if (idsOf[rel] && !idsOf[rel].has(id)) broken.push(`${p.rel} → ${h}`);
    }
    expect(broken).toEqual([]);
  });

  it('გარე ბმულები, რომლებიც ახალ ჩანართში იხსნება, დაცულია (rel=noopener)', () => {
    const bad = pages.flatMap((p) => [...p.html.matchAll(/<a\b[^>]*target="_blank"[^>]*>/g)].map((m) => m[0]).filter((a) => !/rel="[^"]*noopener/.test(a)));
    expect(bad).toEqual([]);
  });

  it('სურათებს alt ატრიბუტი აქვს', () => {
    const bad = pages.flatMap((p) => [...p.html.matchAll(/<img\b[^>]*>/g)].map((m) => m[0]).filter((i) => !/\salt=/.test(i)));
    expect(bad).toEqual([]);
  });

  it('sitemap და favicon არსებობს', () => {
    expect(fs.existsSync(path.join(dist, 'sitemap-index.xml'))).toBe(true);
  });
});

describe('სტუდიის გამოწერა', () => {
  const studioPages = pages.filter((p) => /^studios\/[^/]+\/index\.html$/.test(p.rel));

  it('ყველა სტუდიის გვერდზე არის გამოწერის ფორმა და მასზე ბმული', () => {
    expect(studioPages.length).toBe(frontmatter('studios').length);
    for (const p of studioPages) {
      const slug = p.rel.split('/')[1];
      expect(p.html, p.rel).toContain(`data-slug="${slug}"`);
      expect(p.html, p.rel).toMatch(/<section[^>]*id="subscribe"/);
      expect(p.html, p.rel).toMatch(/<label for="sub-email"/);
      expect(p.html, p.rel).toMatch(/<input[^>]*id="sub-email"[^>]*type="email"[^>]*required/);
      expect(p.html, p.rel).toContain('href="#subscribe"');
      expect(p.html, p.rel).toContain('გაუქმება ნებისმიერ დროს შეგიძლია');
    }
  });

  it('გაუქმების გვერდი sitemap-ში არ არის', () => {
    const maps = fs.readdirSync(dist).filter((f) => /^sitemap.*\.xml$/.test(f)).map((f) => fs.readFileSync(path.join(dist, f), 'utf8')).join('');
    expect(maps).toContain('/studios/');
    expect(maps).not.toContain('unsubscribe');
    expect(maps).not.toContain('/subscribe/');
    expect(maps).not.toContain('/admin/');
  });
});

describe('შიგთავსი', () => {
  const news = frontmatter('news');
  const games = frontmatter('games');
  const studios = frontmatter('studios');
  const has = (rel) => pages.some((p) => p.rel === rel);

  it('დრაფტი (დაუმტკიცებელი AI მასალა) საიტზე არ ხვდება', () => {
    const all = pages.map((p) => p.html).join('\n');
    for (const n of news.filter((x) => x.data.draft)) {
      expect(has(`news/${n.slug}/index.html`), `დრაფტი გამოქვეყნდა: ${n.slug}`).toBe(false);
      expect(all.includes(`/news/${n.slug}/`)).toBe(false);
    }
  });

  it('სტუდიის ლოგო ჩანს სიაში და სტუდიის გვერდზე; ულოგოს სახელის ასოები აქვს', () => {
    const list = pages.find((p) => p.rel === 'studios/index.html').html;
    const withLogo = studios.filter((s) => s.data.logo);
    expect(withLogo.length).toBeGreaterThanOrEqual(28);
    for (const s of studios) {
      const own = pages.find((p) => p.rel === `studios/${s.slug}/index.html`).html;
      const src = `src="${BASE}img/studios/${s.slug}.webp"`;
      if (s.data.logo) {
        expect(list, s.slug).toMatch(new RegExp(`<img[^>]*class="scard-logo[^"]*"[^>]*${src} alt="" width="52" height="52" loading="lazy"`));
        expect(own, s.slug).toMatch(new RegExp(`<img[^>]*class="logo-box"[^>]*${src}|<img[^>]*${src}[^>]*class="logo-box"`));
        expect(fs.existsSync(path.join(dist, 'img/studios', `${s.slug}.webp`)), s.slug).toBe(true);
      } else {
        expect(list, s.slug).not.toContain(src);
        expect(own, s.slug).toMatch(/<div[^>]*class="logo-box display"[^>]*>[\p{L}\p{N}]{1,2}<\/div>/u);
      }
    }
    expect(list.match(/<span[^>]*class="scard-logo[^"]*"[^>]*>/g) || []).toHaveLength(studios.length - withLogo.length);
    // სახელის სიმბოლოები („(OGD) one guy development“) ასოებად არ ითვლება.
    expect(list).toMatch(/<span[^>]*class="scard-logo[^"]*"[^>]*>OG<\/span>/);
  });

  it('ყველა გამოქვეყნებულ სიახლეს, თამაშს და სტუდიას თავისი გვერდი აქვს', () => {
    for (const n of news.filter((x) => !x.data.draft)) expect(has(`news/${n.slug}/index.html`), n.slug).toBe(true);
    for (const g of games) expect(has(`games/${g.slug}/index.html`), g.slug).toBe(true);
    for (const s of studios) expect(has(`studios/${s.slug}/index.html`), s.slug).toBe(true);
  });

  it('AI-ით გადმოცემულ სიახლეზე ჩანს ნიშანი და წყაროს ბმული', () => {
    for (const n of news.filter((x) => x.data.ai && !x.data.draft)) {
      const html = pages.find((p) => p.rel === `news/${n.slug}/index.html`).html;
      expect(html).toContain('AI');
      expect(html).toContain(n.data.sourceUrl.replace(/&/g, '&amp;'));
    }
  });

  it('ფასი: გამოუსვლელ თამაშზე „ფასიანი“ არ წერია; ჟანრი ბილიკში ქართულად, ბმული ინგლისური კოდით', () => {
    let noPrice = 0;
    for (const g of games) {
      const html = pages.find((p) => p.rel === `games/${g.slug}/index.html`).html;
      const price = html.match(/<div class="price display gn"[^>]*>([^<]*)<\/div>/)?.[1];
      if (price !== undefined && g.data.status !== 'released') expect(price, g.slug).not.toBe('ფასიანი');
      if (price === 'ფასი ჯერ არ არის') noPrice++;
      const crumb = html.match(/<a href="[^"]*\?genre=([^"]*)"[^>]*>([^<]*)<\/a>/);
      expect(crumb?.[1], g.slug).toBe(encodeURIComponent(g.data.genre));
      expect(crumb?.[2], g.slug).toBe(genreLabel(g.data.genre));
    }
    expect(noPrice).toBeGreaterThan(0);
  });

  it('გაყიდვების შეფასება ჩანს ზუსტად იმ თამაშებზე, სადაც დათვლა შეიძლება, და მეთოდზე მიუთითებს', () => {
    const stats = JSON.parse(fs.readFileSync(path.join(root, 'src/data/game-stats.json'), 'utf8'));
    let shown = 0;
    for (const g of games) {
      const html = pages.find((p) => p.rel === `games/${g.slug}/index.html`).html;
      const est = g.data.hideRevenue ? null : estimate(stats[g.slug]);
      expect(html.includes('data-estimate'), g.slug).toBe(Boolean(est));
      if (!est) continue;
      shown++;
      const box = html.slice(html.indexOf('data-estimate'));
      expect(box, g.slug).toContain(`≈ ${span(est.copies)}`);
      expect(box, g.slug).toContain(`≈ ${span(est.gross, usd)}`);
      expect(box, g.slug).toContain(`≈ ${span(est.net, usd)}`);
      expect(box, g.slug).toContain('/how-we-work/#revenue');
      expect(box, g.slug).toContain('უხეში შეფასებაა და არა ნამდვილი მონაცემი');
      expect(box, g.slug).toContain(`($${est.price.toFixed(2)}). ${est.shaky ? 'რევიუები ცოტაა, ამიტომ ცდომილება განსაკუთრებით დიდია. ' : ''}ნამდვილი რიცხვები მხოლოდ დეველოპერმა იცის.`);
    }
    expect(shown).toBeGreaterThan(0);
    // მობილურ და უფასო თამაშებზე არასდროს.
    for (const g of games.filter((x) => stats[x.slug]?.store !== 'steam' || stats[x.slug]?.free)) {
      expect(pages.find((p) => p.rel === `games/${g.slug}/index.html`).html.includes('data-estimate'), g.slug).toBe(false);
    }
    expect(pages.find((p) => p.rel === 'how-we-work/index.html').html).toContain('id="revenue"');
  });

  it('წესების გვერდზე საკონტაქტო ფრაზა სიტყვებს არ ეწებება', () => {
    const text = pages.find((p) => p.rel === 'how-we-work/index.html').html.replace(/<[^>]+>/g, '');
    expect(text).not.toMatch(/მოგვწერე\S/);
    expect(text).not.toMatch(/ჯგუფში[^\s.:,]/);
    expect(text).toContain('და შეფასებას მოვხსნით ან შევასწორებთ');
  });

  it('თამაშების გვერდზე ყველა თამაში ჩანს და ყველას აქვს ფილტრის მონაცემები', () => {
    const html = pages.find((p) => p.rel === 'games/index.html').html;
    expect([...html.matchAll(/data-facets=/g)]).toHaveLength(games.length);
    // ფილები: ყველა, სტატუსი ×2, უფასო, სცადე; სიები: პლატფორმა, ჟანრი, დეველოპერი; დალაგება.
    expect([...html.matchAll(/<button type="button" class="tile [^"]*"[^>]*data-key="([a-z]+)"/g)].map((m) => m[1])).toEqual(['all', 'status', 'status', 'price', 'try']);
    for (const key of ['platform', 'genre', 'developer']) expect(html).toContain(`data-select="${key}"`);
    expect(html).toMatch(/<select[^>]*data-sort[^>]*>(<option value="(def|pop|az)"[^>]*>[^<]+<\/option>){3}<\/select>/);
    // ფილის რიცხვი = კატალოგის ფაილები.
    const tile = (cls) => Number(html.match(new RegExp(`class="tile[^"]*\\b${cls}\\b[^"]*"[\\s\\S]*?<span class="tile-n[^"]*"[^>]*>(\\d+)<`))[1]);
    expect(tile('all')).toBe(games.length);
    expect(tile('rel')).toBe(games.filter((g) => g.data.status === 'released').length);
    expect(tile('dev')).toBe(games.filter((g) => g.data.status !== 'released').length);
    expect(tile('rel') + tile('dev')).toBe(tile('all'));
    // სკრიპტამდე პირველი 12 ბარათი ჩანს, დანარჩენი hidden-ია; სკრიპტის გარეშე ყველა ჩანს.
    const cells = [...html.matchAll(/<div class="cell"[^>]*>/g)].map((m) => m[0]);
    expect(cells.filter((c) => !/\shidden/.test(c))).toHaveLength(Math.min(12, games.length));
    expect(html).toContain('<noscript><style>#games .cell[hidden] { display: grid !important; }');
    expect(html).toMatch(new RegExp(`data-more[^>]*>მეტის ჩვენება \\(<span[^>]*data-more-n[^>]*>${games.length - 12}</span>\\)`));
    // ნაგულისხმევი რიგი: ჯერ გამოშვებული.
    const status = [...html.matchAll(/<span class="pill status ([a-z-]+)"/g)].map((m) => m[1]);
    expect(status.lastIndexOf('released')).toBeLessThan(status.findIndex((x) => x !== 'released') === -1 ? status.length : status.findIndex((x) => x !== 'released'));
  });

  it('ფინანსების გვერდზე ჟურნალის ყველა ჩანაწერი ჩანს', () => {
    const ledger = JSON.parse(fs.readFileSync(path.join(root, 'src/data/ledger.json'), 'utf8'));
    const html = pages.find((p) => p.rel === 'finances/index.html').html;
    for (const e of ledger) expect(html).toContain(`id="${e.id}"`);
    // რიგების რაოდენობა ჟურნალს ემთხვევა; ცარიელ ჟურნალზე ცხრილის ნაცვლად ახსნაა.
    const rows = (html.match(/<tr id="/g) || []).length;
    expect(rows).toBe(ledger.length);
    expect(html).toMatch(new RegExp(`data-journal-n[^>]*>${ledger.length ? `${ledger.length} ჩანაწერი, ჯერ ახალი` : '0 ჩანაწერი'}<`));
    expect(/data-journal-empty/.test(html)).toBe(ledger.length === 0);
    expect(/<table/.test(html)).toBe(ledger.length > 0);
    if (ledger.length) expect((html.match(/<th scope="col"/g) || []).length).toBe(6);
  });

  it('ფინანსების ფილები ჟურნალიდან ითვლება', () => {
    const ledger = JSON.parse(fs.readFileSync(path.join(root, 'src/data/ledger.json'), 'utf8'));
    const html = pages.find((p) => p.rel === 'finances/index.html').html;
    const keys = [...html.matchAll(/data-sum="([^"]+)"/g)].map((m) => m[1]);
    const currencies = [...new Set(ledger.map((e) => e.currency))];
    if (!ledger.length) {
      expect(keys).toEqual(['balance']);
      expect(html).toContain('ჩანაწერი ჯერ არ არის');
    } else {
      expect(keys.slice(-2)).toEqual(['donations', 'docs']);
      expect(keys.slice(0, -2).sort()).toEqual([...currencies].sort());
      expect(html).toMatch(new RegExp(`class="sum-value[^"]*"[^>]*>${ledger.filter((e) => e.doc).length} / ${ledger.length}<`));
    }
    // მიზნების ბარათები: იმდენი, რამდენი ღია მიზანია; მოკლე ვარიანტი მხარდაჭერის გვერდზე მიდის.
    const goals = JSON.parse(fs.readFileSync(path.join(root, 'src/data/goals.json'), 'utf8')).filter((g) => !g.closed);
    expect((html.match(/<section[^>]*\sdata-goal[\s>]/g) || []).length).toBe(goals.length);
    expect((html.match(new RegExp(`<a[^>]*class="go"[^>]*href="${BASE}support/"`, 'g')) || []).length).toBe(goals.length);
  });

  it('მხარდაჭერის გვერდი: ვრცელი ბარათები, სამი სარეკლამო ადგილი, წესები და კონტაქტი', () => {
    const html = pages.find((p) => p.rel === 'support/index.html').html;
    const goals = JSON.parse(fs.readFileSync(path.join(root, 'src/data/goals.json'), 'utf8')).filter((g) => !g.closed);
    const cards = [...html.matchAll(/<section[^>]*\sdata-goal[\s>][\s\S]*?<\/section>/g)].map((m) => m[0]);
    expect(cards).toHaveLength(goals.length);
    cards.forEach((card, i) => {
      const g = goals[i];
      expect(card, g.id).toContain(g.title);
      for (const b of g.breakdown) expect(card, g.id).toMatch(new RegExp(`<li[^>]*>${b.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}</li>`));
      expect(card, g.id).toContain(g.ifUnmet);
      expect(card, g.id).toContain(g.surplus);
      // გადახდის ბმული ან ნამდვილია, ან ღილაკი გამორთულია: href="#" არსად არის.
      expect(card, g.id).toMatch(/<a[^>]*class="give[^"]*"[^>]*href="https:\/\/[^"]+"|<button[^>]*class="give[^"]*"[^>]*\sdisabled/);
      expect(card, g.id).not.toMatch(/href="#"/);
    });
    expect([...html.matchAll(/data-slot="([a-z]+)"/g)].map((m) => m[1])).toEqual(['top', 'side', 'feed']);
    expect((html.match(/<div class="price"/g) || []).length).toBe(3);
    expect(html).toMatch(/<div class="phead ads-head"[^>]*id="ads"/);
    const rules = html.match(/<section class="rules[^"]*"[\s\S]*?<\/section>/)[0];
    expect((rules.match(/<li/g) || []).length).toBe(4);
    const contact = html.match(/<section class="contact[^"]*"[\s\S]*?<\/section>/)[0];
    expect(contact).toMatch(/<a[^>]*class="cta[^"]*"[^>]*href="mailto:[^"]+@[^"]+"|<button[^>]*class="cta[^"]*"[^>]*\sdisabled/);
    expect(html).toMatch(new RegExp(`<a href="${BASE}finances/"[^>]*>საჯარო ჟურნალში</a>`));
  });

  it('რეკლამა ყოველთვის მონიშნულია', () => {
    for (const p of pages) for (const m of p.html.matchAll(/<a\b[^>]*rel="sponsored[^>]*>[\s\S]*?<\/a>/g)) expect(m[0]).toContain('რეკლამა');
  });

  it('საიდუმლო გასაღებები აწყობილ საიტში არ ხვდება', () => {
    const all = walk(dist).filter((f) => /\.(html|js|json|xml|txt)$/.test(f)).map((f) => fs.readFileSync(f, 'utf8')).join('\n');
    expect(all).not.toMatch(/sk-ant-[A-Za-z0-9_-]{10,}/);
    expect(all).not.toMatch(/service_role/);
    expect(all).not.toContain('ANTHROPIC_API_KEY');
  });
});

describe('მოწვევები', () => {
  const page = (rel) => pages.find((p) => p.rel === rel).html;

  it('ყველა გვერდის <head>-ში არის სკრიპტი, რომელიც მოწვევის კოდს იჭერს (გვერდის სკრიპტებამდე)', () => {
    const bad = [];
    for (const p of pages) {
      const head = p.html.split('</head>')[0];
      const srcs = attrs(head, /<script type="module" src="([^"]+)"/g);
      const inline = [...head.matchAll(/<script type="module">([\s\S]*?)<\/script>/g)].map((m) => m[1]);
      const code = [...inline, ...srcs.filter(resolves).map((s) => fs.readFileSync(path.join(dist, s.slice(BASE.length)), 'utf8'))].join('\n');
      const follow = [...code.matchAll(/from\s*"\.\/([^"]+)"|import\s*"\.\/([^"]+)"/g)].map((m) => m[1] || m[2])
        .map((f) => fs.readFileSync(path.join(dist, '_astro', f), 'utf8')).join('\n');
      if (!/ggi-ref/.test(code + follow)) bad.push(p.rel);
    }
    expect(bad).toEqual([]);
  });

  it('წესებში, კონფიდენციალურობაში და პროფილზე წერია მოწვევის შესახებ', () => {
    const rules = page('how-we-work/index.html');
    expect(rules).toMatch(/მოწვეული მეგობარი[\s\S]{0,400}?<td class="num"[^>]*>\+10<\/td>/);
    expect(rules).toContain('მოწვევაზე ქულა მხოლოდ რეგისტრაციით არ ირიცხება');
    expect(page('privacy/index.html')).toMatch(/<strong>მოწვევა:<\/strong>/);
    const profile = page('profile/index.html');
    expect(profile).toMatch(/<div data-invite hidden[^>]*>/);
    expect(profile).toContain('+10 ქულას მიიღებ');
    expect(page('login/index.html')).toMatch(/<p class="panel invited"[^>]* data-invited hidden/);
  });
});

describe('გატესტე თამაში', () => {
  const page = (rel) => pages.find((p) => p.rel === rel).html;
  const games = frontmatter('games');
  const unescape = (s) => s.replace(/&quot;/g, '"').replace(/&#34;/g, '"').replace(/&amp;/g, '&');

  it('ტესტი ბაზიდან მოდის: თამაშის ფაილში ნიშანი აღარ იწერება და ნიშანი ნაგულისხმევად დამალულია', () => {
    for (const g of games) expect(Object.hasOwn(g.data, 'playtest'), g.slug).toBe(false);
    for (const p of pages) {
      const tags = [...p.html.matchAll(/<(?:span|a)\b[^>]*>ტესტირება ღიაა/g)].map((m) => m[0]);
      for (const t of tags) expect(t, p.rel).toMatch(/\shidden[\s>]/);
    }
    expect(page('games/index.html')).not.toContain('data-key="playtest"');
  });

  it('ყველა თამაშის გვერდზე არის დამალული ბლოკი, რომელიც ანალიტიკისთვის დახურულია', () => {
    for (const g of games) {
      const html = page(`games/${g.slug}/index.html`);
      const box = html.match(/<section[^>]*\sdata-playtest[\s>][^>]*>/);
      expect(box, g.slug).toBeTruthy();
      expect(box[0], g.slug).toMatch(/class="[^"]*\bph-no-capture\b/);
      expect(box[0], g.slug).toContain(`data-slug="${g.slug}"`);
      expect(box[0], g.slug).toMatch(/\shidden[\s>]/);
      expect(html, g.slug).toMatch(/<a[^>]*href="#playtest"[^>]*data-playtest-here[^>]*hidden/);
      expect(html.match(/<a[^>]*data-pt-build[^>]*>/)[0], g.slug).toMatch(/rel="noopener noreferrer"/);
      expect(html.match(/<a[^>]*data-pt-build[^>]*>/)[0], g.slug).not.toMatch(/href=/); // ბმულს მხოლოდ ბაზა აძლევს, შესულ წევრს
    }
  });

  it('ტესტების გვერდმა ყველა თამაშის სახელი იცის და ბმულები გვერდებს ემთხვევა', () => {
    const html = page('playtests/index.html');
    const map = JSON.parse(unescape(html.match(/data-games="([^"]*)"/)[1]));
    expect(Object.keys(map).sort()).toEqual(games.map((g) => g.slug).sort());
    for (const g of games) expect(map[g.slug].name, g.slug).toBe(g.data.name);
    expect(html).toContain(`data-games-url="${BASE}games/"`);
    expect(html).toContain('+15 ქულა');
    for (const p of pages) expect(p.html, p.rel).toContain(`<a href="${BASE}playtests/">გატესტე თამაში</a>`); // ქვედა ზოლი
  });

  it('დემოები: ტესტირების გვერდზე, თამაშის გვერდზე, ბარათზე და ფილტრში ზუსტად ის თამაშებია, რომლებსაც Steam-ზე დემო აქვს', () => {
    const stats = JSON.parse(fs.readFileSync(path.join(root, 'src/data/game-stats.json'), 'utf8'));
    const withDemo = games.filter((g) => stats[g.slug]?.demo).map((g) => g.slug).sort();
    const link = (slug) => `https://store.steampowered.com/app/${stats[slug].demo}/`;

    const list = page('playtests/index.html');
    // ეს ტესტი ყოველდღიურ განახლებაშიც ეშვება: თუ ოდესმე Steam-ზე არც ერთი დემო არ დარჩა, განყოფილება უბრალოდ ქრება.
    expect(/<section[^>]*id="demos"/.test(list)).toBe(withDemo.length > 0);
    expect(list.includes('href="#demos"')).toBe(withDemo.length > 0);
    expect(attrs(list, /<article[^>]*data-demo="([^"]+)"/g).sort()).toEqual(withDemo);
    const buttons = [...list.matchAll(/<a[^>]*data-demo-link="([^"]+)"[^>]*>/g)];
    expect(buttons.map((m) => m[1]).sort()).toEqual(withDemo);
    for (const m of buttons) {
      expect(m[0], m[1]).toContain(`href="${link(m[1])}"`);
      expect(m[0], m[1]).toMatch(/target="_blank"/);
      expect(m[0], m[1]).toMatch(/rel="noopener"/);
      expect(m[0], m[1]).toContain('data-demo-from="playtests"');
    }
    if (withDemo.length) {
      expect(list).toMatch(new RegExp(`<span[^>]*>${withDemo.length} თამაში</span>`));
      expect(list).toContain(`href="${BASE}games/?price=free"`);
    }

    for (const g of games) {
      const html = pages.find((p) => p.rel === `games/${g.slug}/index.html`).html;
      const has = withDemo.includes(g.slug);
      const own = html.match(new RegExp(`<a[^>]*data-demo-link="${g.slug}"[^>]*>`));
      expect(Boolean(own), g.slug).toBe(has);
      expect(html.includes('data-demo-from="game"'), g.slug).toBe(has);
      if (has) expect(own[0], g.slug).toContain(`href="${link(g.slug)}"`);
    }

    const catalog = page('games/index.html');
    const cells = [...catalog.matchAll(/<div class="cell[^"]*"[^>]*data-facets="([^"]*)"[^>]*>([\s\S]*?)(?=<div class="cell|<\/main>)/g)];
    expect(cells.length).toBe(games.length);
    // ფილტრში ორი სახის ბარათია: თამაში, რომელსაც დემო აქვს (data-demo-tag), და ბარათი, რომელიც თვითონ არის დემო ან პროლოგი (data-edition).
    const lone = games.filter((g) => ['demo', 'prologue'].includes(g.data.edition)).map((g) => g.slug);
    let tagged = 0;
    for (const [, facets, body] of cells) {
      const f = JSON.parse(unescape(facets));
      expect(/data-demo-tag|data-edition="(demo|prologue)"/.test(body), body.slice(0, 120)).toBe(f.try.includes('demo'));
      if (f.try.includes('demo')) tagged++;
    }
    expect(tagged).toBe(new Set([...withDemo, ...lone]).size);
    // „სცადე უფასოდ“ ფილა ორივეს ითვლის: დემო ან Steam Playtest.
    const tryTile = Number(catalog.match(/class="tile[^"]*\btry\b[^"]*"[\s\S]*?<span class="tile-n[^"]*"[^>]*>(\d+)</)[1]);
    expect(tryTile).toBe(cells.filter(([, facets]) => JSON.parse(unescape(facets)).try.length > 0).length);
    expect(tryTile).toBeGreaterThanOrEqual(withDemo.length);
  });

  it('Steam Playtest: ტესტირების გვერდზე, თამაშის გვერდზე, ბარათზე და ფილტრში ზუსტად ის თამაშებია, რომლებზეც Steam-ზე ტესტი ღიაა', () => {
    const stats = JSON.parse(fs.readFileSync(path.join(root, 'src/data/game-stats.json'), 'utf8'));
    const withTest = games.filter((g) => stats[g.slug]?.playtest).map((g) => g.slug).sort();
    const bySlug = Object.fromEntries(games.map((g) => [g.slug, g.data]));

    const list = page('playtests/index.html');
    // ყოველდღიურ განახლებაშიც ეშვება: თუ Steam-ზე არც ერთი ტესტი არ დარჩა, განყოფილება უბრალოდ ქრება.
    expect(/<section[^>]*id="steam-playtests"/.test(list)).toBe(withTest.length > 0);
    expect(list.includes('href="#steam-playtests"')).toBe(withTest.length > 0);
    const cards = [...list.matchAll(/<article[^>]*data-steam-playtest="([^"]+)"[^>]*>/g)];
    expect(cards.map((m) => m[1]).sort()).toEqual(withTest);
    for (const m of cards) expect(m[0], m[1]).toContain(`data-mode="${stats[m[1]].playtest}"`);
    const buttons = [...list.matchAll(/<a[^>]*data-steam-playtest-link="([^"]+)"[^>]*>/g)];
    expect(buttons.map((m) => m[1]).sort()).toEqual(withTest);
    for (const m of buttons) {
      expect(m[0].replace(/&amp;/g, '&'), m[1]).toContain(`href="${bySlug[m[1]].storeUrl}"`);
      expect(bySlug[m[1]].storeUrl, m[1]).toMatch(/^https:\/\/store\.steampowered\.com\/app\/\d+/);
      expect(m[0], m[1]).toMatch(/target="_blank"/);
      expect(m[0], m[1]).toMatch(/rel="noopener"/);
      expect(m[0], m[1]).toContain('data-from="playtests"');
    }
    if (withTest.length) expect(list).toMatch(new RegExp(`<span[^>]*data-steam-count[^>]*>${withTest.length} თამაში</span>`));

    for (const g of games) {
      const html = pages.find((p) => p.rel === `games/${g.slug}/index.html`).html;
      const mode = stats[g.slug]?.playtest || null;
      const box = html.match(/<div[^>]*class="steam-test[^"]*"[^>]*>/);
      expect(Boolean(box), g.slug).toBe(Boolean(mode));
      expect(html.includes(`data-steam-playtest-link="${g.slug}"`), g.slug).toBe(Boolean(mode));
      if (!mode) continue;
      expect(box[0], g.slug).toContain(`data-steam-playtest="${mode}"`);
      expect(html, g.slug).toContain(mode === 'open' ? 'Join the Playtest' : 'Request Access');
      expect(html, g.slug).not.toContain(mode === 'open' ? 'Request Access' : 'Join the Playtest');
    }

    const catalog = page('games/index.html');
    const cells = [...catalog.matchAll(/<div class="cell[^"]*"[^>]*data-facets="([^"]*)"[^>]*>([\s\S]*?)(?=<div class="cell|<\/main>)/g)];
    // ბარათი, რომელიც თვითონ არის playtest (data-edition), ამავე ფილტრშია, Steam-ის ტესტის გარეშეც.
    const lone = games.filter((g) => g.data.edition === 'playtest').map((g) => g.slug);
    let tagged = 0;
    for (const [, facets, body] of cells) {
      const f = JSON.parse(unescape(facets));
      expect(/data-steam-playtest-tag|data-edition="playtest"/.test(body), body.slice(0, 120)).toBe(f.try.includes('playtest'));
      if (f.try.includes('playtest')) tagged++;
    }
    expect(tagged).toBe(new Set([...withTest, ...lone]).size);
    // „სცადე უფასოდ“ ფილა ორივეს ითვლის: დემო ან Steam Playtest.
    const tryTile = Number(catalog.match(/class="tile[^"]*\btry\b[^"]*"[\s\S]*?<span class="tile-n[^"]*"[^>]*>(\d+)</)[1]);
    expect(tryTile).toBe(cells.filter(([, facets]) => JSON.parse(unescape(facets)).try.length > 0).length);
    expect(tryTile).toBeGreaterThanOrEqual(withTest.length);
    expect(catalog).not.toContain('data-key="playtest"'); // ბაზის (GGI) ტესტები ფილტრში არ არის: ისინი ცალკე გვერდზეა
  });

  it('ანალიტიკის გვერდი: ბმული გუნდის გვერდიდან, სამი პერიოდი, მონაცემი და გასაღები გვერდში არ დევს', () => {
    expect(page('admin/index.html')).toMatch(new RegExp(`<p[^>]*data-insights-link[^>]*\\shidden[^>]*><a[^>]*href="${BASE}admin/analytics/"`));
    const html = page('admin/analytics/index.html');
    expect(html).toContain(`data-login-url="${BASE}login/"`);
    expect(html).toMatch(/<div[^>]*data-view[^>]*\shidden[\s>]/);
    expect(attrs(html.match(/<select[^>]*id="period"[\s\S]*?<\/select>/)[0], /<option value="([^"]+)"/g)).toEqual(['7', '30', '90']);
    expect(html).toMatch(/<option value="30"[^>]*selected/);
    expect(html).not.toMatch(/phx_|POSTHOG_PERSONAL_API_KEY=|eu\.posthog\.com\/api/);
  });

  it('გუნდის მენიუ: ორივე გუნდის გვერდზე ერთი და იგივეა, ადმინის პუნქტები თავიდან დამალულია, ყოველ ხედს თავისი განყოფილება აქვს', () => {
    const items = NAV.filter((i) => i.id);
    const menu = (rel) => page(rel).match(/<nav[^>]*aria-label="გუნდის მენიუ"[\s\S]*?<\/nav>/)[0];
    for (const [rel, current] of [['admin/index.html', 'dashboard'], ['admin/analytics/index.html', 'analytics'], ['admin/games/index.html', 'games']]) {
      const nav = menu(rel);
      const links = [...nav.matchAll(/<a ([^>]*)>/g)].map((m) => m[1]);
      expect(links.map((a) => a.match(/data-nav="([^"]+)"/)[1]), rel).toEqual(items.map((i) => i.id));
      expect(links.map((a) => a.match(/href="([^"]+)"/)[1]), rel).toEqual(items.map((i) => (i.href ? `${BASE}${i.href.slice(1)}` : `${BASE}admin/#${i.id}`)));
      expect(links.filter((a) => /\shidden(\s|=|$)/.test(a)).map((a) => a.match(/data-nav="([^"]+)"/)[1]), rel).toEqual(items.filter((i) => i.min > 1).map((i) => i.id));
      expect(links.filter((a) => a.includes('aria-current="page"')).map((a) => a.match(/data-nav="([^"]+)"/)[1]), rel).toEqual([current]);
      expect([...nav.matchAll(/data-badge="([^"]+)"/g)].map((m) => m[1]), rel).toEqual(items.filter((i) => i.wait).map((i) => i.wait));
      // მენიუ იმ ბლოკშია, რომელიც წვდომის დადასტურებამდე დამალულია, და მთავარი ზოლი ამ გვერდებზე არ არის.
      expect(page(rel), rel).toMatch(/<div class="team"[^>]*data-view[^>]*\shidden[^>]*>\s*<nav/);
      expect(page(rel), rel).not.toContain('class="navstrip"');
    }
    const admin = page('admin/index.html');
    const sections = [...admin.matchAll(/<section id="([a-z]+)"/g)].map((m) => m[1]);
    // სლაიდების განყოფილება გვერდზე რჩება, მაგრამ მენიუში აღარ არის (სლაიდერი გამორთულია 2026-12-18, იხ. src/lib/team.js).
    expect(sections.filter((id) => id !== 'slides').sort()).toEqual(Object.keys(VIEWS).sort());
    expect(sections).toContain('slides');
    expect(admin).toMatch(/<h1[^>]*data-view-title[^>]*>გუნდის გვერდი<\/h1>/); // ხედის სახელს სკრიპტი წერს წვდომის შემდეგ
    expect(admin).toMatch(/<h2[^>]*>ელოდება შენს გადაწყვეტილებას<\/h2>/);
  });

  it('გუნდის გვერდზე ტესტის ფორმაში ყველა თამაშია', () => {
    const html = page('admin/index.html');
    const form = html.match(/<form[^>]*data-playtest-form[\s\S]*?<\/form>/)[0];
    expect(form).toMatch(/<form[^>]*\shidden[\s>]/);
    expect(attrs(form, /<option value="([^"]+)"/g).sort()).toEqual(games.map((g) => g.slug).sort());
    expect(form).toMatch(/<input[^>]*name="url"[^>]*type="url"/);
  });

  it('წესებში და კონფიდენციალურობაში წერია, ვინ რას ხედავს და რაზე ირიცხება ქულა', () => {
    const rules = page('how-we-work/index.html');
    expect(rules).toMatch(/<h2 id="playtests"[^>]*>გატესტე თამაში<\/h2>/);
    expect(rules).toMatch(/ტესტის ანგარიში, რომელიც გუნდმა სასარგებლოდ ჩათვალა[\s\S]{0,300}?<td class="num"[^>]*>\+15<\/td>/);
    expect(rules).toContain('ვერსიის ბმულს მხოლოდ წევრები ხედავენ.');
    expect(rules).toContain('საკუთარს ვერავინ აფასებს.');
    const privacy = page('privacy/index.html');
    expect(privacy).toMatch(/<strong>ტესტის ანგარიშები:<\/strong>/);
    expect(privacy).toContain('ხედავ შენ, GGI-ის გუნდი და თამაშის დეველოპერი, შენი მომხმარებლის სახელით');
    expect(privacy).toContain('ელფოსტას დეველოპერი ვერ ხედავს');
    expect(privacy).toContain('ტესტის ანგარიშებს, სტუდიის დადასტურების მოთხოვნებს, თამაშის ბარათის განაცხადებს და გამოწერებს');
    // ძველი დაპირება („მხოლოდ გუნდი ხედავს“) აღარსად წერია: დადასტურებული დეველოპერი ანგარიშებს თვითონ კითხულობს.
    for (const p of pages) {
      expect(p.html, p.rel).not.toContain('ანგარიში პირადია');
      expect(p.html, p.rel).not.toContain('ხედავთ შენ და GGI-ს გუნდი;');
    }
  });

  it('დეველოპერის კაბინეტი: სტუდიების სია, თამაშების სახელები და წესები', () => {
    const studios = frontmatter('studios');
    const html = page('dev/index.html');
    expect(html).toContain(`data-login-url="${BASE}login/"`);
    expect(html).toMatch(/<div[^>]*data-view[^>]*\shidden[\s>]/);
    const form = html.match(/<form[^>]*data-claim-form[\s\S]*?<\/form>/)[0];
    expect(attrs(form, /<option value="([^"]+)"/g).sort()).toEqual(studios.map((s) => s.slug).sort());
    expect(form).toMatch(/<textarea[^>]*name="note"[^>]*minlength="20"[^>]*maxlength="600"/);
    const data = (name) => JSON.parse(html.match(new RegExp(`data-${name}="([^"]*)"`))[1].replace(/&quot;/g, '"').replace(/&#34;/g, '"').replace(/&amp;/g, '&'));
    expect(data('studios').map((s) => s.slug).sort()).toEqual(studios.map((s) => s.slug).sort());
    expect(Object.keys(data('games')).sort()).toEqual(games.map((g) => g.slug).sort());
    // ტესტის ფორმის ველები შაბლონშია და იგივე ზღვრები აქვს, რაც გუნდის ფორმას.
    const tpl = html.match(/<template[^>]*data-test-fields[\s\S]*?<\/template>/)[0];
    expect(tpl).toMatch(/<input[^>]*name="url"[^>]*type="url"[^>]*maxlength="300"/);
    expect(tpl).toMatch(/<textarea[^>]*name="focus"[^>]*minlength="10"[^>]*maxlength="600"/);
    expect(html).not.toMatch(/service_role|sb_secret_/);

    const rules = page('how-we-work/index.html');
    expect(rules).toMatch(/<h2 id="developers"[^>]*>დეველოპერის კაბინეტი<\/h2>/);
    expect(rules).toContain('ქულას ვერ არიცხავს და ანგარიშს ვერ უარყოფს');
    expect(rules).toMatch(new RegExp(`<a href="${BASE}dev/"`));
    expect(page('playtests/index.html')).toMatch(new RegExp(`<a[^>]*href="${BASE}dev/"[^>]*data-dev-link`));
    for (const p of pages) expect(p.html.match(/<footer[\s\S]*?<\/footer>/)[0], p.rel).toMatch(new RegExp(`<a href="${BASE}dev/"[^>]*>დეველოპერებისთვის</a>`));
  });

  it('თამაშის ბარათი: კაბინეტის ფორმა, გუნდის რიგი, წესები და კატალოგის მონაცემები', () => {
    const html = page('dev/index.html');
    expect(html).toContain(`data-cards-url="${BASE}dev/cards.json"`);
    for (const name of ['data-my-cards', 'data-new-card']) expect(html, name).toMatch(new RegExp(`<section[^>]*${name}[^>]* hidden[ >]`));
    const tpl = html.match(/<template[^>]*data-card-fields[\s\S]*?<\/template>/)[0];
    // ცარიელი მნიშვნელობა HTML-ში `value`-ად იწერება, ბრჭყალების გარეშე.
    const options = (name) => [...tpl.match(new RegExp(`<select[^>]*name="${name}"[^]*?</select>`))[0].matchAll(/<option value(?:="([^"]*)")?/g)].map((m) => m[1] ?? '');
    expect(options('genre')).toEqual(['', ...sortGenres(GENRES)]); // მნიშვნელობა ინგლისური, რიგი ქართული წარწერით
    expect(options('status')).toEqual(['', ...Object.keys(STATUS)]);
    expect(options('price')).toEqual(Object.keys(PRICE));
    expect(options('ai')).toEqual(Object.keys(AI));
    expect(attrs(tpl, /<input[^>]*type="checkbox"[^>]*name="platforms"[^>]*value="([^"]+)"/g)).toEqual(PLATFORMS);
    expect(tpl).toMatch(new RegExp(`<input[^>]*name="name"[^>]*minlength="${CARD_LIMITS.name[0]}"[^>]*maxlength="${CARD_LIMITS.name[1]}"`));
    expect(tpl).toMatch(new RegExp(`<input[^>]*name="storeUrl"[^>]*type="url"[^>]*maxlength="${CARD_LIMITS.url[1]}"`));
    expect(tpl).toMatch(new RegExp(`<textarea[^>]*name="summary"[^>]*minlength="${CARD_LIMITS.summary[0]}"[^>]*maxlength="${CARD_LIMITS.summary[1]}"`));
    expect(tpl).toMatch(/<input[^>]*name="cover"[^>]*type="file"[^>]*accept="image\/jpeg,image\/png,image\/webp"/);

    const admin = page('admin/index.html');
    const tag = admin.match(/<section[^>]*data-cards-admin[^>]*>/)[0];
    expect(tag).toMatch(/\shidden[\s>]/);
    expect(tag).toContain(`data-cards-url="${BASE}dev/cards.json"`);

    const rules = page('how-we-work/index.html');
    expect(rules).toMatch(/<li id="cards"[^>]*><strong>თამაშის ბარათი მოდერაციით\.<\/strong>/);
    expect(rules).toContain('საკუთარ ბარათს ადმინი ვერ ამტკიცებს');
    expect(rules).toMatch(/<a href="#cards"/);
    expect(page('privacy/index.html')).toContain('თამაშის ბარათის განაცხადებს');

    // კატალოგის ბარათები: ყველა თამაში, იგივე ველებით, რაც ფაილშია; საკუთარი სურათი საიტის მისამართით.
    const file = path.join(dist, 'dev', 'cards.json');
    const cards = JSON.parse(fs.readFileSync(file, 'utf8'));
    expect(Object.keys(cards).sort()).toEqual(games.map((g) => g.slug).sort());
    for (const g of games) {
      const { studio, image, ...card } = cards[g.slug];
      expect(card, g.slug).toEqual(cardOf(g.data));
      expect(studio, g.slug).toBe(g.data.studio ?? null);
      if (/^https?:/.test(g.data.image)) expect(image, g.slug).toBe(g.data.image);
      else { expect(image, g.slug).toBe(`${BASE.replace(/\/$/, '')}${g.data.image}`); expect(resolves(image), g.slug).toBe(true); }
    }
    expect(fs.readFileSync(file, 'utf8')).not.toMatch(/service_role|sb_secret_|@[a-z0-9-]+\.[a-z]{2,}/i);
  });

  it('სტუდიის გვერდიდან კაბინეტში: ბმულს სტუდია მიჰყვება', () => {
    for (const s of frontmatter('studios')) {
      expect(page(`studios/${s.slug}/index.html`), s.slug).toMatch(new RegExp(`<p[^>]*data-own-studio[^>]*>[^<]*<a href="${BASE}dev/[?]studio=${s.slug}"`));
    }
  });

  it('გუნდის გვერდი: დეველოპერების განყოფილება დამალულია და მთელი კატალოგი მიაქვს ბაზაში', () => {
    const html = page('admin/index.html');
    const tag = html.match(/<section[^>]*data-developers-admin[^>]*>/)[0];
    expect(tag).toMatch(/\shidden[\s>]/);
    const data = (name) => JSON.parse(tag.match(new RegExp(`data-${name}="([^"]*)"`))[1].replace(/&quot;/g, '"').replace(/&#34;/g, '"').replace(/&amp;/g, '&'));
    const catalog = data('catalog');
    // ბაზას დაბლოკილი თამაშიც ეცნობება: დეველოპერი მასზე წვდომას არ კარგავს (src/pages/admin.astro → everyCard).
    expect(Object.keys(catalog).sort()).toEqual([...games.map((g) => g.slug), ...BLOCKED].sort());
    const studios = new Set(frontmatter('studios').map((s) => s.slug));
    for (const g of games) {
      expect(catalog[g.slug], g.slug).toBe(g.data.studio);
      expect(studios.has(catalog[g.slug]), `${g.slug} → ${catalog[g.slug]}`).toBe(true);
    }
    expect(Object.keys(data('studio-names')).sort()).toEqual([...studios].sort());
  });
});

describe('ანალიტიკა', () => {
  const rels = pages.map((p) => p.rel).sort();
  const privacy = pages.find((p) => p.rel === 'privacy/index.html').html;
  const on = /<h2 id="analytics"/.test(privacy); // აწყობისას PUBLIC_POSTHOG_KEY იყო თუ არა
  const js = walk(path.join(dist, '_astro')).filter((f) => f.endsWith('.js')).map((file) => ({ name: path.basename(file), code: fs.readFileSync(file, 'utf8') }));
  const chunks = js.filter((f) => f.code.includes('opt_out_useragent_filter')).map((f) => f.name);

  it('თანხმობის ბანერი ან ყველა გვერდზეა (გასაღებით), ან არსად (გასაღების გარეშე)', () => {
    const withBanner = pages.filter((p) => /data-consent\b/.test(p.html)).map((p) => p.rel).sort();
    expect(withBanner).toEqual(on ? rels : []);
  });

  it('ბანერი თავიდან დამალულია (სკრიპტი აჩენს) და აქვს ორი ღილაკი და ბმული წესებზე', () => {
    for (const p of pages.filter((x) => /data-consent\b/.test(x.html))) {
      const box = p.html.match(/<section[^>]*\bdata-consent\b[^>]*>[\s\S]*?<\/section>/)?.[0] ?? '';
      expect(box, p.rel).toMatch(/^<section[^>]*\bhidden\b/);
      expect(box, p.rel).toMatch(/<button[^>]*data-consent-yes[^>]*>თანახმა ვარ<\/button>/);
      expect(box, p.rel).toMatch(/<button[^>]*data-consent-no[^>]*>არა<\/button>/);
      expect(attrs(box, /href="([^"]+)"/g), p.rel).toEqual([`${BASE}privacy/#analytics`]);
    }
  });

  it('PostHog-ის კოდი ცალკე ფაილშია და არც ერთი გვერდი პირდაპირ არ ტვირთავს: მხოლოდ თანხმობის შემდეგ', () => {
    expect(chunks).toHaveLength(1);
    for (const p of pages) for (const c of chunks) expect(p.html.includes(c), `${p.rel} → ${c}`).toBe(false);
    // სხვა ფაილები მას მხოლოდ import("…")-ით იძახებენ (მოთხოვნისას), არა თავიდანვე
    const chunk = chunks[0];
    const quoted = ['"', "'", '`'].map((q) => `${q}./${chunk}${q}`);
    for (const f of js.filter((x) => x.name !== chunk)) {
      const compact = f.code.replace(/\s+/g, '');
      for (const q of quoted) {
        expect(compact.includes(`from${q}`), f.name).toBe(false);
        expect(compact.includes(`import${q}`), f.name).toBe(false);
      }
    }
    expect(js.some((f) => quoted.some((q) => f.code.includes(`import(${q})`)))).toBe(true);
  });

  it('გვერდებში PostHog-ის მისამართი და გარე სკრიპტი არ წერია', () => {
    for (const p of pages) {
      expect(p.html, p.rel).not.toMatch(/posthog\.com/);
      expect(attrs(p.html, /<script[^>]+src="([^"]+)"/g).filter((s) => !s.startsWith(BASE)), p.rel).toEqual([]);
    }
  });

  it('პირად გვერდებზე დაჭერები არ იწერება (ph-no-capture), საჯაროზე იწერება', () => {
    const main = (rel) => pages.find((p) => p.rel === rel).html.match(/<main[^>]*>/)[0];
    for (const rel of ['profile/index.html', 'admin/index.html', 'admin/analytics/index.html', 'admin/games/index.html', 'studio-answer/index.html', 'login/index.html', 'unsubscribe/index.html', 'subscribe/index.html', 'dev/index.html']) expect(main(rel), rel).toMatch(/class="[^"]*\bph-no-capture\b/);
    for (const rel of ['index.html', 'games/index.html', 'news/index.html', 'rewards/index.html', 'privacy/index.html']) expect(main(rel), rel).not.toMatch(/ph-no-capture/);
    for (const p of pages) expect(p.html, p.rel).toMatch(/<div class="auth ph-no-capture"[^>]* data-auth/); // ზედა ზოლში წევრის სახელი ჩნდება
    expect(pages.find((p) => p.rel === 'rewards/index.html').html).toMatch(/<section class="ph-no-capture"[^>]* data-mine hidden/);
    expect(pages.find((p) => p.rel === 'login/index.html').html).toMatch(/<input id="email" class="ph-no-capture"/);
  });

  it('კონფიდენციალურობის გვერდი ანალიტიკაზე წერს მხოლოდ მაშინ, როცა ის ჩართულია', () => {
    if (on) {
      expect(privacy).toContain('ანალიტიკის კოდი არც');
      expect(privacy).toMatch(/Global Privacy Control/);
      expect(privacy).toMatch(/<button[^>]*data-analytics-toggle[^>]*hidden/);
      expect(privacy).toMatch(/<span[^>]*data-analytics-status/);
    } else {
      expect(privacy).not.toMatch(/PostHog|data-analytics/);
    }
    expect(privacy).toContain('საიტი არ იყენებს სარეკლამო ტრეკერებს');
  });
});

describe('პოსტები', () => {
  const page = (rel) => pages.find((p) => p.rel === rel).html;
  const games = frontmatter('games');
  const unescape = (s) => s.replace(/&quot;/g, '"').replace(/&#34;/g, '"').replace(/&amp;/g, '&');
  const KINDS = ['talk', 'question', 'devlog', 'team'];

  it.each(['posts/index.html', 'posts/view/index.html', 'posts/new/index.html'])('არსებობს %s', (rel) => {
    expect(pages.some((p) => p.rel === rel)).toBe(true);
  });

  it('მთავარ მენიუში ყველა გვერდზე არის „პოსტები“', () => {
    for (const p of pages) {
      const nav = p.html.match(/<nav[^>]*aria-label="მთავარი მენიუ"[\s\S]*?<\/nav>/)[0];
      expect(nav, p.rel).toMatch(new RegExp(`<a href="${BASE}posts/"[^>]*><svg[^>]*aria-hidden="true"[^]*?</svg>პოსტები</a>`));
    }
    expect(page('posts/index.html')).toMatch(new RegExp(`<a href="${BASE}posts/" aria-current="page"[^>]*><svg[^]*?</svg>პოსტები</a>`));
  });

  it('ლენტამ ყველა თამაშის სახელი იცის; კატეგორიები და ბმულები ადგილზეა', () => {
    const html = page('posts/index.html');
    const map = JSON.parse(unescape(html.match(/data-games="([^"]*)"/)[1]));
    expect(Object.keys(map).sort()).toEqual(games.map((g) => g.slug).sort());
    for (const g of games) expect(map[g.slug], g.slug).toBe(g.data.name);
    const kinds = html.match(/<nav[^>]*data-kinds[\s\S]*?<\/nav>/)[0];
    expect(attrs(kinds, /data-kind="([^"]*)"/g)).toEqual(['', ...KINDS]);
    expect(attrs(kinds, /href="([^"]+)"/g)).toEqual([`${BASE}posts/`, ...KINDS.map((k) => `${BASE}posts/?kind=${k}`)]);
    expect(html).toContain(`data-view-url="${BASE}posts/view/"`);
    expect(html).toContain(`data-new-url="${BASE}posts/new/"`);
    expect(html).toContain(`data-profile-url="${BASE}profile/"`);
    expect(html).toContain(`href="${BASE}how-we-work/#posts"`);
  });

  it('პოსტის გვერდი აწყობისას ცარიელია: ტექსტი მხოლოდ ბაზიდან მოდის; კომენტარის ფორმა ანალიტიკისთვის დახურულია', () => {
    const html = page('posts/view/index.html');
    expect(html).toMatch(/<h1[^>]*data-title[^>]*><\/h1>/);
    expect(html).toMatch(/<article[^>]*data-view[^>]*\shidden[\s>]/);
    expect(html).toMatch(/<section[^>]*data-comments[^>]*\shidden[\s>]/);
    expect(html).toMatch(/<div class="[^"]*\bph-no-capture\b[^"]*"[^>]*data-comment-box/);
    expect(html).toMatch(/<textarea[^>]*name="body"[^>]*maxlength="2000"/);
    expect(html.match(/<main[^>]*>/)[0]).not.toMatch(/ph-no-capture/);
    // კომენტარების ხე: სია ცარიელია, დალაგების არჩევანი დამალულია და სამი წესი აქვს
    expect(html).toMatch(/<div class="thread"[^>]*data-comment-list[^>]*><\/div>/);
    expect(html).toMatch(/<div class="thread-tools"[^>]*data-tools[^>]*\shidden[\s>]/);
    expect(html).toMatch(/<label for="comment-sort"[^>]*>დალაგება<\/label>/);
    expect([...html.matchAll(/<option value="(\w+)"[^>]*>([^<]+)<\/option>/g)].map((m) => `${m[1]}:${m[2]}`)).toEqual(['best:საუკეთესო', 'new:ახალი', 'old:ძველი']);
  });

  it('დაწერის ფორმა: ოთხი კატეგორია, ყველა თამაში, ლიმიტები; გვერდი ანალიტიკისთვის დახურულია', () => {
    const html = page('posts/new/index.html');
    expect(html.match(/<main[^>]*>/)[0]).toMatch(/class="[^"]*\bph-no-capture\b/);
    const form = html.match(/<form[^>]*data-form[\s\S]*?<\/form>/)[0];
    expect(form).toMatch(/<form[^>]*\shidden[\s>]/);
    expect(attrs(form, /<input type="radio" name="kind" value="([^"]+)"/g)).toEqual(KINDS);
    expect(attrs(form, /<option value="([^"]*)"/g).sort()).toEqual(['', ...games.map((g) => g.slug)].sort());
    expect(form).toMatch(/<input[^>]*name="title"[^>]*minlength="5"[^>]*maxlength="120"/);
    expect(form).toMatch(/<textarea[^>]*name="body"[^>]*maxlength="8000"/);
    expect(form).toContain('დღეში მაქსიმუმ 5 პოსტი');
  });

  it('დამხმარე გვერდები sitemap-ში არ არის, ლენტა არის', () => {
    const maps = fs.readdirSync(dist).filter((f) => /^sitemap.*\.xml$/.test(f)).map((f) => fs.readFileSync(path.join(dist, f), 'utf8')).join('');
    expect(maps).toMatch(/\/posts\/<\/loc>/);
    expect(maps).not.toContain('/posts/view/');
    expect(maps).not.toContain('/posts/new/');
  });

  it('ყველა თამაშის გვერდზე არის პოსტების დამალული ბლოკი თავისი თამაშით', () => {
    for (const g of games) {
      const html = page(`games/${g.slug}/index.html`);
      const box = html.match(/<section[^>]*\sdata-game-posts[\s>][^>]*>/);
      expect(box, g.slug).toBeTruthy();
      expect(box[0], g.slug).toContain(`data-slug="${g.slug}"`);
      expect(box[0], g.slug).toMatch(/\shidden[\s>]/);
      expect(html, g.slug).toContain(`href="${BASE}posts/new/?game=${g.slug}"`);
      expect(html, g.slug).toContain(`href="${BASE}posts/?game=${g.slug}"`);
    }
  });

  it('პროფილსა და გუნდის გვერდზე პოსტების ადგილი არის', () => {
    expect(page('profile/index.html')).toMatch(/<div[^>]*data-posts-box[^>]*\shidden[\s>]/);
    expect(page('profile/index.html')).toContain(`data-post-url="${BASE}posts/view/"`);
    expect(page('admin/index.html')).toMatch(/<section id="posts"[^>]*>/);
    expect(page('admin/index.html')).toContain(`data-post-url="${BASE}posts/view/"`);
  });

  it('წესებში და კონფიდენციალურობაში წერია, რა შეიძლება, ვინ მალავს და რაზე ირიცხება ქულა', () => {
    const rules = page('how-we-work/index.html');
    expect(rules).toMatch(/<h2 id="posts"[^>]*>პოსტები და კომენტარები<\/h2>/);
    expect(rules).toMatch(/ყოველი „მომწონს“, რომელსაც შენი[\s\S]{0,200}?ერთ პოსტზე მაქსიმუმ 20\)<\/td><td class="num"[^>]*>\+1<\/td>/);
    for (const text of ['რა არ შეიძლება.', 'კრიტიკა შეიძლება.', 'დამალვა მიზეზით.', 'დღეში მაქსიმუმ 5 პოსტი და 50 კომენტარი', 'განხილვა, კითხვა, დევლოგი, ვეძებ გუნდს', 'პასუხი და წაშლა.', 'ხმა კომენტარზე.', 'ქულას არ იძლევა და არ აკლებს']) expect(rules, text).toContain(text);
    const privacy = page('privacy/index.html');
    expect(privacy).toContain('<strong>პოსტები და კომენტარები:</strong>');
    expect(privacy).toMatch(/რევიუებს, შეფასებებს, პოსტებს, კომენტარებს, მოწონებებს, ხმებს/);
    expect(privacy).toContain('საჯაროდ ჩანს მხოლოდ ჯამი');
  });

  it('სურათი, გიფი და ემოჯი: წესებში წერია ლიმიტები და ვინ ხსნის; კონფიდენციალურობაში, სად ინახება და რა იშლება', () => {
    const rules = page('how-we-work/index.html');
    expect(rules).toContain('<strong>სურათი, გიფი და ემოჯი.</strong>');
    expect(rules).toContain('ერთი სურათი (JPG, PNG, WebP) ან გიფი, 5 MB-მდე');
    expect(rules).toContain('დღეში მაქსიმუმ 60 ფაილი');
    expect(rules).toContain('მოდერატორი ხსნის მიზეზით');
    expect(rules).not.toContain('სურათის ატვირთვა ჯერ არ არის');
    const privacy = page('privacy/index.html');
    expect(privacy).toContain('კომენტარზე მიბმული სურათი ან გიფი საჯაროა');
    expect(privacy).toContain('გიფი უცვლელად იტვირთება');
    expect(privacy).toContain('კომენტარებზე მიბმული სურათები ინახება Supabase-ის ფაილების საცავში');
    expect(privacy).toContain('კომენტარებზე ატვირთული სურათები ანგარიშის წაშლამდე იშლება საცავიდან');
    // ატვირთვის ზოლი გვერდზე მხოლოდ სკრიპტით ჩნდება; გვერდის კოდში სხვა საიტიდან სურათი არ იტვირთება
    for (const rel of ['posts/view/index.html', 'events/view/index.html']) expect(page(rel), rel).not.toMatch(/giphy|tenor/i);
  });
});

describe('ივენთები', () => {
  const page = (rel) => pages.find((p) => p.rel === rel).html;
  const HELPERS = ['events/view/index.html', 'events/new/index.html', 'events/manage/index.html'];

  it.each(['events/index.html', ...HELPERS])('არსებობს %s', (rel) => {
    expect(pages.some((p) => p.rel === rel)).toBe(true);
  });

  it('ძირში ყველა გვერდზე არის „ივენთები“', () => {
    for (const p of pages) {
      const foot = p.html.match(/<footer[\s\S]*?<\/footer>/)[0];
      expect(foot, p.rel).toMatch(new RegExp(`<a href="${BASE}events/"[^>]*>ივენთები</a>`));
    }
  });

  it('სია აწყობისას ცარიელია: ივენთები მხოლოდ ბაზიდან მოდის', () => {
    const html = page('events/index.html');
    expect(html).toContain(`data-view-url="${BASE}events/view/"`);
    expect(html).toContain(`data-new-url="${BASE}events/new/"`);
    expect(html).toContain(`data-manage-url="${BASE}events/manage/"`);
    expect(html).toMatch(new RegExp(`<a[^>]*href="${BASE}events/new/"[^>]*data-add`));
    for (const name of ['mine', 'upcoming', 'past']) {
      expect(html, name).toMatch(new RegExp(`<section[^>]*data-${name}[^>]*\\shidden[\\s>]`));
      expect(html, name).toMatch(new RegExp(`<div class="post-list"[^>]*data-${name}-list[^>]*></div>`));
    }
    expect(html).toContain(`href="${BASE}how-we-work/#events"`);
    expect(html).toContain('GGI მას არ ამოწმებს');
    expect(html).toContain('30 დღეში');
  });

  it('ივენთის გვერდი აწყობისას ცარიელია; ანგარიშზე წერია, რომ GGI არ ამოწმებს', () => {
    const html = page('events/view/index.html');
    expect(html).toMatch(/<h1[^>]*><span data-title data-content[^>]*><\/span><\/h1>/); // სათაური ივენთის ტექსტია: data-content
    expect(html).toMatch(/<article[^>]*data-view[^>]*\shidden[\s>]/);
    expect(html).toMatch(/<section[^>]*id="report"[^>]*data-books[^>]*\shidden[\s>]/);
    expect(html).toMatch(/<tbody[^>]*data-lines[^>]*><\/tbody>/);
    expect(html).toMatch(/<ul[^>]*data-docs[^>]*><\/ul>/);
    expect(html).toContain('ეს ანგარიში ორგანიზატორისაა. GGI მას არ ამოწმებს');
    expect(html).toMatch(/<section[^>]*data-comments[^>]*\shidden[\s>]/);
    expect(html).toMatch(/<h2[^>]*>კითხვები და კომენტარები<\/h2>/);
    expect(html).toMatch(/<div class="[^"]*\bph-no-capture\b[^"]*"[^>]*data-comment-box/);
    expect(html).toContain(`data-manage-url="${BASE}events/manage/"`);
  });

  it('დამატების ფორმა: ხუთი ტიპი, ლიმიტები, ნებაყოფლობითი დაპირება; გვერდი ანალიტიკისთვის დახურულია', () => {
    const html = page('events/new/index.html');
    expect(html.match(/<main[^>]*>/)[0]).toMatch(/class="[^"]*\bph-no-capture\b/);
    const form = html.match(/<form[^>]*data-form[\s\S]*?<\/form>/)[0];
    expect(form).toMatch(/<form[^>]*\shidden[\s>]/);
    expect([...form.matchAll(/<option value="(\w+)"[^>]*>([^<]+)<\/option>/g)].map((m) => `${m[1]}:${m[2]}`))
      .toEqual(['jam:ჯემი', 'meetup:მითაფი', 'tournament:ტურნირი', 'conference:კონფერენცია', 'other:სხვა']);
    expect(form).toMatch(/<input[^>]*name="title"[^>]*minlength="5"[^>]*maxlength="120"/);
    expect(form).toMatch(/<textarea[^>]*name="about"[^>]*maxlength="4000"/);
    expect(form).toMatch(/<input[^>]*name="starts"[^>]*type="date"[^>]*required/);
    expect(form).toMatch(/<input[^>]*type="checkbox"[^>]*name="openBooks"/);
    expect(form).not.toMatch(/name="openBooks"[^>]*required/);
    expect(form).toContain('ნებაყოფლობითია');
    expect(form).toContain('30 დღეში');
    expect(form).toContain(`href="${BASE}how-we-work/#events"`);
  });

  it('ანგარიშის გვერდი: სტრიქონის და დოკუმენტის ფორმა, პირადი მონაცემების გაფრთხილება; ანალიტიკისთვის დახურულია', () => {
    const html = page('events/manage/index.html');
    expect(html.match(/<main[^>]*>/)[0]).toMatch(/class="[^"]*\bph-no-capture\b/);
    expect(html).toMatch(/<div[^>]*data-body[^>]*\shidden[\s>]/);
    const line = html.match(/<form[^>]*data-line-form[\s\S]*?<\/form>/)[0];
    expect(attrs(line, /<option value="([^"]+)"/g)).toEqual(['income', 'expense', 'GEL', 'USD', 'EUR']);
    expect(line).toMatch(/<input[^>]*name="purpose"[^>]*minlength="3"[^>]*maxlength="200"/);
    expect(line).toContain('მხოლოდ მისი თანხმობით');
    const doc = html.match(/<form[^>]*data-doc-form[\s\S]*?<\/form>/)[0];
    expect(doc).toMatch(/<input[^>]*type="file"[^>]*accept="image\/jpeg,image\/png,image\/webp,application\/pdf"[^>]*required/);
    expect(doc).toContain('მაქსიმუმ 5 MB');
    expect(doc).toMatch(/<input[^>]*type="checkbox"[^>]*name="redacted"[^>]*required/);
    expect(html).toContain('ატვირთვამდე დაფარე პირადი მონაცემები');
    expect(html).toMatch(/<textarea[^>]*name="note"[^>]*maxlength="1000"/);
    expect(html).toMatch(/<button[^>]*type="button"[^>]*data-publish/);
  });

  it('დამხმარე გვერდები sitemap-ში არ არის, სია არის', () => {
    const maps = fs.readdirSync(dist).filter((f) => /^sitemap.*\.xml$/.test(f)).map((f) => fs.readFileSync(path.join(dist, f), 'utf8')).join('');
    expect(maps).toMatch(/\/events\/<\/loc>/);
    for (const rel of HELPERS) expect(maps, rel).not.toContain(`/${rel.replace('index.html', '')}`);
  });

  it('ფინანსების გვერდი ივენთებზე მიუთითებს; გუნდის გვერდზე არის ივენთების რიგი', () => {
    const fin = page('finances/index.html');
    expect(fin).toMatch(new RegExp(`<a[^>]*href="${BASE}events/"[^>]*>ივენთები და ანგარიშები<svg`));
    expect(fin).not.toContain('მალე: ნებისმიერი');
    const admin = page('admin/index.html');
    expect(admin).toContain(`data-event-url="${BASE}events/view/"`);
    expect(admin).toMatch(/<section[^>]*id="events"[^>]*data-events-admin[^>]*\shidden[\s>]/);
  });

  it('წესებში და კონფიდენციალურობაში წერია, ვინ ამატებს, ვინ პასუხობს ანგარიშზე და რა ხდება ფაილებით', () => {
    const rules = page('how-we-work/index.html');
    expect(rules).toMatch(/<h2 id="events"[^>]*>ივენთები და ღია ანგარიშები<\/h2>/);
    for (const text of ['ივენთს აქვეყნებს ადმინი.', 'ანგარიში ორგანიზატორისაა.', 'ნიშანი „ღია ანგარიში“.', 'ვადა.', 'გამოქვეყნებული ჩანაწერი არ იშლება.', 'პირადი მონაცემები.', 'ჯემი, მითაფი, ტურნირი, კონფერენცია, სხვა', '30 დღეში', 'მაქსიმუმ 5 MB', 'ანონიმური']) {
      expect(rules, text).toContain(text);
    }
    const privacy = page('privacy/index.html');
    expect(privacy).toContain('<strong>ივენთები და ანგარიშები:</strong>');
    expect(privacy).toContain('ფაილს ბმულით ნებისმიერი ხსნის');
    expect(privacy).toContain('ივენთის დოკუმენტები (ფოტო და PDF) და პოსტებსა და კომენტარებზე მიბმული სურათები ინახება Supabase-ის ფაილების საცავში');
    expect(privacy).toContain('გამოქვეყნებული ფინანსური ჩანაწერი არ იშლება');
  });
});

describe('ივენთის გვერდი და მთავარი გვერდის სლაიდერი', () => {
  const html = (rel) => pages.find((p) => p.rel === rel).html;

  it('ივენთის გვერდს აქვს ადგილი ყდის, ფოტოების, ბილეთის, ბმულებისა და კალენდრისთვის; აწყობისას ცარიელია', () => {
    const view = html('events/view/index.html');
    expect(view).toMatch(/<div class="ev-cover"[^>]*data-cover[^>]*\shidden[\s>]/);
    expect(view).toMatch(/<ul class="ev-facts"[^>]*data-facts[^>]*><\/ul>/);
    expect(view).toMatch(/<section[^>]*data-photos-wrap[^>]*\shidden[\s>]/);
    expect(view).toMatch(/<ul class="ev-gallery"[^>]*data-photos[^>]*><\/ul>/);
    expect(view).toMatch(/<div class="panel[^"]*\bev-ticket\b[^"]*"[^>]*data-ticket[^>]*\shidden[^>]*><\/div>/);
    expect(view).toMatch(/<div[^>]*data-links-wrap[^>]*\shidden[\s>]/);
    expect(view).toMatch(/<div[^>]*data-cal[^>]*\shidden[\s>]/);
    expect(view).toMatch(/<a[^>]*data-ics[^>]*download="event\.ics"[^>]*>დაამატე კალენდარში<\/a>/);
    expect(view).toMatch(/<dialog[^>]*data-box/);
  });

  it('ივენთის ფორმა: ყდა, ფოტოები, ბილეთი და ბმულები იმავე ლიმიტებით, რაც ბაზაშია', () => {
    const form = html('events/new/index.html').match(/<form[^>]*data-form[\s\S]*?<\/form>/)[0];
    expect(form).toMatch(/<input[^>]*name="cover"[^>]*type="file"[^>]*accept="image\/jpeg,image\/png,image\/webp"/);
    expect(form).toMatch(/<input[^>]*name="photos"[^>]*type="file"[^>]*accept="image\/jpeg,image\/png,image\/webp"[^>]*multiple/);
    expect(form).toMatch(/<input[^>]*name="ticketPrice"[^>]*maxlength="40"/);
    expect(form).toMatch(/<input[^>]*name="ticketUrl"[^>]*type="url"[^>]*maxlength="300"/);
    expect(form).toContain('მაქსიმუმ 12)');
    expect(form).toContain('მაქსიმუმ 6)');
    expect(form).toContain('GGI ბილეთებს არ ყიდის და ფულს არ იღებს');
    expect(form).toMatch(/<div class="links"[^>]*data-links[^>]*><\/div>/);
    expect(form).toMatch(/<button[^>]*data-link-add/);
  });

  // მთავარი გვერდი 2026-12-18-დან სლაიდერის გარეშეა (დიზაინი „HomeNew“). ძველი ვერსია: src/views/legacy/HomeSlider.astro.
  it('მთავარი გვერდის ბანერი: ერთი სათაური, სლაიდერი აღარ არის, ორი გზა (ტესტი და გამომცემელი)', () => {
    const home = html('index.html');
    expect(home).toMatch(/<section class="hero"[^>]*data-home-hero/);
    expect(home).not.toContain('data-slider');
    expect(home).toMatch(/<h1[^>]*>Built in <em[^>]*>Georgia<\/em>\./);
    expect(home.match(/<h1[\s>]/g)).toHaveLength(1);
    expect(home).toMatch(/<a class="path-btn[^"]*"[^>]*href="#tests"[^>]*data-home-gamer/);
    expect(home).toMatch(new RegExp(`<a class="path-btn[^"]*"[^>]*href="${BASE}dev/pitch/"[^>]*data-home-dev`));
  });

  it('მთავარი გვერდი: ციფრები აწყობილ გვერდებს ემთხვევა, სიახლეები ყველაზე ახალია, ტესტები და თამაშები სწორადაა', () => {
    const home = html('index.html');
    const stat = Object.fromEntries([...home.matchAll(/<a class="stat"[^>]*data-stat="(\w+)"[^>]*><b[^>]*>(\d+)<\/b>/g)].map((m) => [m[1], Number(m[2])]));
    const built = (dir) => pages.filter((p) => new RegExp(`^${dir}/[^/]+/index\.html$`).test(p.rel)).length;
    expect(stat.games).toBe(built('games'));
    expect(stat.studios).toBe(listed());
    expect(html('studios/index.html')).toMatch(new RegExp(`data-shown[^>]*>${stat.studios}</b>`)); // იგივე რიცხვი, რაც სტუდიების გვერდზე
    const playtests = html('playtests/index.html');
    expect(stat.tests).toBe((playtests.match(/data-steam-playtest="/g) || []).length);
    expect(stat.demos).toBe((playtests.match(/data-demo="/g) || []).length);

    const rows = [...home.matchAll(/<a class="tick"[^>]*href="([^"]+)"[\s\S]*?<\/a>/g)];
    expect(rows).toHaveLength(3);
    const lead = html('news/index.html').match(/<a class="nlead[^"]*"[^>]*href="([^"]+)"/)[1];
    expect(rows[0][1]).toBe(lead);
    for (const r of rows) expect(r[0]).toMatch(/<time datetime="[^"]+"[^>]*data-key="\d{4}-\d{2}-\d{2}"[^>]*data-day="[^"]+"[^>]*data-time="\d{2}:\d{2}"/);

    // ტესტის ბარათები: მაქსიმუმ ოთხი, ჯერ Steam Playtest, მერე დემო, თითო თამაში ერთხელ, თამაშის გვერდზე მიდის.
    const cards = [...home.matchAll(/<a class="tcard[^"]*"[^>]*href="([^"]+)"[^>]*data-test-card="([^"]+)" data-kind="(\w+)"/g)].map((m) => ({ href: m[1], id: m[2], kind: m[3] }));
    expect(cards.length).toBeGreaterThan(0);
    expect(cards.length).toBeLessThanOrEqual(4);
    expect(new Set(cards.map((c) => c.id)).size).toBe(cards.length);
    expect(cards.map((c) => c.kind)).toEqual([...cards.map((c) => c.kind)].sort((a, b) => (a === 'demo') - (b === 'demo')));
    for (const c of cards) expect(c.href).toBe(`${BASE}games/${c.id}/`);
    expect(home).toMatch(/<article class="ggi-test[^"]*"[^>]*data-ggi-test[^>]*hidden/);

    const totals = [...home.matchAll(/data-store-rating[^>]*>(?:<i[^>]*><\/i>)?Steam: \d+% დადებითი · ([\d ]+) რევიუ/g)].map((m) => Number(m[1].replace(/ /g, '')));
    expect(totals).toHaveLength(4);
    expect(totals).toEqual([...totals].sort((a, b) => b - a));
    expect(home).toMatch(new RegExp(`data-home-pub[\\s\\S]*href="${BASE}publishers/join/"`));
    expect(home).toMatch(new RegExp(`data-home-points[\\s\\S]*href="${BASE}rewards/"`));
  });

  it('თამაშის ბარათი: სტატუსი, ფასი და პლატფორმები ბარათზეა', () => {
    const catalog = html('games/index.html');
    const cards = [...catalog.matchAll(/<a class="game(?: [^"]*)?"[\s\S]*?<\/a>/g)].map((m) => m[0]);
    expect(cards.length).toBe(pages.filter((p) => /^games\/[^/]+\/index\.html$/.test(p.rel)).length);
    for (const c of cards) {
      expect(c).toMatch(/<span class="pill status (released|in-development|prototype)"/);
      expect(c).toMatch(/<strong class="ttl"[^>]*>[^<]+<\/strong>/);
      expect(c).toMatch(/data-store-rating|შეფასება ჯერ არ არის/);
      expect((c.match(/<span class="chip"[^>]*>[^<]+<\/span>/g) || []).length).toBeLessThanOrEqual(5);
    }
    expect(cards.some((c) => /class="pill price free"[^>]*>უფასო</.test(c))).toBe(true);
    expect(cards.some((c) => /class="pill price"[^>]*>\$\d/.test(c))).toBe(true);
  });

  it('სლაიდების მასალა: ყველა გამოქვეყნებული სიახლე და ყველა თამაში, იმავე ტექსტით, რაც ფაილშია', () => {
    const data = JSON.parse(fs.readFileSync(path.join(dist, 'news', 'slides.json'), 'utf8'));
    const news = frontmatter('news').filter((n) => !n.data.draft);
    const games = frontmatter('games');
    expect(Object.keys(data.news).sort()).toEqual(news.map((n) => n.slug).sort());
    expect(Object.keys(data.games).sort()).toEqual(games.map((g) => g.slug).sort());
    for (const n of news) {
      expect(data.news[n.slug].title, n.slug).toBe(n.data.title);
      expect(data.news[n.slug].date, n.slug).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    }
    for (const g of games) {
      const got = data.games[g.slug];
      expect(got, g.slug).toMatchObject({ name: g.data.name, developer: g.data.developer, genre: g.data.genre, summary: g.data.summary, storeName: g.data.storeName, storeUrl: g.data.storeUrl });
      expect(got.image, g.slug).toBe(/^https?:\/\//.test(g.data.image) ? g.data.image : `${BASE.replace(/\/$/, '')}${g.data.image}`);
      // საკუთარი სურათი ნამდვილად დევს საიტზე
      if (!/^https?:\/\//.test(g.data.image)) expect(fs.existsSync(path.join(dist, g.data.image)), g.slug).toBe(true);
    }
    // დრაფტი სიახლე სლაიდად ვერ აირჩევა
    for (const n of frontmatter('news').filter((x) => x.data.draft)) expect(data.news[n.slug]).toBeUndefined();
  });

  it('გუნდის გვერდზე სლაიდების განყოფილება დამალულია და ოთხი ტიპი აქვს', () => {
    const admin = html('admin/index.html');
    const tag = admin.match(/<section[^>]*data-slides-admin[^>]*>/)[0];
    expect(tag).toMatch(/\shidden[\s>]/);
    expect(tag).toContain(`data-catalog-url="${BASE}news/slides.json"`);
    expect(admin).toContain(`data-news-url="${BASE}news/"`);
    const form = admin.match(/<form[^>]*data-slide-form[\s\S]*?<\/form>/)[0];
    expect([...form.match(/<select[^>]*name="kind"[\s\S]*?<\/select>/)[0].matchAll(/<option value="(\w+)"[^>]*>([^<]+)<\/option>/g)].map((m) => `${m[1]}:${m[2]}`))
      .toEqual(['news:სიახლე', 'game:თამაში', 'event:ივენთი', 'post:პოსტი']);
    expect(admin).toContain('მაქსიმუმ 8)');
  });

  it('წესებში და კონფიდენციალურობაში წერია ბილეთებზე, სურათებზე და ბანერზე', () => {
    const rules = html('how-we-work/index.html');
    expect(rules).toMatch(/<li id="tickets"[^>]*><strong>ბილეთები\.<\/strong> GGI ბილეთებს არ ყიდის და ფულს არ იღებს\./);
    expect(rules).toMatch(/<li id="event-page"[^>]*><strong>ყდა, ფოტოები და ბმულები\.<\/strong>/);
    expect(rules).toContain('12-მდე ფოტო და 6-მდე ბმული');
    expect(rules).toMatch(/<li id="slider"[^>]*><strong>მთავარი გვერდის ბანერი\.<\/strong>/);
    expect(rules).toContain('(მაქსიმუმ 8) ადმინი ირჩევს');
    const privacy = html('privacy/index.html');
    expect(privacy).toContain('ივენთის ყდა და ფოტოებიც საჯაროა');
    expect(privacy).toContain('გამოქვეყნებული ივენთი თავისი სურათებით და ანგარიშით ანგარიშის წაშლის შემდეგაც რჩება');
  });
});

describe('ახალი ჩარჩო და სტუდიების კატალოგი', () => {
  const html = (rel) => pages.find((p) => p.rel === rel).html;
  const count = (text, re) => (text.match(re) || []).length;
  const studios = frontmatter('studios');

  it('მხარდაჭერის ზოლი ყველა გვერდზე ორჯერაა: თავში, ზედა ზოლის ზემოთ, და ძირში', () => {
    const goals = JSON.parse(fs.readFileSync(path.join(root, 'src/data/goals.json'), 'utf8'));
    for (const p of pages) {
      const bars = p.html.match(/<a class="don [^>]*>/g) || [];
      expect(bars, p.rel).toHaveLength(2);
      for (const bar of bars) {
        expect(bar, p.rel).toContain(`href="${BASE}support/"`);
        expect(bar, p.rel).toMatch(/aria-label="მხარდაჭერა: [^"]+\. შემოწირე"/);
        expect(bar, p.rel).toMatch(/class="don (low|mid|high) (header|footer)"/);
      }
      expect(p.html.indexOf(bars[0]), p.rel).toBeLessThan(p.html.indexOf('<header class="top"'));
      expect(p.html.match(/<footer[\s\S]*?<\/footer>/)[0], p.rel).toContain(bars[1]);
    }
    const home = html('index.html');
    expect(goals.some((g) => new RegExp(`data-don-title[^>]*>${g.title}</b>`).test(home))).toBe(true);
    expect(home).toMatch(/data-don-pct[^>]*>\d{1,3}%<\/span>/);
    expect(home).toMatch(/data-don-status[^>]*>[^<]+<\/span>/); // ფერთან ერთად ტექსტიც
  });

  it('მენიუს ყველა ბმულს ხატულა აქვს; ვიწრო ეკრანის ღილაკი მენიუს მართავს', () => {
    for (const p of pages) {
      const nav = p.html.match(/<nav id="main-menu" aria-label="მთავარი მენიუ" data-main-menu>[\s\S]*?<\/nav>/)?.[0];
      expect(nav, p.rel).toBeTruthy();
      const links = nav.match(/<a [\s\S]*?<\/a>/g);
      expect(links.length, p.rel).toBeGreaterThanOrEqual(7);
      for (const a of links) expect(a, p.rel).toMatch(/^<a href="[^"]+"( aria-current="page")?><svg aria-hidden="true"[^>]*>(<(path|rect|circle)[^>]*\/>)+<\/svg>[^<]+<\/a>$/);
      expect(p.html, p.rel).toContain('<button class="nav-toggle" type="button" data-nav-toggle aria-expanded="false" aria-controls="main-menu" aria-label="მენიუ">');
      // სკრიპტის გარეშე მენიუ ღიაა.
      expect(p.html, p.rel).toContain('<noscript><style>.top nav { display: flex !important; } .nav-toggle { display: none !important; }</style></noscript>');
    }
    expect(html('studios/index.html')).toMatch(new RegExp(`<a href="${BASE}studios/" aria-current="page"><svg`));
    expect(html('login/index.html')).not.toMatch(/<nav id="main-menu"[\s\S]*?aria-current[\s\S]*?<\/nav>/);
  });

  it('ტელეფონის გვერდების ზოლი: იგივე ბმულები, რაც მენიუში; გუნდის გვერდებზე არ არის', () => {
    const linksOf = (nav) => nav.match(/<a [\s\S]*?<\/a>/g);
    let seen = 0;
    for (const p of pages) {
      const strips = p.html.match(/<nav class="navstrip" aria-label="მთავარი ნავიგაცია" data-nav-strip>[\s\S]*?<\/nav>/g) || [];
      if (p.rel.startsWith('admin/')) { expect(strips, p.rel).toHaveLength(0); continue; }
      expect(strips, p.rel).toHaveLength(1);
      seen++;
      // ზოლი ზედა ნაწილის შემდეგაა და ბმულები (მიმდინარე გვერდის ნიშნით) მენიუს ზუსტად იმეორებს.
      expect(p.html.indexOf(strips[0]), p.rel).toBeGreaterThan(p.html.indexOf('</header>'));
      expect(p.html.indexOf(strips[0]), p.rel).toBeLessThan(p.html.indexOf('<main id="main"'));
      const menu = p.html.match(/<nav id="main-menu"[^>]*>[\s\S]*?<\/nav>/)[0];
      expect(linksOf(strips[0]), p.rel).toEqual(linksOf(menu));
    }
    expect(seen).toBeGreaterThan(50);
    expect(pages.some((p) => p.rel.startsWith('admin/'))).toBe(true);
    const strip = html('support/index.html').match(/<nav class="navstrip"[\s\S]*?<\/nav>/)[0];
    expect(strip.match(/aria-current="page"/g)).toHaveLength(1);
    expect(strip).toMatch(new RegExp(`<a href="${BASE}support/" aria-current="page">`));
  });

  it('ვაკანსიების გვერდი: ყველა ვაკანსია სტუდიის ჯგუფშია, ფილების რიცხვები ემთხვევა', () => {
    const jobs = JSON.parse(fs.readFileSync(path.join(root, 'src/data/jobs.json'), 'utf8'));
    const page = html('jobs/index.html');
    const groups = [...page.matchAll(/<section class="jgroup[^"]*"[^>]*data-group="([^"]+)"[^>]*>([\s\S]*?)<\/section>/g)].map((m) => ({ studio: m[1], body: m[2] }));
    const rows = groups.flatMap((g) => [...g.body.matchAll(/<a class="jrow"[^>]*>/g)].map((m) => ({ studio: g.studio, tag: m[0] })));
    // სტუდიის გარეშე დარჩენილი ვაკანსია არ ჩანს; დანარჩენი ყველა ჩანს, თავის სტუდიაში.
    const known = jobs.filter((j) => pages.some((p) => p.rel === `studios/${j.studio}/index.html`));
    expect(rows).toHaveLength(known.length);
    for (const j of known) expect(rows.some((r) => r.studio === j.studio && r.tag.includes(`href="${j.url.replace(/&/g, '&amp;')}"`)), j.title).toBe(true);
    for (const r of rows) {
      expect(r.tag).toMatch(/target="_blank"/);
      expect(r.tag).toMatch(/rel="noopener"/);
      expect(r.tag).toMatch(/data-facets="[^"]+"/);
    }
    // ჯგუფები: მეტი ვაკანსია ზემოთ; სათაურის რიცხვი = რიგების რაოდენობა; სახელი სტუდიის გვერდზე მიდის.
    const sizes = groups.map((g) => (g.body.match(/<a class="jrow"/g) || []).length);
    expect(sizes).toEqual([...sizes].sort((a, b) => b - a));
    groups.forEach((g, i) => {
      expect(Number(g.body.match(/data-group-n[^>]*>(\d+)</)[1]), g.studio).toBe(sizes[i]);
      expect(g.body, g.studio).toContain(`href="${BASE}studios/${g.studio}/"`);
      expect(g.body, g.studio).toMatch(/<span class="jorigin (georgian|foreign)"[^>]*>(ქართული|უცხოური, საქართველოში)</);
    });
    if (!known.length) return;
    const tile = (cls) => Number(page.match(new RegExp(`class="tile[^"]*\\b${cls}\\b[^"]*"[\\s\\S]*?<span class="tile-n[^"]*"[^>]*>(\\d+)<`))[1]);
    expect(tile('all')).toBe(known.length);
    expect(tile('geo') + tile('foreign')).toBe(known.length);
    expect(tile('geo')).toBe(groups.filter((g) => /class="jorigin georgian"/.test(g.body)).reduce((n, g) => n + (g.body.match(/<a class="jrow"/g) || []).length, 0));
    // სტუდიის სიაში მხოლოდ ის სტუდიებია, რომლებსაც ვაკანსია აქვს.
    const options = [...page.match(/<select[^>]*data-studio[^>]*>([\s\S]*?)<\/select>/)[1].matchAll(/<option value="([^"]*)"/g)].map((m) => m[1]);
    expect(options[0]).toBe('');
    expect(options.slice(1).sort()).toEqual(groups.map((g) => g.studio).sort());
  });

  it('შესვლის ღილაკს ხატულა აქვს', () => {
    expect(html('index.html')).toMatch(new RegExp(`<a class="btn small" href="${BASE}login/"><svg aria-hidden="true"[\\s\\S]*?</svg>შესვლა</a>`));
  });

  it('კატალოგი: ყველა სტუდია ერთხელ, სწორი ტიპით და თავის გვერდზე ბმულით', () => {
    const page = html('studios/index.html');
    const cards = page.match(/<a class="scard[^"]*\b(studio|solo|early)\b[^"]*"[^>]*>/g);
    expect(cards).toHaveLength(studios.length);
    // „გუნდი“ (early): ვისაც არც თამაში აქვს კატალოგში, არც საიტი, არც მაღაზიის გვერდი. მთავარ სიაში არ ითვლება.
    const games = frontmatter('games');
    const typeOfStudio = (st) => typeOf(st.data.kind, showsSomething({ games: games.filter((g) => g.data.studio === st.slug).length, website: st.data.website, links: st.data.links }));
    const n = { studio: 0, solo: 0, early: 0 };
    for (const st of studios) {
      const type = typeOfStudio(st); n[type]++;
      const mine = cards.filter((c) => c.includes(`href="${BASE}studios/${st.slug}/"`) && c.includes(`data-type="${type}"`));
      expect(mine, st.slug).toHaveLength(1);
      expect(/ hidden[ >]/.test(mine[0]), `${st.slug}: მხოლოდ გუნდია თავიდან დამალული`).toBe(type === 'early');
    }
    expect(n.solo).toBeGreaterThan(0); expect(n.studio).toBeGreaterThan(0);
    const main = n.studio + n.solo;
    expect(page).toContain(`<b class="gn" data-n="studio">${n.studio}</b>`);
    expect(page).toContain(`<b class="gn" data-n="solo">${n.solo}</b>`);
    expect(page).toContain(`<b data-shown>${main}</b> ნაჩვენებია`);
    // ტიპის ღილაკებზე იგივე რიცხვებია.
    expect(page).toMatch(new RegExp(`data-type="all" aria-pressed="true">.*?ყველა<span>${main}</span>`));
    expect(page).toMatch(new RegExp(`data-type="studio" aria-pressed="false">.*?სტუდია<span>${n.studio}</span>`));
    expect(page).toMatch(new RegExp(`data-type="solo" aria-pressed="false">.*?სოლო<span>${n.solo}</span>`));
    if (n.early) expect(page).toMatch(new RegExp(`data-type="early" aria-pressed="false">.*?გუნდი<span>${n.early}</span>`));
    else expect(page).not.toContain('data-type="early" aria-pressed');
  });

  it('კატალოგი: ფილტრებში მხოლოდ ის ჩანს, რაც მონაცემებშია', () => {
    const page = html('studios/index.html');
    const options = JSON.parse(page.match(/data-options="([^"]*)"/)[1].replace(/&quot;/g, '"').replace(/&amp;/g, '&'));
    const cities = [...new Set(studios.map((s) => s.data.city).filter(Boolean))];
    expect([...options.cities].sort()).toEqual([...cities].sort());
    expect(options.platforms.length).toBeGreaterThan(1);
    for (const p of options.platforms) expect(['PC', 'Console', 'Mobile', 'VR', 'Web']).toContain(p);
    const focuses = new Set(studios.flatMap((s) => s.data.focus || []));
    expect(new Set(options.focuses)).toEqual(focuses);
    const select = (attr) => attrs(page.match(new RegExp(`<select ${attr}[^>]*>[\\s\\S]*?</select>`))[0], /<option value="([^"]*)"/g);
    expect(select('data-city')).toEqual(['', ...options.cities]);
    expect(select('data-platform')).toEqual(['', ...options.platforms]);
    expect(select('data-sort')).toEqual(['new', 'games', 'az']);
    expect(page).toContain('aria-label="ძებნა სახელით"');
    expect(page).toContain('role="group" aria-label="ტიპი"');
  });

  it('კატალოგი: დამატების ბმულები წესების გვერდის სწორ ადგილზე მიდის', () => {
    const page = html('studios/index.html');
    expect(count(page, new RegExp(`href="${BASE}how-we-work/#studios"`, 'g'))).toBe(2);
    expect(html('how-we-work/index.html')).toContain('id="studios"');
    expect(page).toContain('აქ არ ხარ?');
    expect(page).toMatch(/<div class="cat-none[^"]*" role="status" data-none hidden>/);
  });

  it('ახალი გუნდები და ღია როლები: ვაკანსიები სტუდიის გვერდიდან, განცხადება პოსტად იწერება', () => {
    const page = html('studios/index.html');
    expect(page).toContain(`href="${BASE}posts/new/?kind=team"`);
    expect(attrs(page, /<button type="button" data-role="([^"]*)"/g)).toEqual(['all', 'dev', 'art', 'design', 'audio', 'qa']);
    const total = Number(page.match(/<b[^>]*data-n="roles"[^>]*>(\d+)<\/b>/)[1]);
    const jobs = page.match(/<article class="fpost studio[^"]*" data-fpost="job"[\s\S]*?<\/article>/g) || [];
    // ყველა ვაკანსია გვერდზეა (როლის ფილტრმა მეცხრეც უნდა იპოვოს), მაგრამ თავიდან მხოლოდ რვა ჩანს.
    expect(jobs).toHaveLength(total);
    const extra = jobs.filter((j) => /^<article[^>]* data-extra/.test(j));
    expect(jobs.length - extra.length).toBe(Math.min(total, 8));
    for (const j of extra) expect(j).toMatch(/^<article[^>]* hidden/);
    for (const job of jobs) {
      expect(job).toMatch(/<a class="fgo" href="https?:\/\/[^"]+" target="_blank" rel="noopener">/);
      expect(job).toMatch(/<span class="frole">[^<]+<\/span>/);
    }
    expect(page).toContain(`<a href="${BASE}jobs/">ყველა ვაკანსია →</a>`);
    expect(page).toContain(`<a href="${BASE}posts/?kind=team">`);
    expect(page).toContain('<b class="gn" data-n="team" data-team-count>0</b>'); // პოსტები ბრაუზერში იტვირთება
  });
});

describe('გაზიარება (Open Graph)', () => {
  const meta = (html, prop) => attrs(html, new RegExp(`<meta property="${prop}" content="([^"]*)"`, 'g'));
  const games = frontmatter('games');

  it('ყველა გვერდს აქვს ერთი og:url და ერთი og:image, ორივე სრული https მისამართი', () => {
    for (const p of pages) {
      const [url, ...moreUrls] = meta(p.html, 'og:url');
      const [image, ...moreImages] = meta(p.html, 'og:image');
      expect(moreUrls.concat(moreImages), p.rel).toEqual([]);
      expect(url, p.rel).toMatch(/^https:\/\/[^/]+\//);
      expect(image, p.rel).toMatch(/^https:\/\/[^/]+\/\S+$/);
      expect(meta(p.html, 'og:image:alt')[0], p.rel).toBeTruthy();
      expect(p.html, p.rel).toContain('<meta name="twitter:card" content="summary_large_image"');
    }
  });

  it('og:url გვერდის ნამდვილ მისამართს ემთხვევა (ქვესაქაღალდით)', () => {
    const origin = new URL(meta(pages.find((p) => p.rel === 'index.html').html, 'og:url')[0]).origin;
    for (const p of pages.filter((x) => x.rel.endsWith('index.html'))) {
      const own = `${origin}${BASE}${p.rel.replace(/index\.html$/, '')}`;
      expect(meta(p.html, 'og:url')[0], p.rel).toBe(own);
    }
  });

  it('საერთო სურათი საიტის ფაილია, 1200×630, და dist-ში არსებობს', () => {
    const home = pages.find((p) => p.rel === 'index.html').html;
    const image = meta(home, 'og:image')[0];
    const origin = new URL(meta(home, 'og:url')[0]).origin;
    expect(image).toBe(`${origin}${BASE}img/brand/share.png`);
    expect(meta(home, 'og:image:width')).toEqual(['1200']);
    expect(meta(home, 'og:image:height')).toEqual(['630']);
    const file = fs.readFileSync(path.join(dist, 'img/brand/share.png'));
    expect({ width: file.readUInt32BE(16), height: file.readUInt32BE(20) }).toEqual({ width: 1200, height: 630 });
  });

  it('თამაშის გვერდზე გაზიარების სურათი თამაშის ყდაა', () => {
    const home = pages.find((p) => p.rel === 'index.html').html;
    const origin = new URL(meta(home, 'og:url')[0]).origin;
    let external = 0;
    for (const g of games) {
      const html = pages.find((p) => p.rel === `games/${g.slug}/index.html`).html;
      const image = meta(html, 'og:image')[0];
      if (/^https:\/\//.test(g.data.image)) { expect(image, g.slug).toBe(g.data.image); external += 1; }
      else if (g.data.image.startsWith('/')) {
        expect(image, g.slug).toBe(`${origin}${BASE}${g.data.image.slice(1)}`);
        expect(fs.existsSync(path.join(dist, g.data.image)), g.slug).toBe(true);
      }
      expect(meta(html, 'og:image:width'), g.slug).toEqual([]); // ყდის ზომა უცნობია
    }
    expect(external).toBeGreaterThan(10);
  });

  it('canonical დომენზე რჩება (QA 1.3): დომენის მიბმამდე არ იცვლება', () => {
    expect(pages.find((p) => p.rel === 'games/index.html').html).toContain('<link rel="canonical" href="https://ggi.ge/games/"');
  });
});

describe('თამაშის გვერდი: ტექსტები (QA 3)', () => {
  const games = frontmatter('games');
  const textOf = (html) => html.slice(html.indexOf('<main'), html.indexOf('</main>')).replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/g, '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');

  it('არც ერთ გვერდზე ინგლისური თარიღი, undefined ან NaN არ წერია', () => {
    for (const g of games) {
      const text = textOf(pages.find((p) => p.rel === `games/${g.slug}/index.html`).html);
      expect(text, g.slug).not.toMatch(/\b(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]* \d{1,2}, \d{4}/);
      expect(text, g.slug).not.toMatch(/\b(undefined|NaN|\[object Object\])\b/);
    }
  });

  it('მაღაზიის ღილაკი: Wishlist მხოლოდ Steam-ზე; ყველა გვერდს აქვს ღილაკი მაღაზიის ბმულით', () => {
    const seen = new Set();
    for (const g of games) {
      const html = pages.find((p) => p.rel === `games/${g.slug}/index.html`).html;
      const m = html.match(/<a class="btn big cta[^"]*" href="([^"]+)"[^>]*data-store-link="[^"]*"[^>]*>([\s\S]*?)<\/a>/);
      expect(m, g.slug).not.toBeNull();
      expect(m[1].replace(/&amp;/g, '&'), g.slug).toBe(g.data.storeUrl);
      const label = m[2].replace(/<[^>]+>/g, '').trim();
      const kind = label.startsWith('ითამაშე') ? 'play' : label.startsWith('იყიდე') ? 'buy' : label.startsWith('დაამატე Wishlist-ში') ? 'wishlist' : label.startsWith('ნახე') ? 'see' : 'other';
      expect(kind, `${g.slug}: ${label}`).not.toBe('other');
      expect(label, g.slug).toContain(g.data.storeName);
      if (kind === 'wishlist') expect(g.data.storeName, g.slug).toBe('Steam');
      if (kind === 'buy') expect(g.data.status, g.slug).toBe('released');
      seen.add(kind);
    }
    expect([...seen].sort()).toEqual(['buy', 'play', 'see', 'wishlist']);
  });
});

describe('სიახლეები: თარიღი საქართველოს დროით (QA 6)', () => {
  const day = (iso) => { const d = new Date(new Date(iso).getTime() + 4 * 3600e3); return `${d.getUTCDate()} ${['იანვარი', 'თებერვალი', 'მარტი', 'აპრილი', 'მაისი', 'ივნისი', 'ივლისი', 'აგვისტო', 'სექტემბერი', 'ოქტომბერი', 'ნოემბერი', 'დეკემბერი'][d.getUTCMonth()]}, ${d.getUTCFullYear()}`; };
  const times = (html) => [...html.matchAll(/<time datetime="([^"]+)"[^>]*>([^<]+)<\/time>/g)].map((m) => ({ iso: m[1], text: m[2] }));

  it('სიახლის გვერდზე და სიაში დღე UTC+4-ით ითვლება, აწყობის მანქანის დროით კი არა', () => {
    const news = pages.filter((p) => /^news\/.+\/index\.html$/.test(p.rel));
    expect(news.length).toBeGreaterThan(0);
    let late = 0;
    for (const p of news) {
      const found = times(p.html);
      expect(found.length, p.rel).toBe(1);
      for (const t of found) {
        expect(t.text, `${p.rel} ${t.iso}`).toBe(day(t.iso));
        if (new Date(t.iso).getUTCHours() >= 20) late++;
      }
    }
    // ერთი მაინც უნდა იყოს ისეთი, სადაც UTC-ის დღე და საქართველოს დღე განსხვავდება, თორემ ტესტი არაფერს ამოწმებს.
    expect(late).toBeGreaterThan(0);
  });

  it('სიაში ამბავი საქართველოს დღის ქვეშ დგას და საათიც საქართველოსია', () => {
    const html = pages.find((x) => x.rel === 'news/index.html').html;
    const sections = html.split(/<section class="nday"/).slice(1);
    expect(sections.length).toBeGreaterThan(0);
    let rows = 0;
    for (const sec of sections) {
      const key = sec.match(/data-day="(\d{4}-\d{2}-\d{2})"/)[1];
      for (const t of times(sec)) {
        const local = new Date(new Date(t.iso).getTime() + 4 * 3600e3);
        expect(local.toISOString().slice(0, 10), t.iso).toBe(key);
        expect(t.text, t.iso).toBe(local.toISOString().slice(11, 16));
        rows++;
      }
      expect(sec, key).toContain(`${Number(key.slice(8))} ${['იანვარი', 'თებერვალი', 'მარტი', 'აპრილი', 'მაისი', 'ივნისი', 'ივლისი', 'აგვისტო', 'სექტემბერი', 'ოქტომბერი', 'ნოემბერი', 'დეკემბერი'][Number(key.slice(5, 7)) - 1]}</h2>`);
    }
    expect(rows).toBeGreaterThan(0);
    // დღეები ახლიდან ძველისკენ, გამეორების გარეშე.
    const keys = sections.map((s) => s.match(/data-day="([^"]+)"/)[1]);
    expect(keys).toEqual([...new Set(keys)].sort().reverse());
  });

  it('სიახლეების გვერდი: ყველა ამბავი HTML-შია, დიდი ბარათი ყველაზე ახალია, გამოსვლები კალენდრიდანაა', () => {
    const html = pages.find((x) => x.rel === 'news/index.html').html;
    const total = pages.filter((p) => /^news\/.+\/index\.html$/.test(p.rel)).length;
    const topics = [...html.matchAll(/<a class="nrow"[^>]*data-topic="([a-z]+)"/g)].map((m) => m[1]);
    expect(topics).toHaveLength(total);
    // დიდი ბარათი სიის პირველი ამბავია.
    const firstRow = html.match(/<a class="nrow"[^>]*>/)[0];
    expect(firstRow).toContain('data-lead-row');
    expect(html.match(/data-lead-row/g)).toHaveLength(1);
    expect(html).toMatch(/<a class="nlead[^"]*"[^>]*data-lead="[^"]+"/);
    // გამოსვლების ჩანართი აღარ არის; გვერდითი ბლოკი Steam-ის გვერდებზე მიდის და კალენდარზე ბმული აქვს.
    expect(html).not.toContain('data-tab="release"');
    const rel = [...html.matchAll(/<a class="nrel-item[^"]*"[^>]*>/g)].map((m) => m[0]);
    expect(rel.length).toBeGreaterThan(0);
    expect(rel.length).toBeLessThanOrEqual(6);
    for (const a of rel) {
      expect(a).toMatch(/href="https:\/\/store\.steampowered\.com\/app\/\d+\/"/);
      expect(a).toMatch(/target="_blank"/);
      expect(a).toMatch(/rel="noopener"/);
    }
    expect(html).toMatch(new RegExp(`<a[^>]*href="${BASE}calendar/"[^>]*data-calendar-link`));
    expect(html).toContain('ადამიანი ყველას არ კითხულობს.');
  });

  // QA 6.3: ტექსტებს ადამიანი ყოველდღე არ კითხულობს, ამიტომ საიტი ამას არ ამტკიცებს.
  it('არსად წერია, რომ AI ამბავი ადამიანმა შეამოწმა', () => {
    for (const p of pages) expect(p.html, p.rel).not.toMatch(/ადამიანმა შეამოწმა|ადამიანი ამოწმებს/);
    const ai = pages.filter((p) => /^news\/.+\/index\.html$/.test(p.rel) && p.html.includes('AI-ით მომზადებული'));
    expect(ai.length).toBeGreaterThan(0);
    for (const p of ai) expect(p.html, p.rel).toContain('კოდმა და ცალკე AI გადამმოწმებელმა შეამოწმა; ადამიანი ყველა ტექსტს არ კითხულობს.');
    expect(pages.find((p) => p.rel === 'news/index.html').html).toContain('ადამიანი ყველას არ კითხულობს.');
    expect(pages.find((p) => p.rel === 'how-we-work/index.html').html).toMatch(/data-news-check[^>]*>ადამიანი ყველა ტექსტს გამოქვეყნებამდე არ კითხულობს/);
  });

  it('თამაშის სახელში HTML-ის კოდი არ ჩანს', () => {
    for (const p of pages.filter((x) => /^games\//.test(x.rel))) expect(p.html, p.rel).not.toMatch(/&amp;#\d+;/);
  });
});

describe('დეველოპერის კაბინეტი (QA 4)', () => {
  it('გადატანის ჩანაწერი საიტზე დევს და რეპოს ფაილს ემთხვევა', () => {
    const built = JSON.parse(fs.readFileSync(path.join(dist, 'dev/imported.json'), 'utf8'));
    const repo = JSON.parse(fs.readFileSync(path.resolve('scripts/cards-imported.json'), 'utf8'));
    expect(Object.keys(built).sort()).toEqual(['done', 'skipped']);
    expect(built.done).toEqual(repo.done || []);
    expect(Object.keys(built.skipped)).toEqual(Object.keys(repo.skipped || {}));
  });

  it('კაბინეტმა და გუნდის გვერდმა იციან, სად არის ჩანაწერი; „ერთ საათს“ არ ვპირდებით', () => {
    for (const rel of ['dev/index.html', 'admin/index.html']) {
      const html = pages.find((p) => p.rel === rel).html;
      expect(html, rel).toMatch(/data-imported-url="[^"]*\/dev\/imported\.json"/);
      expect(html, rel).not.toContain('ერთ საათში');
    }
    expect(pages.find((p) => p.rel === 'how-we-work/index.html').html).not.toContain('ერთ საათში');
  });

  it('სტუდიების სია ფორმაში: ქართული სახელები ლათინურზე წინ, როგორც კატალოგში', () => {
    const html = pages.find((p) => p.rel === 'dev/index.html').html;
    const form = html.slice(html.indexOf('data-claim-form'));
    const names = [...form.slice(0, form.indexOf('</select>')).matchAll(/<option value="[^"]+"[^>]*>([^<]+)<\/option>/g)].map((m) => m[1]);
    expect(names.length).toBeGreaterThan(20);
    const firstLatin = names.findIndex((n) => /^[A-Za-z]/.test(n));
    const lastGeorgian = names.findLastIndex((n) => /^[\u10d0-\u10ff]/.test(n));
    if (lastGeorgian >= 0 && firstLatin >= 0) expect(lastGeorgian).toBeLessThan(firstLatin);
  });
});

describe('სტუდიის გვერდი: სოლო დეველოპერს „სტუდიას“ არ ვეძახით (QA 5.3)', () => {
  const studios = frontmatter('studios');
  it('აღწერა და გამოწერის სათაური ტიპს მიჰყვება', () => {
    expect(studios.some((s) => s.data.kind === 'solo')).toBe(true);
    for (const s of studios) {
      const page = pages.find((p) => p.rel === `studios/${s.slug}/index.html`).html;
      const solo = s.data.kind === 'solo';
      const desc = page.match(/<meta name="description" content="([^"]*)"/)[1];
      expect(desc, s.slug).toContain(solo ? 'სოლო დეველოპერი GGI-ის კატალოგში' : 'სტუდია GGI-ის კატალოგში');
      expect(page, s.slug).toContain(solo ? 'გამოიწერე დეველოპერის სიახლეები' : 'გამოიწერე სტუდიის სიახლეები');
      expect(page, s.slug).toContain(solo ? 'მხოლოდ ამ დეველოპერის სიახლეები' : 'მხოლოდ ამ სტუდიის სიახლეები');
      if (solo) expect(page, s.slug).not.toMatch(/ამ სტუდიის (თამაში|ღია ვაკანსია)/);
    }
  });
});

describe('პრესის გვერდი', () => {
  const html = pages.find((p) => p.rel === 'press/index.html')?.html ?? '';
  it('რიცხვები კატალოგს ემთხვევა და თარიღი აწერია', () => {
    const fact = (key) => html.match(new RegExp(`data-fact="${key}"[^>]*><b[^>]*>([^<]+)</b>`))?.[1];
    const games = frontmatter('games');
    expect(fact('games')).toBe(String(games.length));
    expect(fact('released')).toBe(String(games.filter((g) => g.data.status === 'released').length));
    expect(fact('studios')).toBe(String(listed()));
    expect([...html.matchAll(/data-fact="\w+"[\s\S]*?<small[^>]*>[^<]*\d{4}<\/small>/g)]).toHaveLength(4);
  });
  it('ლოგოს ფაილები არსებობს, კონტაქტი და ჯგუფის ბმული ჩანს', () => {
    const files = attrs(html, /<a[^>]*href="([^"]+)"[^>]* download/g);
    expect(files).toHaveLength(4);
    for (const f of files) expect(resolves(f), f).toBe(true);
    expect(html).toContain('href="mailto:press@ggi.ge"');
    expect(html).toContain('href="https://www.facebook.com/groups/GeorgianGameIndustry"');
  });
});
