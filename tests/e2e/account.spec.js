import { test, expect } from '@playwright/test';
import { mockSupabase, review, profile, USER, XSS } from './mock.js';

test.describe('შესვლა', () => {
  test('ელფოსტით: იგზავნება ბმული და ჩანს დასტური', async ({ page }) => {
    const calls = await mockSupabase(page);
    await page.goto('/login/');
    await expect(page.getByRole('button', { name: 'შესვლა Google-ით' })).toBeVisible();
    await page.locator('#email').fill('new@example.test');
    await page.getByRole('button', { name: 'გამომიგზავნე ბმული' }).click();
    await expect(page.getByText('ბმული გამოგზავნილია. შეამოწმე ელფოსტა.')).toBeVisible();
    const otp = calls.find((c) => c.path?.endsWith('/otp'));
    expect(otp.body.email).toBe('new@example.test');
  });

  test('არასწორი ელფოსტა ფორმას არ აგზავნის', async ({ page }) => {
    const calls = await mockSupabase(page);
    await page.goto('/login/');
    await page.locator('#email').fill('arasworia');
    await page.getByRole('button', { name: 'გამომიგზავნე ბმული' }).click();
    await page.waitForTimeout(200);
    expect(calls.filter((c) => c.path?.endsWith('/otp'))).toEqual([]);
  });

  test('სერვერის შეცდომაზე ჩანს გასაგები შეტყობინება', async ({ page }) => {
    await mockSupabase(page, { fail: { otp: true } });
    await page.goto('/login/');
    await page.locator('#email').fill('new@example.test');
    await page.getByRole('button', { name: 'გამომიგზავნე ბმული' }).click();
    await expect(page.getByText(/ბმული ვერ გაიგზავნა/)).toBeVisible();
  });

  test('შესული წევრი პირდაპირ პროფილზე გადადის', async ({ page }) => {
    await mockSupabase(page, { signedIn: true, db: { profile_stats: [profile()] } });
    await page.goto('/login/');
    await expect(page).toHaveURL(/\/profile\/$/);
  });
});

test.describe('პროფილი', () => {
  const db = {
    profile_stats: [profile(), profile({ id: 'other-id', username: 'gamer_one', display_name: 'გეიმერი', points: 80, reviews: 10, helpful: 10, bio: null })],
    user_badges: [{ user_id: USER.id, badge: 'first_review' }, { user_id: USER.id, badge: 'unknown_future_badge' }],
    review_feed: [review({ user_id: USER.id, game_slug: 'sunrise' })],
  };

  test('სტუმარი საკუთარ პროფილზე ვერ შედის: გადადის შესვლაზე', async ({ page }) => {
    await mockSupabase(page, { db });
    await page.goto('/profile/');
    await expect(page).toHaveURL(/\/login\/$/);
  });

  test('საკუთარი პროფილი: დონე, ქულები, ბეჯები, რევიუები, რედაქტირება', async ({ page }) => {
    await mockSupabase(page, { signedIn: true, db });
    await page.goto('/profile/');
    await expect(page.locator('h1')).toHaveText('ტესტერი');
    await expect(page.locator('[data-level]')).toHaveText('მოთამაშე'); // 30 ქულა = მე-2 დონე
    await expect(page.locator('[data-level-n]')).toHaveText('2');
    await expect(page.locator('[data-points]')).toHaveText('30 ქულა');
    await expect(page.locator('[data-next]')).toHaveText('შემდეგ დონემდე: 45 ქულა (მიმომხილველი)');
    await expect(page.locator('[data-badges]')).toContainText('პირველი რევიუ');
    await expect(page.locator('[data-badges]')).toContainText('unknown_future_badge');
    await expect(page.locator('[data-profile] [data-reviews] a')).toHaveAttribute('href', '/games/sunrise/');
    await expect(page.locator('#username')).toHaveValue('tester');
  });

  test('რედაქტირება აგზავნის მხოლოდ ნებადართულ ველებს', async ({ page }) => {
    const calls = await mockSupabase(page, { signedIn: true, db });
    await page.goto('/profile/');
    await page.locator('#display_name').fill(' ახალი სახელი ');
    await page.locator('#username').fill('new_name');
    await page.locator('#bio').fill('');
    await page.getByRole('button', { name: 'შენახვა' }).click();
    await expect(page.getByText('შენახულია.')).toBeVisible();
    const patch = calls.find((c) => c.table === 'profiles' && c.method === 'PATCH');
    expect(patch.body).toEqual({ display_name: 'ახალი სახელი', username: 'new_name', bio: null });
    expect(patch.query.id).toBe(`eq.${USER.id}`);
  });

  test('დაკავებული სახელი: გასაგები შეცდომა', async ({ page }) => {
    await mockSupabase(page, { signedIn: true, db, fail: { profiles: { status: 409, code: '23505', message: 'duplicate' } } });
    await page.goto('/profile/');
    await page.locator('#username').fill('gamer_one');
    await page.getByRole('button', { name: 'შენახვა' }).click();
    await expect(page.getByText('ეს მომხმარებლის სახელი დაკავებულია.')).toBeVisible();
  });

  test('სხვისი პროფილი: ჩანს ყველასთვის, რედაქტირების გარეშე', async ({ page }) => {
    await mockSupabase(page, { db });
    await page.goto('/profile/?u=gamer_one');
    await expect(page.locator('h1')).toHaveText('გეიმერი');
    await expect(page.locator('[data-level]')).toHaveText('მიმომხილველი');
    await expect(page.locator('[data-own]')).toBeHidden();
    await expect(page.getByText('ბეჯები ჯერ არ არის.')).toBeVisible();
  });

  test('არარსებული პროფილი', async ({ page }) => {
    await mockSupabase(page, { db });
    await page.goto('/profile/?u=nobody');
    await expect(page.getByText('ასეთი პროფილი ვერ მოიძებნა.')).toBeVisible();
  });

  test('პროფილის ტექსტი კოდად არ სრულდება (XSS)', async ({ page }) => {
    await mockSupabase(page, { db: { profile_stats: [profile({ username: 'evil', display_name: XSS, bio: XSS })], review_feed: [review({ user_id: USER.id, body: XSS })] } });
    await page.goto('/profile/?u=evil');
    await expect(page.locator('h1')).toContainText('<img');
    expect(await page.locator('[data-profile] img, [data-profile] script').count()).toBe(0);
    expect(await page.evaluate(() => window.__xss)).toBeUndefined();
  });

  test('ანგარიშის წაშლა: ითხოვს დადასტურებას; უარზე არაფერი იშლება', async ({ page }) => {
    const calls = await mockSupabase(page, { signedIn: true, db });
    await page.goto('/profile/');
    page.once('dialog', (d) => d.dismiss());
    await page.getByRole('button', { name: 'ანგარიშის წაშლა' }).click();
    await page.waitForTimeout(200);
    expect(calls.filter((c) => c.table === 'rpc/delete_my_account')).toEqual([]);

    page.once('dialog', (d) => d.accept());
    await page.evaluate(() => sessionStorage.setItem('__signed_out', '1'));
    await page.getByRole('button', { name: 'ანგარიშის წაშლა' }).click();
    await expect(page).toHaveURL(/\/login\/$/);
    expect(calls.filter((c) => c.table === 'rpc/delete_my_account')).toHaveLength(1);
  });

  test('გასვლა', async ({ page }) => {
    await mockSupabase(page, { signedIn: true, db });
    await page.goto('/profile/');
    await page.evaluate(() => sessionStorage.setItem('__signed_out', '1'));
    await page.getByRole('button', { name: 'გასვლა' }).click();
    await expect(page).toHaveURL(/\/login\/$/);
    await expect(page.locator('#email')).toBeVisible();
  });
});
