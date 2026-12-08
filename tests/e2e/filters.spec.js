import { test, expect } from '@playwright/test';
import { mockSupabase } from './mock.js';

test.beforeEach(async ({ page }) => { await mockSupabase(page); });

// მოსალოდნელი რიცხვები გვერდის მონაცემებიდან ითვლება (data-facets), რომ კატალოგის გაზრდამ ტესტი არ გატეხოს.
const visible = (page, list = '#games') => page.locator(`${list} [data-facets]:visible`);
const chip = (page, key, value) => page.locator(`.chip[data-key="${key}"][data-value="${value}"]`);
const facets = (page, list = '#games') => page.locator(`${list} [data-facets]`).evaluateAll((els) => els.map((e) => JSON.parse(e.dataset.facets)));
const has = (f, key, ...values) => values.some((v) => (f[key] || []).includes(v));

test.describe('თამაშების ფილტრები', () => {
  test('თავიდან ყველა თამაში ჩანს; მთავარი ფილტრები ხილულია, დანარჩენი დამალული', async ({ page }) => {
    await page.goto('/games/');
    const all = await facets(page);
    expect(all.length).toBeGreaterThan(5);
    await expect(visible(page)).toHaveCount(all.length);
    await expect(page.getByText(`სულ ${all.length} თამაში`)).toBeVisible();
    await expect(chip(page, 'price', 'free')).toBeVisible();
    await expect(chip(page, 'price', 'paid')).toBeVisible();
    await expect(chip(page, 'platform', 'Windows')).toBeVisible();
    await expect(chip(page, 'genre', 'Horror')).toBeHidden();
  });

  test('უფასო / ფასიანი', async ({ page }) => {
    await page.goto('/games/');
    const all = await facets(page);
    const free = all.filter((f) => has(f, 'price', 'free')).length;
    const paid = all.filter((f) => has(f, 'price', 'paid')).length;
    expect(free).toBeGreaterThan(0);
    expect(paid).toBeGreaterThan(0);

    await chip(page, 'price', 'free').click();
    await expect(visible(page)).toHaveCount(free);
    await expect(chip(page, 'price', 'free')).toHaveAttribute('aria-pressed', 'true');
    await expect(page).toHaveURL(/\?price=free$/);
    await expect(page.getByText(`ნაჩვენებია ${free} / ${all.length} თამაში`)).toBeVisible();
    await expect(visible(page).first().locator('.tag', { hasText: 'უფასო' })).toBeVisible();

    await chip(page, 'price', 'paid').click(); // ერთ ჯგუფში ორი არჩევანი = ან
    await expect(visible(page)).toHaveCount(free + paid);
    await chip(page, 'price', 'free').click();
    await expect(visible(page)).toHaveCount(paid);
  });

  test('„მეტი ფილტრი“ ხსნის დამალულ ჯგუფებს და ისინი მთავართან ერთად მუშაობს', async ({ page }) => {
    await page.goto('/games/');
    const all = await facets(page);
    const more = page.locator('[data-more]');
    await expect(more).toHaveAttribute('aria-expanded', 'false');
    await more.click();
    await expect(more).toHaveAttribute('aria-expanded', 'true');
    await expect(more).toContainText('ნაკლები ფილტრი');
    await expect(chip(page, 'genre', 'Horror')).toBeVisible();

    await chip(page, 'status', 'released').click();
    await expect(visible(page)).toHaveCount(all.filter((f) => has(f, 'status', 'released')).length);
    await chip(page, 'price', 'free').click(); // ჯგუფებს შორის = და
    await expect(visible(page)).toHaveCount(all.filter((f) => has(f, 'status', 'released') && has(f, 'price', 'free')).length);
    await chip(page, 'developer', 'Anti-Gaming Studio').click();
    await expect(visible(page)).toHaveCount(1);
    await expect(visible(page).first()).toContainText('They');
  });

  test('შეუთავსებელი არჩევანი: ცარიელი შედეგის შეტყობინება და გასუფთავება', async ({ page }) => {
    await page.goto('/games/');
    const all = await facets(page);
    await page.locator('[data-more]').click();
    await chip(page, 'status', 'prototype').click();
    await chip(page, 'price', 'free').click();
    await expect(visible(page)).toHaveCount(0);
    await expect(page.getByText('ამ ფილტრებით ვერაფერი მოიძებნა')).toBeVisible();
    await page.getByRole('button', { name: 'ფილტრების მოხსნა' }).click();
    await expect(visible(page)).toHaveCount(all.length);
    await expect(page).toHaveURL(/\/games\/$/);
  });

  test('ბმულით გაზიარებული ფილტრი იხსნება ჩართული, დამალული პანელიც', async ({ page }) => {
    await page.goto('/games/?price=paid&genre=Stealth');
    await expect(visible(page)).toHaveCount(1);
    await expect(visible(page).first()).toContainText('Sunrise');
    await expect(chip(page, 'genre', 'Stealth')).toBeVisible();
    await expect(chip(page, 'genre', 'Stealth')).toHaveAttribute('aria-pressed', 'true');
    await page.locator('[data-more]').click();
    await expect(chip(page, 'genre', 'Stealth')).toBeHidden();
    await expect(page.locator('[data-more]')).toContainText('(1)');
  });

  test('მისამართში ჩაწერილი უცნობი მნიშვნელობა არაფერს ტეხს', async ({ page }) => {
    await page.goto('/games/?price=%3Cscript%3E&foo=bar');
    await expect(visible(page)).toHaveCount((await facets(page)).length);
  });

  test('ფილტრი კლავიატურითაც მუშაობს', async ({ page }) => {
    await page.goto('/games/');
    const free = (await facets(page)).filter((f) => has(f, 'price', 'free')).length;
    await chip(page, 'price', 'free').focus();
    await page.keyboard.press('Enter');
    await expect(visible(page)).toHaveCount(free);
  });
});

test.describe('სტუდიების ფილტრები', () => {
  test('ფორმა და თემა', async ({ page }) => {
    await page.goto('/studios/');
    const all = await facets(page, '#studios');
    const cards = visible(page, '#studios');
    expect(all.length).toBeGreaterThan(1);
    await expect(cards).toHaveCount(all.length);

    await chip(page, 'focus', 'ინდი').click();
    await expect(cards).toHaveCount(all.filter((f) => has(f, 'focus', 'ინდი')).length);
    await expect(page).toHaveURL(/focus=/);
    await expect(cards.first()).toContainText('Anti-Gaming Studio');

    await page.locator('[data-more]').click();
    await chip(page, 'kind', 'solo').click(); // ჯგუფებს შორის = და
    await expect(cards).toHaveCount(all.filter((f) => has(f, 'focus', 'ინდი') && has(f, 'kind', 'solo')).length);
    await chip(page, 'focus', 'ინდი').click();
    await expect(cards).toHaveCount(all.filter((f) => has(f, 'kind', 'solo')).length);
  });

  test('სტუდიის გვერდის თემა სიაში იმავე ფილტრით გადადის', async ({ page }) => {
    await page.goto('/studios/anti-gaming-studio/');
    await page.locator('a.tag', { hasText: 'ინდი' }).click();
    await expect(page).toHaveURL(/\/studios\/\?focus=/);
    await expect(chip(page, 'focus', 'ინდი')).toHaveAttribute('aria-pressed', 'true');
  });
});
