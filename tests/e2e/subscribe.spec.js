// სტუდიის სიახლეების გამოწერა: სტუმარი (დადასტურების ბმულით), შესული წევრი (ერთი დაჭერით) და გაუქმება მეილის ბმულით.
import { test, expect } from '@playwright/test';
import { mockSupabase, USER } from './mock.js';

const SLUG = 'anti-gaming-studio';
const PAGE = `/studios/${SLUG}/`;
const TOKEN = '33333333-3333-4333-8333-333333333333';
const box = (page) => page.locator('#subscribe');
const follows = (calls, method) => calls.filter((c) => c.table === 'studio_follows' && c.method === method);
const mine = { studio_follows: [{ studio_slug: SLUG, user_id: USER.id }, { studio_slug: 'other-studio', user_id: USER.id }] };

test.describe('გამოწერა: სტუმარი', () => {
  test('ზედა ღილაკი ფორმასთან ჩამოდის; ფორმას აქვს წარწერა და ახსნა', async ({ page }) => {
    await mockSupabase(page);
    await page.goto(PAGE);
    await page.locator('[data-sub-link]').click();
    await expect(page).toHaveURL(/#subscribe$/);
    await expect(box(page).getByRole('heading', { name: 'გამოიწერე სტუდიის სიახლეები' })).toBeVisible();
    await expect(box(page).getByLabel('ელფოსტა')).toBeVisible();
    await expect(box(page).getByText('მხოლოდ ამ სტუდიის სიახლეები. გაუქმება ნებისმიერ დროს შეგიძლია.')).toBeVisible();
    await expect(box(page).locator('[data-member]')).toBeHidden();
  });

  test('ფორმის ქვეშ წერია, რომ გამოწერა GGI-ის ანგარიშს ქმნის, ბმულით კონფიდენციალურობაზე', async ({ page }) => {
    await mockSupabase(page);
    await page.goto(PAGE);
    const note = box(page).locator('[data-account-note]');
    await expect(note).toBeVisible();
    await expect(note).toContainText('GGI-ზე ანგარიშიც შეიქმნება');
    await expect(note.getByRole('link', { name: 'რას ვინახავთ' })).toHaveAttribute('href', /\/privacy\/#subscriptions$/);
    await note.getByRole('link').click();
    await expect(page.locator('#subscriptions')).toBeVisible();
  });

  test('მისამართის ჩაწერაზე იგზავნება დასადასტურებელი ბმული, რომელიც ამავე სტუდიაზე ბრუნდება', async ({ page }) => {
    const calls = await mockSupabase(page);
    await page.goto(PAGE);
    await page.locator('#sub-email').fill('new@example.test');
    await box(page).getByRole('button', { name: 'გამოწერა' }).click();
    await expect(box(page).getByText(/დასადასტურებელი ბმული გამოგიგზავნეთ/)).toBeVisible();
    await expect(page.locator('#sub-email')).toHaveValue('');
    const otp = calls.filter((c) => c.path?.endsWith('/otp'));
    expect(otp).toHaveLength(1);
    expect(otp[0].body.email).toBe('new@example.test');
    expect(otp[0].body.gotrue_meta_security.captcha_token).toMatch(/^captcha-token-/);
    expect(otp[0].query.redirect_to).toMatch(new RegExp(`${PAGE}\\?subscribe=1$`));
    expect(otp[0].query.redirect_to).not.toContain('example.test'); // მისამართი ბმულში არ ჩადის
    expect(follows(calls, 'POST')).toEqual([]); // დადასტურებამდე გამოწერა არ იქმნება
  });

  test('არასწორი მისამართი არ იგზავნება', async ({ page }) => {
    const calls = await mockSupabase(page);
    await page.goto(PAGE);
    await page.locator('#sub-email').fill('arasworia');
    await box(page).getByRole('button', { name: 'გამოწერა' }).click();
    await page.waitForTimeout(200);
    expect(calls.filter((c) => c.path?.endsWith('/otp'))).toEqual([]);
  });

  test('სერვერის შეცდომაზე ჩანს გასაგები შეტყობინება', async ({ page }) => {
    await mockSupabase(page, { fail: { otp: true } });
    await page.goto(PAGE);
    await page.locator('#sub-email').fill('new@example.test');
    await box(page).getByRole('button', { name: 'გამოწერა' }).click();
    await expect(box(page).getByText(/ბმული ვერ გაიგზავნა/)).toBeVisible();
    await expect(box(page).getByRole('button', { name: 'გამოწერა' })).toBeEnabled();
  });

  test('ქეფჩა: თუ Cloudflare დაბლოკილია, ბმული არ იგზავნება და ჩანს ახსნა', async ({ page }) => {
    const calls = await mockSupabase(page, { captcha: 'blocked' });
    await page.goto(PAGE);
    await page.locator('#sub-email').fill('new@example.test');
    await box(page).getByRole('button', { name: 'გამოწერა' }).click();
    await expect(box(page).getByText(/შემოწმება ვერ გაიარა/)).toBeVisible();
    await expect(box(page).getByRole('button', { name: 'გამოწერა' })).toBeEnabled();
    expect(calls.filter((c) => c.path?.endsWith('/otp'))).toEqual([]);
  });

  test('ვადაგასული ბმულით დაბრუნებული სტუმარი ხედავს ახსნას და ფორმას', async ({ page }) => {
    const calls = await mockSupabase(page);
    await page.goto(`${PAGE}?subscribe=1`);
    await expect(box(page).getByText(/ბმული ვადაგასულია ან უკვე გამოყენებულია/)).toBeVisible();
    await expect(page.locator('#sub-email')).toBeVisible();
    await expect(page).toHaveURL(new RegExp(`${PAGE}#subscribe$`));
    expect(follows(calls, 'POST')).toEqual([]);
  });
});

test.describe('გამოწერა: შესული წევრი', () => {
  test('ერთი დაჭერით იწერს: იგზავნება მხოლოდ სტუდიის სლაგი', async ({ page }) => {
    const calls = await mockSupabase(page, { signedIn: true });
    // შესულს ანგარიში უკვე აქვს: შენიშვნა ანგარიშის შექმნაზე სტუმრის ფორმაშია და მას არ უჩანს.
    await page.goto(PAGE);
    await expect(box(page).getByText(`მეილი მოვა მისამართზე ${USER.email}.`)).toBeVisible();
    await expect(page.locator('#sub-email')).toBeHidden();
    await expect(box(page).locator('[data-account-note]')).toBeHidden();
    const btn = box(page).locator('[data-toggle]');
    await expect(btn).toHaveText('გამოწერა');
    await expect(btn).toHaveAttribute('aria-pressed', 'false');
    await btn.click();
    await expect(box(page).getByText('გამოწერილია. სიახლეებს მეილზე მიიღებ.')).toBeVisible();
    await expect(btn).toHaveText('გამოწერის გაუქმება');
    await expect(btn).toHaveAttribute('aria-pressed', 'true');
    expect(follows(calls, 'POST').map((c) => c.body)).toEqual([{ studio_slug: SLUG }]);
  });

  test('უკვე გამოწერილი ხედავს მდგომარეობას და აუქმებს მხოლოდ ამ სტუდიას', async ({ page }) => {
    const calls = await mockSupabase(page, { signedIn: true, db: mine });
    await page.goto(PAGE);
    const btn = box(page).locator('[data-toggle]');
    await expect(btn).toHaveText('გამოწერის გაუქმება');
    await expect(box(page).getByText('გამოწერილია. სიახლეებს მეილზე მიიღებ.')).toBeVisible();
    await btn.click();
    await expect(box(page).getByText('გამოწერა გაუქმებულია.')).toBeVisible();
    await expect(btn).toHaveText('გამოწერა');
    const del = follows(calls, 'DELETE');
    expect(del).toHaveLength(1);
    expect(del[0].query).toEqual({ studio_slug: `eq.${SLUG}`, user_id: `eq.${USER.id}` });
  });

  test('სხვა სტუდიის გამოწერა ამ გვერდზე არ ითვლება', async ({ page }) => {
    await mockSupabase(page, { signedIn: true, db: { studio_follows: [{ studio_slug: 'other-studio', user_id: USER.id }] } });
    await page.goto(PAGE);
    await expect(box(page).locator('[data-toggle]')).toHaveText('გამოწერა');
  });

  test('დადასტურების ბმულით დაბრუნებისას გამოწერა თავისით ირთვება და მისამართი სუფთავდება', async ({ page }) => {
    const calls = await mockSupabase(page, { signedIn: true });
    await page.goto(`${PAGE}?subscribe=1`);
    await expect(box(page).getByText('გამოწერილია. სიახლეებს მეილზე მიიღებ.')).toBeVisible();
    await expect(page).toHaveURL(new RegExp(`${PAGE}#subscribe$`));
    expect(follows(calls, 'POST').map((c) => c.body)).toEqual([{ studio_slug: SLUG }]);
  });

  test('ბმულით დაბრუნებული, უკვე გამოწერილი წევრი მეორედ არ იწერება', async ({ page }) => {
    const calls = await mockSupabase(page, { signedIn: true, db: mine });
    await page.goto(`${PAGE}?subscribe=1`);
    await expect(box(page).locator('[data-toggle]')).toHaveText('გამოწერის გაუქმება');
    expect(follows(calls, 'POST')).toEqual([]);
  });

  test('ბაზის შეცდომაზე მდგომარეობა არ იცვლება და ჩანს შეტყობინება', async ({ page }) => {
    await mockSupabase(page, { signedIn: true, fail: { studio_follows: { status: 500, code: 'XX000', message: 'boom' } } });
    await page.goto(PAGE);
    const btn = box(page).locator('[data-toggle]');
    await btn.click();
    await expect(box(page).getByText('ვერ მოხერხდა. სცადე ცოტა ხანში.')).toBeVisible();
    await expect(btn).toHaveText('გამოწერა');
    await expect(btn).toBeEnabled();
  });

  test('„უკვე გამოწერილია“ პასუხი (ორი ჩანართი) შეცდომად არ ჩანს', async ({ page }) => {
    await mockSupabase(page, { signedIn: true, fail: { studio_follows: { status: 409, code: '23505', message: 'duplicate key' } } });
    await page.goto(PAGE);
    await box(page).locator('[data-toggle]').click();
    await expect(box(page).getByText('გამოწერილია. სიახლეებს მეილზე მიიღებ.')).toBeVisible();
  });

  test('კლავიატურით', async ({ page }) => {
    const calls = await mockSupabase(page, { signedIn: true });
    await page.goto(PAGE);
    await box(page).locator('[data-toggle]').focus();
    await page.keyboard.press('Enter');
    await expect(box(page).locator('[data-toggle]')).toHaveText('გამოწერის გაუქმება');
    expect(follows(calls, 'POST')).toHaveLength(1);
  });
});

test.describe('გაუქმება მეილის ბმულით', () => {
  const rpc = (calls) => calls.filter((c) => c.table === 'rpc/unsubscribe');
  const go = (page) => page.getByRole('button', { name: 'გამოწერის გაუქმება' });

  test('სწორი ბმული აუქმებს შესვლის გარეშე და გასაღები მისამართიდან ქრება', async ({ page }) => {
    const calls = await mockSupabase(page, { db: { 'rpc/unsubscribe': true } });
    await page.goto(`/unsubscribe/?t=${TOKEN}`);
    // QA 5.2: გვერდის გახსნა არაფერს აუქმებს (მეილის დამცავი პროგრამები ბმულებს თვითონ ხსნიან); სჭირდება დაჭერა.
    await expect(go(page)).toBeVisible();
    await expect(page).toHaveURL(/\/unsubscribe\/$/);
    await page.waitForLoadState('networkidle');
    expect(rpc(calls)).toEqual([]);
    await go(page).click();
    await expect(page.getByText('გამოწერა გაუქმებულია. ამ სტუდიის მეილები აღარ მოგივა.')).toBeVisible();
    await expect(go(page)).toBeHidden();
    expect(rpc(calls).map((c) => c.body)).toEqual([{ t: TOKEN }]);
  });

  test('მეორედ გახსნილი ბმული ამბობს, რომ უკვე გაუქმებულია', async ({ page }) => {
    await mockSupabase(page, { db: { 'rpc/unsubscribe': false } });
    await page.goto(`/unsubscribe/?t=${TOKEN}`);
    await go(page).click();
    await expect(page.getByText('ეს გამოწერა უკვე გაუქმებულია.')).toBeVisible();
  });

  for (const bad of ['', '?t=', '?t=abc', '?t=%3Cscript%3Ealert(1)%3C/script%3E']) {
    test(`არასრული ბმული „${bad}“ ბაზას არ ეხება`, async ({ page }) => {
      const calls = await mockSupabase(page);
      await page.goto(`/unsubscribe/${bad}`);
      await expect(page.getByText('ბმული არასრულია. გახსენი ის პირდაპირ მეილიდან.')).toBeVisible();
      await expect(go(page)).toBeHidden();
      expect(rpc(calls)).toEqual([]);
    });
  }

  test('სერვერის შეცდომაზე ჩანს შეტყობინება', async ({ page }) => {
    await mockSupabase(page, { fail: { 'rpc/unsubscribe': { status: 500, message: 'boom' } } });
    await page.goto(`/unsubscribe/?t=${TOKEN}`);
    await go(page).click();
    await expect(page.getByText('ვერ მოხერხდა. სცადე ცოტა ხანში.')).toBeVisible();
    // ღილაკი რჩება: შეიძლება თავიდან სცადოს.
    await expect(go(page)).toBeEnabled();
  });
});
