import { test, expect } from '@playwright/test';
import { mockSupabase } from './mock.js';

test.beforeEach(async ({ page }) => { await mockSupabase(page); });

const visible = (page) => page.locator('#games [data-facets]:visible');
const chip = (page, name) => page.locator('.chip', { hasText: name });

test.describe('თამაშების ფილტრები', () => {
  test('თავიდან ყველა თამაში ჩანს; მთავარი ფილტრები ხილულია, დანარჩენი დამალული', async ({ page }) => {
    await page.goto('/games/');
    await expect(visible(page)).toHaveCount(6);
    await expect(page.getByText('სულ 6 თამაში')).toBeVisible();
    await expect(chip(page, 'უფასო')).toBeVisible();
    await expect(chip(page, 'ფასიანი')).toBeVisible();
    await expect(chip(page, 'Windows')).toBeVisible();
    await expect(chip(page, 'Horror')).toBeHidden();
  });

  test('უფასო / ფასიანი', async ({ page }) => {
    await page.goto('/games/');
    await chip(page, 'უფასო').click();
    await expect(visible(page)).toHaveCount(2);
    await expect(chip(page, 'უფასო')).toHaveAttribute('aria-pressed', 'true');
    await expect(page).toHaveURL(/\?price=free$/);
    await expect(page.getByText('ნაჩვენებია 2 / 6 თამაში')).toBeVisible();
    for (const card of await visible(page).all()) await expect(card.locator('.tag', { hasText: 'უფასო' })).toBeVisible();

    await chip(page, 'ფასიანი').click(); // ერთ ჯგუფში ორი არჩევანი = ან
    await expect(visible(page)).toHaveCount(6);
    await chip(page, 'უფასო').click();
    await expect(visible(page)).toHaveCount(4);
  });

  test('„მეტი ფილტრი“ ხსნის დამალულ ჯგუფებს და ისინი მთავართან ერთად მუშაობს', async ({ page }) => {
    await page.goto('/games/');
    const more = page.locator('[data-more]');
    await expect(more).toHaveAttribute('aria-expanded', 'false');
    await more.click();
    await expect(more).toHaveAttribute('aria-expanded', 'true');
    await expect(more).toContainText('ნაკლები ფილტრი');
    await expect(chip(page, 'Horror')).toBeVisible();

    await chip(page, 'გამოშვებულია').click();
    await expect(visible(page)).toHaveCount(3);
    await chip(page, 'უფასო').click(); // ჯგუფებს შორის = და
    await expect(visible(page)).toHaveCount(1);
    await expect(visible(page).first()).toContainText('They');
  });

  test('შეუთავსებელი არჩევანი: ცარიელი შედეგის შეტყობინება და გასუფთავება', async ({ page }) => {
    await page.goto('/games/');
    await page.locator('[data-more]').click();
    await chip(page, 'პროტოტიპი').click();
    await chip(page, 'უფასო').click();
    await expect(visible(page)).toHaveCount(0);
    await expect(page.getByText('ამ ფილტრებით ვერაფერი მოიძებნა')).toBeVisible();
    await page.getByRole('button', { name: 'ფილტრების მოხსნა' }).click();
    await expect(visible(page)).toHaveCount(6);
    await expect(page).toHaveURL(/\/games\/$/);
  });

  test('ბმულით გაზიარებული ფილტრი იხსნება ჩართული, დამალული პანელიც', async ({ page }) => {
    await page.goto('/games/?price=paid&genre=Stealth');
    await expect(visible(page)).toHaveCount(1);
    await expect(visible(page).first()).toContainText('Sunrise');
    await expect(chip(page, 'Stealth')).toBeVisible();
    await expect(chip(page, 'Stealth')).toHaveAttribute('aria-pressed', 'true');
    await page.locator('[data-more]').click();
    await expect(chip(page, 'Stealth')).toBeHidden();
    await expect(page.locator('[data-more]')).toContainText('(1)');
  });

  test('მისამართში ჩაწერილი უცნობი მნიშვნელობა არაფერს ტეხს', async ({ page }) => {
    await page.goto('/games/?price=%3Cscript%3E&foo=bar');
    await expect(visible(page)).toHaveCount(6);
  });

  test('ფილტრი კლავიატურითაც მუშაობს', async ({ page }) => {
    await page.goto('/games/');
    await chip(page, 'უფასო').focus();
    await page.keyboard.press('Enter');
    await expect(visible(page)).toHaveCount(2);
  });
});

test.describe('სტუდიების ფილტრები', () => {
  test('ტიპი და თემა', async ({ page }) => {
    await page.goto('/studios/');
    const cards = page.locator('#studios [data-facets]:visible');
    await expect(cards).toHaveCount(1);
    await chip(page, 'ქართული').click();
    await expect(cards).toHaveCount(1);
    await expect(page).toHaveURL(/origin=georgian/);
    await chip(page, 'ინდი').click();
    await expect(cards).toHaveCount(1);
  });

  test('სტუდიის გვერდის თემა სიაში იმავე ფილტრით გადადის', async ({ page }) => {
    await page.goto('/studios/anti-gaming-studio/');
    await page.locator('a.tag', { hasText: 'ინდი' }).click();
    await expect(page).toHaveURL(/\/studios\/\?focus=/);
    await expect(chip(page, 'ინდი')).toHaveAttribute('aria-pressed', 'true');
  });
});
