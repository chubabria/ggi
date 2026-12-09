import { test, expect } from '@playwright/test';
import { mockSupabase } from './mock.js';

test.beforeEach(async ({ page }) => { await mockSupabase(page); });

// მოსალოდნელი რიცხვები გვერდიდან ითვლება (data-topic), რომ ტესტი ახალ ამბებზე არ გატყდეს.
const topics = (page) => page.locator('[data-news-list] [data-topic]').evaluateAll((els) => els.map((e) => e.dataset.topic));
const visible = (page) => page.locator('[data-news-list] [data-topic]:visible');
const tab = (page, key) => page.locator(`[data-tab="${key}"]`);

test.describe('სიახლეების ჩანართები', () => {
  test('თავიდან ყველა ამბავი ჩანს; ჩანართზე რიცხვი ემთხვევა', async ({ page }) => {
    await page.goto('/news/');
    const all = await topics(page);
    await expect(visible(page)).toHaveCount(all.length);
    await expect(tab(page, 'all')).toHaveAttribute('aria-pressed', 'true');
    for (const key of ['georgia', 'world', 'release', 'piracy']) {
      await expect(tab(page, key).locator('.chip-n')).toHaveText(String(all.filter((t) => t === key).length));
    }
  });

  test('ჩანართი მხოლოდ თავის თემას აჩვენებს და მისამართში იწერება', async ({ page }) => {
    await page.goto('/news/');
    const all = await topics(page);
    for (const key of ['georgia', 'world', 'release', 'piracy']) {
      await tab(page, key).click();
      const n = all.filter((t) => t === key).length;
      await expect(visible(page)).toHaveCount(n);
      await expect(tab(page, key)).toHaveAttribute('aria-pressed', 'true');
      await expect(tab(page, 'all')).toHaveAttribute('aria-pressed', 'false');
      await expect(page).toHaveURL(new RegExp(`#${key}$`));
      await expect(page.locator('[data-tab-empty]')).toBeVisible({ visible: n === 0 });
    }
    await tab(page, 'all').click();
    await expect(visible(page)).toHaveCount(all.length);
    await expect(page).not.toHaveURL(/#/);
  });

  test('პირატობის ჩანართი ბმულით იხსნება და წესს აჩვენებს', async ({ page }) => {
    await page.goto('/news/#piracy');
    await expect(tab(page, 'piracy')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('[data-tab-note="piracy"]')).toBeVisible();
    await expect(page.locator('[data-tab-note="piracy"]')).toContainText('ჩამოსატვირთ ბმულებს');
    for (const t of await visible(page).evaluateAll((els) => els.map((e) => e.dataset.topic))) expect(t).toBe('piracy');
    await tab(page, 'world').click();
    await expect(page.locator('[data-tab-note="piracy"]')).toBeHidden();
  });
});
