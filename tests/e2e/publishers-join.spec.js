// გამომცემლის განაცხადი (/publishers/join/): სტუმარი მხოლოდ მეილით, შესული წევრი ირჩევს; შემოწმება და ფოკუსი,
// თანხმობა, გაგზავნილის მდგომარეობა, „უკვე გაქვს“, ბაზის შეცდომა, ინგლისური ენა, 375px.
import { test, expect } from '@playwright/test';
import { mockSupabase } from './mock.js';
import { noOverflow } from './publishers-fixtures.js';

const fillBasics = async (page) => {
  await page.getByLabel('გამომცემლის სახელი').fill('Realfox Publishing');
  await page.getByLabel('საკონტაქტო მეილი').fill('Pitches@Realfox.example');
  await page.locator('.pub-pick', { hasText: 'თავსატეხი' }).first().click(); // ჟანრი ქართულად, მნიშვნელობა Puzzle
  await page.locator('.pub-pick', { hasText: 'PC' }).click();
};
const openMore = (page) => page.locator('[data-extra] > summary').click();
const submit = (page) => page.getByRole('button', { name: 'გაგზავნა' }).click();
const applyCalls = (calls) => calls.filter((c) => c.table === 'rpc/apply_publisher');

test.describe('გამომცემლის განაცხადი', () => {
  test('სტუმარი: მხოლოდ მეილით; შემოწმება ფოკუსით; თანხმობა სავალდებულოა; გაგზავნა', async ({ page }) => {
    const calls = await mockSupabase(page, { db: { 'rpc/apply_publisher': 'ok' } });
    await page.goto('/publishers/join/');
    await expect(page.locator('h1')).toHaveText('დაემატე როგორც გამომცემელი');
    await expect(page.locator('[data-guest]')).toBeVisible();
    await expect(page.locator('[data-delivery]')).toBeHidden();
    await expect(page.locator('aside[aria-labelledby="pj-get-h"]')).toContainText('რას მიიღებ');
    await expect(page.locator('aside li')).toHaveCount(3);

    await submit(page);
    await expect(page.locator('[data-msg]')).toHaveText('ჩაწერე გამომცემლის სახელი.');
    await expect(page.getByLabel('გამომცემლის სახელი')).toBeFocused();
    await expect(page.getByLabel('გამომცემლის სახელი')).toHaveAttribute('aria-invalid', 'true');

    await page.getByLabel('გამომცემლის სახელი').fill('Realfox Publishing');
    await page.getByLabel('საკონტაქტო მეილი').fill('not-an-email');
    await submit(page);
    await expect(page.locator('[data-msg]')).toHaveText('ჩაწერე სწორი მეილი.');
    await expect(page.getByLabel('საკონტაქტო მეილი')).toBeFocused();

    await fillBasics(page);
    await submit(page);
    await expect(page.locator('[data-msg]')).toContainText('თანხმობა აუცილებელია');
    await expect(page.getByRole('checkbox', { name: /ვეთანხმები/ })).toBeFocused();
    expect(applyCalls(calls)).toHaveLength(0);

    await page.getByRole('checkbox', { name: /ვეთანხმები/ }).check();
    await openMore(page);
    await page.getByLabel('ვებსაიტი').fill('realfox.example');
    await page.getByLabel('ქვეყანა').selectOption('PL');
    for (const s of ['პროტოტიპი', 'Vertical slice', 'თითქმის მზა']) await page.locator('[data-group="stages"] .pub-pick', { hasText: s }).click();
    await page.locator('.pub-pick', { hasText: 'მარკეტინგი' }).click();
    await page.getByLabel('ბიუჯეტის დიაპაზონი').fill('$10k–$50k');
    await page.getByLabel('რამდენ დღეში პასუხობთ').fill('5');
    await submit(page);
    await expect(page.locator('[data-done]')).toBeVisible();
    await expect(page.locator('[data-done]')).toContainText('გაიგზავნა!');
    await expect(page.locator('[data-form]')).toBeHidden();
    const [call] = applyCalls(calls);
    expect(call.body.p).toMatchObject({
      name: 'Realfox Publishing', country: 'PL', contact_email: 'pitches@realfox.example', site: 'https://realfox.example',
      genres: ['Puzzle'], platforms: ['pc'], stages: ['demo'], offers: ['marketing'], budget: '$10k–$50k', response_days: 5,
      delivery: 'email', consent: true, lang: 'ka',
    });

    await page.getByRole('button', { name: 'კიდევ ერთი განაცხადი' }).click();
    await expect(page.locator('[data-form]')).toBeVisible();
    await expect(page.getByLabel('გამომცემლის სახელი')).toHaveValue('');
  });

  test('მოკლე გზა: ხუთი რამ და გაგზავნა; დანარჩენი ცარიელია, სტადია ყველა', async ({ page }) => {
    const calls = await mockSupabase(page, { db: { 'rpc/apply_publisher': 'ok' } });
    await page.goto('/publishers/join/');
    await expect(page.getByLabel('ქვეყანა')).toBeHidden();
    await expect(page.getByLabel('ვებსაიტი')).toBeHidden();
    await fillBasics(page);
    await page.getByRole('checkbox', { name: /ვეთანხმები/ }).check();
    await submit(page);
    await expect(page.locator('[data-done]')).toBeVisible();
    expect(applyCalls(calls)[0].body.p).toMatchObject({
      name: 'Realfox Publishing', contact_email: 'pitches@realfox.example', genres: ['Puzzle'], platforms: ['pc'],
      country: '', site: '', offers: [], stages: ['prototype', 'demo', 'vertical_slice', 'nearly_done'], consent: true,
    });
  });

  test('შეცდომა დაკეცილ ნაწილში: თავისით იხსნება და ფოკუსი ველზეა', async ({ page }) => {
    const calls = await mockSupabase(page, { db: { 'rpc/apply_publisher': 'ok' } });
    await page.goto('/publishers/join/');
    await fillBasics(page);
    await page.getByRole('checkbox', { name: /ვეთანხმები/ }).check();
    await openMore(page);
    await page.getByLabel('ვებსაიტი').fill('http://realfox.example');
    await openMore(page);
    await expect(page.getByLabel('ვებსაიტი')).toBeHidden();
    await submit(page);
    await expect(page.getByLabel('ვებსაიტი')).toBeFocused();
    expect(applyCalls(calls)).toHaveLength(0);
  });

  test('შესული წევრი ირჩევს: კაბინეტი ან მხოლოდ მეილი; „უკვე გაქვს“', async ({ page }) => {
    let answer = 'ok';
    const calls = await mockSupabase(page, { signedIn: true, db: { 'rpc/apply_publisher': () => answer } });
    await page.goto('/publishers/join/');
    await expect(page.locator('[data-delivery]')).toBeVisible();
    await expect(page.locator('[data-guest]')).toBeHidden();
    await expect(page.getByRole('radio', { name: /საიტის კაბინეტით/ })).toBeChecked();
    await fillBasics(page);
    await page.getByRole('checkbox', { name: /ვეთანხმები/ }).check();
    await submit(page);
    await expect(page.locator('[data-done]')).toBeVisible();
    expect(applyCalls(calls)[0].body.p.delivery).toBe('account');

    await page.getByRole('button', { name: 'კიდევ ერთი განაცხადი' }).click();
    await fillBasics(page);
    await page.getByRole('radio', { name: /მხოლოდ მეილით/ }).check();
    await page.getByRole('checkbox', { name: /ვეთანხმები/ }).check();
    answer = 'exists';
    await submit(page);
    await expect(page.locator('[data-msg]')).toContainText('უკვე გაქვს გამომცემლის განაცხადი');
    await expect(page.locator('[data-done]')).toBeHidden();
    expect(applyCalls(calls)[1].body.p.delivery).toBe('email');
  });

  test('ბაზის უარი გასაგებ ენაზე', async ({ page }) => {
    await mockSupabase(page, { fail: { 'rpc/apply_publisher': { status: 400, code: 'P0001', message: 'too many applications' } } });
    await page.goto('/publishers/join/');
    await fillBasics(page);
    await page.getByRole('checkbox', { name: /ვეთანხმები/ }).check();
    await submit(page);
    await expect(page.locator('[data-msg]')).toHaveText('ახლა ძალიან ბევრი განაცხადია. სცადე ხვალ.');
    await expect(page.getByRole('button', { name: 'გაგზავნა' })).toBeEnabled();
  });

  // ინგლისური ვერსია /en/publishers/join/-ზეა (ძველი KA / EN ღილაკი აღარ არის).
  test('ინგლისური: ტექსტები, ქვეყნები, შეცდომები და ენა განაცხადში', async ({ page }) => {
    const calls = await mockSupabase(page, { db: { 'rpc/apply_publisher': 'ok' } });
    await page.goto('/en/publishers/join/');
    await expect(page.locator('.pub-lang, button[data-lang]')).toHaveCount(0);
    await expect(page.locator('h1')).toHaveText('Join as a publisher');
    await expect(page.locator('html')).toHaveAttribute('lang', 'en');
    await expect(page.locator('#pj-country option[value="PL"]')).toHaveText('Poland');
    await page.getByRole('button', { name: 'Submit' }).click();
    await expect(page.locator('[data-msg]')).toHaveText('Enter the publisher name.');
    await page.getByLabel('Publisher name').fill('Realfox');
    await page.getByLabel('Contact email').fill('a@realfox.example');
    await page.locator('.pub-pick', { hasText: 'Puzzle' }).first().click();
    await page.locator('.pub-pick', { hasText: 'PC' }).click();
    await openMore(page);
    await page.getByLabel('Country').selectOption('PL');
    await page.locator('.pub-pick', { hasText: 'Funding' }).click();
    await page.getByRole('checkbox', { name: /I agree/ }).check();
    await page.getByRole('button', { name: 'Submit' }).click();
    await expect(page.locator('[data-done]')).toContainText('Submitted!');
    expect(applyCalls(calls)[0].body.p).toMatchObject({ lang: 'en', offers: ['funding'] });
    // ენა მისამართშია
    await page.reload();
    await expect(page.locator('h1')).toHaveText('Join as a publisher');
  });

  test('375px: ეკრანს არ სცდება', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 800 });
    await mockSupabase(page);
    await page.goto('/publishers/join/');
    await page.locator('.pub-more-genres summary').click();
    await openMore(page);
    await noOverflow(page, expect);
  });
});
