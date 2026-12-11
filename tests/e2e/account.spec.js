import { test, expect } from '@playwright/test';
import { mockSupabase, review, profile, USER, XSS, ROLLED } from './mock.js';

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

  test('🎲 სახელს ველში სვამს, ყოველ დაჭერაზე ახალს; ინახება მხოლოდ „შენახვა“-ზე', async ({ page }) => {
    const calls = await mockSupabase(page, { signedIn: true, db });
    await page.goto('/profile/');
    const input = page.locator('#display_name');
    await expect(input).toHaveValue('ტესტერი');
    const dice = page.getByRole('button', { name: 'შემთხვევითი სახელი' });
    await dice.click();
    await expect(input).toHaveValue(ROLLED[0]);
    await dice.click();
    await expect(input).toHaveValue(ROLLED[1]);
    expect(calls.filter((c) => c.table === 'rpc/roll_name')).toHaveLength(2);
    expect(calls.find((c) => c.table === 'profiles')).toBeUndefined(); // ჯერ არაფერი შენახულა
    await page.getByRole('button', { name: 'შენახვა' }).click();
    await expect(page.getByText('შენახულია.')).toBeVisible();
    const patch = calls.find((c) => c.table === 'profiles' && c.method === 'PATCH');
    expect(patch.body.display_name).toBe(ROLLED[1]);
  });

  test('🎲 შეცდომაზე სახელი არ იცვლება და ჩანს ახსნა', async ({ page }) => {
    await mockSupabase(page, { signedIn: true, db, fail: { 'rpc/roll_name': { status: 400, message: 'failed' } } });
    await page.goto('/profile/');
    await expect(page.locator('#display_name')).toHaveValue('ტესტერი');
    await page.getByRole('button', { name: 'შემთხვევითი სახელი' }).click();
    await expect(page.getByText('ახალი სახელი ვერ მივიღეთ. სცადე თავიდან.')).toBeVisible();
    await expect(page.locator('#display_name')).toHaveValue('ტესტერი');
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

test.describe('პროფილი: ავატარი და ბეჯების ბარათები', () => {
  const db = {
    profile_stats: [profile(), profile({ id: 'other-id', username: 'gamer_one', display_name: 'გეიმერი', points: 80, reviews: 10, helpful: 10, bio: null })],
    user_badges: [{ user_id: USER.id, badge: 'first_review' }, { user_id: USER.id, badge: 'unknown_future_badge' }],
  };

  test('ავატარი: ზოგადი ნიშანი, რგოლი დონის პროგრესით და დონის ნომერი; სურათი არ იტვირთება', async ({ page }) => {
    await mockSupabase(page, { signedIn: true, db });
    await page.goto('/profile/');
    await expect(page.locator('h1')).toHaveText('ტესტერი');
    const ava = page.locator('.ava');
    await expect(ava).toBeVisible();
    await expect(ava).toHaveAttribute('aria-hidden', 'true');
    await expect(ava.locator('.ava-lvl')).toHaveAttribute('data-n', '2');
    // 30 ქულა: მე-2 დონე 25-დან იწყება, მე-3 75-ზე: (30-25)/50 = 10%
    expect(await ava.locator('[data-level-ring]').evaluate((el) => el.style.getPropertyValue('--p'))).toBe('10%');
    expect(await page.locator('[data-profile] img').count()).toBe(0);
  });

  test('ყველა ბეჯი ბარათად: მიღებული წინ, დანარჩენი დაკეტილი, მთვლელით', async ({ page }) => {
    await mockSupabase(page, { signedIn: true, db });
    await page.goto('/profile/');
    const cards = page.locator('[data-badges] .bcard');
    await expect(cards).toHaveCount(7); // ექვსი ცნობილი + ერთი უცნობი, ბაზიდან მოსული
    await expect(page.locator('[data-badge-count]')).toHaveText('2 / 7');
    await expect(page.locator('[data-badges] .bcard.got')).toHaveCount(2);
    await expect(cards.nth(0)).toContainText('პირველი რევიუ');
    await expect(cards.nth(0)).toContainText('დაწერა პირველი რევიუ');
    await expect(cards.nth(1)).toContainText('unknown_future_badge');
    await expect(cards.nth(2)).toContainText('ჯერ არ არის მიღებული');
    await expect(page.getByText('ბეჯები ჯერ არ არის.')).toBeHidden();
  });

  test('ბეჯის გარეშე: წარწერა და ყველა ბარათი დაკეტილი; ეკრანს არ სცდება', async ({ page }) => {
    await mockSupabase(page, { db });
    await page.goto('/profile/?u=gamer_one');
    await expect(page.getByText('ბეჯები ჯერ არ არის.')).toBeVisible();
    await expect(page.locator('[data-badges] .bcard')).toHaveCount(6);
    await expect(page.locator('[data-badges] .bcard.got')).toHaveCount(0);
    await expect(page.locator('[data-badge-count]')).toHaveText('0 / 6');
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow).toBeLessThanOrEqual(1);
  });
});

test.describe('პროფილი: ქულების წყაროები, ჩანართები, თავის ღილაკები', () => {
  const OWN = {
    profile_stats: [profile({ points: 100 }), profile({ id: 'other-id', username: 'gamer_one', display_name: 'გეიმერი', points: 80, reviews: 2, helpful: 1, bio: null })],
    point_awards: [{ user_id: USER.id, points: 10 }, { user_id: 'other-id', points: 5 }],
    activity: [{ user_id: USER.id, points: 2 }, { user_id: USER.id, points: 1 }],
    game_claims: [{ user_id: USER.id, game_slug: 'sunrise', status: 'approved' }, { user_id: USER.id, game_slug: 'hellven', status: 'pending' }],
    'rpc/my_reports': [{ status: 'useful' }, { status: 'new' }],
    'rpc/my_invites': [{ code: 'abcdefgh', invited: 2, active: 1 }],
  };
  const srcRows = (page) => page.locator('[data-sources] li').evaluateAll((els) => els.map((el) => el.innerText.replace(/\s+/g, ' ').trim()));

  test('საკუთარი: ყველა წყარო ცალკე, დარჩენილი პოსტების მოწონებებია', async ({ page }) => {
    const calls = await mockSupabase(page, { signedIn: true, db: OWN });
    await page.goto('/profile/');
    await expect(page.getByRole('heading', { name: 'საიდან მოვიდა ქულები' })).toBeVisible();
    await expect(page.locator('[data-sources] li')).toHaveCount(8);
    const rows = await srcRows(page);
    expect(rows[0]).toBe('მოწონებები პოსტებზე · 17 × 1 +17'); // 100 − (15+15+15+15+10+10+3)
    expect(rows).toEqual(expect.arrayContaining(['რევიუები · 3 × 5 +15', '„სასარგებლოა“ · 5 × 3 +15', 'თამაშის ფლობა · 1 × 15 +15',
      'ტესტირება · 1 × 15 +15', 'მოწვევა · 1 × 10 +10', 'გუნდისგან · ხელით დარიცხული +10', 'აქტივობა · ყურება, კითხვა, შემოსვლა +3']));
    expect(calls.filter((c) => c.table === 'rpc/my_invites')).toHaveLength(1); // ბლოკი და წყაროები ერთ პასუხს იყენებს
    await expect(page.locator('[data-invite-stats]')).toContainText('ჩაერთო: 1');
    await page.getByRole('link', { name: 'ქულების წესები →' }).click();
    await expect(page).toHaveURL(/\/how-we-work\/#points$/);
  });

  test('სხვისი: მხოლოდ საჯარო წყაროები, დანარჩენი „სხვა“; პირადი ცხრილები არ იკითხება', async ({ page }) => {
    const calls = await mockSupabase(page, { signedIn: true, db: OWN });
    await page.goto('/profile/?u=gamer_one');
    await expect(page.locator('[data-sources] li')).toHaveCount(4);
    expect(await srcRows(page)).toEqual(['სხვა · პირადი აქტივობა: ჩანს მხოლოდ ჯამი +62', 'რევიუები · 2 × 5 +10', 'გუნდისგან · ხელით დარიცხული +5', '„სასარგებლოა“ · 1 × 3 +3']);
    expect(calls.filter((c) => ['activity', 'game_claims', 'rpc/my_reports', 'rpc/my_invites'].includes(c.table))).toEqual([]);
  });

  test('ქულის გარეშე: წარწერა', async ({ page }) => {
    await mockSupabase(page, { db: { profile_stats: [profile({ username: 'zero', points: 0, reviews: 0, helpful: 0 })] } });
    await page.goto('/profile/?u=zero');
    await expect(page.locator('[data-sources]')).toHaveText('ქულები ჯერ არ არის.');
  });

  test('ჩანართები: რევიუები ჯერ, პოსტებზე გადართვა თაგვით და კლავიატურით', async ({ page }) => {
    const post = { id: '11111111-1111-4111-8111-111111111111', kind: 'talk', title: 'სათაური', body: 'ტექსტი პოსტისთვის', game_slug: null,
      username: 'tester', display_name: 'ტესტერი', created_at: '2026-12-01T10:00:00Z', likes: 0, comments: 0, liked: false };
    await mockSupabase(page, { signedIn: true, db: { ...OWN, review_feed: [review({ user_id: USER.id })], 'rpc/post_feed': [post] } });
    await page.goto('/profile/');
    const group = page.getByRole('group', { name: 'აქტივობა' });
    const rev = group.getByRole('button', { name: /რევიუები/ });
    const pos = group.getByRole('button', { name: /პოსტები/ });
    await expect(rev).toHaveAttribute('aria-pressed', 'true');
    await expect(rev).toContainText('1');
    await expect(pos).toContainText('1');
    await expect(page.locator('[data-reviews] .review')).toBeVisible();
    await expect(page.locator('[data-posts-box]')).toBeHidden();
    await pos.click();
    await expect(pos).toHaveAttribute('aria-pressed', 'true');
    await expect(rev).toHaveAttribute('aria-pressed', 'false');
    await expect(page.locator('[data-posts-box] .post-card')).toBeVisible();
    await expect(page.locator('[data-reviews]')).toBeHidden();
    await rev.focus();
    await page.keyboard.press('Enter');
    await expect(page.locator('[data-reviews] .review')).toBeVisible();
  });

  test('პოსტის გარეშე: პოსტების ჩანართზე წარწერა', async ({ page }) => {
    await mockSupabase(page, { signedIn: true, db: OWN });
    await page.goto('/profile/');
    await page.getByRole('group', { name: 'აქტივობა' }).getByRole('button', { name: /პოსტები/ }).click();
    await expect(page.getByText('პოსტები ჯერ არ არის.')).toBeVisible();
    await expect(page.locator('[data-posts-box]')).toBeHidden();
  });

  test('თავის ღილაკები: რედაქტირება ფორმაზე გადადის; მხოლოდ საკუთარზე ჩანს', async ({ page }) => {
    await mockSupabase(page, { signedIn: true, db: OWN });
    await page.goto('/profile/');
    const head = page.locator('[data-head-own]');
    await expect(head).toBeVisible();
    await expect(head.getByRole('button', { name: 'გასვლა' })).toBeVisible();
    await head.getByRole('link', { name: 'პროფილის რედაქტირება' }).click();
    await expect(page).toHaveURL(/\/profile\/#edit$/);
    await expect(page.locator('#edit')).toBeInViewport();
    await page.goto('/profile/?u=gamer_one');
    await expect(page.locator('h1')).toHaveText('გეიმერი');
    await expect(page.locator('[data-head-own]')).toBeHidden();
  });
});

test('პროფილი: რევიუს გარეშე და პოსტით პოსტების ჩანართი იხსნება', async ({ page }) => {
  const post = { id: '11111111-1111-4111-8111-111111111111', kind: 'talk', title: 'სათაური', body: 'ტექსტი', game_slug: null,
    username: 'tester', display_name: 'ტესტერი', created_at: '2026-12-01T10:00:00Z', likes: 0, comments: 0, liked: false };
  await mockSupabase(page, { signedIn: true, db: { profile_stats: [profile()], 'rpc/post_feed': [post] } });
  await page.goto('/profile/');
  await expect(page.getByRole('group', { name: 'აქტივობა' }).getByRole('button', { name: /პოსტები/ })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('[data-posts-box] .post-card')).toBeVisible();
});

test.describe('პროფილი: დონის ნიშანი და ციფრების ფილები', () => {
  const tiles = (page) => page.locator('.stats .panel:visible').evaluateAll((els) => els.map((el) => el.innerText.replace(/\s+/g, ' ').trim()));

  test('საკუთარი: დონის ნიშანი და სამი ფილა, მოწვეულით', async ({ page }) => {
    await mockSupabase(page, { signedIn: true, db: { profile_stats: [profile()], 'rpc/my_invites': [{ code: 'abcdefgh', invited: 4, active: 1 }] } });
    await page.goto('/profile/');
    await expect(page.locator('[data-level-chip]')).toHaveText('დონე 2 · მოთამაშე');
    await expect(page.locator('[data-invited-tile]')).toBeVisible();
    expect(await tiles(page)).toEqual(['3 რევიუ', '5 „სასარგებლოა“', '4 მოწვეული']);
  });

  test('სხვისი: მოწვეულის ფილა არ ჩანს (ბაზა სხვისას არ აჩვენებს)', async ({ page }) => {
    await mockSupabase(page, { db: { profile_stats: [profile({ username: 'gamer_one', points: 80 })] } });
    await page.goto('/profile/?u=gamer_one');
    await expect(page.locator('[data-level-chip]')).toHaveText('დონე 3 · მიმომხილველი');
    await expect(page.locator('[data-invited-tile]')).toBeHidden();
    expect(await tiles(page)).toEqual(['3 რევიუ', '5 „სასარგებლოა“']);
  });

  test('მოწვევის პასუხი ვერ მოვიდა: ფილა არ ჩანს', async ({ page }) => {
    await mockSupabase(page, { signedIn: true, db: { profile_stats: [profile()] }, fail: { 'rpc/my_invites': { status: 500, message: 'boom' } } });
    await page.goto('/profile/');
    await expect(page.locator('[data-edit]')).toBeVisible();
    await expect(page.locator('[data-invited-tile]')).toBeHidden();
  });
});
