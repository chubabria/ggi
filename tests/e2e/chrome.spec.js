// საიტის ჩარჩო: მხარდაჭერის ზოლი თავსა და ძირში, მენიუ ხატულებით, ვიწრო ეკრანის მენიუს ღილაკი.
import { test, expect } from '@playwright/test';
import { mockSupabase, profile, openMenu } from './mock.js';

const menu = (page) => page.getByRole('navigation', { name: 'მთავარი მენიუ' });
const button = (page) => page.locator('[data-nav-toggle]');
const bars = (page) => page.locator('[data-donation]');
const noOverflow = async (page) => expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
const narrow = (page) => page.viewportSize().width < 1200; // ამ სიგანის ქვემოთ მენიუ ღილაკის უკანაა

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

  test('ტელეფონი: გვერდების ზოლი ზედა ნაწილის ქვეშაა, მიმდინარე გვერდი ჩანს და ბმული გვერდს ხსნის', async ({ page }) => {
    await mockSupabase(page);
    await page.goto('/support/');
    const strip = page.getByRole('navigation', { name: 'მთავარი ნავიგაცია' });
    if (page.viewportSize().width > 720) {
      // ფართო ეკრანზე ზოლი არ არის: იქ მენიუ ან მენიუს ღილაკია.
      await expect(page.locator('[data-nav-strip]')).toBeHidden();
      return;
    }
    await expect(strip).toBeVisible();
    // იგივე გვერდები, რაც მენიუში, იმავე რიგით.
    const names = await strip.getByRole('link').allTextContents();
    expect(names.map((t) => t.trim())).toEqual((await page.locator('#main-menu a').allTextContents()).map((t) => t.trim()));
    expect(names.length).toBeGreaterThanOrEqual(7);
    // ზედა ნაწილის პირდაპირ ქვეშ; გვერდი გვერდზე არ ცურდება, ცურდება მხოლოდ ზოლი.
    const [head, box] = [await page.locator('header.top').boundingBox(), await strip.boundingBox()];
    expect(Math.abs(box.y - (head.y + head.height))).toBeLessThanOrEqual(1);
    await noOverflow(page);
    expect(await strip.evaluate((el) => el.scrollWidth > el.clientWidth)).toBe(true);
    // ბოლო ღილაკი („მხარდაჭერა“) მიმდინარეა და მთლიანად ეკრანზეა, თუმცა სიის ბოლოშია.
    const cur = strip.locator('[aria-current="page"]');
    await expect(cur).toHaveCount(1);
    await expect(cur).toHaveText('მხარდაჭერა');
    await expect(cur).toBeInViewport({ ratio: 1 });
    for (const a of await strip.getByRole('link').all()) expect((await a.boundingBox()).height).toBeGreaterThanOrEqual(44);
    // დაჭერა გვერდს ხსნის; იქ უკვე ის ღილაკია მონიშნული.
    await strip.evaluate((el) => { el.scrollLeft = 0; });
    await strip.getByRole('link', { name: 'თამაშები', exact: true }).click();
    await expect(page).toHaveURL(/\/games\/$/);
    await expect(page.getByRole('navigation', { name: 'მთავარი ნავიგაცია' }).locator('[aria-current="page"]')).toHaveText('თამაშები');
    // მენიუს ღილაკი ისევ მუშაობს (ახალი გვერდის სკრიპტი ჩატვირთვის შემდეგ ებმება).
    await page.waitForLoadState('load');
    await button(page).click();
    await expect(page.locator('#main-menu')).toBeVisible();
    await noOverflow(page);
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

  // ზედა ზოლი ერთი ხაზია (ლოგო, მენიუ, შესვლა): მენიუ მეორე ხაზზე არ ჩამოდის, რამდენი ღილაკიც არ უნდა იყოს
  // და რა გრძელი სახელიც არ უნდა ჰქონდეს შესულ წევრს.
  for (const width of [1920, 1440, 1280, 1240, 1200]) {
    for (const tabs of [6, 7, 8, 9]) {
      test(`ფართო ეკრანი ${width}px, ${tabs} ღილაკი: ერთი ხაზი, არაფერი სცდება`, async ({ page }) => {
        await page.setViewportSize({ width, height: 700 });
        await mockSupabase(page, { signedIn: true, db: { 'rpc/my_rank': 3, profile_stats: [profile({ display_name: 'ძალიან გრძელი საჩვენებელი სახელი, ორმოც ასომდე' })] } });
        await page.goto('/studios/');
        await expect(page.locator('[data-auth] .me')).toBeVisible();
        // ღილაკების რაოდენობა საიტზე იცვლება (ვიდეოების ჩანართი ჩნდება, როცა ვიდეო არსებობს): აქ ხელით ვაყენებთ.
        await page.evaluate((n) => {
          const nav = document.querySelector('#main-menu');
          const extra = ['ვიდეოები', 'პოსტები', 'გამომცემლები'];
          while (nav.querySelectorAll('a').length > n && extra.length) {
            const name = extra.shift();
            [...nav.querySelectorAll('a')].find((a) => a.textContent.trim() === name)?.remove();
          }
          document.querySelector('header.top').dataset.tabs = String(nav.querySelectorAll('a').length);
        }, tabs);
        await expect(page.locator('header.top')).toHaveAttribute('data-tabs', String(tabs));
        await expect(button(page)).toBeHidden();
        await noOverflow(page);
        const box = async (sel) => page.locator(sel).boundingBox();
        const [head, logo, nav, auth] = [await box('header.top'), await box('header.top a.logo'), await box('#main-menu'), await box('[data-auth]')];
        const mid = (b) => b.y + b.height / 2;
        expect(head.height).toBeLessThanOrEqual(72);
        expect(Math.abs(mid(logo) - mid(nav))).toBeLessThan(6);
        expect(Math.abs(mid(logo) - mid(auth))).toBeLessThan(6);
        expect(logo.x + logo.width).toBeLessThanOrEqual(nav.x);        // რიგი: ლოგო, მენიუ, შესვლა
        expect(nav.x + nav.width).toBeLessThanOrEqual(auth.x + 1);
        expect(auth.x + auth.width).toBeLessThanOrEqual(head.x + head.width);
        // ყველა ღილაკი ერთ ხაზზეა და მთლიანად ჩანს.
        const tops = await menu(page).getByRole('link').evaluateAll((els) => [...new Set(els.map((e) => Math.round(e.getBoundingClientRect().top)))]);
        expect(tops).toHaveLength(1);
        await expect(page.locator('[data-auth]').getByRole('link', { name: 'გუნდი' })).toBeInViewport({ ratio: 1 });
        await expect(page.locator('[data-auth] .me-points')).toBeInViewport({ ratio: 1 });
        // ხატულები მხოლოდ მაშინ, როცა ეტევა: 8 ღილაკზე არა; 1240px-ზე ვიწროზე არა.
        const icons = await menu(page).locator('svg').first().isVisible();
        expect(icons).toBe(tabs <= 7 && width >= 1240);
        // ლოგოს წარწერა მხოლოდ 6 ღილაკამდე.
        expect(await page.locator('.logo-text').isVisible()).toBe(tabs <= 6 && width >= 1240);
      });
    }
  }

  test('საშუალო ეკრანი (1199px და 800px): მენიუ ღილაკის უკანაა, ლოგოს წარწერა ჩანს', async ({ page }) => {
    for (const width of [1199, 800]) {
      await page.setViewportSize({ width, height: 700 });
      await mockSupabase(page);
      await page.goto('/');
      await expect(button(page)).toBeVisible();
      await expect(page.locator('#main-menu')).toBeHidden();
      await expect(page.locator('.logo-text')).toBeVisible();
      await button(page).click();
      await expect(menu(page).getByRole('link', { name: 'თამაშები', exact: true })).toBeVisible();
      await expect(menu(page).locator('svg').first()).toBeVisible();
      await noOverflow(page);
    }
  });

  test('სტუმარს შესვლის ბმული ყოველთვის უჩანს', async ({ page }) => {
    await mockSupabase(page);
    await page.goto('/studios/');
    const login = page.locator('[data-auth]').getByRole('link', { name: 'შესვლა' });
    await expect(login).toBeVisible();
    await expect(login).toHaveAttribute('href', '/login/?next=%2Fstudios%2F'); // შესვლის შემდეგ აქვე ბრუნდება
  });
});
