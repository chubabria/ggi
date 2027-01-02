// ორენოვანი საიტი ბრაუზერში: ენის გადამრთველი, „This page is available in English“ ზოლი, ინგლისური მთავარი გვერდი
// (სლაიდერი, შესული წევრის ზოლი, ბრაუზერში დაწერილი ტექსტი). მისამართები: src/i18n/routes.js.
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import YAML from 'yaml';
import { mockSupabase, profile } from './mock.js';
import { hasVersion } from '../../src/i18n/routes.js';

// ქართული გვერდი, რომელსაც ინგლისური ვერსია არ აქვს: გუნდის გვერდი. შესულ წევრს (არა გუნდს) ის „მხოლოდ გუნდისთვისაა“-ს
// აჩვენებს და შესვლის გვერდზე არ გადაამისამართებს. ამ გვერდებზე ტესტი შესული წევრით ეშვება (asMember).
const KA_ONLY = ['/admin/', '/admin/analytics/'].find((p) => !hasVersion('en', p));
const asMember = (page) => mockSupabase(page, { signedIn: true, db: { 'rpc/my_rank': 0, 'rpc/home_slide_list': [] } });
// საკუთარი სახელები და ჯერ უთარგმნელი სათაურები ატრიბუტებში (alt, title, aria-label) ქართულად რჩება: მათ ენის ნიშანს
// ვერ დავსვამთ. ტექსტში ისინი data-content-ითაა მონიშნული. სია კონტენტის ფაილებიდან და ვიდეოების ფიქსტურიდან.
const frontmatter = (dir) => fs.readdirSync(dir).filter((x) => x.endsWith('.md'))
  .map((f) => YAML.parse(fs.readFileSync(path.join(dir, f), 'utf8').replace(/\r\n/g, '\n').match(/^---\n([\s\S]*?)\n---/)[1]));
const NAMES = [
  ...frontmatter('src/content/games').flatMap((g) => [g.name, g.developer, g.publisher]),
  ...frontmatter('src/content/studios').map((s) => s.name),
  ...frontmatter('src/content/news').filter((n) => !n.titleEn).map((n) => n.title),
  ...JSON.parse(fs.readFileSync('tests/e2e/fixtures/videos.json', 'utf8')).flatMap((v) => [v.title, v.channel]),
].filter((s) => typeof s === 'string' && /[Ⴀ-ჿ]/.test(s)).sort((a, b) => b.length - a.length);
import { LIST, TOKEN, byslug } from './publishers-fixtures.js';

const switcher = (page) => page.locator('[data-lang-switch]');
const langLink = (page, l) => switcher(page).locator(`a[data-lang-link="${l}"]`);
const bar = (page) => page.locator('[data-langbar]');
const stored = (page, key) => page.evaluate((k) => localStorage.getItem(k), key);
const noOverflow = async (page) => expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
// ქართული ასოები გვერდის ხილულ ტექსტში, მონიშნული შიგთავსის (data-content, lang="ka") გარდა.
const georgianLeft = (page) => page.evaluate((names) => {
  const body = document.body.cloneNode(true);
  for (const el of body.querySelectorAll('[data-content], [lang="ka"], script, style, [hidden]')) el.remove();
  const found = [];
  const walker = document.createTreeWalker(body, NodeFilter.SHOW_TEXT);
  while (walker.nextNode()) if (/[Ⴀ-ჿ]/.test(walker.currentNode.textContent)) found.push(walker.currentNode.textContent.trim());
  for (const el of body.querySelectorAll('[aria-label], [title], [alt], [placeholder]')) {
    for (const a of ['aria-label', 'title', 'alt', 'placeholder']) {
      const v = el.getAttribute(a);
      const rest = names.reduce((s, n) => s.split(n).join(''), v || '');
      if (/[Ⴀ-ჿ]/.test(rest) && !(el.dataset.langLink === 'ka' && (a === 'aria-label' || a === 'title'))) found.push(`${a}=${v}`);
    }
  }
  return found;
}, NAMES);

test.describe('ენის გადამრთველი', () => {
  test.beforeEach(async ({ page }) => { await mockSupabase(page, { db: { 'rpc/home_slide_list': [] } }); });

  test('ქართულიდან ინგლისურზე და უკან: იგივე გვერდი, მიმდინარე ენა მონიშნულია, არჩევანი ინახება', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('html')).toHaveAttribute('lang', 'ka');
    await expect(langLink(page, 'ka')).toHaveAttribute('aria-current', 'page');
    await expect(langLink(page, 'en')).not.toHaveAttribute('aria-current', /.*/);
    await expect(langLink(page, 'en')).toHaveAccessibleName('English');
    await expect(langLink(page, 'ka')).toHaveAttribute('aria-label', 'ქართული');
    // ფართო ეკრანზე მხოლოდ მეორე ენის ბმული ჩანს (ადგილი), ვიწროზე ორივე.
    if (page.viewportSize().width >= 1200) await expect(langLink(page, 'ka')).toBeHidden();
    else await expect(langLink(page, 'ka')).toBeVisible();

    await langLink(page, 'en').click();
    await expect(page).toHaveURL(/\/en\/$/);
    await expect(page.locator('html')).toHaveAttribute('lang', 'en');
    await expect(page.locator('h1')).toContainText('Built in Georgia');
    await expect(page.locator('.hero .hero-ka')).toContainText('Playtest Georgian games before they launch');
    await expect(langLink(page, 'en')).toHaveAttribute('aria-current', 'page');
    expect(await stored(page, 'ggi-lang')).toBe('en');

    await langLink(page, 'ka').click();
    await expect(page).toHaveURL(/\/$/);
    await expect(page).not.toHaveURL(/\/en\//);
    await expect(page.locator('html')).toHaveAttribute('lang', 'ka');
    expect(await stored(page, 'ggi-lang')).toBe('ka');
  });

  test('არჩევანი ინახება მაშინაც, როცა გვერდის სკრიპტები ჯერ არ ჩატვირთულა', async ({ page }) => {
    await page.route(/\/_astro\/.*\.js/, () => {}); // პასუხი არასდროს მოდის
    await page.goto('/en/', { waitUntil: 'commit' });
    await langLink(page, 'ka').click();
    await expect(page.locator('html')).toHaveAttribute('lang', 'ka');
    expect(await stored(page, 'ggi-lang')).toBe('ka');
  });

  test('გვერდი, რომელიც ინგლისურად ჯერ არ არის: EN ინგლისურ მთავარზე მიდის და ამას ამბობს', async ({ page }) => {
    await asMember(page);
    await page.goto(KA_ONLY);
    await expect(langLink(page, 'en')).toHaveAttribute('href', /\/en\/$/);
    await expect(langLink(page, 'en')).toHaveAttribute('title', /ინგლისურად ჯერ არ არის/);
    await langLink(page, 'en').click();
    await expect(page).toHaveURL(/\/en\/$/);
  });

  test('კლავიატურით მისაწვდომია და ფოკუსი ჩანს', async ({ page }) => {
    await page.goto('/en/');
    await langLink(page, 'ka').focus();
    const outline = await langLink(page, 'ka').evaluate((el) => getComputedStyle(el).outlineStyle);
    expect(outline).toBe('solid');
    const box = await langLink(page, 'ka').boundingBox();
    expect(box.height).toBeGreaterThanOrEqual(44);
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/\/$/);
  });
});

test.describe('ინგლისური მთავარი გვერდი', () => {
  test('ტექსტი ინგლისურია, ბრაუზერში დაწერილიც (თარიღი, მხარდაჭერის ვადა); ეკრანს არ სცდება', async ({ page }) => {
    await mockSupabase(page, { db: { 'rpc/home_slide_list': [] } });
    await page.goto('/en/');
    await page.waitForLoadState('networkidle');
    await expect(page.locator('[data-home-stats] a.stat span').first()).toHaveText(/^games?$/);
    await expect(page.locator('.don.header [data-don-status]')).not.toBeEmpty();
    expect(await georgianLeft(page)).toEqual([]);
    // მენიუ: ნათარგმნ გვერდზე ინგლისური ბმული, დანარჩენზე ქართული და ეს ჩანს (hreflang="ka").
    const menu = await page.locator('[data-main-menu] a').evaluateAll((as) => as.map((a) => [a.getAttribute('href'), a.getAttribute('hreflang')]));
    expect(menu).toContainEqual(['/en/games/', null]);
    expect(menu).toContainEqual(['/en/news/', null]);
    for (const [href, lang] of menu) expect(lang, href).toBe(href.startsWith('/en/') ? null : 'ka');
    await noOverflow(page);
  });

  test('შესული წევრი: ქულა, გუნდი და ზარი ინგლისურად', async ({ page }) => {
    await mockSupabase(page, { signedIn: true, db: { profile_stats: [profile({ points: 1 })], 'rpc/my_rank': 1, 'rpc/home_slide_list': [] } });
    await page.goto('/en/');
    const auth = page.locator('[data-auth]');
    await expect(auth.locator('.me-points')).toHaveText('1 point');
    await expect(auth.locator('[data-admin-link]')).toHaveText('Team');
    await expect(auth.locator('[data-bell]')).toHaveAttribute('aria-label', /^Notifications/);
    // შემდეგ გვერდზე ჩაშენებული სკრიპტი შენახულ სახელს მაშინვე ხატავს, იმავე ენაზე
    await page.goto('/en/', { waitUntil: 'domcontentloaded' });
    await expect(auth.locator('.me-points').first()).toHaveText('1 point');
  });

  // სლაიდერი გამორთულია (2026-12-18); დაბრუნებისას skip მოხსენი (იხ. src/views/legacy/HomeSlider.astro).
  test.skip('სლაიდერი ინგლისურად: ღილაკები, წარწერები და თამაშის ინგლისური აღწერა', async ({ page }) => {
    const rows = [
      { id: 'aaaaaaaa-0000-4000-8000-000000000a01', kind: 'game', ref: 'hellven', data: null },
      { id: 'aaaaaaaa-0000-4000-8000-000000000a04', kind: 'post', ref: 'aaaaaaaa-0000-4000-8000-00000000b001', data: { title: 'First game lessons', text: 'Five things.', kind: 'devlog', username: 'gamer_one', display_name: 'Gamer' } },
    ];
    await mockSupabase(page, { db: { 'rpc/home_slide_list': rows } });
    await page.goto('/en/');
    const hero = page.locator('[data-slider]');
    const nav = hero.locator('[data-slider-nav]');
    const on = hero.locator('.slide.is-on');
    await expect(nav).toBeVisible();
    await expect(hero).toHaveAttribute('aria-label', 'Featured');
    await expect(nav.locator('[data-slider-pause]')).toHaveAttribute('aria-label', /^(Pause|Play) slides$/);
    await nav.locator('[data-slider-pause]').click(); // რომ თავისით არ გადაირთოს
    await expect(nav.locator('[data-slider-next]')).toHaveAttribute('aria-label', 'Next slide');
    await expect(nav.locator('[data-slider-bar]').first()).toHaveAttribute('aria-label', 'Slide 1 of 3');
    await expect(nav.locator('[data-slider-count]')).toHaveText('1 / 3');

    await nav.locator('[data-slider-next]').click();
    await expect(on).toHaveAttribute('data-slide', 'game');
    await expect(on.locator('.hero-kicker b')).toHaveText('Game');
    await expect(on.locator('[data-slide-link]').first()).toHaveText('Game page');
    const catalog = await (await page.request.get('/news/slides.json')).json();
    const want = catalog.games.hellven.summaryEn || catalog.games.hellven.summary;
    const lead = await on.locator('.lead').textContent();
    expect(want.replace(/\s+/g, ' ').startsWith(lead.replace(/…$/, ''))).toBe(true);
    expect(lead).not.toMatch(/[Ⴀ-ჿ]/);

    await nav.locator('[data-slider-next]').click();
    await expect(on.locator('.hero-kicker b')).toHaveText('Post');
    await expect(on.locator('.slide-sub')).toHaveText('Devlog · Gamer');
    await expect(on.locator('[data-slide-link]')).toHaveText(['Read']);
    await expect(on).toHaveAttribute('aria-roledescription', 'slide');
  });
});

test.describe('„This page is available in English“ (ინგლისურენოვანი ბრაუზერი)', () => {
  test.use({ locale: 'en-US' });
  test.beforeEach(async ({ page }) => { await mockSupabase(page, { db: { 'rpc/home_slide_list': [] } }); });

  test('ქართულ მთავარზე ჩანს; დახურვის შემდეგ აღარ ჩანს, გადატვირთვის შემდეგაც', async ({ page }) => {
    await page.goto('/');
    await expect(bar(page)).toBeVisible();
    await expect(bar(page)).toHaveAttribute('lang', 'en');
    await expect(bar(page)).toContainText('This page is available in English.');
    await expect(page).toHaveURL(/\/$/); // თავისით არსად გადადის
    await bar(page).getByRole('button', { name: 'Close' }).click();
    await expect(bar(page)).toBeHidden();
    expect(await stored(page, 'ggi-lang-bar')).toBe('1');
    await page.reload();
    await expect(bar(page)).toBeHidden();
    await noOverflow(page);
  });

  test('„Read in English“ ინგლისურ ვერსიას ხსნის და არჩევანს იმახსოვრებს; ინგლისურ გვერდზე ზოლი არ არის', async ({ page }) => {
    await page.goto('/');
    await bar(page).getByRole('link', { name: 'Read in English' }).click();
    await expect(page).toHaveURL(/\/en\/$/);
    expect(await stored(page, 'ggi-lang')).toBe('en');
    await expect(bar(page)).toHaveCount(0);
  });

  test('ქართულის არჩევის შემდეგ ზოლი აღარ ჩანს; ინგლისური ვერსიის არმქონე გვერდზე არ არის', async ({ page }) => {
    await asMember(page);
    await page.goto(KA_ONLY);
    await expect(bar(page)).toHaveCount(0);
    await page.goto('/en/');
    await langLink(page, 'ka').click();
    await expect(page).toHaveURL(/\/$/);
    await expect(bar(page)).toBeHidden();
  });
});

test.describe('ქართულენოვანი ბრაუზერი', () => {
  test('ზოლი არ ჩანს', async ({ page }) => {
    await mockSupabase(page, { db: { 'rpc/home_slide_list': [] } });
    await page.goto('/');
    await page.waitForLoadState('load');
    await expect(bar(page)).toBeHidden();
  });
});

// ეტაპი 2A: კატალოგი ინგლისურად (თამაშები, სტუდიები, სიახლეები, ვიდეოები, ვაკანსიები).
test.describe('ინგლისური კატალოგი', () => {
  test.beforeEach(async ({ page }) => { await mockSupabase(page); });

  const firstLink = async (page, sel) => page.locator(sel).first().getAttribute('href');

  test('/en/games/: ინგლისური ჩარჩო, ფილტრის ჩიპი და რიცხვი ბრაუზერშიც ინგლისურია; ბმულები /en/-ზე რჩება', async ({ page }) => {
    await page.goto('/en/games/');
    await expect(page.locator('[data-catalog]')).toHaveAttribute('data-ready', '');
    await expect(page.locator('h1')).toContainText('Georgian games');
    await expect(page.locator('[data-count-noun]')).toHaveText(/^games?$/);
    await page.locator('.tile[data-value="released"]').click();
    await expect(page.locator('[data-chips] [data-chip="status"]')).toContainText('Released');
    await expect(page.locator('[data-chips] [data-chip="status"]')).toHaveAttribute('aria-label', /^Remove filter: Released/);
    await expect(page).toHaveURL(/\/en\/games\/\?status=released/);
    expect(await firstLink(page, '[data-catalog] a[href*="/games/"]')).toMatch(/^\/en\/games\/[^/]+\/$/);
    expect(await georgianLeft(page)).toEqual([]);
    await noOverflow(page);
  });

  test('/en/games/<slug>/: ინგლისური აღწერა და ტექსტი; ქართულზე გადამრთველი იმავე თამაშზე მიდის', async ({ page }) => {
    await page.goto('/en/games/');
    const href = await firstLink(page, '[data-catalog] a[href^="/en/games/"]');
    await page.goto(href);
    await page.waitForLoadState('networkidle');
    await expect(page.locator('html')).toHaveAttribute('lang', 'en');
    await expect(langLink(page, 'ka')).toHaveAttribute('href', href.replace(/^\/en/, ''));
    expect(await georgianLeft(page)).toEqual([]);
    await noOverflow(page);
  });

  test('/en/studios/ და სტუდიის გვერდი: აღწერა და წყარო ინგლისურად (summaryEn, sourceEn), ქართული ნიშნის გარეშე', async ({ page }) => {
    await page.goto('/en/studios/');
    await page.waitForLoadState('networkidle');
    await expect(page.locator('h1')).toContainText('Who makes Georgian games');
    expect(await georgianLeft(page)).toEqual([]);
    await noOverflow(page);
    await page.goto('/en/studios/tiga/');
    await page.waitForLoadState('networkidle');
    await expect(page.locator('.hero-text p').first()).toHaveText(/^I'm a generalist game designer\./);
    await expect(page.locator('.hero-text p').first()).not.toHaveAttribute('lang', /.*/);
    await expect(page.locator('main [lang="ka"]')).toHaveCount(0);
    await expect(page.locator('p.src')).toContainText('Source: GGC public database (myggc.ge)');
    expect(await georgianLeft(page)).toEqual([]);
    await noOverflow(page);
  });

  test('/en/news/ და ამბავი: სათაური, შეჯამება და ტექსტი ინგლისურია (ქართულის მონიშვნის გარეშე)', async ({ page }) => {
    await page.goto('/en/news/');
    await expect(page.locator('h1')).toHaveText('News');
    expect(await georgianLeft(page)).toEqual([]);
    await expect(page.locator('main .ttl[lang="ka"]')).toHaveCount(0);
    const href = await firstLink(page, 'main a[href^="/en/news/2"]');
    await page.goto(href);
    await page.waitForLoadState('networkidle');
    await expect(page.locator('h1')).not.toHaveAttribute('lang', /.+/);
    await expect(page.locator('h1')).not.toHaveText(/[Ⴀ-ჿ]/);
    await expect(page.locator('article .body')).not.toHaveAttribute('lang', /.+/);
    await expect(page.locator('article .body')).not.toHaveText(/[Ⴀ-ჿ]/);
    await expect(page.locator('[data-read-time]')).toHaveText(/^\d+ min read$/);
    expect(await georgianLeft(page)).toEqual([]);
    await noOverflow(page);
  });

  test('/en/videos/ და /en/jobs/: ინგლისურად', async ({ page }) => {
    await page.goto('/en/videos/');
    await page.waitForLoadState('networkidle');
    await expect(page.locator('h1')).toHaveText('Videos');
    expect(await georgianLeft(page)).toEqual([]);
    await page.goto('/en/jobs/');
    await page.waitForLoadState('networkidle');
    await expect(page.locator('h1')).toHaveText('Jobs');
    expect(await georgianLeft(page)).toEqual([]);
    await noOverflow(page);
  });
});

// ეტაპი 2B: საჯარო გვერდები ინგლისურად. ბაზის მონაცემი (ივენთის სათაური, სახელები, ანგარიშის სტრიქონები) ქართულია და
// data-content-ით არის მონიშნული; დანარჩენი, ბრაუზერში დაწერილი ტექსტიც, ინგლისური უნდა იყოს.
test.describe('ეტაპი 2B: ინგლისური გვერდები', () => {
  const E1 = 'aaaaaaaa-0000-4000-8000-00000000e001';
  const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Tbilisi' }).format(new Date());
  const day = (n) => new Date(Date.parse(`${today()}T00:00:00Z`) + n * 864e5).toISOString().slice(0, 10);
  const listed = (over = {}) => ({ id: E1, kind: 'jam', title: 'ჯემი 2026', organizer: 'ჯგუფი', starts_on: day(-20), ends_on: day(-18), place: 'თბილისი', open_books: true, report_at: '2026-11-25T10:00:00Z', ...over });
  const full = (over = {}) => ({ ...listed(), about: 'სამდღიანი ჯემი თბილისში.', link: 'https://example.com/jam', status: 'published', status_reason: null, report_note: 'ნაშთი ფონდშია.',
    report_edited_at: null, created_at: '2026-10-01T10:00:00Z', edited_at: null, username: 'gamer_one', display_name: 'გეიმერი', mine: false, comments: 1, ...over });
  const line = (over = {}) => ({ id: 1, type: 'income', amount: 1250.5, currency: 'GEL', party: 'სპონსორი', purpose: 'შენატანი', on_date: day(-25), voided_at: null, void_reason: null,
    created_at: '2026-11-20T10:00:00Z', late: false, ...over });
  const note = { id: 'cccccccc-0000-4000-8000-0000000000c1', body: 'რატომ ასე ძვირი?', username: 'dev_nika', display_name: '', created_at: '2026-11-26T10:00:00Z', parent_id: null, edited_at: null,
    score: 0, my_vote: 0, status: 'published', hidden_reason: null, mine: false, flagged: false };
  const enOnly = async (page) => {
    await expect(page.locator('html')).toHaveAttribute('lang', 'en');
    expect(await georgianLeft(page)).toEqual([]);
    // შიდა ბმულები /en/-ზე რჩება, ან განზრახ ქართულზე მიდის (hreflang="ka")
    const bad = await page.locator('main a[href^="/"]').evaluateAll((as) => as.filter((a) => !a.pathname.startsWith('/en/') && a.hreflang !== 'ka').map((a) => a.getAttribute('href')));
    expect(bad).toEqual([]);
  };

  test('კალენდარი, მხარდაჭერა, ფინანსები, წესები, კონფიდენციალურობა', async ({ page }) => {
    await mockSupabase(page, {});
    for (const [p, h1] of [['/en/calendar/', 'Game releases'], ['/en/support/', 'Support GGI'], ['/en/finances/', 'Public finances'], ['/en/how-we-work/', 'How we work'], ['/en/privacy/', 'Privacy']]) {
      await page.goto(p);
      await expect(page.locator('h1')).toHaveText(h1);
      await enOnly(page);
      await noOverflow(page);
    }
    // ანალიტიკის ბლოკი ბრაუზერში ინგლისურად იწერება
    await page.goto('/en/privacy/');
    const status = page.locator('[data-analytics-status]');
    if (await status.count()) await expect(status).not.toHaveText(/[Ⴀ-ჿ]/);
  });

  test('ივენთები: სია და ივენთის გვერდი (ანგარიში, კომენტარები) ინგლისურად; ქართულ ვერსიაზე ქართული რჩება', async ({ page }) => {
    await mockSupabase(page, { db: {
      'rpc/event_list': [listed()], 'rpc/event_get': [full()], 'rpc/event_report': [line(), line({ id: 2, type: 'expense', amount: 800, party: null, purpose: 'ქირა' })],
      'rpc/event_doc_list': [], 'rpc/event_comment_list': [note], 'rpc/my_rank': 0,
    } });
    await page.goto('/en/events/');
    await expect(page.locator('h1')).toHaveText('Events');
    await expect(page.getByText('ჯემი 2026')).toBeVisible();
    await enOnly(page);
    await expect(page.locator('main a', { hasText: 'ჯემი 2026' }).first()).toHaveAttribute('href', /\/en\/events\/view\/\?id=/);

    await page.goto(`/en/events/view/?id=${E1}`);
    await expect(page.locator('[data-title]')).toHaveText('ჯემი 2026');
    await expect(page.locator('[data-report-body]')).toBeVisible();
    await expect(page.locator('[data-income]')).toContainText('1,250.5');
    await expect(page.getByText('Questions and comments')).toBeVisible();
    await expect(page.getByText('რატომ ასე ძვირი?')).toBeVisible();
    await enOnly(page);

    await page.goto(`/events/view/?id=${E1}`);
    await expect(page.getByText('კითხვები და კომენტარები')).toBeVisible();
    await expect(page.locator('[data-income]')).toContainText('1250,5 ₾');
  });

  test('ლიდერბორდი: ცხრილი და შენი ადგილი ინგლისურად', async ({ page }) => {
    await mockSupabase(page, { db: { 'rpc/leaderboard': [{ place: 1, id: '00000001-0000-4000-8000-000000000001', username: 'nika', display_name: 'ნიკა', points: 1250 }], 'rpc/my_place': [] } });
    await page.goto('/en/leaderboard/');
    await expect(page.locator('[data-rows] tr')).toHaveCount(1);
    await expect(page.locator('[data-rows]')).toContainText('1,250');
    await enOnly(page);
    await noOverflow(page);
  });

  test('გამომცემლები: კატალოგი, გვერდი, განაცხადი და მეილის ბმულები ინგლისურად, ძველი KA / EN ღილაკის გარეშე', async ({ page }) => {
    await mockSupabase(page, { db: { 'rpc/publisher_list': LIST, 'rpc/publisher_get': byslug, 'rpc/token_delivery': { state: 'ok', game: 'hellven', status: 'sent' },
      'rpc/manage_by_token': { state: 'ok', name: 'Demo Quietfox Publishing', paused: false, paused_until: null, email_freq: 'weekly' } } });
    await page.goto('/en/publishers/');
    await expect(page.locator('h1')).toHaveText('Publishers');
    await expect(page.locator('[data-grid] [data-card]')).toHaveCount(LIST.length);
    await expect(page.locator('[data-count]')).toContainText(`of ${LIST.length} publishers`);
    await expect(page.locator('[data-grid] [data-card]').first()).toHaveAttribute('href', /\/en\/publishers\/view\/\?s=/);
    await enOnly(page);
    await noOverflow(page);

    await page.goto('/en/publishers/view/?s=realfox');
    await expect(page.locator('[data-name]')).toHaveText('Realfox');
    await enOnly(page);

    await page.goto('/en/publishers/join/');
    await expect(page.locator('h1')).toHaveText('Join as a publisher');
    await enOnly(page);

    await page.goto(`/en/publishers/answer/?t=${TOKEN}&a=interested`);
    await expect(page.locator('h1')).toHaveText('Your answer');
    await enOnly(page);
    await page.goto(`/en/publishers/manage/?t=${TOKEN}`);
    await expect(page.locator('h1')).toHaveText('Pause and email settings');
    await enOnly(page);

    for (const p of ['/publishers/', '/en/publishers/', '/publishers/join/', '/en/publishers/answer/', '/publishers/manage/']) {
      await page.goto(p);
      await expect(page.locator('.pub-lang, button[data-lang]')).toHaveCount(0);
    }
  });
});

// ეტაპი 3B: ფორმები და კაბინეტები ინგლისურად (ივენთის დამატება და ანგარიში, დეველოპერის კაბინეტი, pitch, პასუხები,
// გამომცემლის კაბინეტი). ფორმის და ბაზის შეცდომები ინგლისურია; მომხმარებლის ტექსტი (data-content) ორიგინალის ენაზე რჩება.
test.describe('ეტაპი 3B: ფორმები და კაბინეტები ინგლისურად', () => {
  const E1 = 'aaaaaaaa-0000-4000-8000-00000000e301';
  const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Tbilisi' }).format(new Date());
  const day = (n) => new Date(Date.parse(`${today()}T00:00:00Z`) + n * 864e5).toISOString().slice(0, 10);
  const base = { profile_stats: [profile({ display_name: 'Tester' })], 'rpc/my_rank': 0, 'rpc/home_slide_list': [] };
  const GEO = /[Ⴀ-ჿ]/;
  const enOnly = async (page) => {
    await expect(page.locator('html')).toHaveAttribute('lang', 'en');
    expect(await georgianLeft(page)).toEqual([]);
    const bad = await page.locator('main a[href^="/"]').evaluateAll((as) => as.filter((a) => !a.pathname.startsWith('/en/') && a.hreflang !== 'ka').map((a) => a.getAttribute('href')));
    expect(bad).toEqual([]);
  };
  const event = (over = {}) => ({ id: E1, kind: 'jam', title: 'ჯემი 2026', organizer: 'ჯგუფი', starts_on: day(-20), ends_on: day(-18), place: 'თბილისი', open_books: true,
    report_at: null, about: 'სამდღიანი ჯემი თბილისში.', link: null, status: 'published', status_reason: null, report_note: null, report_edited_at: null,
    created_at: '2026-10-01T10:00:00Z', edited_at: null, username: 'tester', display_name: '', mine: true, comments: 0, photos: [], links: [], ...over });
  const line = (over = {}) => ({ id: 1, type: 'income', amount: 1250.5, currency: 'GEL', party: 'სპონსორი', purpose: 'შენატანი', on_date: day(-19), voided_at: null, void_reason: null,
    created_at: '2026-11-20T10:00:00Z', late: false, ...over });

  test('ივენთის დამატება: ფორმა და შემოწმების შეცდომა ინგლისურად; ქართული გვერდი ქართულია', async ({ page }) => {
    await mockSupabase(page, { signedIn: true, db: base });
    await page.goto('/en/events/new/');
    await expect(page.locator('h1')).toHaveText('Add an event');
    await expect(page.locator('[data-form]')).toBeVisible();
    await enOnly(page);
    await page.locator('#event-title').fill('Spring jam');
    await page.locator('#event-organizer').fill('GGI team');
    await page.locator('#event-starts').fill(day(10));
    await page.locator('#event-ends').fill(day(5));
    await page.locator('#event-place').fill('Tbilisi');
    await page.locator('#event-about').fill('A three-day jam for everyone who makes games in Georgia.');
    await page.locator('[data-submit]').click();
    await expect(page.locator('[data-msg]')).toHaveText('An event cannot end before it starts.');
    await enOnly(page);
    await noOverflow(page);

    await page.goto('/events/new/');
    await expect(page.locator('h1')).toHaveText('დაამატე ივენთი');
    await expect(page.locator('[data-submit]')).toHaveText('გაგზავნა');
  });

  test('ივენთის ანგარიში: ცხრილი, ჯამი, ფორმის და ბაზის შეცდომა ინგლისურად; სტრიქონის ტექსტი მონიშნულია', async ({ page }) => {
    await mockSupabase(page, { signedIn: true, db: { ...base, 'rpc/event_get': [event()], 'rpc/event_report': [line()], 'rpc/event_doc_list': [] },
      fail: { 'rpc/add_event_line': { status: 400, message: 'not yours' } } });
    await page.goto(`/en/events/manage/?id=${E1}`);
    await expect(page.locator('h1')).toHaveText('Financial report');
    await expect(page.locator('[data-body]')).toBeVisible();
    await expect(page.locator('[data-totals]')).toContainText('Came in');
    await expect(page.locator('[data-income]')).toContainText('1,250.5');
    await expect(page.locator('[data-title]')).toHaveText('ჯემი 2026');
    await expect(page.locator('[data-phase]')).toContainText('Draft');
    await enOnly(page);
    const form = page.locator('[data-line-form]');
    await form.locator('#line-amount').fill('abc');
    await form.locator('#line-purpose').fill('Venue hire');
    await form.locator('button[type="submit"]').click();
    await expect(page.locator('[data-line-form-msg]')).toHaveText('The amount must be a positive number with at most two decimal places.');
    await form.locator('#line-amount').fill('20');
    await form.locator('button[type="submit"]').click();
    await expect(page.locator('[data-line-form-msg]')).not.toBeEmpty();
    await expect(page.locator('[data-line-form-msg]')).not.toHaveText(GEO);
    await enOnly(page);
    await noOverflow(page);
  });

  test('დეველოპერის კაბინეტი: სტუმარი, თამაშები, ბარათები და მოთხოვნის პასუხი ინგლისურად', async ({ page }) => {
    await mockSupabase(page, { db: base });
    await page.goto('/en/dev/');
    await expect(page.locator('h1')).toHaveText('Developer dashboard');
    await expect(page.locator('[data-dev] [data-state]')).toHaveText('The dashboard needs an account.');
    await enOnly(page);

    const approved = { id: 'aaaaaaaa-1111-4000-8000-00000000000a', studio_slug: 'anti-gaming-studio', status: 'approved', reason: '', created_at: '2026-12-01T10:00:00Z',
      decided_at: '2026-12-02T10:00:00Z', games: ['hellven'] };
    const rejected = { ...approved, id: 'bbbbbbbb-1111-4000-8000-00000000000b', studio_slug: 'xidepunk-studio', status: 'rejected', reason: 'ვერ დავადასტურეთ.', games: [] };
    const test0 = { id: 'aaaaaaaa-0000-4000-8000-00000000000a', game_slug: 'hellven', build_url: 'https://antigaming.itch.io/hellven-playtest', focus: 'შეამოწმე პირველი ორი დონე.',
      platforms: 'Windows', status: 'open', closes_at: '2031-03-10T19:59:59Z', created_at: '2026-12-01T10:00:00Z', closed_at: null, reports: 1 };
    const report = { username: 'gamer_one', display_name: 'გეიმერი', device: 'Windows 11', minutes: 90, liked: 'ხმა', problems: 'კარი არ იღება', ideas: 'რუკა', status: 'useful', created_at: '2026-12-05T10:00:00Z' };
    const sub = { id: 'aaaaaaaa-2222-4000-8000-00000000000a', studio_slug: 'anti-gaming-studio', kind: 'new', game_slug: 'night-shift', cover: null, status: 'pending', reason: '',
      card: { name: 'ღამის ცვლა', genre: 'Puzzle', platforms: ['Windows'], status: 'in-development', storeUrl: 'https://store.steampowered.com/app/1/', summary: 'ღამის ცვლაში მარტო რჩები საწყობში.',
        summaryEn: '', free: false, priceUnknown: true, ai: '', aiNote: '', hideRevenue: false },
      created_at: '2026-12-08T10:00:00Z', updated_at: '2026-12-08T10:00:00Z', decided_at: null, mine: false };
    await mockSupabase(page, { signedIn: true, db: { ...base, 'rpc/my_studios': [approved, rejected], 'rpc/dev_playtests': [test0], 'rpc/dev_reports': [report],
      'rpc/my_cards': [sub], 'rpc/claim_studio': 'exists' } });
    await page.goto('/en/dev/');
    await expect(page.locator('[data-view]')).toBeVisible();
    await expect(page.locator('[data-test-state="open"]')).toHaveText('Playtest open');
    await expect(page.locator('[data-card-status]')).toHaveText('In review');
    await expect(page.locator('[data-claim-status="rejected"]')).toHaveText('Rejected');
    await expect(page.locator('[data-pitch-link]')).toHaveAttribute('href', '/en/dev/pitch/');
    await page.locator('[data-show-reports]').click();
    await expect(page.locator('[data-report]')).toContainText('Marked useful by the team');
    await expect(page.locator('[data-report] dt').first()).toHaveText('What broke or was confusing');
    await enOnly(page);

    // მოთხოვნის ფორმა: ბაზის პასუხი („უკვე გაქვს“) ინგლისურად
    const form = page.locator('[data-claim-form]');
    await form.locator('select').selectOption({ index: 1 });
    await form.locator('textarea').fill('I am the founder; I will email you from the studio address.');
    await form.locator('button[type="submit"]').click();
    await expect(page.locator('[data-claim-msg]')).toHaveText('You already have a request for this studio.');
    await enOnly(page);
    await noOverflow(page);
  });

  test('დეველოპერის კაბინეტი: ბაზის შეცდომა ინგლისურად; ქართულ გვერდზე ქართულად', async ({ page }) => {
    const db = { ...base, 'rpc/my_studios': [] };
    await mockSupabase(page, { signedIn: true, db, fail: { 'rpc/claim_studio': { status: 400, message: 'too many claims' } } });
    for (const [p, text] of [['/en/dev/', 'You have sent too many requests. Wait for an answer or try again later.'],
      ['/dev/', 'ძალიან ბევრი მოთხოვნა გაქვს გაგზავნილი. დაელოდე პასუხს ან სცადე მოგვიანებით.']]) {
      await page.goto(p);
      const form = page.locator('[data-claim-form]');
      await form.locator('select').selectOption({ index: 1 });
      await form.locator('textarea').fill('I am the founder; I will email you from the studio address.');
      await form.locator('button[type="submit"]').click();
      await expect(page.locator('[data-claim-msg]')).toHaveText(text);
    }
  });

  test('pitch: ფორმა, „ვის მიუვა“ და ველის შეცდომა ინგლისურად', async ({ page }) => {
    const pg = { game_slug: 'hellven', studio_slug: 'anti-gaming-studio', genres: ['Platformer'], platforms: ['pc'], pitch_id: null, pitch_status: null };
    const match = { publisher_id: 'p-1', slug: 'pub-one', name: 'Mtsvane Kva Games', country: 'GE', is_demo: false, delivery: 'account',
      genre_hits: ['Platformer'], platform_hits: ['pc'], offer_hits: ['marketing'], already_sent: false, will_receive: true };
    await mockSupabase(page, { signedIn: true, db: { ...base, 'rpc/my_pitchable_games': [pg], 'rpc/my_pitches': [], 'rpc/pitch_matches': [match, { ...match, publisher_id: 'p-2', is_demo: true, will_receive: false }] } });
    await page.goto('/en/dev/pitch/');
    await expect(page.locator('h1')).toHaveText('Find a publisher');
    await expect(page.locator('[data-form]')).toBeVisible();
    await expect(page.locator('[data-match-text]')).toHaveText('Choose a stage to see who will receive it.');
    await enOnly(page);
    await page.locator('[data-submit]').click();
    await expect(page.locator('[data-err="stage"]')).toHaveText('Choose a stage.');
    await expect(page.locator('[data-msg]')).toHaveText('Choose a stage.');
    await page.locator('[name="stage"][value="demo"]').check();
    await expect(page.locator('[data-match-text]')).toContainText('currently matches 2 publishers: 1 will receive it');
    await expect(page.locator('[data-demo-tag]')).toHaveText('Demo · will not receive');
    await page.locator('[name="needs"][value="marketing"]').check();
    await page.locator('[data-submit]').click();
    await expect(page.locator('[data-err="trailer"]')).toContainText('A trailer is required');
    await enOnly(page);
    await noOverflow(page);
  });

  test('პასუხები: სტატუსი, ჯამი, გამომცემლის პასუხები და ღილაკები ინგლისურად', async ({ page }) => {
    const pitch = { id: 'aaaaaaaa-6666-4000-8000-00000000000a', game_slug: 'hellven', studio_slug: 'anti-gaming-studio', stage: 'demo', needs: ['marketing'], deck_path: null,
      trailer_url: 'https://youtu.be/abc12345', build_url: '', note: '', status: 'live', staff_note: '', created_at: '2026-12-01T10:00:00Z', updated_at: '2026-12-02T10:00:00Z',
      reviewed_at: '2026-12-02T10:00:00Z', mine: true, sent: 3, seen: 2, interested: 1, more_info: 0, declined: 1 };
    const reply = (over) => ({ delivery_id: 'd-1', publisher_slug: 'quietfox', publisher_name: 'Quietfox Publishing', country: 'PL', site: '', status: 'sent', reason: '', note: '',
      seen: false, created_at: '2026-12-03T10:00:00Z', answered_at: null, contact_email: null, contact_phone: null, ...over });
    await mockSupabase(page, { signedIn: true, db: { ...base, 'rpc/my_pitches': [pitch], 'rpc/my_pitch_replies': [
      reply({ status: 'interested', answered_at: '2026-12-05T10:00:00Z', contact_email: 'deals@quietfox.example', note: 'მოგწერთ ხვალ.' }),
      reply({ delivery_id: 'd-2', publisher_name: 'Orbit Pear', status: 'declined', reason: 'genre', answered_at: '2026-12-04T09:00:00Z' }),
    ] } });
    await page.goto('/en/dev/replies/');
    await expect(page.locator('h1')).toHaveText('Replies');
    await expect(page.locator('[data-reply]')).toHaveCount(2);
    await expect(page.locator('[data-pitch-status]')).toHaveText('Being sent');
    await expect(page.locator('[data-status]')).toContainText('sent to 3 · seen by 2 · interested 1 · not a fit 1');
    await expect(page.locator('[data-reply="d-1"]')).toContainText('Replied 5 December 2026');
    await expect(page.locator('[data-reply="d-2"] .note')).toHaveText('Reason: Genre not a fit.');
    await expect(page.locator('[data-copy-email]')).toHaveAttribute('aria-label', 'Copy email');
    await expect(page.locator('[data-pause]')).toHaveText('Pause');
    await enOnly(page);
    await noOverflow(page);
  });

  test('გამომცემლის კაბინეტი: სტუმარი და შესული გამომცემელი ინგლისურად', async ({ page }) => {
    await mockSupabase(page, { db: base });
    await page.goto('/en/publishers/cabinet/');
    await expect(page.locator('h1')).toHaveText('Publisher dashboard');
    await expect(page.locator('[data-gate]')).toContainText('Sign in');
    await enOnly(page);

    const me = { id: 'p1', slug: 'quietfox', name: 'Quietfox Publishing', country: 'PL', city: 'Warsaw', site: 'https://quietfox.example', contact_email: 'hi@quietfox.example',
      contact_phone: '+48 100', about: 'We publish indie games.', delivery: 'account', status: 'approved', reason: '', paused: false, paused_until: null, accepting: true,
      genres: ['Strategy'], platforms: ['pc'], stages: ['demo'], offers: ['funding'], budget: '$20k–$150k', pitch_wants: 'Trailer first.', response_days: 7, games_published: 24,
      lang: 'ka', email_freq: 'weekly', created_at: '2026-12-01T10:00:00Z', updated_at: '2026-12-01T10:00:00Z' };
    const d = { id: 'aaaaaaaa-2222-4000-8000-000000000001', pitch_id: 'eeeeeeee-0000-4000-8000-000000000001', game_slug: 'hellven', studio_slug: 'anti-gaming-studio',
      genres: ['Action'], platforms: ['pc'], stage: 'demo', needs: ['funding'], trailer_url: 'https://youtu.be/hellven-trailer', build_url: '', note: 'მოკლე აღწერა.', deck_path: null,
      status: 'declined', reason: 'genre', answer_note: 'არ გვერგება.', seen_at: '2026-12-02T10:00:00Z', answered_at: '2026-12-02T10:00:00Z', created_at: new Date().toISOString(), pitch_status: 'live' };
    await mockSupabase(page, { signedIn: true, db: { ...base, 'rpc/my_publisher': [me], 'rpc/my_deliveries': [d], 'rpc/mark_delivery_seen': null } });
    await page.goto('/en/publishers/cabinet/');
    await expect(page.locator('[data-tab="declined"]')).toHaveText('Not a fit1');
    await page.locator('[data-tab="declined"]').click();
    await expect(page.locator('[data-answer]')).toContainText('Your note:');
    await expect(page.locator('[data-crit] h2')).not.toHaveText(GEO);
    await enOnly(page);
    await noOverflow(page);
  });
});
