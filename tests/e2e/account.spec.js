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
    expect(otp.body.gotrue_meta_security.captcha_token).toMatch(/^captcha-token-/);
    expect(await page.evaluate(() => window.__captcha.sitekey)).toBe('test-site-key');
  });

  test('ქეფჩა: გვერდის გახსნაზე Cloudflare-ს არაფერი ეგზავნება, ფორმასთან შეხებისას ჩნდება', async ({ page }) => {
    await mockSupabase(page);
    const hits = [];
    page.on('request', (r) => { if (r.url().includes('challenges.cloudflare.com')) hits.push(r.url()); });
    await page.goto('/login/');
    await expect(page.locator('#email')).toBeVisible();
    await page.waitForTimeout(300);
    expect(hits).toEqual([]);
    await expect(page.locator('[data-captcha]')).toBeHidden();
    await page.locator('#email').focus();
    await expect(page.locator('[data-captcha]')).toHaveText('captcha');
    expect(hits).toHaveLength(1);
  });

  test('ქეფჩა: ყოველ გაგზავნაზე ახალი გასაღები მიდის', async ({ page }) => {
    const calls = await mockSupabase(page);
    await page.goto('/login/');
    for (const mail of ['a@example.test', 'b@example.test']) {
      await page.locator('#email').fill(mail);
      await page.getByRole('button', { name: 'გამომიგზავნე ბმული' }).click();
      await expect.poll(() => calls.filter((c) => c.path?.endsWith('/otp')).length).toBe(mail[0] === 'a' ? 1 : 2);
      await expect(page.getByRole('button', { name: 'გამომიგზავნე ბმული' })).toBeEnabled();
    }
    const tokens = calls.filter((c) => c.path?.endsWith('/otp')).map((c) => c.body.gotrue_meta_security.captcha_token);
    expect(new Set(tokens).size).toBe(2);
  });

  test('ქეფჩა: თუ Cloudflare დაბლოკილია, მეილი არ იგზავნება და ჩანს ახსნა', async ({ page }) => {
    const calls = await mockSupabase(page, { captcha: 'blocked' });
    await page.goto('/login/');
    await page.locator('#email').fill('new@example.test');
    await page.getByRole('button', { name: 'გამომიგზავნე ბმული' }).click();
    await expect(page.getByText(/შემოწმება ვერ გაიარა/)).toBeVisible();
    await expect(page.getByRole('button', { name: 'გამომიგზავნე ბმული' })).toBeEnabled();
    expect(calls.filter((c) => c.path?.endsWith('/otp'))).toEqual([]);
  });

  test('ქეფჩა: თუ შემოწმება არ მთავრდება, მეილი არ იგზავნება', async ({ page }) => {
    const calls = await mockSupabase(page, { captcha: 'stuck' });
    await page.addInitScript(() => { window.GGI_CAPTCHA_MS = 300; });
    await page.goto('/login/');
    await page.locator('#email').fill('new@example.test');
    await page.getByRole('button', { name: 'გამომიგზავნე ბმული' }).click();
    await expect(page.getByText(/შემოწმება ვერ გაიარა/)).toBeVisible();
    expect(calls.filter((c) => c.path?.endsWith('/otp'))).toEqual([]);
  });

  test('Google-ით შესვლა: ღილაკი Supabase-ის Google-ის გვერდზე გადადის და პროფილზე ბრუნდება', async ({ page }) => {
    await mockSupabase(page);
    await page.goto('/login/');
    await expect(page.getByText('ან ელფოსტით')).toBeVisible();
    const [req] = await Promise.all([
      page.waitForRequest((r) => r.url().includes('/auth/v1/authorize')),
      page.getByRole('button', { name: 'შესვლა Google-ით' }).click(),
    ]);
    const u = new URL(req.url());
    expect(u.searchParams.get('provider')).toBe('google');
    expect(u.searchParams.get('redirect_to')).toMatch(/\/profile\/$/);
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

  // QA 2.4: ლიმიტზე (429) „შეამოწმე მისამართი“ შეცდომაში შეიყვანდა.
  test('ლიმიტი (429): ამბობს, რომ დაელოდოს; სხვა შეცდომაზე მისამართის შემოწმებას ურჩევს', async ({ page }) => {
    await mockSupabase(page, { fail: { otp: 429 } });
    await page.goto('/login/');
    await page.locator('#email').fill('new@example.test');
    await page.getByRole('button', { name: 'გამომიგზავნე ბმული' }).click();
    await expect(page.locator('[data-msg]')).toContainText('დაელოდე ერთი წუთი');
    await expect(page.locator('[data-msg]')).not.toContainText('შეამოწმე მისამართი');
    await expect(page.getByRole('button', { name: 'გამომიგზავნე ბმული' })).toBeEnabled();
  });
  test('სხვა შეცდომა (500): მისამართის შემოწმებას ურჩევს', async ({ page }) => {
    await mockSupabase(page, { fail: { otp: 500 } });
    await page.goto('/login/');
    await page.locator('#email').fill('new@example.test');
    await page.getByRole('button', { name: 'გამომიგზავნე ბმული' }).click();
    await expect(page.locator('[data-msg]')).toContainText('შეამოწმე მისამართი');
  });

  // QA 2.2: ვადაგასული ან მეორედ გახსნილი ბმული უხმოდ შესვლის გვერდზე აბრუნებდა.
  test('ვადაგასული ბმული: შესვლის გვერდი ხსნის, რა მოხდა, და მისამართი სუფთავდება', async ({ page }) => {
    await mockSupabase(page);
    await page.goto('/profile/#error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid+or+has+expired');
    await expect(page).toHaveURL(/\/login\/$/);
    await expect(page.getByRole('alert')).toContainText('ვადაგასულია ან უკვე გამოყენებულია');
    await expect(page.locator('#email')).toBeVisible();
    await page.reload();
    await expect(page.locator('[data-link-error]')).toBeHidden();
  });
  test('ჩვეულებრივ შესვლის გვერდზე ეს შეტყობინება არ ჩანს', async ({ page }) => {
    await mockSupabase(page);
    await page.goto('/login/');
    await expect(page.locator('[data-on]')).toBeVisible();
    await expect(page.locator('[data-link-error]')).toBeHidden();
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
    await expect(page.locator('[data-profile] [data-reviews] a')).toHaveText('Sunrise'); // სახელი კატალოგიდან, არა მისამართის ნაწილი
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

  // QA 2.5: რევიუებში თამაშის სახელის ნაცვლად მისამართის ნაწილი ჩანდა; პოსტებს თამაშის ნიშანი აკლდა.
  test('რევიუ და პოსტი თამაშს სახელით აჩვენებს', async ({ page }) => {
    const post = { id: '11111111-1111-4111-8111-111111111111', kind: 'talk', title: 'სათაური', body: 'ტექსტი პოსტისთვის', game_slug: 'hellven',
      username: 'tester', display_name: 'ტესტერი', created_at: '2026-12-01T10:00:00Z', likes: 0, comments: 0, liked: false };
    await mockSupabase(page, { signedIn: true, db: { ...db, review_feed: [review({ user_id: USER.id, game_slug: 'hellven' })], 'rpc/post_feed': [post] } });
    await page.goto('/profile/');
    await expect(page.locator('[data-profile] [data-reviews] a')).toHaveText('Hellven');
    await expect(page.locator('[data-profile] [data-reviews] a')).toHaveAttribute('href', '/games/hellven/');
    await expect(page.locator('[data-profile] [data-posts] [data-game="hellven"]')).toHaveText('Hellven');
  });

  // QA 2.1: Chrome-ს ქართული თარიღები არ აქვს; თარიღს საიტი თვითონ წერს.
  test('გაწევრიანების თარიღი ქართულად წერია', async ({ page }) => {
    await mockSupabase(page, { signedIn: true, db: { ...db, profile_stats: [profile({ created_at: '2026-12-09T12:00:00Z' })] } });
    await page.goto('/profile/');
    await expect(page.locator('[data-handle]')).toHaveText('@tester · წევრია 9 დეკემბერი, 2026-დან');
  });

  // QA 2.6: ბაზის შეცდომაზე „ასეთი პროფილი ვერ მოიძებნა“ ეწერა.
  test('ბაზა არ პასუხობს: ამბობს, რომ ვერ ჩაიტვირთა, და არა რომ პროფილი არ არსებობს', async ({ page }) => {
    await mockSupabase(page, { signedIn: true, db, fail: { 'get/profile_stats': true } });
    await page.goto('/profile/?u=gamer_one');
    await expect(page.locator('[data-state]')).toContainText('ვერ ჩაიტვირთა');
    await expect(page.locator('[data-view]')).toBeHidden();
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
