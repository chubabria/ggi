// მოწვევები: ბმულის დამახსოვრება, გადაცემა შესვლისას, დადასტურება ბაზაში და მოსაწვევი ბლოკი პროფილზე.
import { test, expect } from '@playwright/test';
import { mockSupabase, profile, USER } from './mock.js';

const CODE = '0a1b2c3d4e';
const OTHER_CODE = 'ffffffffff';
const stored = (page) => page.evaluate(() => { try { return JSON.parse(localStorage.getItem('ggi-ref'))?.c ?? null; } catch { return null; } });
const remember = (page, code = CODE) => page.addInitScript((c) => {
  if (!sessionStorage.getItem('__seeded')) { localStorage.setItem('ggi-ref', JSON.stringify({ c, t: Date.now() })); sessionStorage.setItem('__seeded', '1'); }
}, code);
const accepted = (calls) => calls.filter((c) => c.table === 'rpc/accept_invite').map((c) => c.body);
const mine = (over = {}) => [{ code: CODE, invited: 0, active: 0, points: 0, ...over }];

test.describe('მოსაწვევი ბმული: სტუმარი', () => {
  test('კოდი მახსოვრდება, მისამართი სუფთავდება და ბაზას არაფერი ეგზავნება', async ({ page }) => {
    const calls = await mockSupabase(page);
    await page.goto(`/?ref=${CODE}`);
    await expect(page).toHaveURL(/\/$/);
    expect(await stored(page)).toBe(CODE);
    await page.goto('/games/');
    expect(await stored(page)).toBe(CODE);
    expect(accepted(calls)).toEqual([]);
  });

  test('სხვა პარამეტრები და # ადგილზე რჩება', async ({ page }) => {
    await mockSupabase(page);
    await page.goto(`/games/?genre=RPG&ref=${CODE}#top`);
    await expect(page).toHaveURL(/\/games\/\?genre=RPG#top$/);
    expect(await stored(page)).toBe(CODE);
  });

  test('არასწორი კოდი არ მახსოვრდება, მისამართი მაინც სუფთავდება', async ({ page }) => {
    await mockSupabase(page);
    await page.goto('/?ref=%3Cscript%3Ealert(1)%3C%2Fscript%3E');
    await expect(page).toHaveURL(/\/$/);
    expect(await stored(page)).toBeNull();
  });

  test('პირველი მომწვევი რჩება, თუ მერე სხვა ბმულით შემოვა', async ({ page }) => {
    await mockSupabase(page);
    await page.goto(`/?ref=${CODE}`);
    await page.goto(`/news/?ref=${OTHER_CODE}`);
    await expect(page).toHaveURL(/\/news\/$/);
    expect(await stored(page)).toBe(CODE);
  });

  test('შესვლის გვერდი ამბობს, რომ მოწვევით მოვიდა, და კოდი მეილის ბმულს მიჰყვება', async ({ page }) => {
    const calls = await mockSupabase(page);
    await page.goto(`/?ref=${CODE}`);
    await page.goto('/login/');
    await expect(page.locator('[data-invited]')).toContainText('მოწვევით მოხვედი');
    await page.getByLabel('ელფოსტა').fill('new@example.test');
    await page.getByRole('button', { name: 'გამომიგზავნე ბმული' }).click();
    await expect(page.locator('[data-msg]')).toContainText('ბმული გამოგზავნილია. შეამოწმე ელფოსტა.');
    const otp = calls.find((c) => c.path?.endsWith('/otp'));
    expect(otp.query.redirect_to).toMatch(new RegExp(`/profile/\\?ref=${CODE}$`));
  });

  test('Google-ით შესვლისასაც კოდი დასაბრუნებელ მისამართშია', async ({ page }) => {
    await mockSupabase(page);
    await page.goto(`/login/?ref=${CODE}`);
    await expect(page.locator('[data-invited]')).toBeVisible();
    const [req] = await Promise.all([
      page.waitForRequest((r) => r.url().includes('/auth/v1/authorize')),
      page.getByRole('button', { name: 'შესვლა Google-ით' }).click(),
    ]);
    expect(new URL(req.url()).searchParams.get('redirect_to')).toMatch(new RegExp(`/profile/\\?ref=${CODE}$`));
  });

  test('მოწვევის გარეშე შესვლის გვერდი ჩვეულებრივია', async ({ page }) => {
    const calls = await mockSupabase(page);
    await page.goto('/login/');
    await expect(page.locator('[data-invited]')).toBeHidden();
    await page.getByLabel('ელფოსტა').fill('new@example.test');
    await page.getByRole('button', { name: 'გამომიგზავნე ბმული' }).click();
    await expect(page.locator('[data-msg]')).toContainText('ბმული გამოგზავნილია. შეამოწმე ელფოსტა.');
    expect(calls.find((c) => c.path?.endsWith('/otp')).query.redirect_to).toMatch(/\/profile\/$/);
  });
});

test.describe('მოწვევის დადასტურება: შესული წევრი', () => {
  test('დამახსოვრებული კოდი ერთხელ იგზავნება და იშლება', async ({ page }) => {
    await remember(page);
    const calls = await mockSupabase(page, { signedIn: true, db: { 'rpc/accept_invite': 'ok', profile_stats: [profile()] } });
    await page.goto('/');
    await expect.poll(() => accepted(calls)).toEqual([{ code: CODE }]);
    await expect.poll(() => stored(page)).toBeNull();
    await page.goto('/games/');
    await page.goto('/news/');
    await expect(page.locator('h1')).toBeVisible();
    expect(accepted(calls)).toEqual([{ code: CODE }]);
  });

  test('მეილის ბმულით სხვა ბრაუზერში დაბრუნებული: კოდი მისამართიდან მოდის', async ({ page }) => {
    const calls = await mockSupabase(page, { signedIn: true, db: { 'rpc/accept_invite': 'ok', 'rpc/my_invites': mine(), profile_stats: [profile()] } });
    await page.goto(`/profile/?ref=${CODE}`);
    await expect.poll(() => accepted(calls)).toEqual([{ code: CODE }]);
    await expect(page).toHaveURL(/\/profile\/$/);
    await expect.poll(() => stored(page)).toBeNull();
  });

  test('ბაზის უარი („ძველი ანგარიში“, „საკუთარი ბმული“) კოდს მაინც შლის: მეორედ არ ვკითხავთ', async ({ page }) => {
    for (const answer of ['old', 'self', 'already', 'unknown']) {
      await page.goto('about:blank');
      const calls = await mockSupabase(page, { signedIn: true, db: { 'rpc/accept_invite': answer, profile_stats: [profile()] } });
      await page.goto(`/?ref=${CODE}`);
      await expect.poll(() => accepted(calls), answer).toEqual([{ code: CODE }]);
      await expect.poll(() => stored(page), answer).toBeNull();
      await page.unrouteAll({ behavior: 'ignoreErrors' });
    }
  });

  test('ქსელის ან ბაზის შეცდომაზე კოდი რჩება და შემდეგ გვერდზე ისევ ვცდით', async ({ page }) => {
    await remember(page);
    const calls = await mockSupabase(page, { signedIn: true, db: { profile_stats: [profile()] }, fail: { 'rpc/accept_invite': { status: 500, message: 'boom' } } });
    await page.goto('/');
    await expect.poll(() => accepted(calls).length).toBe(1);
    expect(await stored(page)).toBe(CODE);
    await page.goto('/games/');
    await expect.poll(() => accepted(calls).length).toBe(2);
    expect(await stored(page)).toBe(CODE);
  });

  test('კოდის გარეშე ბაზას არაფერი ეგზავნება', async ({ page }) => {
    const calls = await mockSupabase(page, { signedIn: true, db: { profile_stats: [profile()] } });
    await page.goto('/');
    await expect(page.locator('.me-points')).toBeVisible();
    expect(accepted(calls)).toEqual([]);
  });
});

test.describe('მოსაწვევი ბლოკი პროფილზე', () => {
  test('ჩანს საკუთარი ბმული და შედეგი; ბმული მთავარ გვერდზე მიდის', async ({ page, baseURL }) => {
    await mockSupabase(page, { signedIn: true, db: { 'rpc/my_invites': mine({ invited: 3, active: 2, points: 20 }), profile_stats: [profile()] } });
    await page.goto('/profile/');
    const box = page.locator('[data-invite]');
    await expect(box.getByRole('heading', { name: 'მოიწვიე მეგობარი' })).toBeVisible();
    await expect(box.getByLabel('მოსაწვევი ბმული')).toHaveValue(`${baseURL}/?ref=${CODE}`);
    await expect(box.locator('[data-invite-stats]')).toHaveText('შენი ბმულით დარეგისტრირდა: 3 · ჩაერთო: 2 · მოგიტანა 20 ქულა');
    await expect(box).toContainText('+10 ქულას მიიღებ');
  });

  test('ჯერ არავინ მოსულა', async ({ page }) => {
    await mockSupabase(page, { signedIn: true, db: { 'rpc/my_invites': mine(), profile_stats: [profile()] } });
    await page.goto('/profile/');
    await expect(page.locator('[data-invite-stats]')).toHaveText('შენი ბმულით ჯერ არავინ დარეგისტრირებულა.');
  });

  test('„კოპირება“ ბმულს ბუფერში დებს და ამას ამბობს', async ({ page, context, baseURL }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    await mockSupabase(page, { signedIn: true, db: { 'rpc/my_invites': mine(), profile_stats: [profile()] } });
    await page.goto('/profile/');
    await page.getByRole('button', { name: 'კოპირება' }).click();
    await expect(page.locator('[data-copy-msg]')).toHaveText('ბმული დაკოპირდა.');
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(`${baseURL}/?ref=${CODE}`);
  });

  test('თუ ბუფერი მიუწვდომელია, ბმული მოინიშნება და ჩანს ახსნა', async ({ page }) => {
    await page.addInitScript(() => { Object.defineProperty(navigator, 'clipboard', { value: { writeText: () => Promise.reject(new Error('denied')) } }); });
    await mockSupabase(page, { signedIn: true, db: { 'rpc/my_invites': mine(), profile_stats: [profile()] } });
    await page.goto('/profile/');
    await page.getByRole('button', { name: 'კოპირება' }).click();
    await expect(page.locator('[data-copy-msg]')).toHaveText('ვერ დაკოპირდა: მონიშნე ბმული და დააკოპირე ხელით.');
    expect(await page.locator('[data-invite-link]').evaluate((el) => el.selectionEnd - el.selectionStart)).toBeGreaterThan(20);
  });

  test('სხვის პროფილზე მოსაწვევი ბლოკი არ ჩანს და მისი კოდი არ იკითხება', async ({ page }) => {
    const calls = await mockSupabase(page, {
      signedIn: true,
      db: { 'rpc/my_invites': mine(), profile_stats: [profile(), profile({ id: 'other-id', username: 'gamer_one', display_name: 'გეიმერი' })] },
    });
    await page.goto('/profile/?u=gamer_one');
    await expect(page.locator('h1')).toHaveText('გეიმერი');
    await expect(page.locator('[data-invite]')).toBeHidden();
    expect(calls.filter((c) => c.table === 'rpc/my_invites')).toEqual([]);
  });

  test('თუ ბაზა კოდს არ აბრუნებს, ბლოკი დამალულია და პროფილი მაინც მუშაობს', async ({ page }) => {
    await mockSupabase(page, { signedIn: true, db: { profile_stats: [profile()] }, fail: { 'rpc/my_invites': { status: 500, message: 'boom' } } });
    await page.goto('/profile/');
    await expect(page.locator('[data-edit]')).toBeVisible();
    await expect(page.locator('[data-invite]')).toBeHidden();
  });

  test('ბლოკი ეკრანს არ სცდება', async ({ page }) => {
    await mockSupabase(page, { signedIn: true, db: { 'rpc/my_invites': mine({ invited: 12345, active: 9999 }), profile_stats: [profile()] } });
    await page.goto('/profile/');
    await expect(page.locator('[data-invite]')).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
  });
});

test('წესების გვერდზე წერია, რაზე ირიცხება მოწვევის ქულა', async ({ page }) => {
  await mockSupabase(page);
  await page.goto('/how-we-work/#points');
  const rowText = page.getByRole('row', { name: /მოწვეული მეგობარი/ });
  await expect(rowText).toContainText('+10');
  await expect(page.getByRole('main')).toContainText('მოწვევაზე ქულა მხოლოდ რეგისტრაციით არ ირიცხება');
});
