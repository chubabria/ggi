// ეტაპი 5A: წევრის ენა (მეილები და შეტყობინებები). რეგისტრაცია გვერდის ენას აგზავნის (options.data.lang), პროფილზე
// არჩევა ბაზასაც (set_my_lang) და auth-ის user_metadata-საც (შესვლის მეილები) ცვლის, Google/Discord-ით ინგლისური
// გვერდიდან ახლად შექმნილი ანგარიში ენას შესვლისთანავე იღებს. src/lib/member-lang.js.
import { test, expect } from '@playwright/test';
import { mockSupabase, profile } from './mock.js';

const otpBody = (calls) => calls.find((c) => c.path?.endsWith('/otp'))?.body;
// ბაზის ენა ({ p_lang }) და auth-ის user_metadata ({ data }); supabase-js updateUser-ს სხვა ველებსაც ამატებს (code_challenge).
const langCalls = (calls) => calls.filter((c) => c.table === 'rpc/set_my_lang' || (c.method === 'PUT' && c.path?.endsWith('/user')))
  .map((c) => ({ ...c, body: c.table ? c.body : { data: c.body?.data } }));

test.describe('წევრის ენა', () => {
  test('ინგლისური შესვლის გვერდი ახალ ანგარიშს data.lang = en-ს აწვდის', async ({ page }) => {
    const calls = await mockSupabase(page);
    await page.goto('/en/login/');
    await page.locator('#email').fill('tester@example.test');
    await page.getByRole('button', { name: 'Email me a link' }).click();
    await expect(page.locator('[data-msg]')).toHaveClass(/ok/);
    expect(otpBody(calls).data).toEqual({ lang: 'en' });
  });

  test('ქართული შესვლის გვერდი data.lang = ka-ს აწვდის', async ({ page }) => {
    const calls = await mockSupabase(page);
    await page.goto('/login/');
    await page.locator('#email').fill('tester@example.test');
    await page.getByRole('button', { name: 'გამომიგზავნე ბმული' }).click();
    await expect(page.locator('[data-msg]')).toHaveClass(/ok/);
    expect(otpBody(calls).data).toEqual({ lang: 'ka' });
  });

  test('პროფილი (ინგლისური): ენის არჩევა ბაზასაც და შესვლის მეილებსაც ცვლის', async ({ page }) => {
    const calls = await mockSupabase(page, { signedIn: true, db: { profile_stats: [profile()], 'rpc/my_lang': 'ka' } });
    await page.goto('/en/profile/');
    const box = page.locator('[data-lang-box]');
    await expect(box).toBeVisible();
    await expect(box.getByRole('heading', { level: 2 })).toHaveText('Language for emails and notifications');
    const select = box.getByLabel('Language', { exact: true });
    await expect(select).toHaveValue('ka');
    await expect(select.locator('option[value="ka"]')).toHaveAttribute('lang', 'ka');
    await select.selectOption('en');
    await box.getByRole('button', { name: 'Save' }).click();
    await expect(box.locator('[data-lang-msg]')).toHaveText('Saved.');
    await expect(box.locator('[data-lang-msg]')).toHaveClass(/ok/);
    expect(langCalls(calls).map((c) => c.body)).toEqual([{ p_lang: 'en' }, { data: { lang: 'en' } }]);
  });

  test('პროფილი (ქართული): ქართული წარწერები; ბაზის შეცდომაზე auth არ იცვლება და ჩანს ახსნა', async ({ page }) => {
    const calls = await mockSupabase(page, { signedIn: true, db: { profile_stats: [profile()], 'rpc/my_lang': 'en' }, fail: { 'rpc/set_my_lang': { status: 400, message: 'bad_lang' } } });
    await page.goto('/profile/');
    const box = page.locator('[data-lang-box]');
    await expect(box.getByRole('heading', { level: 2 })).toHaveText('მეილებისა და შეტყობინებების ენა');
    await expect(box.locator('select')).toHaveValue('en');
    await box.locator('select').selectOption('ka');
    await box.getByRole('button', { name: 'შენახვა' }).click();
    await expect(box.locator('[data-lang-msg]')).toHaveText('ენა ვერ შეინახა. სცადე თავიდან.');
    await expect(box.locator('[data-lang-msg]')).toHaveClass(/err/);
    expect(langCalls(calls).map((c) => c.body)).toEqual([{ p_lang: 'ka' }]);
  });

  test('ბაზამ ენა ვერ დააბრუნა (023-მდე): ბლოკი არ ჩანს, დანარჩენი პროფილი მუშაობს', async ({ page }) => {
    await mockSupabase(page, { signedIn: true, db: { profile_stats: [profile()] } });
    await page.goto('/en/profile/');
    await expect(page.locator('[data-own]')).toBeVisible();
    await expect(page.locator('[data-lang-box]')).toBeHidden();
  });

  test('Google/Discord-ით ახალი ანგარიში ინგლისური გვერდიდან ენას შესვლისთანავე იღებს', async ({ page }) => {
    const calls = await mockSupabase(page, { signedIn: true, user: { created_at: new Date().toISOString() }, db: { profile_stats: [profile()], 'rpc/my_lang': 'en' } });
    await page.goto('/en/login/');
    await expect(page).toHaveURL(/\/en\/profile\/$/);
    await expect(page.locator('[data-lang-box] select')).toHaveValue('en');
    const sent = langCalls(calls).map((c) => c.body);
    expect(sent.slice(0, 2)).toEqual([{ p_lang: 'en' }, { data: { lang: 'en' } }]);
  });

  test('ძველი ანგარიში, ქართული გვერდი ან უკვე არჩეული ენა: შესვლისას ენა არ იცვლება', async ({ page }) => {
    const fresh = new Date().toISOString();
    for (const [url, user] of [['/en/profile/', {}], ['/profile/', { created_at: fresh }], ['/en/profile/', { created_at: fresh, user_metadata: { lang: 'ka' } }]]) {
      const calls = await mockSupabase(page, { signedIn: true, user, db: { profile_stats: [profile()], 'rpc/my_lang': 'ka' } });
      await page.goto(url);
      await expect(page.locator('[data-lang-box]')).toBeVisible();
      expect(langCalls(calls)).toEqual([]);
      await page.unrouteAll({ behavior: 'ignoreErrors' });
    }
  });
});
