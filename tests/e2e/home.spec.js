import { test, expect } from '@playwright/test';
import { mockSupabase } from './mock.js';

test.beforeEach(async ({ page }) => { await mockSupabase(page, { db: { 'rpc/home_slide_list': [] } }); });

const noOverflow = async (page) => expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
const stats = (page) => page.locator('[data-home-stats] a.stat');
const rows = (page) => page.locator('[data-home-news] a.hrow');

test.describe('მთავარი გვერდი', () => {
  test('ბანერის ოთხი ციფრი ემთხვევა იმას, რაც თავის გვერდზეა', async ({ page }) => {
    await page.goto('/');
    await expect(stats(page)).toHaveCount(4);
    const got = await stats(page).evaluateAll((els) => els.map((a) => ({ n: Number(a.querySelector('b').textContent), label: a.querySelector('span').textContent.trim(), href: a.getAttribute('href') })));
    expect(got.map((s) => s.label)).toEqual(['თამაში', 'სტუდია', 'სიახლე', 'ვაკანსია']);
    for (const s of got) expect(s.n, s.label).toBeGreaterThan(0);
    const count = { 'თამაში': '#games .cell', 'სტუდია': '#studios [data-card]', 'სიახლე': '[data-news-list] [data-row]', 'ვაკანსია': '#jobs [data-facets]' };
    for (const s of got) {
      await page.goto(s.href);
      await expect(page.locator(count[s.label]), s.label).toHaveCount(s.n);
    }
  });

  test('ციფრზე დაჭერა თავის გვერდზე გადადის', async ({ page }) => {
    await page.goto('/');
    await stats(page).nth(1).click();
    await expect(page).toHaveURL(/\/studios\/$/);
  });

  test('სიახლეები: ხუთი ყველაზე ახალი ამბავი; ამბავი თავის გვერდზე იხსნება; კალენდარზე ბმული არის', async ({ page }) => {
    await page.goto('/');
    await expect(rows(page)).toHaveCount(5);
    await expect(page.locator('.main-col .shead a[href$="/calendar/"]')).toBeVisible();
    const title = (await rows(page).first().locator('.ttl').textContent()).trim();
    // იგივე ამბავია, რაც სიახლეების გვერდის დიდი ბარათი.
    await rows(page).first().click();
    await expect(page.locator('h1')).toHaveText(title);
    await page.goto('/news/');
    await expect(page.locator('[data-lead] .ttl')).toHaveText(title);
  });

  test('ამბის დრო ბრაუზერში ითვლება: დღეს საათი, გუშინ „გუშინ“, უფრო ადრე თარიღი', async ({ page }) => {
    await page.goto('/');
    const first = await rows(page).first().locator('[data-when]').evaluate((el) => ({ ...el.dataset }));
    const at = (days) => new Date(Date.parse(`${first.key}T08:00:00Z`) + days * 864e5); // 12:00 საქართველოს დროით
    for (const [days, text] of [[0, first.time], [1, `გუშინ, ${first.time}`], [3, `${first.day}, ${first.time}`]]) {
      await page.clock.setFixedTime(at(days));
      await page.goto('/');
      await expect(rows(page).first().locator('[data-when]')).toHaveText(text);
    }
  });

  test('მიზნის ბარათი: პროცენტი, ზოლი და ვადა', async ({ page }) => {
    await page.clock.setFixedTime(new Date('2027-02-10T10:00:00Z'));
    await page.goto('/');
    const goal = page.locator('.side-col [data-goal]');
    await expect(goal).toBeVisible();
    const pct = (await goal.locator('.pct').textContent()).trim();
    await expect(goal.getByRole('progressbar')).toHaveAttribute('aria-valuenow', pct.replace('%', ''));
    expect(await goal.locator('.fill').evaluate((el) => el.style.width)).toBe(pct);
    if ((await goal.getAttribute('data-recurring')) !== null && (await goal.getAttribute('data-done')) === null) {
      await expect(goal.locator('[data-goal-when]')).toHaveText('· 28 თებერვლამდე · დარჩა 18 დღე');
    }
    await goal.getByRole('link', { name: 'მხარი დაუჭირე' }).click();
    await expect(page).toHaveURL(/\/support\/$/);
  });

  test('თამაშები: ოთხი, ყველაზე მეტი Steam-რევიუთი, კლებადობით', async ({ page }) => {
    await page.goto('/');
    const cards = page.locator('[data-home-games] a.game');
    await expect(cards).toHaveCount(4);
    const totals = (await cards.locator('[data-store-rating]').allTextContents()).map((t) => {
      expect(t).toMatch(/^Steam: \d+% დადებითი · [\d ]+ რევიუ$/);
      return Number(t.match(/· ([\d ]+) რევიუ$/)[1].replace(/ /g, ''));
    });
    expect(totals).toEqual([...totals].sort((a, b) => b - a));
    const name = (await cards.first().locator('.ttl').textContent()).trim();
    await cards.first().click();
    await expect(page.locator('h1')).toHaveText(name);
  });

  test('ქართული თამაშის ზოლი და გვერდითი ბარათი თამაშის გვერდზე მიდის', async ({ page }) => {
    await page.goto('/');
    const promo = page.locator('.promo [data-adbox]');
    await expect(promo).toBeVisible();
    for (const box of [promo, page.locator('.side-col [data-adbox]')]) {
      await expect(box).toBeVisible();
      if ((await box.getAttribute('data-adbox')) === 'house') {
        await expect(box.locator('.adbox-label')).toHaveText('ქართული თამაში');
        expect(await box.evaluate((el) => (el.matches('a') ? el : el.querySelector('a')).getAttribute('href'))).toMatch(/\/games\/[a-z0-9-]+\/$/);
      } else {
        await expect(box.locator('.adbox-label')).toContainText('რეკლამა');
      }
    }
    await promo.click();
    await expect(page.locator('h1')).toBeVisible();
  });

  test('ბოლო ბლოკი შესვლაზე მიდის; გვერდი ეკრანს არ სცდება', async ({ page }) => {
    await page.goto('/');
    await noOverflow(page);
    await expect(page.locator('h1')).toHaveCount(1);
    await page.locator('[data-home-join] a').click();
    await expect(page).toHaveURL(/\/login\/$/);
  });
});
