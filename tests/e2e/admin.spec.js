// გუნდის გვერდი: ვინ შედის, ვის რა ღილაკი უჩანს და რა იგზავნება ბაზაში.
import { test, expect } from '@playwright/test';
import { mockSupabase, USER, OTHER, XSS } from './mock.js';

const R1 = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const R2 = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const BOSS = '99999999-9999-4999-8999-999999999999';
const db = (rank, over = {}) => ({
  'rpc/my_rank': rank,
  reviews: [
    { id: R1, game_slug: 'hellven', user_id: OTHER.id, rating: 4, body: `კარგია ${XSS}`, status: 'published', created_at: '2026-12-01T10:00:00Z' },
    { id: R2, game_slug: 'sunrise', user_id: OTHER.id, rating: 1, body: 'იყიდეთ იაფი ოქრო ჩემს საიტზე, ბმული პროფილში.', status: 'hidden', created_at: '2026-12-02T10:00:00Z' },
  ],
  profiles: [{ id: OTHER.id, username: 'gamer_one', display_name: 'გეიმერი' }, { id: USER.id, username: 'tester', display_name: 'ტესტერი' }],
  'rpc/staff_users': [
    { id: BOSS, username: 'boss', display_name: 'უფროსი', role: 'super_admin', points: 0, reviews: 0 },
    { id: USER.id, username: 'tester', display_name: 'ტესტერი', role: 'admin', points: 30, reviews: 3 },
    { id: OTHER.id, username: 'gamer_one', display_name: 'გეიმერი', role: 'user', points: 80, reviews: 10 },
  ],
  mod_log: [
    { id: 2, actor_id: USER.id, action: 'points', target_user: OTHER.id, detail: { points: 40, reason: 'ტურნირი' }, created_at: '2026-12-03T10:00:00Z' },
    { id: 1, actor_id: USER.id, action: 'review_hide', target_user: OTHER.id, detail: { reason: 'სპამი' }, created_at: '2026-12-02T11:00:00Z' },
  ],
  ...over,
});
const rpc = (calls, name) => calls.filter((c) => c.table === `rpc/${name}` && c.body && Object.keys(c.body).length).map((c) => c.body);
const userRow = (page, username) => page.locator(`[data-user="${username}"]`);

test.describe('გუნდის გვერდი: წვდომა', () => {
  test('სტუმარი გადადის შესვლაზე', async ({ page }) => {
    await mockSupabase(page);
    await page.goto('/admin/');
    await expect(page).toHaveURL(/\/login\/$/);
  });

  test('ჩვეულებრივი წევრი ვერაფერს ხედავს და ზედა ზოლში ბმული არ აქვს', async ({ page }) => {
    await mockSupabase(page, { signedIn: true, db: db(0) });
    await page.goto('/admin/');
    await expect(page.getByText('ეს გვერდი მხოლოდ GGI-ის გუნდისთვისაა.')).toBeVisible();
    await expect(page.locator('[data-view]')).toBeHidden();
    await expect(page.locator('[data-admin-link]')).toHaveCount(0);
    await expect(page.locator('[data-auth]')).toHaveText('პროფილი0 ქულა'); // ზედმეტი ტექსტის (მაგ. „false“) გარეშე
  });

  test('გუნდის წევრს ზედა ზოლში უჩანს ბმული და გვერდი იხსნება', async ({ page }) => {
    await mockSupabase(page, { signedIn: true, db: db(1) });
    await page.goto('/');
    await page.locator('[data-admin-link]').click();
    await expect(page).toHaveURL(/\/admin\/$/);
    await expect(page.locator('[data-my-role]')).toHaveText('მოდერატორი');
  });
});

test.describe('გუნდის გვერდი: მოდერატორი', () => {
  test('ხედავს რევიუებს, დამალულიც; ტექსტი კოდად არ სრულდება', async ({ page }) => {
    await mockSupabase(page, { signedIn: true, db: db(1) });
    await page.goto('/admin/');
    await expect(page.locator('[data-review]')).toHaveCount(2);
    await expect(page.locator(`[data-review="${R2}"]`)).toContainText('დამალულია');
    await expect(page.locator(`[data-review="${R1}"]`)).toContainText('გეიმერი');
    await expect(page.locator(`[data-review="${R1}"]`)).toContainText('<img src=x');
    expect(await page.evaluate(() => window.__xss)).toBeUndefined();
  });

  test('მალავს მიზეზით და აბრუნებს', async ({ page }) => {
    const calls = await mockSupabase(page, { signedIn: true, db: db(1) });
    await page.goto('/admin/');
    const one = page.locator(`[data-review="${R1}"]`);
    await one.getByLabel('დამალვის მიზეზი').fill('სპამი');
    await one.getByRole('button', { name: 'დამალვა' }).click();
    await expect.poll(() => rpc(calls, 'moderate_review')).toEqual([{ rid: R1, hide: true, reason: 'სპამი' }]);
    await page.locator(`[data-review="${R2}"]`).getByRole('button', { name: 'დაბრუნება' }).click();
    await expect.poll(() => rpc(calls, 'moderate_review')[1]).toEqual({ rid: R2, hide: false, reason: null });
  });

  test('ბაზის უარი გასაგებად ჩანს', async ({ page }) => {
    await mockSupabase(page, { signedIn: true, db: db(1), fail: { 'rpc/moderate_review': { status: 400, code: 'P0001', message: 'reason required' } } });
    await page.goto('/admin/');
    const one = page.locator(`[data-review="${R1}"]`);
    await one.getByRole('button', { name: 'დამალვა' }).click();
    await expect(one.getByText('ჩაწერე მიზეზი (3 სიმბოლოდან).')).toBeVisible();
    await expect(one.getByRole('button', { name: 'დამალვა' })).toBeEnabled();
  });

  test('ქულების, ბეჯების და როლების ღილაკები არ უჩანს; ჟურნალს ხედავს', async ({ page }) => {
    await mockSupabase(page, { signedIn: true, db: db(1) });
    await page.goto('/admin/');
    await expect(page.locator('[data-user]')).toHaveCount(3);
    await expect(page.locator('[data-points-form], [data-badge-row], [data-role-form]')).toHaveCount(0);
    await expect(page.locator('[data-log-row]')).toHaveCount(2);
    await expect(page.locator('[data-log-row="points"]')).toContainText('ტესტერი — ქულა: გეიმერი — +40 (ტურნირი)');
    await expect(page.locator('[data-log-row="review_hide"]')).toContainText('მიზეზი: სპამი');
  });
});

test.describe('გუნდის გვერდი: ადმინი', () => {
  test('არიცხავს ქულას მიზეზით', async ({ page }) => {
    const calls = await mockSupabase(page, { signedIn: true, db: db(2) });
    await page.goto('/admin/');
    const row = userRow(page, 'gamer_one');
    await row.getByLabel('ქულა', { exact: true }).fill('40');
    await row.getByLabel('ქულის მიზეზი').fill('ტურნირის გამარჯვება');
    await row.getByRole('button', { name: 'ქულის დარიცხვა' }).click();
    await expect.poll(() => rpc(calls, 'award_points')).toEqual([{ target: OTHER.id, pts: 40, why: 'ტურნირის გამარჯვება' }]);
  });

  test('ქულა მიზეზის გარეშე არ იგზავნება', async ({ page }) => {
    const calls = await mockSupabase(page, { signedIn: true, db: db(2) });
    await page.goto('/admin/');
    const row = userRow(page, 'gamer_one');
    await row.getByLabel('ქულა', { exact: true }).fill('40');
    await row.getByRole('button', { name: 'ქულის დარიცხვა' }).click();
    await page.waitForTimeout(200);
    expect(rpc(calls, 'award_points')).toEqual([]);
  });

  test('აძლევს და ართმევს ბეჯს', async ({ page }) => {
    const calls = await mockSupabase(page, { signedIn: true, db: db(2) });
    await page.goto('/admin/');
    const row = userRow(page, 'gamer_one');
    await row.getByLabel('ბეჯი').selectOption('tester');
    // მოქმედების შემდეგ სია თავიდან იხატება და არჩევანი ნულდება: ველოდებით ძველი ველის გაქრობას, თორემ არჩევანი იკარგება.
    await row.getByLabel('ბეჯი').evaluate((el) => { el.dataset.old = '1'; });
    await row.getByRole('button', { name: 'ბეჯის მიცემა' }).click();
    await expect.poll(() => rpc(calls, 'set_badge')).toEqual([{ target: OTHER.id, b: 'tester', give: true }]);
    await expect(page.locator('[data-old]')).toHaveCount(0);
    await userRow(page, 'gamer_one').getByLabel('ბეჯი').selectOption('donor');
    await userRow(page, 'gamer_one').getByRole('button', { name: 'ბეჯის წართმევა' }).click();
    await expect.poll(() => rpc(calls, 'set_badge')[1]).toEqual({ target: OTHER.id, b: 'donor', give: false });
  });

  test('ნიშნავს მოდერატორს; ადმინობას ვერ იძლევა; საკუთარ თავს და სუპერ ადმინს ვერ ეხება', async ({ page }) => {
    const calls = await mockSupabase(page, { signedIn: true, db: db(2) });
    await page.goto('/admin/');
    const role = userRow(page, 'gamer_one').getByLabel('როლი');
    await expect(role.locator('option')).toHaveText(['მომხმარებელი', 'მოდერატორი']);
    await role.selectOption('moderator');
    await userRow(page, 'gamer_one').getByRole('button', { name: 'როლის შეცვლა' }).click();
    await expect.poll(() => rpc(calls, 'set_role')).toEqual([{ target: OTHER.id, new_role: 'moderator' }]);
    await expect(userRow(page, 'tester')).toContainText('შენ');
    await expect(userRow(page, 'tester').locator('form, select')).toHaveCount(0);
    await expect(userRow(page, 'boss').locator('[data-role-form]')).toHaveCount(0);
    await expect(userRow(page, 'boss').locator('[data-points-form]')).toHaveCount(1); // ქულის დარიცხვა ნებისმიერს შეიძლება
  });

  test('ძებნა აგზავნის ჩაწერილ სახელს', async ({ page }) => {
    const calls = await mockSupabase(page, { signedIn: true, db: db(2) });
    await page.goto('/admin/');
    await page.getByLabel('ძებნა სახელით').fill('gamer');
    await page.getByRole('button', { name: 'ძებნა', exact: true }).click();
    await expect.poll(() => rpc(calls, 'staff_users').map((b) => b.q)).toContain('gamer');
  });
});

test.describe('გუნდის გვერდი: სუპერ ადმინი', () => {
  test('ადმინის დანიშვნაც შეუძლია, სხვა სუპერ ადმინს ვერ ეხება', async ({ page }) => {
    await mockSupabase(page, { signedIn: true, db: db(3) });
    await page.goto('/admin/');
    await expect(page.locator('[data-my-role]')).toHaveText('სუპერ ადმინი');
    await expect(userRow(page, 'gamer_one').getByLabel('როლი').locator('option')).toHaveText(['მომხმარებელი', 'მოდერატორი', 'ადმინი']);
    await expect(userRow(page, 'boss').locator('[data-role-form]')).toHaveCount(0);
  });
});
