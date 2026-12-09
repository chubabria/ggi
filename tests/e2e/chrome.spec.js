// საიტის ჩარჩო: მხარდაჭერის ზოლი თავსა და ძირში, მენიუ ხატულებით, ვიწრო ეკრანის მენიუს ღილაკი.
import { test, expect } from '@playwright/test';
import { mockSupabase, profile, openMenu } from './mock.js';

const menu = (page) => page.getByRole('navigation', { name: 'მთავარი მენიუ' });
const button = (page) => page.locator('[data-nav-toggle]');
const bars = (page) => page.locator('[data-donation]');
const noOverflow = async (page) => expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
const narrow = (page) => page.viewportSize().width <= 720;

test.describe('მხარდაჭერის ზოლი', () => {
  test.beforeEach(async ({ page }) => { await mockSupabase(page); });

  test('თავში და ძირში ჩანს: მიზანი, თანხა, პროცენტი; მთელი ზოლი მხარდაჭერის გვერდზე გადადის', async ({ page }) => {
    await page.goto('/games/');
    await expect(bars(page)).toHaveCount(2);
    const top = bars(page).first();
    await expect(top).toBeVisible();
    await expect(top).toHaveAttribute('href', /\/support\/$/);
    await expect(top).toHaveAccessibleName(/^მხარდაჭერა: .+, შეგროვდა .+ \/ .+ \(\d+%\).*\. შემოწირე$/);
    await expect(top.locator('[data-don-title]')).not.toBeEmpty();
    await expect(top.locator('[data-don-raised]')).toBeVisible();
    await expect(top.locator('[data-don-pct]')).toHaveText(/^\d{1,3}%$/);
    await expect(top.locator('.don-btn')).toHaveText('შემოწირე');
    // ზოლი ზედა მენიუს ზემოთაა.
    const order = await page.evaluate(() => document.querySelector('[data-donation]').compareDocumentPosition(document.querySelector('header.top')) & Node.DOCUMENT_POSITION_FOLLOWING);
    expect(order).toBeTruthy();
    await expect(page.locator('footer [data-donation]')).toHaveCount(1);
    await page.locator('footer [data-donation]').scrollIntoViewIfNeeded();
    await expect(page.locator('footer [data-donation]')).toBeVisible();

    await top.click();
    await expect(page).toHaveURL(/\/support\/$/);
    await expect(page.locator('h1')).toBeVisible();
  });

  test('ვადა ბრაუზერში ითვლება: ყოველთვიურ მიზანს მიმდინარე თვის ბოლო აქვს', async ({ page }) => {
    await page.clock.setFixedTime(new Date('2027-02-10T10:00:00Z'));
    await page.goto('/');
    const top = bars(page).first();
    test.skip(!(await top.getAttribute('data-recurring') !== null) || (await top.getAttribute('data-done')) !== null, 'პირველი მიზანი ყოველთვიური აღარ არის ან შესრულებულია');
    await expect(top.locator('[data-don-until]')).toHaveText('28 თებერვლამდე');
    await expect(top.locator('[data-don-left]')).toHaveText('· დარჩა 18 დღე');
    await expect(top).toHaveAccessibleName(/ვადა 28 თებერვლამდე, დარჩა 18 დღე\. შემოწირე$/);
    await expect(page.locator('footer [data-don-until]')).toHaveText('28 თებერვლამდე');
  });

  test('თვის ბოლო დღე: „ბოლო დღეა“', async ({ page }) => {
    await page.clock.setFixedTime(new Date('2027-04-30T08:00:00Z'));
    await page.goto('/');
    const top = bars(page).first();
    test.skip(!(await top.getAttribute('data-recurring') !== null) || (await top.getAttribute('data-done')) !== null, 'პირველი მიზანი ყოველთვიური აღარ არის ან შესრულებულია');
    await expect(top.locator('[data-don-until]')).toHaveText('30 აპრილამდე');
    await expect(top.locator('[data-don-left]')).toHaveText('· ბოლო დღეა');
  });

  test('ზოლი ეკრანს არ სცდება და ღილაკი საკმარისად დიდია', async ({ page }) => {
    await page.goto('/');
    await noOverflow(page);
    const box = await bars(page).first().boundingBox();
    expect(box.height).toBeGreaterThanOrEqual(44);
    expect(box.width).toBeLessThanOrEqual(page.viewportSize().width);
  });

  // QA 1.4: ტელეფონზე თარიღი ორ ხაზად ტყდებოდა და ზოლი ზედმეტად მაღალი ხდებოდა.
  for (const width of [412, 375, 320]) {
    test(`ვიწრო ეკრანი ${width}px: ვადა ერთ ხაზზეა და თარიღი ყოველთვის ჩანს`, async ({ page }) => {
      await page.setViewportSize({ width, height: 800 });
      await page.goto('/');
      const bar = bars(page).first();
      await expect(bar.locator('[data-don-until]')).toBeVisible();
      expect((await bar.locator('[data-don-until]').boundingBox()).height).toBeLessThanOrEqual(18);
      expect((await bar.locator('.don-date').boundingBox()).height).toBeLessThanOrEqual(18);
      expect((await bar.boundingBox()).height).toBeLessThanOrEqual(72);
      // „დარჩა N დღე“ ან მთლიანად ჩანს, ან საერთოდ არა: ნახევრად მოჭრილი არ რჩება.
      const cut = await bar.locator('.don-date').evaluate((d) => {
        const box = d.getBoundingClientRect(); const left = d.querySelector('[data-don-left]').getBoundingClientRect();
        const inside = left.top < box.bottom - 1;
        return inside && (left.right > box.right + 1 || left.bottom > box.bottom + 2);
      });
      expect(cut).toBe(false);
      await noOverflow(page);
    });
  }
});

test.describe('მთავარი მენიუ', () => {
  test('ყველა ბმულს ხატულა აქვს; მიმდინარე გვერდი მონიშნულია', async ({ page }) => {
    await mockSupabase(page);
    await page.goto('/studios/');
    await openMenu(page);
    const links = menu(page).getByRole('link');
    const n = await links.count();
    expect(n).toBeGreaterThanOrEqual(7);
    for (let i = 0; i < n; i += 1) {
      await expect(links.nth(i).locator('svg[aria-hidden="true"]')).toHaveCount(1);
      expect((await links.nth(i).innerText()).trim().length).toBeGreaterThan(2);
    }
    await expect(menu(page).locator('[aria-current="page"]')).toHaveCount(1);
    await expect(menu(page).locator('[aria-current="page"]')).toHaveText('სტუდიები');
    // მონიშვნა მხოლოდ ფერი არ არის: ჩარჩო და ფონიც იცვლება.
    const style = await menu(page).locator('[aria-current="page"]').evaluate((e) => getComputedStyle(e).borderTopColor);
    expect(style).not.toBe('rgba(0, 0, 0, 0)');
  });

  test('ფართო ეკრანზე მენიუ ღიაა და ღილაკი არ ჩანს; ვიწროზე ღილაკით იხსნება და იხურება', async ({ page }) => {
    await mockSupabase(page);
    await page.goto('/');
    if (!narrow(page)) {
      await expect(button(page)).toBeHidden();
      await expect(menu(page).getByRole('link', { name: 'თამაშები', exact: true })).toBeVisible();
      return;
    }
    await expect(button(page)).toBeVisible();
    await expect(button(page)).toHaveAttribute('aria-expanded', 'false');
    await expect(button(page)).toHaveAttribute('aria-controls', 'main-menu');
    await expect(page.locator('#main-menu')).toBeHidden();

    await button(page).click();
    await expect(button(page)).toHaveAttribute('aria-expanded', 'true');
    await expect(menu(page).getByRole('link', { name: 'თამაშები', exact: true })).toBeVisible();
    await noOverflow(page);
    const size = await button(page).boundingBox();
    expect(Math.min(size.width, size.height)).toBeGreaterThanOrEqual(44);

    await button(page).click();
    await expect(button(page)).toHaveAttribute('aria-expanded', 'false');
    await expect(page.locator('#main-menu')).toBeHidden();
  });

  test('ვიწრო ეკრანი: Escape მენიუს ხურავს და ფოკუსს ღილაკზე აბრუნებს; ბმული გვერდს ცვლის', async ({ page }) => {
    await mockSupabase(page);
    await page.goto('/');
    test.skip(!narrow(page), 'მხოლოდ ვიწრო ეკრანზე');
    await button(page).focus();
    await page.keyboard.press('Enter');
    await expect(page.locator('#main-menu')).toBeVisible();
    await page.keyboard.press('Tab');
    await expect(menu(page).getByRole('link').first()).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(page.locator('#main-menu')).toBeHidden();
    await expect(button(page)).toBeFocused();

    await button(page).click();
    await menu(page).getByRole('link', { name: 'სტუდიები', exact: true }).click();
    await expect(page).toHaveURL(/\/studios\/$/);
    await expect(button(page)).toHaveAttribute('aria-expanded', 'false'); // ახალ გვერდზე მენიუ დახურულია
  });

  test('შესულ ადმინს „გუნდი“, პროფილი და მენიუს ღილაკი ერთ ხაზზე ეტევა', async ({ page }) => {
    await mockSupabase(page, { signedIn: true, db: { 'rpc/my_rank': 3, profile_stats: [profile()] } });
    await page.goto('/');
    await expect(page.locator('[data-auth] .me')).toBeVisible();
    await expect(page.locator('[data-auth]').getByRole('link', { name: 'გუნდი' })).toBeVisible();
    await noOverflow(page);
    const logo = await page.locator('header.top a.logo').boundingBox();
    const auth = await page.locator('[data-auth]').boundingBox();
    expect(Math.abs((logo.y + logo.height / 2) - (auth.y + auth.height / 2))).toBeLessThan(12); // ერთ ხაზზეა
    expect(auth.x + auth.width).toBeLessThanOrEqual(page.viewportSize().width);
    if (narrow(page)) await expect(button(page)).toBeInViewport();
  });

  test('სტუმარს შესვლის ბმული ყოველთვის უჩანს', async ({ page }) => {
    await mockSupabase(page);
    await page.goto('/studios/');
    const login = page.locator('[data-auth]').getByRole('link', { name: 'შესვლა' });
    await expect(login).toBeVisible();
    await expect(login).toHaveAttribute('href', /\/login\/$/);
  });
});
