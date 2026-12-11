import { test, expect } from '@playwright/test';
import { mockSupabase, profile } from './mock.js';

// Discord-ით შესვლა და შესვლის შემდეგ დაბრუნება იმ გვერდზე, საიდანაც მოვიდა (QA 2.8, 4.7).
// ბრაუზერის ტესტებში PUBLIC_AUTH_PROVIDERS = "google,discord" (playwright.config.js).

const authorize = (page) => page.waitForRequest((r) => r.url().includes('/auth/v1/authorize'));

test.describe('Discord-ით შესვლა', () => {
  test('ღილაკი ჩანს Google-ის გვერდით: სახელი, ლოგო, ფოკუსი; Supabase-ის Discord-ის გვერდზე გადადის', async ({ page }) => {
    await mockSupabase(page);
    await page.goto('/login/');
    const btn = page.getByRole('button', { name: 'შესვლა Discord-ით' });
    await expect(btn).toBeVisible();
    await expect(page.getByRole('button', { name: 'შესვლა Google-ით' })).toBeVisible();
    await expect(btn.locator('svg')).toHaveAttribute('aria-hidden', 'true');
    await expect(page.getByText('ან შედი Google-ით ან Discord-ით')).toBeVisible();
    // .gb-ს კუთხეებს clip-path ჭრის: კონტური შიგნით უნდა იყოს (outline-offset: -4px), როგორც საიტის სხვა ღილაკებზე.
    await btn.focus();
    await page.keyboard.press('Shift+Tab');
    await page.keyboard.press('Tab');
    expect(await btn.evaluate((el) => [el.matches(':focus-visible'), getComputedStyle(el).outlineOffset, getComputedStyle(el).outlineStyle])).toEqual([true, '-4px', 'solid']);
    const [req] = await Promise.all([authorize(page), btn.click()]);
    const u = new URL(req.url());
    expect(u.searchParams.get('provider')).toBe('discord');
    expect(u.searchParams.get('redirect_to')).toMatch(/\/profile\/$/);
  });

  test('Discord-მა შესვლა ვერ დაასრულა (მაგ. ელფოსტა დაუდასტურებელია): ჩანს ახსნა, არა „ბმული ვადაგასულია“', async ({ page }) => {
    await mockSupabase(page);
    await page.goto('/profile/?error=server_error&error_code=unexpected_failure&error_description=Error+getting+user+email+from+external+provider');
    await expect(page).toHaveURL(/\/login\/$/);
    await expect(page.locator('[data-provider-error]')).toBeVisible();
    await expect(page.locator('[data-provider-error]')).toContainText('Discord');
    await expect(page.locator('[data-link-error]')).toBeHidden();
    await expect(page.locator('#email')).toBeVisible();
  });

  test('სახელის გარეშე ანგარიში (Discord-მა სახელი არ მოგვცა): შესვლის შემდეგ ზედა ზოლში მომხმარებლის სახელი ჩანს', async ({ page }) => {
    await mockSupabase(page, { signedIn: true, db: { profile_stats: [profile({ display_name: null })] } });
    await page.goto('/login/?next=%2Fgames%2Fhellven%2F');
    await expect(page).toHaveURL(/\/games\/hellven\/$/);
    await expect(page.locator('[data-auth]')).toContainText(profile().username);
  });
});

test.describe('შესვლის შემდეგ დაბრუნება', () => {
  test('თამაშის გვერდი → ზედა „შესვლა“ → მეილის ბმული იმავე გვერდზე ბრუნდება', async ({ page }) => {
    const calls = await mockSupabase(page);
    await page.goto('/games/hellven/');
    const link = page.locator('[data-auth]').getByRole('link', { name: 'შესვლა' });
    await expect(link).toHaveAttribute('href', '/login/?next=%2Fgames%2Fhellven%2F');
    await link.click();
    await expect(page).toHaveURL(/\/login\/\?next=%2Fgames%2Fhellven%2F$/);
    await page.locator('#email').fill('new@example.test');
    await page.getByRole('button', { name: 'გამომიგზავნე ბმული' }).click();
    await expect(page.getByText('ბმული გამოგზავნილია. შეამოწმე ელფოსტა.')).toBeVisible();
    const otp = calls.find((c) => c.path?.endsWith('/otp'));
    expect(new URL(otp.query.redirect_to).pathname + new URL(otp.query.redirect_to).search).toBe('/login/?next=%2Fgames%2Fhellven%2F');
  });

  test('OAuth-ის ბმულიც იმავე next-ს ატარებს', async ({ page }) => {
    await mockSupabase(page);
    await page.goto('/login/?next=%2Fdev%2F');
    const [req] = await Promise.all([authorize(page), page.getByRole('button', { name: 'შესვლა Discord-ით' }).click()]);
    const back = new URL(new URL(req.url()).searchParams.get('redirect_to'));
    expect(back.pathname + back.search).toBe('/login/?next=%2Fdev%2F');
  });

  test('შესვლის ბმულით დაბრუნებული (სესია უკვე არის) იმ გვერდზე გადადის', async ({ page }) => {
    await mockSupabase(page, { signedIn: true, db: { profile_stats: [profile()] } });
    await page.goto('/login/?next=%2Fgames%2Fhellven%2F%23reviews');
    await expect(page).toHaveURL(/\/games\/hellven\/#reviews$/);
  });

  for (const bad of ['%2F%2Fevil.example', 'https%3A%2F%2Fevil.example%2F', '%2F%5Cevil.example', 'javascript%3Aalert(1)', '%2Flogin%2F']) {
    test(`საეჭვო next (${decodeURIComponent(bad)}) უგულებელყოფილია: პროფილზე`, async ({ page }) => {
      await mockSupabase(page, { signedIn: true, db: { profile_stats: [profile()] } });
      await page.goto(`/login/?next=${bad}`);
      await expect(page).toHaveURL(/^http:\/\/localhost:\d+\/profile\/$/);
    });
  }

  test('რევიუს „შედი ანგარიშში“ (მოგვიანებით დახატული ბმული) თამაშის გვერდს ატარებს', async ({ page }) => {
    await mockSupabase(page);
    await page.goto('/games/hellven/');
    await page.locator('[data-reviews]').getByRole('link', { name: 'შედი ანგარიშში' }).click();
    await expect(page).toHaveURL(/\/login\/\?next=%2Fgames%2Fhellven%2F$/);
  });

  test('დეველოპერის კაბინეტის სტუმარი: შესვლა → კაბინეტში ბრუნდება (QA 4.7)', async ({ page }) => {
    await mockSupabase(page);
    await page.goto('/dev/');
    await page.locator('[data-guest] a').click();
    await expect(page).toHaveURL(/\/login\/\?next=%2Fdev%2F$/);
  });

  test('გუნდის გვერდი სტუმარს შესვლაზე გადაიყვანს და უკან დაბრუნებას იმახსოვრებს', async ({ page }) => {
    await mockSupabase(page);
    await page.goto('/admin/');
    await expect(page).toHaveURL(/\/login\/\?next=%2Fadmin%2F$/);
  });

  test('შესვლის გვერდის „შესვლა“ ბმული next-ს არ კარგავს და თავის თავს არ იმახსოვრებს', async ({ page }) => {
    await mockSupabase(page);
    await page.goto('/login/?next=%2Fdev%2F');
    await expect(page.locator('[data-auth]').getByRole('link', { name: 'შესვლა' })).toHaveAttribute('href', '/login/?next=%2Fdev%2F');
  });

  test('მთავარი გვერდიდან „შემოგვიერთდი“ ძველებურად პროფილზე მიდის', async ({ page }) => {
    await mockSupabase(page);
    await page.goto('/');
    await expect(page.locator('[data-auth]').getByRole('link', { name: 'შესვლა' })).toHaveAttribute('href', '/login/');
  });

  test('ვადაგასული ბმული next-ით: შეტყობინება ჩანს და next რჩება', async ({ page }) => {
    await mockSupabase(page);
    await page.goto('/login/?next=%2Fdev%2F#error=access_denied&error_code=otp_expired');
    await expect(page.locator('[data-link-error]')).toBeVisible();
    await expect(page).toHaveURL(/\/login\/\?next=%2Fdev%2F$/);
  });
});
