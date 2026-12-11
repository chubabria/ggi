import { test, expect } from '@playwright/test';
import { mockSupabase, review, profile, USER, XSS } from './mock.js';

const LONG = 'ეს არის ჩემი რევიუ: მომეწონა მექანიკა და მუსიკა, ურჩევ ყველას.';
const formOf = (page) => page.locator('[data-reviews] form');
const rate = (page, n) => formOf(page).locator(`input[name="rating"][value="${n}"]`);

test.describe('რევიუები — სტუმარი', () => {
  test('ხედავს რევიუებს და საშუალო შეფასებას; წერა და ხმის მიცემა შესვლას ითხოვს', async ({ page }) => {
    await mockSupabase(page, { db: { review_feed: [review(), review({ id: 'b', rating: 5, username: 'second', display_name: null, helpful: 0 }), review({ id: 'c', game_slug: 'sunrise' })] } });
    await page.goto('/games/hellven/');
    await expect(page.locator('article.review')).toHaveCount(2);
    await expect(page.getByText('მოთამაშეების შეფასება: 4.5 / 5 (2 რევიუ)')).toBeVisible();
    await expect(formOf(page)).toBeHidden();
    await expect(page.locator('[data-reviews]').getByRole('link', { name: 'შედი ანგარიშში' })).toHaveAttribute('href', /^\/login\/(\?next=%2Fgames%2Fhellven%2F)?$/); // შეხებისას გვერდს ემატება (auth-return.spec.js)
    await expect(page.locator('.vote').first()).toBeDisabled();
    await expect(page.locator('article.review').nth(1).getByRole('link', { name: 'second' })).toHaveAttribute('href', '/profile/?u=second');
  });

  test('რევიუების გარეშე ჩანს მოწვევა', async ({ page }) => {
    await mockSupabase(page);
    await page.goto('/games/hellven/');
    await expect(page.getByText('ჯერ რევიუ არ არის. იყავი პირველი.')).toBeVisible();
  });

  test('მომხმარებლის ტექსტი კოდად არ სრულდება (XSS)', async ({ page }) => {
    await mockSupabase(page, { db: { review_feed: [review({ body: `${XSS} ${LONG}`, display_name: XSS, username: 'x"><script>window.__xss=1</script>' })] } });
    await page.goto('/games/hellven/');
    await expect(page.locator('article.review')).toHaveCount(1);
    await expect(page.locator('.review-body')).toContainText('<img src=x');
    expect(await page.locator('article.review img, article.review script').count()).toBe(0);
    expect(await page.evaluate(() => window.__xss)).toBeUndefined();
  });

  test('ბაზის შეცდომაზე გვერდი არ ტყდება', async ({ page }) => {
    await mockSupabase(page);
    await page.route('**/rest/v1/review_feed*', (r) => r.fulfill({ status: 500, headers: { 'access-control-allow-origin': '*', 'content-type': 'application/json' }, body: '{"message":"boom"}' }));
    await page.goto('/games/hellven/');
    await expect(page.getByText('რევიუები ვერ ჩაიტვირთა.')).toBeVisible();
  });
});

test.describe('რევიუები — წევრი', () => {
  const db = { profile_stats: [profile()], review_feed: [review()], review_votes: [] };

  test('ზედა ზოლში ჩანს სახელი და ქულები', async ({ page }) => {
    await mockSupabase(page, { signedIn: true, db });
    await page.goto('/games/hellven/');
    await expect(page.locator('[data-auth]')).toContainText('ტესტერი');
    await expect(page.locator('[data-auth]')).toContainText('30 ქულა');
  });

  test('წერს რევიუს: იგზავნება მხოლოდ შეფასება, ტექსტი და თამაში', async ({ page }) => {
    const calls = await mockSupabase(page, { signedIn: true, db });
    await page.goto('/games/hellven/');
    await expect(formOf(page)).toBeVisible();
    await rate(page, 5).check();
    await formOf(page).locator('textarea').fill(`  ${LONG}  `);
    await formOf(page).getByRole('button', { name: 'გამოქვეყნება' }).click();
    await expect(page.getByText('რევიუ გამოქვეყნდა.')).toBeVisible();
    const post = calls.find((c) => c.table === 'reviews' && c.method === 'POST');
    expect(post.body).toEqual({ rating: 5, body: LONG, game_slug: 'hellven' });
  });

  test('მოკლე რევიუ არ იგზავნება', async ({ page }) => {
    const calls = await mockSupabase(page, { signedIn: true, db });
    await page.goto('/games/hellven/');
    await rate(page, 3).check();
    await formOf(page).locator('textarea').fill('მოკლე');
    await formOf(page).getByRole('button', { name: 'გამოქვეყნება' }).click();
    await page.waitForTimeout(300);
    expect(calls.filter((c) => c.table === 'reviews')).toEqual([]);
  });

  test('შენახვის შეცდომა მომხმარებელს ეჩვენება', async ({ page }) => {
    await mockSupabase(page, { signedIn: true, db, fail: { reviews: { status: 403, message: 'denied' } } });
    await page.goto('/games/hellven/');
    await rate(page, 4).check();
    await formOf(page).locator('textarea').fill(LONG);
    await formOf(page).getByRole('button', { name: 'გამოქვეყნება' }).click();
    await expect(page.getByText('ვერ შეინახა. სცადე თავიდან.')).toBeVisible();
  });

  // QA 3.4: გუნდის დამალული რევიუ სიაში არ ჩანს, ამიტომ ფორმა ახალს სთავაზობს და ბაზა უარს ამბობს (ერთი რევიუ თამაშზე).
  test('დამალული რევიუს მქონეს ეუბნება, რატომ ვერ წერს ახალს', async ({ page }) => {
    await mockSupabase(page, { signedIn: true, db, fail: { reviews: { status: 409, code: '23505', message: 'duplicate key value violates unique constraint' } } });
    await page.goto('/games/hellven/');
    await rate(page, 4).check();
    await formOf(page).locator('textarea').fill(LONG);
    await formOf(page).getByRole('button', { name: 'გამოქვეყნება' }).click();
    await expect(formOf(page).locator('[data-msg]')).toContainText('გუნდმა დამალა');
    await expect(formOf(page).getByRole('button', { name: 'გამოქვეყნება' })).toBeEnabled();
  });

  test('ორმაგი დაჭერა ერთ რევიუს აგზავნის', async ({ page }) => {
    const calls = await mockSupabase(page, { signedIn: true, db });
    await page.goto('/games/hellven/');
    await rate(page, 5).check();
    await formOf(page).locator('textarea').fill(LONG);
    await formOf(page).getByRole('button', { name: 'გამოქვეყნება' }).dblclick();
    await expect(page.getByText('რევიუ გამოქვეყნდა.')).toBeVisible();
    expect(calls.filter((c) => c.table === 'reviews' && c.method === 'POST')).toHaveLength(1);
  });

  test('საკუთარი რევიუ: ფორმა შევსებულია, ანახლებს და შლის', async ({ page }) => {
    const mine = review({ id: 'mine-1', user_id: USER.id, username: 'tester', display_name: 'ტესტერი', rating: 3, body: LONG });
    const calls = await mockSupabase(page, { signedIn: true, db: { ...db, review_feed: [review(), mine] } });
    await page.goto('/games/hellven/');
    await expect(formOf(page).getByRole('heading', { name: 'შენი რევიუ' })).toBeVisible();
    await expect(formOf(page).locator('textarea')).toHaveValue(LONG);
    await expect(rate(page, 3)).toBeChecked();
    // საკუთარ რევიუს ვერ შეაფასებს
    await expect(page.locator('article.review', { hasText: LONG }).locator('.vote')).toBeDisabled();

    await rate(page, 2).check();
    await formOf(page).getByRole('button', { name: 'გამოქვეყნება' }).click();
    await expect(page.getByText('რევიუ განახლდა.')).toBeVisible();
    const patch = calls.find((c) => c.method === 'PATCH');
    expect(patch.body).toEqual({ rating: 2, body: LONG });
    expect(patch.query.id).toBe('eq.mine-1');

    page.once('dialog', (d) => d.accept());
    await formOf(page).getByRole('button', { name: 'წაშლა' }).click();
    await expect(page.getByText('რევიუ წაიშალა.')).toBeVisible();
    expect(calls.find((c) => c.method === 'DELETE' && c.table === 'reviews').query.id).toBe('eq.mine-1');
  });

  test('„სასარგებლოა“: აძლევს ხმას', async ({ page }) => {
    const calls = await mockSupabase(page, { signedIn: true, db });
    await page.goto('/games/hellven/');
    const vote = page.locator('.vote').first();
    await expect(vote).toBeEnabled();
    await expect(vote).toHaveText('სასარგებლოა · 2');
    await vote.click();
    await expect.poll(() => calls.find((c) => c.table === 'review_votes' && c.method === 'POST')?.body).toEqual({ review_id: review().id });
  });

  test('უკვე მიცემული ხმა მონიშნულია და დაჭერით იხსნება', async ({ page }) => {
    const calls = await mockSupabase(page, { signedIn: true, db: { ...db, review_votes: [{ review_id: review().id, user_id: USER.id }] } });
    await page.goto('/games/hellven/');
    const vote = page.locator('.vote').first();
    await expect(vote).toHaveAttribute('aria-pressed', 'true');
    await vote.click();
    await expect.poll(() => calls.find((c) => c.table === 'review_votes' && c.method === 'DELETE')?.query)
      .toMatchObject({ review_id: `eq.${review().id}`, user_id: `eq.${USER.id}` });
  });
});
