// მთავარი გვერდის სლაიდერი და მისი მართვა გუნდის გვერდზე. პირველი სლაიდი მუდმივია; დანარჩენი ბაზიდან მოდის
// (home_slide_list), სიახლისა და თამაშის ტექსტი კი საიტის ფაილიდან (/news/slides.json). ბაზის წესები: tests/db/slides.test.js.
import { test, expect } from '@playwright/test';
import { mockSupabase, profile, XSS } from './mock.js';
import { FAKE_SUPABASE } from '../../playwright.config.js';

// სლაიდერი მთავარ გვერდზე გამორთულია (2026-12-18, ახალი დიზაინი; გუნდის მენიუშიც დამალულია). კოდი და ბაზა ხელუხლებელია,
// ტესტებიც აქვეა: სლაიდერის დაბრუნებისას (იხ. src/views/legacy/HomeSlider.astro) ეს ხაზი მოხსენი.
test.skip(true, 'სლაიდერი გამორთულია: src/views/legacy/HomeSlider.astro');

const S = (n) => `aaaaaaaa-0000-4000-8000-000000000a0${n}`;
const E1 = 'aaaaaaaa-0000-4000-8000-00000000e001';
const P1 = 'aaaaaaaa-0000-4000-8000-00000000b001';
const COVER = `${E1}/aaaaaaaa-0000-4000-8000-0000000000c1.webp`;
const NEWS = '2026-12-08-ggi-mzaddeba';
const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Tbilisi' }).format(new Date());
const day = (n) => new Date(Date.parse(`${today()}T00:00:00Z`) + n * 864e5).toISOString().slice(0, 10);

const game = { id: S(1), kind: 'game', ref: 'hellven', data: null };
const event = (data = {}) => ({ id: S(2), kind: 'event', ref: E1, data: { title: `Winter Jam ${XSS}`, text: '48 საათი, ერთი თემა, გუნდები ადგილზე ყალიბდება.', kind: 'jam', starts_on: day(10), ends_on: day(11), place: 'თბილისი', cover: COVER, ticket_url: 'https://tkt.ge/event/12345', ticket_price: '25 ₾-დან', ...data } });
const news = { id: S(3), kind: 'news', ref: NEWS, data: null };
const post = { id: S(4), kind: 'post', ref: P1, data: { title: 'პირველი თამაშის გაკვეთილები', text: 'ხუთი რამ, რასაც სხვანაირად გავაკეთებდი.', kind: 'devlog', username: 'gamer_one', display_name: 'გეიმერი' } };
const ALL = [game, event(), news, post];

const hero = (page) => page.locator('[data-slider]');
const nav = (page) => hero(page).locator('[data-slider-nav]');
const on = (page) => hero(page).locator('.slide.is-on');
const count = (page) => nav(page).locator('[data-slider-count]');
const rpc = (calls, name) => calls.filter((c) => c.table === `rpc/${name}`).map((c) => c.body);
const noOverflow = async (page) => expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), 'ჰორიზონტალური გადახვევა').toBeLessThanOrEqual(0);
const noXss = async (page) => expect(await page.evaluate(() => window.__xss)).toBeUndefined();
// სლაიდები რომ თავისით არ გადაირთოს, სანამ ტესტი ღილაკებს ამოწმებს.
const pause = (page) => nav(page).locator('[data-slider-pause]').click();

test.describe('მთავარი გვერდის სლაიდერი', () => {
  test('დამატებითი სლაიდის გარეშე ბანერი ისეთივეა, როგორიც იყო: ერთი სლაიდი, ისრების გარეშე', async ({ page }) => {
    const requests = [];
    page.on('request', (r) => requests.push(r.url()));
    await mockSupabase(page, { db: { 'rpc/home_slide_list': [] } });
    await page.goto('/');
    await expect(hero(page).locator('h1')).toContainText('Built in Georgia');
    await page.waitForLoadState('networkidle');
    await expect(hero(page).locator('.slide')).toHaveCount(1);
    await expect(nav(page)).toBeHidden();
    await expect(hero(page)).not.toHaveClass(/has-nav/);
    expect(requests.some((u) => u.includes('/news/slides.json'))).toBe(false);
  });

  test('ბაზა არ პასუხობს: ბანერი პირველი სლაიდით რჩება და შეცდომა არ ჩანს', async ({ page }) => {
    await mockSupabase(page, { fail: { 'rpc/home_slide_list': { status: 500, message: 'boom' } } });
    await page.goto('/');
    await page.waitForLoadState('networkidle');
    await expect(hero(page).locator('.slide')).toHaveCount(1);
    await expect(hero(page).locator('.slide.is-on h1')).toBeVisible();
    await expect(nav(page)).toBeHidden();
  });

  test('ოთხი ტიპის სლაიდი: სათაური, ტექსტი, სურათი და ღილაკები თვითონ ჩანაწერიდან მოდის', async ({ page }) => {
    await mockSupabase(page, { db: { 'rpc/home_slide_list': ALL } });
    await page.goto('/');
    await expect(nav(page)).toBeVisible();
    await pause(page);
    await expect(hero(page).locator('.slide')).toHaveCount(5);
    await expect(count(page)).toHaveText('1 / 5');
    await expect(on(page)).toHaveAttribute('data-slide', 'home');
    await expect(on(page).locator('h1')).toBeVisible();
    await expect(nav(page).locator('[data-slider-bar]')).toHaveCount(5);

    // 2: თამაში კატალოგიდან
    await nav(page).locator('[data-slider-next]').click();
    await expect(count(page)).toHaveText('2 / 5');
    await expect(on(page)).toHaveAttribute('data-slide', 'game');
    await expect(on(page).locator('.hero-kicker b')).toHaveText('თამაში');
    await expect(on(page).locator('.slide-title')).toHaveText('Hellven');
    await expect(on(page).locator('.lead')).not.toBeEmpty();
    await expect(on(page).locator('.shot img')).toHaveAttribute('src', /hellven/);
    const gameLinks = on(page).locator('[data-slide-link]');
    await expect(gameLinks.nth(0)).toHaveText('თამაშის გვერდი');
    await expect(gameLinks.nth(0)).toHaveAttribute('href', /\/games\/hellven\/$/);
    await expect(gameLinks.nth(1)).toHaveAttribute('href', /^https:\/\//);
    await expect(gameLinks.nth(1)).toHaveAttribute('target', '_blank');
    await expect(gameLinks.nth(1)).toHaveAttribute('rel', /noopener/);

    // 3: ივენთი ბაზიდან, ყდით და ბილეთის ღილაკით
    await nav(page).locator('[data-slider-next]').click();
    await expect(on(page).locator('.hero-kicker')).toHaveText('ივენთი');
    await expect(on(page).locator('.slide-sub')).toContainText('თბილისი');
    await expect(on(page).locator('.slide-title')).toHaveText(`Winter Jam ${XSS}`);
    await expect(on(page).locator('.shot img')).toHaveAttribute('src', `${FAKE_SUPABASE}/storage/v1/object/public/event-media/${COVER}`);
    await expect(on(page).locator('[data-slide-link]')).toHaveText(['ივენთის გვერდი', 'ბილეთი · 25 ₾-დან ↗']);
    await expect(on(page).locator('[data-slide-link]').nth(0)).toHaveAttribute('href', new RegExp(`/events/view/\\?id=${E1}$`));
    await expect(on(page).locator('[data-slide-link]').nth(1)).toHaveAttribute('href', 'https://tkt.ge/event/12345');

    // 4: სიახლე (სურათის გარეშე: სურათის ადგილას ზოლიანი ფილაა)
    await nav(page).locator('[data-slider-next]').click();
    await expect(on(page).locator('.hero-kicker b')).toHaveText('სიახლე');
    await expect(on(page).locator('.slide-title')).not.toBeEmpty();
    await expect(on(page).locator('.shot img')).toHaveCount(0);
    await expect(on(page).locator('.shot.is-blank')).toHaveText('სიახლე');
    await expect(on(page).locator('[data-slide-link]')).toHaveText(['წაიკითხე']);
    await expect(on(page).locator('[data-slide-link]')).toHaveAttribute('href', new RegExp(`/news/${NEWS}/$`));

    // 5: პოსტი
    await nav(page).locator('[data-slider-next]').click();
    await expect(count(page)).toHaveText('5 / 5');
    await expect(on(page).locator('.hero-kicker')).toHaveText('პოსტი');
    await expect(on(page).locator('.slide-sub')).toHaveText('დევლოგი · გეიმერი');
    await expect(on(page).locator('.slide-title')).toHaveText('პირველი თამაშის გაკვეთილები');
    await expect(on(page).locator('[data-slide-link]')).toHaveAttribute('href', new RegExp(`/posts/view/\\?id=${P1}$`));

    // ბოლოდან პირველზე და უკან
    await nav(page).locator('[data-slider-next]').click();
    await expect(count(page)).toHaveText('1 / 5');
    await nav(page).locator('[data-slider-prev]').click();
    await expect(count(page)).toHaveText('5 / 5');
    await noXss(page);
    await noOverflow(page);
  });

  test('ზოლით პირდაპირ გადადის; ერთდროულად ერთი სლაიდი ჩანს და დამალულის ბმულზე ფოკუსი ვერ ხვდება', async ({ page }) => {
    await mockSupabase(page, { db: { 'rpc/home_slide_list': ALL } });
    await page.goto('/');
    await pause(page);
    const bars = nav(page).locator('[data-slider-bar]');
    await bars.nth(2).click();
    await expect(count(page)).toHaveText('3 / 5');
    await expect(bars.nth(2)).toHaveAttribute('aria-current', 'true');
    await expect(bars.nth(0)).not.toHaveAttribute('aria-current', 'true');
    await expect(hero(page).locator('.slide.is-on')).toHaveCount(1);
    await expect(hero(page).locator('.slide:not(.is-on) [data-slide-link]').first()).toBeHidden();
    expect(await hero(page).locator('.slide').evaluateAll((els) => els.map((el) => el.inert))).toEqual([true, true, false, true, true]);
    // კლავიატურით
    await bars.nth(2).focus();
    await page.keyboard.press('ArrowRight');
    await expect(count(page)).toHaveText('4 / 5');
    await page.keyboard.press('ArrowLeft');
    await page.keyboard.press('ArrowLeft');
    await expect(count(page)).toHaveText('2 / 5');
    await expect(hero(page)).toHaveAttribute('aria-roledescription', 'კარუსელი');
  });

  test('სლაიდი თავისით იცვლება 7 წამში; პაუზა აჩერებს და ისევ უშვებს', async ({ page }) => {
    await page.clock.install();
    await mockSupabase(page, { db: { 'rpc/home_slide_list': [game, post] } });
    await page.goto('/');
    await expect(nav(page)).toBeVisible();
    await expect(count(page)).toHaveText('1 / 3');
    await page.clock.runFor(7200);
    await expect(count(page)).toHaveText('2 / 3');
    const toggle = nav(page).locator('[data-slider-pause]');
    await expect(toggle).toHaveAttribute('aria-label', 'სლაიდების გაჩერება');
    await toggle.click();
    await expect(toggle).toHaveAttribute('aria-label', 'სლაიდების გაშვება');
    await page.clock.runFor(22000);
    await expect(count(page)).toHaveText('2 / 3');
    await toggle.click();
    // ღილაკზე ფოკუსი რჩება, ამიტომ სლაიდი ჯერ არ იცვლება; ფოკუსის მოხსნის შემდეგ ისევ მიდის
    await page.clock.runFor(8000);
    await expect(count(page)).toHaveText('2 / 3');
    await page.evaluate(() => document.activeElement.blur());
    await page.mouse.move(0, 0);
    await page.clock.runFor(7200);
    await expect(count(page)).toHaveText('3 / 3');
  });

  test('ვისაც მოძრაობის შემცირება აქვს ჩართული, მასთან სლაიდი თავისით არ იცვლება', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.clock.install();
    await mockSupabase(page, { db: { 'rpc/home_slide_list': [game, post] } });
    await page.goto('/');
    await expect(nav(page)).toBeVisible();
    await expect(nav(page).locator('[data-slider-pause]')).toHaveCount(0);
    await page.clock.runFor(30000);
    await expect(count(page)).toHaveText('1 / 3');
    await nav(page).locator('[data-slider-next]').click();
    await expect(count(page)).toHaveText('2 / 3');
  });

  test('რაც ვერ იხსნება, გამოტოვებულია; საეჭვო მისამართი ბმულად არ იქცევა', async ({ page }) => {
    await mockSupabase(page, { db: { 'rpc/home_slide_list': [
      { id: S(5), kind: 'game', ref: 'no-such-game', data: null },
      { id: S(6), kind: 'event', ref: E1, data: null },
      { id: S(7), kind: 'video', ref: 'x', data: null },
      { id: S(8), kind: 'game', ref: '../admin', data: null },
      event({ cover: 'https://evil.example/x.png', ticket_url: 'javascript:alert(1)' }),
    ] } });
    await page.goto('/');
    await expect(nav(page)).toBeVisible();
    await pause(page);
    await expect(hero(page).locator('.slide')).toHaveCount(2);
    await nav(page).locator('[data-slider-next]').click();
    await expect(on(page).locator('.shot img')).toHaveCount(0);
    await expect(on(page).locator('[data-slide-link]')).toHaveText(['ივენთის გვერდი']);
    expect(await hero(page).locator('a[href^="javascript:"]').count()).toBe(0);
    await noXss(page);
  });

  test('თუ არჩეული არაფერი იხსნება, სლაიდერი არ ჩნდება', async ({ page }) => {
    await mockSupabase(page, { db: { 'rpc/home_slide_list': [{ id: S(5), kind: 'game', ref: 'no-such-game', data: null }, { id: S(6), kind: 'post', ref: P1, data: null }] } });
    await page.goto('/');
    await page.waitForLoadState('networkidle');
    await expect(hero(page).locator('.slide')).toHaveCount(1);
    await expect(nav(page)).toBeHidden();
  });

  test('დასრულებული ივენთის სლაიდზე ბილეთის ღილაკი არ ჩანს', async ({ page }) => {
    await mockSupabase(page, { db: { 'rpc/home_slide_list': [event({ starts_on: day(-3), ends_on: day(-2) })] } });
    await page.goto('/');
    await expect(nav(page)).toBeVisible();
    await pause(page);
    await nav(page).locator('[data-slider-next]').click();
    await expect(on(page).locator('[data-slide-link]')).toHaveText(['ივენთის გვერდი']);
  });
});

// ყველა სლაიდი პირველის აგებულებისაა: ერთი სიმაღლე და ყოველი ნაწილი (წარწერა, სათაური, ქვესათაური, ტექსტი, ღილაკები,
// ციფრები ან სურათი) ერთ ადგილასაა, რომ გადართვისას არაფერი ხტებოდეს. გრძელი ტექსტი იჭრება და ბანერს არ ზრდის.
test.describe('სლაიდები ერთი ზომისაა', () => {
  const LONG = 'ძალიან გრძელი სათაური, რომელიც ბანერს არ უნდა ზრდიდეს: ზამთრის ჯემი თბილისში, ორი დღე, სამი თემა და ბევრი გუნდი';
  const long = { id: S(4), kind: 'post', ref: P1, data: { ...post.data, title: `${LONG} ${LONG}`, text: `${LONG} ${LONG} ${LONG} ${LONG}`, display_name: `${LONG} ${LONG}` } };
  const PARTS = { kicker: '.hero-kicker', title: 'h1, .slide-title', sub: '.hero-ka, .slide-sub', lead: '.lead', cta: '.hero-cta', visual: '.hero-visual' };
  // ყოველი სლაიდის ნაწილების ჩარჩო ბანერის ზედა კიდიდან. სათაურის სიმაღლე არ ითვლება: მოკლე სათაური უფრო დაბალია,
  // მაგრამ მისი ადგილი (სტრიქონი) იგივეა, ამიტომ მისი ქვედა კიდე ემთხვევა.
  const geometry = (page) => hero(page).evaluate((el, parts) => {
    const top = el.getBoundingClientRect().top;
    return [...el.querySelectorAll('.slide')].map((s) => {
      const out = { slide: Math.round(s.getBoundingClientRect().height) };
      for (const [k, sel] of Object.entries(parts)) {
        const r = s.querySelector(sel)?.getBoundingClientRect();
        out[k] = r && (k === 'title' ? [Math.round(r.left), Math.round(r.bottom - top)] : [Math.round(r.left), Math.round(r.top - top), Math.round(r.width), Math.round(r.height)]);
      }
      return out;
    });
  }, PARTS);

  for (const width of [1440, 1024, 768, 390, 320]) {
    test(`${width}px: ყველა სლაიდის სიმაღლე და ნაწილების ადგილი პირველისაა; გრძელი ტექსტი ბანერს არ ზრდის`, async ({ page, context }) => {
      // ჯერ ბანერი დამატებითი სლაიდების გარეშე (ცალკე ჩანართში), შემდეგ ოთხი დამატებითით
      const solo = await context.newPage();
      await solo.setViewportSize({ width, height: 900 });
      await mockSupabase(solo, { db: { 'rpc/home_slide_list': [] } });
      await solo.goto('/');
      await solo.waitForLoadState('networkidle');
      const [alone] = await geometry(solo);
      await solo.close();

      await page.setViewportSize({ width, height: 900 });
      await mockSupabase(page, { db: { 'rpc/home_slide_list': [game, event(), news, long] } });
      await page.goto('/');
      await expect(nav(page)).toBeVisible();
      await pause(page);
      const all = await geometry(page);
      expect(all).toHaveLength(5);
      for (const s of all) {
        for (const k of Object.keys(PARTS)) expect(s[k], `${k}`).toBeTruthy();
        expect(s).toEqual(all[0]);
      }
      // დამატებითი სლაიდები პირველ სლაიდს არ ცვლის (ნავიგაციის ზოლის გარდა, რომელიც ქვემოთ ემატება)
      const { slide: _a, ...homeAlone } = alone;
      const { slide: _b, ...homeWith } = all[0];
      expect(homeWith).toEqual(homeAlone);
      // გრძელი სათაური ორ ხაზზე, ქვესათაური და ტექსტი თავის ადგილზე იჭრება
      const clipped = await hero(page).locator('.slide[data-slide="post"]').evaluate((s) =>
        ['.slide-title', '.slide-sub', '.lead'].map((sel) => { const e = s.querySelector(sel); return e.scrollHeight > e.clientHeight + 1; }));
      expect(clipped).toEqual([true, true, true]);
      // ბანერის სიმაღლე გადართვისას არ იცვლება
      const heights = [];
      for (let i = 0; i < 5; i++) {
        await nav(page).locator('[data-slider-bar]').nth(i).click();
        await expect(count(page)).toHaveText(`${i + 1} / 5`);
        heights.push(await hero(page).evaluate((el) => el.getBoundingClientRect().height));
      }
      expect(new Set(heights).size).toBe(1);
      await noOverflow(page);
    });
  }

  test('სურათი იმავე ადგილას და იმავე ზომისაა, სადაც პირველ სლაიდზე ციფრები', async ({ page }) => {
    await mockSupabase(page, { db: { 'rpc/home_slide_list': [game, news] } });
    await page.goto('/');
    await expect(nav(page)).toBeVisible();
    const boxes = await hero(page).evaluate((el) => ['[data-slide="home"] [data-home-stats]', '[data-slide="game"] .shot', '[data-slide="news"] .shot']
      .map((sel) => { const r = el.querySelector(sel).getBoundingClientRect(); return [r.left, r.top, r.width, r.height].map(Math.round); }));
    expect(boxes[1]).toEqual(boxes[0]);
    expect(boxes[2]).toEqual(boxes[0]);
    await expect(hero(page).locator('[data-slide="game"] .shot img')).toHaveCount(1);
    await expect(hero(page).locator('[data-slide="news"] .shot.is-blank')).toHaveAttribute('aria-hidden', 'true');
  });
});

test.describe('გუნდის გვერდი: მთავარი გვერდის სლაიდები', () => {
  const box = (page) => page.locator('[data-slides-admin]');
  const items = (page) => box(page).locator('[data-slide-item]');
  const STAFF = [
    { id: S(1), kind: 'game', ref: 'hellven', label: 'Hellven', live: true, created_at: '2026-12-01T10:00:00Z' },
    { id: S(2), kind: 'event', ref: E1, label: `Winter Jam ${XSS}`, live: true, created_at: '2026-12-02T10:00:00Z' },
    { id: S(4), kind: 'post', ref: P1, label: 'პირველი თამაშის გაკვეთილები', live: false, created_at: '2026-12-03T10:00:00Z' },
  ];
  const db = (rank, over = {}) => ({ 'rpc/my_rank': rank, profile_stats: [profile()], 'rpc/staff_slides': STAFF, ...over });

  test('ადმინი ხედავს სლაიდებს რიგით; რაც ახლა არ ჩანს, მონიშნულია', async ({ page }) => {
    await mockSupabase(page, { signedIn: true, db: db(2) });
    await page.goto('/admin/#slides');
    await expect(box(page)).toBeVisible();
    await expect(items(page)).toHaveCount(3);
    await expect(items(page).nth(0).locator('.tag').first()).toHaveText('თამაში');
    await expect(items(page).nth(0).locator('a.who')).toHaveAttribute('href', /\/games\/hellven\/$/);
    await expect(items(page).nth(1).locator('a.who')).toHaveText(`Winter Jam ${XSS}`);
    await expect(items(page).nth(1).locator('a.who')).toHaveAttribute('href', new RegExp(`/events/view/\\?id=${E1}$`));
    await expect(items(page).nth(2).locator('[data-slide-off]')).toBeVisible();
    await expect(items(page).nth(0).locator('[data-slide-off]')).toHaveCount(0);
    // კიდეებზე გადაადგილების ღილაკი გამორთულია
    await expect(items(page).nth(0).locator('[data-slide-up]')).toBeDisabled();
    await expect(items(page).nth(0).locator('[data-slide-down]')).toBeEnabled();
    await expect(items(page).nth(2).locator('[data-slide-down]')).toBeDisabled();
    await noXss(page);
    await noOverflow(page);
  });

  test('გადაადგილება და მოხსნა ბაზაში მიდის', async ({ page }) => {
    const calls = await mockSupabase(page, { signedIn: true, db: db(2, { 'rpc/move_slide': null, 'rpc/remove_slide': null }) });
    await page.goto('/admin/#slides');
    await items(page).nth(1).locator('[data-slide-up]').click();
    await expect.poll(() => rpc(calls, 'move_slide')).toEqual([{ sid: S(2), p_up: true }]);
    await items(page).nth(1).locator('[data-slide-down]').click();
    await expect.poll(() => rpc(calls, 'move_slide')).toHaveLength(2);
    expect(rpc(calls, 'move_slide')[1]).toEqual({ sid: S(2), p_up: false });
    await items(page).nth(2).locator('[data-slide-remove]').click();
    await expect.poll(() => rpc(calls, 'remove_slide')).toEqual([{ sid: S(4) }]);
  });

  test('დამატება: თამაში და სიახლე საიტის სიიდან, ივენთი და პოსტი ბაზიდან', async ({ page }) => {
    const calls = await mockSupabase(page, { signedIn: true, db: db(3, {
      'rpc/add_slide': S(9),
      'rpc/event_list': [{ id: E1, kind: 'jam', title: 'Winter Jam', organizer: 'GGI', starts_on: day(10), ends_on: null, place: 'თბილისი', open_books: false, report_at: null }],
      'rpc/post_feed': [{ id: P1, kind: 'devlog', title: 'პირველი თამაშის გაკვეთილები', excerpt: '…', username: 'gamer_one', display_name: 'გეიმერი', created_at: '2026-12-01T10:00:00Z' }],
    }) });
    await page.goto('/admin/#slides');
    const form = box(page).locator('[data-slide-form]');
    const kind = form.locator('select[name="kind"]');
    const ref = form.locator('select[name="ref"]');
    await expect(kind.locator('option')).toHaveText(['სიახლე', 'თამაში', 'ივენთი', 'პოსტი']);
    // სიახლეები თავიდანვე ჩატვირთულია
    await expect(ref.locator(`option[value="${NEWS}"]`)).toHaveCount(1);
    // არაფერი არჩეული: ბაზამდე არ მიდის
    await form.evaluate((f) => { f.noValidate = true; });
    await form.locator('[data-slide-add]').click();
    await expect(box(page).locator('[data-slide-msg]')).toHaveText('აირჩიე სიიდან.');
    expect(rpc(calls, 'add_slide')).toHaveLength(0);

    await kind.selectOption('game');
    await expect(ref.locator('option[value="hellven"]')).toHaveText('Hellven');
    await ref.selectOption('hellven');
    await form.locator('[data-slide-add]').click();
    await expect(box(page).locator('[data-slide-msg]')).toHaveClass(/ok/);
    expect(rpc(calls, 'add_slide')).toEqual([{ p_kind: 'game', p_ref: 'hellven', p_label: 'Hellven' }]);

    await kind.selectOption('event');
    await expect(ref.locator(`option[value="${E1}"]`)).toContainText('Winter Jam');
    await ref.selectOption(E1);
    await form.locator('[data-slide-add]').click();
    await expect.poll(() => rpc(calls, 'add_slide')[1]).toEqual({ p_kind: 'event', p_ref: E1, p_label: null });

    await kind.selectOption('post');
    await expect(ref.locator(`option[value="${P1}"]`)).toHaveText('პირველი თამაშის გაკვეთილები — გეიმერი');
    await ref.selectOption(P1);
    await form.locator('[data-slide-add]').click();
    await expect.poll(() => rpc(calls, 'add_slide')[2]).toEqual({ p_kind: 'post', p_ref: P1, p_label: null });

    await kind.selectOption('news');
    await ref.selectOption(NEWS);
    await form.locator('[data-slide-add]').click();
    await expect.poll(() => rpc(calls, 'add_slide')[3]).toMatchObject({ p_kind: 'news', p_ref: NEWS });
    expect(rpc(calls, 'add_slide')[3].p_label.length).toBeGreaterThan(2);
  });

  test('ბაზის უარი გასაგებად ჩანს', async ({ page }) => {
    await mockSupabase(page, { signedIn: true, db: db(2), fail: { 'rpc/add_slide': { status: 400, message: 'too many slides' } } });
    await page.goto('/admin/#slides');
    const form = box(page).locator('[data-slide-form]');
    await form.locator('select[name="kind"]').selectOption('game');
    await form.locator('select[name="ref"]').selectOption('hellven');
    await form.locator('[data-slide-add]').click();
    await expect(box(page).locator('[data-slide-msg]')).toHaveText('მაქსიმუმ 8 სლაიდია. ჯერ რომელიმე მოხსენი.');
    await expect(box(page).locator('[data-slide-msg]')).toHaveClass(/err/);
    await expect(form.locator('[data-slide-add]')).toBeEnabled();
  });

  test('სლაიდი ჯერ არ არის: ჩანს ახსნა და დამატების ფორმა', async ({ page }) => {
    await mockSupabase(page, { signedIn: true, db: db(2, { 'rpc/staff_slides': [] }) });
    await page.goto('/admin/#slides');
    await expect(box(page).locator('[data-slide-list]')).toContainText('დამატებითი სლაიდი არ არის');
    await expect(box(page).locator('[data-slide-form]')).toBeVisible();
  });

  test('მოდერატორი სლაიდებს ვერ ხედავს და ბაზას არ ეკითხება', async ({ page }) => {
    const calls = await mockSupabase(page, { signedIn: true, db: db(1) });
    await page.goto('/admin/#slides');
    await expect(page.locator('[data-admin] h1')).toBeVisible();
    await page.waitForLoadState('networkidle');
    await expect(box(page)).toBeHidden();
    expect(calls.filter((c) => c.table === 'rpc/staff_slides')).toHaveLength(0);
  });
});
