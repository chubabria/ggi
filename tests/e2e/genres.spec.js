// ჟანრები ქართულად (მხოლოდ ჩვენება; მისამართი და მონაცემი ინგლისურად რჩება) და „ფასი ჯერ არ არის“ გამოუსვლელ თამაშზე.
import { test, expect } from '@playwright/test';
import { mockSupabase } from './mock.js';
import { kaCompare } from '../../src/lib/ka.js';

test.beforeEach(async ({ page }) => { await mockSupabase(page); });

const openLists = async (page) => {
  const toggle = page.locator('[data-filters-toggle]');
  if (page.viewportSize().width <= 640 && (await toggle.getAttribute('aria-expanded')) !== 'true') await toggle.click();
};

test('კატალოგი: ჟანრის სია ქართული სახელებით და მათი რიგით; მნიშვნელობა ინგლისური', async ({ page }) => {
  await page.goto('/games/');
  await expect(page.locator('[data-catalog]')).toHaveAttribute('data-ready', '');
  const opts = await page.locator('[data-select="genre"] option').evaluateAll((els) => els.slice(1).map((o) => ({ value: o.value, label: o.textContent })));
  expect(opts).toContainEqual({ value: 'Puzzle', label: 'თავსატეხი' });
  expect(opts).toContainEqual({ value: 'Simulation', label: 'სიმულაცია' });
  expect(opts).toContainEqual({ value: 'Action', label: 'Action' });
  const labels = opts.map((o) => o.label);
  expect(labels).toEqual([...labels].sort(kaCompare));
  // ბარათზე: „დეველოპერი · თავსატეხი“
  await expect(page.locator('.game[href$="/games/blotosis/"] .meta')).toHaveText('NeBITula Games · თავსატეხი');
});

test('ძველი ბმული ?genre=Puzzle მუშაობს; ჩიპი ქართულად, მისამართი ინგლისურად', async ({ page }) => {
  await page.goto('/games/?genre=Puzzle');
  await expect(page.locator('[data-catalog]')).toHaveAttribute('data-ready', '');
  await expect(page.locator('[data-chip="genre"]')).toHaveText('თავსატეხი');
  await expect(page).toHaveURL(/\?genre=Puzzle$/);
  const shown = await page.locator('#games [data-facets]:visible').evaluateAll((els) => els.map((e) => JSON.parse(e.dataset.facets).genre[0]));
  expect(shown.length).toBeGreaterThan(0);
  expect(new Set(shown)).toEqual(new Set(['Puzzle']));
  await openLists(page);
  await expect(page.locator('[data-select="genre"]')).toHaveValue('Puzzle');
  await page.locator('[data-select="genre"]').selectOption({ label: 'სიმულაცია' });
  await expect(page).toHaveURL(/\?genre=Simulation$/);
  await expect(page.locator('[data-chip="genre"]')).toHaveText('სიმულაცია');
});

test('თამაშის გვერდი: ბილიკი და ნიშანი ქართულად, ბილიკის ბმული ინგლისური კოდით', async ({ page }) => {
  await page.goto('/games/blotosis/');
  const crumb = page.locator('.crumbs a').nth(1);
  await expect(crumb).toHaveText('თავსატეხი');
  await expect(crumb).toHaveAttribute('href', /\/games\/\?genre=Puzzle$/);
  await expect(page.locator('.tags .tag', { hasText: 'თავსატეხი' })).toHaveCount(1);
  await expect(page.getByText('Puzzle', { exact: true })).toHaveCount(0);
});

test('გამოუსვლელი ფასიანი თამაში ფასის გარეშე: „ფასი ჯერ არ არის“', async ({ page }) => {
  await page.goto('/games/sunrise/');
  await expect(page.locator('.buy .price')).toHaveText('ფასი ჯერ არ არის');
  await expect(page.locator('.buy')).not.toContainText('ფასიანი');
  await expect(page.locator('.tags .tag', { hasText: 'Stealth' })).toHaveCount(1); // უთარგმნელი ჟანრი ინგლისურად რჩება
});
