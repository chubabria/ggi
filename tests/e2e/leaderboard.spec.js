// ლიდერბორდის გვერდი: რას ხედავს სტუმარი და წევრი, რა იგზავნება ბაზაში, პერიოდის გადართვა.
import { test, expect } from '@playwright/test';
import { mockSupabase, USER, OTHER, XSS } from './mock.js';

const row = (place, username, points, over = {}) => ({ place, id: `${String(place).padStart(8, '0')}-0000-4000-8000-00000000000${place % 10}`, username, display_name: null, points, ...over });
const ALL = [
  row(1, 'gamer_one', 1250, { id: OTHER.id, display_name: 'გეიმერი' }),
  row(2, 'tester', 310, { id: USER.id, display_name: 'ტესტერი' }),
  row(3, 'nika', 80),
  row(4, 'last_one', 5),
];
const MONTH = [row(1, 'nika', 22), row(2, 'tester', 7, { id: USER.id, display_name: 'ტესტერი' })];
const db = (over = {}) => ({
  'rpc/leaderboard': (b) => (b.period === 'month' ? MONTH : ALL),
  'rpc/my_place': (b) => (b.period === 'month' ? [{ place: 2, points: 7, members: 2 }] : [{ place: 2, points: 310, members: 4 }]),
  ...over,
});
const asked = (calls, fn) => calls.filter((c) => c.table === `rpc/${fn}`).map((c) => c.body);
const cells = (page) => page.locator('[data-rows] tr').evaluateAll((trs) => trs.map((tr) => [...tr.cells].map((td) => td.innerText.replace(/\s+/g, ' ').trim())));

test.describe('ლიდერბორდი: სტუმარი', () => {
  test('ჯერ ამ თვის სია იხსნება: ადგილი, წევრი და ქულა', async ({ page }) => {
    const calls = await mockSupabase(page, { db: db() });
    await page.goto('/leaderboard/');
    await expect(page.getByRole('heading', { level: 1, name: 'ლიდერბორდი' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'ამ თვეში' })).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('[data-rows] tr')).toHaveCount(2);
    expect(await cells(page)).toEqual([['1', 'nika', '22'], ['2', 'ტესტერი @tester', '7']]);
    await expect(page.getByRole('columnheader', { name: 'დონე' })).toBeHidden();
    await expect(page.locator('[data-note]')).toContainText('თბილისის დროით');
    expect(asked(calls, 'leaderboard')).toEqual([{ period: 'month', lim: 50 }]);
    expect(asked(calls, 'my_place')).toEqual([]); // სტუმარზე საკუთარ ადგილს არ ვკითხულობთ
  });

  test('სტუმარს ეუბნება, რომ სიაში მოსახვედრად შესვლაა საჭირო', async ({ page }) => {
    await mockSupabase(page, { db: db() });
    await page.goto('/leaderboard/');
    await expect(page.locator('[data-me]')).toContainText('სიაში მოსახვედრად');
    // წინადადება ერთ ხაზად იკითხება: ბმული ტექსტის შუაშია და არა ცალკე სტრიქონზე.
    expect(await page.locator('[data-me]').evaluate((el) => [getComputedStyle(el).display, getComputedStyle(el.querySelector('a')).display])).toEqual(['block', 'inline']);
    await page.locator('[data-me]').getByRole('link', { name: 'შედი ანგარიშში' }).click();
    await expect(page).toHaveURL(/\/login\/\?next=%2Fleaderboard%2F$/);
  });

  test('„ყველა დროის“: სხვა სია, დონის სვეტი, მისამართი იცვლება და ბმულით იხსნება', async ({ page }) => {
    const calls = await mockSupabase(page, { db: db() });
    await page.goto('/leaderboard/');
    await page.getByRole('button', { name: 'ყველა დროის' }).click();
    await expect(page.locator('[data-rows] tr')).toHaveCount(4);
    expect(await cells(page)).toEqual([
      ['1', 'გეიმერი @gamer_one', 'ლეგენდა', '1 250'],
      ['2', 'ტესტერი @tester', 'ვეტერანი', '310'],
      ['3', 'nika', 'მიმომხილველი', '80'],
      ['4', 'last_one', 'ახალბედა', '5'],
    ]);
    await expect(page.getByRole('button', { name: 'ყველა დროის' })).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByRole('button', { name: 'ამ თვეში' })).toHaveAttribute('aria-pressed', 'false');
    await expect(page.locator('[data-note]')).toBeHidden();
    await expect(page).toHaveURL(/\/leaderboard\/\?p=all$/);
    expect(asked(calls, 'leaderboard').map((b) => b.period)).toEqual(['month', 'all']);

    await page.reload();
    await expect(page.getByRole('button', { name: 'ყველა დროის' })).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('[data-rows] tr')).toHaveCount(4);
    await page.getByRole('button', { name: 'ამ თვეში' }).click();
    await expect(page).toHaveURL(/\/leaderboard\/$/);
    await expect(page.locator('[data-rows] tr')).toHaveCount(2);
  });

  test('უცნობი პერიოდი მისამართში ამ თვის სიას ხსნის', async ({ page }) => {
    const calls = await mockSupabase(page, { db: db() });
    await page.goto('/leaderboard/?p=year%27%3Bdrop');
    await expect(page.locator('[data-rows] tr')).toHaveCount(2);
    expect(asked(calls, 'leaderboard')).toEqual([{ period: 'month', lim: 50 }]);
  });

  test('წევრის სახელი პროფილზე გადადის', async ({ page }) => {
    await mockSupabase(page, { db: db() });
    await page.goto('/leaderboard/?p=all');
    await page.getByRole('link', { name: 'გეიმერი' }).click();
    await expect(page).toHaveURL(/\/profile\/\?u=gamer_one$/);
  });

  test('პირველი სამი ადგილი გამოყოფილია', async ({ page }) => {
    await mockSupabase(page, { db: db() });
    await page.goto('/leaderboard/?p=all');
    await expect(page.locator('[data-rows] tr.top')).toHaveCount(3);
    await expect(page.locator('[data-rows] tr').nth(3)).not.toHaveClass(/top/);
  });

  test('ცარიელი თვე: გასაგები წარწერა, ცხრილის გარეშე', async ({ page }) => {
    await mockSupabase(page, { db: db({ 'rpc/leaderboard': [] }) });
    await page.goto('/leaderboard/');
    await expect(page.locator('[data-state]')).toHaveText('ამ თვეში ჯერ არავის დაუგროვებია ქულა. იყავი პირველი.');
    await expect(page.locator('[data-table]')).toBeHidden();
    await page.getByRole('button', { name: 'ყველა დროის' }).click();
    await expect(page.locator('[data-state]')).toHaveText('ჯერ არავის აქვს ქულა.');
  });

  test('ბაზის შეცდომაზე ჩანს შეტყობინება და არა ცარიელი ცხრილი', async ({ page }) => {
    await mockSupabase(page, { db: db(), fail: { 'rpc/leaderboard': { status: 500, message: 'boom' } } });
    await page.goto('/leaderboard/');
    await expect(page.locator('[data-state]')).toHaveText('სია ვერ ჩაიტვირთა. სცადე გვერდის განახლება.');
    await expect(page.locator('[data-table]')).toBeHidden();
  });

  test('წევრის სახელში ჩაწერილი კოდი ტექსტად ჩანს და არ ეშვება', async ({ page }) => {
    await mockSupabase(page, { db: db({ 'rpc/leaderboard': [row(1, 'bad_actor', 9, { display_name: XSS })] }) });
    await page.goto('/leaderboard/');
    await expect(page.locator('[data-rows] tr')).toHaveCount(1);
    await expect(page.locator('[data-rows] td.who a')).toHaveText(XSS);
    expect(await page.evaluate(() => window.__xss)).toBeUndefined();
    expect(await page.locator('[data-rows] img, [data-rows] script').count()).toBe(0);
  });

  test('კლავიატურით გადართვა', async ({ page }) => {
    await mockSupabase(page, { db: db() });
    await page.goto('/leaderboard/');
    await expect(page.locator('[data-rows] tr')).toHaveCount(2);
    await page.getByRole('button', { name: 'ყველა დროის' }).focus();
    await page.keyboard.press('Enter');
    await expect(page.locator('[data-rows] tr')).toHaveCount(4);
  });

  test('ცხრილი ეკრანს არ სცდება გრძელი სახელითაც', async ({ page }) => {
    await mockSupabase(page, { db: db({ 'rpc/leaderboard': [row(1, 'a'.repeat(24), 123456, { display_name: 'ძალიანგრძელისახელიერთსიტყვადრომელიცარიშლება' })] }) });
    await page.goto('/leaderboard/?p=all');
    await expect(page.locator('[data-rows] tr')).toHaveCount(1);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow).toBeLessThanOrEqual(1);
  });
});

test.describe('ლიდერბორდი: შესული წევრი', () => {
  test('ხედავს თავის ადგილს და თავისი სტრიქონი გამოყოფილია', async ({ page }) => {
    const calls = await mockSupabase(page, { signedIn: true, db: db() });
    await page.goto('/leaderboard/');
    await expect(page.locator('[data-me]')).toHaveText('შენი ადგილი: 2 (2 წევრიდან) · 7 ქულა ამ თვეში.');
    await expect(page.locator('[data-rows] tr.self')).toHaveCount(1);
    await expect(page.locator('[data-rows] tr.self td.who a')).toHaveText('ტესტერი');
    expect(asked(calls, 'my_place')).toEqual([{ period: 'month' }]);
    await page.getByRole('button', { name: 'ყველა დროის' }).click();
    await expect(page.locator('[data-me]')).toHaveText('შენი ადგილი: 2 (4 წევრიდან) · 310 ქულა.');
    expect(asked(calls, 'my_place')).toEqual([{ period: 'month' }, { period: 'all' }]);
  });

  test('ქულის გარეშე წევრს ეუბნება, საიდან დაიწყოს', async ({ page }) => {
    await mockSupabase(page, { signedIn: true, db: db({ 'rpc/my_place': [] }) });
    await page.goto('/leaderboard/');
    await expect(page.locator('[data-me]')).toContainText('ამ თვეში ჯერ ქულა არ გაქვს.');
    await page.locator('[data-me]').getByRole('link', { name: 'ნახე, რაზე გროვდება' }).click();
    await expect(page).toHaveURL(/\/how-we-work\/#points$/);
  });

  test('საკუთარი ადგილის შეცდომა სიას არ მალავს', async ({ page }) => {
    await mockSupabase(page, { signedIn: true, db: db(), fail: { 'rpc/my_place': { status: 500, message: 'boom' } } });
    await page.goto('/leaderboard/');
    await expect(page.locator('[data-rows] tr')).toHaveCount(2);
    await expect(page.locator('[data-me]')).toHaveText('შენი ადგილი ვერ წავიკითხეთ.');
  });

  test('სწრაფად გადართვისას ბოლოს არჩეული პერიოდი რჩება', async ({ page }) => {
    await mockSupabase(page, { signedIn: true, db: db() });
    await page.goto('/leaderboard/');
    await expect(page.locator('[data-rows] tr')).toHaveCount(2);
    await page.getByRole('button', { name: 'ყველა დროის' }).click();
    await page.getByRole('button', { name: 'ამ თვეში' }).click();
    await page.getByRole('button', { name: 'ყველა დროის' }).click();
    await expect(page.locator('[data-rows] tr')).toHaveCount(4);
    await expect(page.locator('[data-me]')).toContainText('4 წევრიდან');
    await page.waitForTimeout(300);
    await expect(page.locator('[data-rows] tr')).toHaveCount(4);
  });
});

test.describe('ლიდერბორდის ბმულები', () => {
  test('ქვედა ზოლიდან, წესებიდან და პროფილიდან გადადის', async ({ page }) => {
    await mockSupabase(page, { signedIn: true, db: { ...db(), profile_stats: [{ id: USER.id, username: 'tester', display_name: 'ტესტერი', bio: null, created_at: '2026-11-01T10:00:00Z', reviews: 0, helpful: 0, points: 30 }] } });
    await page.goto('/');
    await page.getByRole('contentinfo').getByRole('link', { name: 'ლიდერბორდი' }).click();
    await expect(page).toHaveURL(/\/leaderboard\/$/);
    await page.goto('/how-we-work/');
    await page.getByRole('main').getByRole('link', { name: 'ლიდერბორდზე' }).click();
    await expect(page).toHaveURL(/\/leaderboard\/$/);
    await page.goto('/profile/');
    await page.getByRole('main').getByRole('link', { name: 'ლიდერბორდი →' }).click();
    await expect(page).toHaveURL(/\/leaderboard\/$/);
  });
});

test.describe('ლიდერბორდის კვარცხლბეკი', () => {
  const pods = (page) => page.locator('[data-podium] .pod').evaluateAll((els) => els.map((el) => [el.dataset.rank, el.innerText.replace(/\s+/g, ' ').trim()]));

  test('პირველი სამი ზემოთ ჩანს და პერიოდის გადართვას მიჰყვება; ცხრილში სამივე რჩება', async ({ page }) => {
    await mockSupabase(page, { db: db() });
    await page.goto('/leaderboard/');
    await expect(page.locator('[data-podium] .pod')).toHaveCount(2);
    expect(await pods(page)).toEqual([['1', '1 nika 22'], ['2', '2 ტესტერი 7']]); // თვეში დონე არ ჩანს: თვის ქულით დონე არ ითვლება
    await page.getByRole('button', { name: 'ყველა დროის' }).click();
    await expect(page.locator('[data-podium] .pod')).toHaveCount(3);
    expect(await pods(page)).toEqual([['1', '1 გეიმერი ლეგენდა · დონე 7 1 250'], ['2', '2 ტესტერი ვეტერანი · დონე 5 310'], ['3', '3 nika მიმომხილველი · დონე 3 80']]);
    await expect(page.locator('[data-rows] tr')).toHaveCount(4);
    await page.locator('[data-podium] .pod').first().click();
    await expect(page).toHaveURL(/\/profile\/\?u=gamer_one$/);
  });

  test('ცხრილის დუბლიკატია: ეკრანის მკითხველისა და Tab-ისთვის დამალულია', async ({ page }) => {
    await mockSupabase(page, { db: db() });
    await page.goto('/leaderboard/?p=all');
    await expect(page.locator('[data-podium] .pod')).toHaveCount(3);
    await expect(page.locator('[data-podium]')).toHaveAttribute('aria-hidden', 'true');
    for (const a of await page.locator('[data-podium] a').all()) await expect(a).toHaveAttribute('tabindex', '-1');
  });

  test('ცარიელ სიასა და შეცდომაზე არ ჩანს', async ({ page }) => {
    await mockSupabase(page, { db: db({ 'rpc/leaderboard': [] }) });
    await page.goto('/leaderboard/');
    await expect(page.locator('[data-state]')).toContainText('ჯერ არავის');
    await expect(page.locator('[data-podium]')).toBeHidden();
  });

  test('გრძელი სახელი ეკრანს არ სცდება', async ({ page }) => {
    const long = 'ძალიანგრძელისახელიერთსიტყვადრომელიცარიშლება';
    await mockSupabase(page, { db: db({ 'rpc/leaderboard': [1, 2, 3].map((n) => row(n, 'a'.repeat(24), 1234567, { display_name: long })) }) });
    await page.goto('/leaderboard/?p=all');
    await expect(page.locator('[data-podium] .pod')).toHaveCount(3);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow).toBeLessThanOrEqual(1);
  });
});
