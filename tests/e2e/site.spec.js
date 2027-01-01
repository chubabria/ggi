import fs from 'node:fs';
import { test, expect } from '@playwright/test';
import { mockSupabase, openMenu } from './mock.js';

// სტუდიის თამაშები კატალოგის ფაილებიდან, დაბლოკილების გარეშე (იგივე სია, რომლითაც სატესტო საიტი იწყობა, playwright.config.js):
// კატალოგს აგენტი ყოველ კვირას ავსებს, ამიტომ რიცხვი ტესტში ხელით არ იწერება.
const BLOCKED = JSON.parse(fs.readFileSync('tests/e2e/fixtures/blocked-games.json', 'utf8'));
const gamesOf = (studio) => fs.readdirSync('src/content/games').filter((f) => f.endsWith('.md')).map((f) => f.slice(0, -3))
  .filter((slug) => !BLOCKED.includes(slug) && new RegExp(`^studio: "?${studio}"?\\s*$`, 'm').test(fs.readFileSync(`src/content/games/${slug}.md`, 'utf8')));

const PAGES = ['/', '/news/', '/games/', '/games/hellven/', '/studios/', '/studios/anti-gaming-studio/', '/jobs/', '/finances/', '/support/', '/how-we-work/', '/privacy/', '/login/', '/leaderboard/', '/rewards/', '/playtests/', '/posts/', '/posts/new/', '/events/', '/events/new/', '/events/manage/'];
const menu = (page) => page.getByRole('navigation', { name: 'მთავარი მენიუ' });

test.beforeEach(async ({ page }) => { await mockSupabase(page); });

for (const path of PAGES) {
  test(`${path}: იხსნება შეცდომების გარეშე და ეკრანს არ სცდება`, async ({ page }) => {
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
    const res = await page.goto(path);
    expect(res.status()).toBe(200);
    await expect(page.locator('h1')).toBeVisible();
    await page.waitForLoadState('networkidle');
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow, 'ჰორიზონტალური გადახვევა').toBeLessThanOrEqual(0);
    expect(errors).toEqual([]);
  });
}

test('მენიუ ყველა მთავარ გვერდზე გადადის', async ({ page }) => {
  await page.goto('/');
  for (const [label, path] of [['სიახლეები', '/news/'], ['თამაშები', '/games/'], ['სტუდიები', '/studios/'], ['ვაკანსიები', '/jobs/'], ['ფინანსები', '/finances/'], ['მხარდაჭერა', '/support/']]) {
    await openMenu(page);
    await menu(page).getByRole('link', { name: label, exact: true }).click();
    await expect(page).toHaveURL(new RegExp(`${path}$`));
    await openMenu(page);
    await expect(menu(page).getByRole('link', { name: label, exact: true })).toHaveAttribute('aria-current', 'page');
  }
});

test('ზედა ზოლი გადახვევისას შიგთავსის ზემოთ რჩება', async ({ page }) => {
  await page.goto('/');
  await page.evaluate(() => window.scrollTo(0, 900));
  await page.waitForTimeout(200);
  const onTop = await page.evaluate(() => {
    const header = document.querySelector('header.top');
    const r = header.getBoundingClientRect();
    const el = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    return Math.round(r.top) === 0 && header.contains(el);
  });
  expect(onTop).toBe(true);
});

test('არარსებული გვერდი 404-ს აჩვენებს', async ({ page }) => {
  const res = await page.goto('/ar-arsebobs/');
  expect(res.status()).toBe(404);
  await expect(page.locator('h1')).toHaveText('გვერდი ვერ მოიძებნა');
});

// GitHub Pages-ს ერთი 404.html აქვს: /en/… მისამართზე იგივე გვერდი ინგლისურ ბლოკს აჩვენებს.
test('არარსებული ინგლისური გვერდი ინგლისურ 404-ს აჩვენებს', async ({ page }) => {
  const res = await page.goto('/en/no-such-page/');
  expect(res.status()).toBe(404);
  await expect(page.locator('h1')).toHaveText('Page not found');
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  await expect(page.locator('[data-nf-home]')).toHaveAttribute('href', /\/en\/$/);
});

test('სიახლის გვერდი იხსნება სიიდან', async ({ page }) => {
  await page.goto('/news/');
  const first = page.locator('[data-news-list] [data-row]:visible').first();
  const title = (await first.locator('.ttl').textContent()).trim();
  await first.click();
  await expect(page.locator('h1')).toHaveText(title);
});

test('თამაშის გვერდიდან სტუდიაზე გადადის და იქ მისი თამაშები ჩანს', async ({ page }) => {
  await page.goto('/games/hellven/');
  await page.getByRole('main').getByRole('link', { name: 'Anti-Gaming Studio' }).first().click();
  await expect(page).toHaveURL(/\/studios\/anti-gaming-studio\/$/);
  const games = gamesOf('anti-gaming-studio');
  expect(games).toContain('hellven');
  await expect(page.locator('a.game')).toHaveCount(games.length);
  const shown = await page.locator('a.game').evaluateAll((links) => links.map((a) => a.pathname.split('/').filter(Boolean).pop()));
  expect(shown.sort()).toEqual([...games].sort());
});

test('Steam-ის ფასიან თამაშზე ჩანს გაყიდვების შეფასება და მეთოდის ახსნაზე გადადის', async ({ page }) => {
  await page.goto('/games/mainframe-defenders/');
  const box = page.locator('[data-estimate]');
  await expect(box.getByRole('heading', { name: 'გაყიდვების შეფასება' })).toBeVisible();
  await expect(box.locator('[data-est="copies"]')).toHaveText(/^≈ [\d ]+ – [\d ]+$/);
  await expect(box.locator('[data-est="gross"]')).toHaveText(/^≈ \$[\d ]+ – \$[\d ]+$/);
  await expect(box.locator('[data-est="net"]')).toHaveText(/^≈ \$[\d ]+ – \$[\d ]+$/);
  await expect(box).toContainText('უხეში შეფასებაა და არა ნამდვილი მონაცემი');
  // ბლოკი ეკრანს არ სცდება (მობილურზეც).
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(1);
  await box.getByRole('link', { name: 'როგორ ვითვლით' }).click();
  await expect(page).toHaveURL(/\/how-we-work\/#revenue$/);
  await expect(page.locator('#revenue')).toBeInViewport();
});

test('მობილურ და გამოუსვლელ თამაშზე გაყიდვების შეფასება არ ჩანს', async ({ page }) => {
  for (const slug of ['2048-village-builder', 'the-way-of-wrath']) {
    await page.goto(`/games/${slug}/`);
    await expect(page.locator('h1')).toBeVisible();
    await expect(page.locator('[data-estimate]')).toHaveCount(0);
  }
});
