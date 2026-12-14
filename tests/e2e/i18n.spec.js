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
    await expect(page.locator('.hero .lead')).toContainText('Gamers and game developers in one place');
    await expect(langLink(page, 'en')).toHaveAttribute('aria-current', 'page');
    expect(await stored(page, 'ggi-lang')).toBe('en');

    await langLink(page, 'ka').click();
    await expect(page).toHaveURL(/\/$/);
    await expect(page).not.toHaveURL(/\/en\//);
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

  test('სლაიდერი ინგლისურად: ღილაკები, წარწერები და თამაშის ინგლისური აღწერა', async ({ page }) => {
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

  test('/en/studios/ და სტუდიის გვერდი: ქართული აღწერა მონიშნულია (lang="ka"), დანარჩენი ინგლისურია', async ({ page }) => {
    await page.goto('/en/studios/');
    await page.waitForLoadState('networkidle');
    await expect(page.locator('h1')).toContainText('Who makes Georgian games');
    expect(await georgianLeft(page)).toEqual([]);
    await noOverflow(page);
    await page.goto('/en/studios/tiga/');
    await page.waitForLoadState('networkidle');
    await expect(page.locator('[lang="ka"]').first()).toBeAttached();
    expect(await georgianLeft(page)).toEqual([]);
  });

  test('/en/news/ და ამბავი: სათაური ორიგინალის ენაზეა და მონიშნულია, ჩარჩო ინგლისურია', async ({ page }) => {
    await page.goto('/en/news/');
    await expect(page.locator('h1')).toHaveText('News');
    expect(await georgianLeft(page)).toEqual([]);
    const href = await firstLink(page, 'main a[href^="/en/news/2"]');
    await page.goto(href);
    await page.waitForLoadState('networkidle');
    await expect(page.locator('h1')).toHaveAttribute('lang', 'ka');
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
