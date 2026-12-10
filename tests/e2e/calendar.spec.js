// გამოსვლების კალენდარი (/calendar/) და მისი ბმულები სიახლეებიდან და მთავარი გვერდიდან.
import { test, expect } from '@playwright/test';
import { mockSupabase } from './mock.js';

test.beforeEach(async ({ page }) => { await mockSupabase(page); });

test('კალენდარი: თამაშები თვეების მიხედვით, ბარათი Steam-ზე გადადის', async ({ page }) => {
  await page.goto('/calendar/');
  await expect(page.locator('h1')).toHaveText('თამაშების გამოსვლები');
  const cards = page.locator('[data-release]');
  expect(await cards.count()).toBeGreaterThan(5);
  // ყველა ბარათი გარე ბმულია Steam-ის თამაშის გვერდზე და ახალ ჩანართში იხსნება.
  const bad = await cards.evaluateAll((els) => els.filter((e) => !/^https:\/\/store\.steampowered\.com\/app\/\d+\/$/.test(e.getAttribute('href')) || e.target !== '_blank' || !e.rel.includes('noopener')).length);
  expect(bad).toBe(0);
  // თვის სექციები დროის მიხედვითაა დალაგებული; თვის ღილაკი თავის სექციაზე ჩამოდის.
  const months = await page.locator('[data-month]').evaluateAll((els) => els.map((e) => e.dataset.month).filter((m) => m !== 'recent'));
  expect(months).toEqual([...months].sort());
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
});

test('სიახლეებიდან და მთავარი გვერდიდან კალენდარზე ბმული მიდის', async ({ page }) => {
  await page.goto('/news/');
  await page.locator('[data-calendar-link]').click();
  await expect(page).toHaveURL(/\/calendar\/$/);
  await page.goto('/');
  await expect(page.locator('[data-home-news] a.hrow').first()).toBeVisible();
  await expect(page.locator('a[href$="/calendar/"]').first()).toBeVisible();
});

test('ვრცელი ამბავი: თამაშის ბმული და წყაროს ღილაკი ტექსტის ბოლოს', async ({ page }) => {
  await page.goto('/news/');
  await page.locator('[data-news-list] [data-row]:visible').first().click();
  const links = page.locator('[data-news-links] a');
  expect(await links.count()).toBeGreaterThan(0);
  expect(await links.evaluateAll((els) => els.every((e) => e.target === '_blank' && e.rel.includes('noopener') && e.href.startsWith('https://')))).toBe(true);
});
