// გამომცემლის შემოსვლა პირადი ბმულით (/publishers/join/?t=…): უბმულოდ მოწვევის ტექსტი, გახსნილი, გამოყენებული,
// ვადაგასული და არასწორი ბმული; წინასწარ შევსებული ფორმა, შემოწმება და ფოკუსი, თანხმობა, დაკავებული მეილი, ინგლისური, 375px.
import { test, expect } from '@playwright/test';
import { mockSupabase } from './mock.js';
import { noOverflow } from './publishers-fixtures.js';

const TOKEN = 'ab'.repeat(32);
const INVITE = { state: 'open', name: 'Realfox Publishing', email: 'pitches@realfox.example', country: '' };
const OK = { state: 'ok', status: 'approved', slug: 'realfox-publishing' };
const db = (over = {}, reply = OK) => ({ 'rpc/publisher_invite': { ...INVITE, ...over }, 'rpc/accept_publisher_invite': reply });
const open = async (page, root = '') => { await page.goto(`${root}/publishers/join/?t=${TOKEN}`); await expect(page.locator('[data-form]')).toBeVisible(); };
const pick = async (page) => {
  await page.locator('.pub-pick', { hasText: 'თავსატეხი' }).first().click(); // ჟანრი ქართულად, მნიშვნელობა Puzzle
  await page.locator('.pub-pick', { hasText: 'PC' }).click();
};
const agree = (page) => page.getByRole('checkbox', { name: /ვეთანხმები/ }).check();
const openMore = (page) => page.locator('[data-extra] > summary').click();
const submit = (page) => page.getByRole('button', { name: 'დაადასტურე' }).click();
const sent = (calls) => calls.filter((c) => c.table === 'rpc/accept_publisher_invite').map((c) => c.body);

test.describe('გამომცემელი პირადი ბმულით', () => {
  test('უბმულოდ: მოწვევითაა, ფორმა არ ჩანს, მისამართი ჩანს; ბაზას არაფერი ეკითხება', async ({ page }) => {
    const calls = await mockSupabase(page);
    for (const [url, text] of [['/publishers/join/', 'გამომცემლებს ჩვენ ვიწვევთ'], ['/en/publishers/join/', 'Publishers join by invitation']]) {
      await page.goto(url);
      await expect(page.locator('[data-closed]')).toContainText(text);
      await expect(page.locator('[data-closed] a[href^="mailto:"]')).toBeVisible();
      await expect(page.locator('[data-form]')).toBeHidden();
    }
    expect(calls.filter((c) => /publisher/.test(c.table))).toEqual([]);
  });

  test('მოკლე გზა: სახელი და მეილი უკვე წერია; ჟანრი, პლატფორმა, თანხმობა და მზადაა', async ({ page }) => {
    const calls = await mockSupabase(page, { db: db({ country: 'PL' }) });
    await open(page);
    await expect(page.locator('[data-closed]')).toBeHidden();
    await expect(page.getByLabel('გამომცემლის სახელი')).toHaveValue('Realfox Publishing');
    await expect(page.getByLabel('საკონტაქტო მეილი')).toHaveValue('pitches@realfox.example');
    await expect(page.locator('[data-extra] summary')).toContainText('პოლონეთი');
    await expect(page.locator('[data-delivery]')).toBeHidden();
    await expect(page.getByRole('checkbox', { name: /ვეთანხმები/ })).not.toBeChecked();
    await pick(page);
    await submit(page);
    await expect(page.locator('[data-msg]')).toContainText('თანხმობა აუცილებელია');
    await expect(page.getByRole('checkbox', { name: /ვეთანხმები/ })).toBeFocused();
    expect(sent(calls)).toEqual([]);
    await agree(page);
    await submit(page);
    await expect(page.locator('[data-done]')).toContainText('მზადაა!');
    await expect(page.locator('[data-form]')).toBeHidden();
    await expect(page.locator('[data-done] a')).toHaveAttribute('href', /\/publishers\/view\/\?s=realfox-publishing$/);
    const [body] = sent(calls);
    expect(body.p_token).toBe(TOKEN);
    expect(body.p).toMatchObject({ name: 'Realfox Publishing', contact_email: 'pitches@realfox.example', genres: ['Puzzle'], platforms: ['pc'], country: 'PL',
      site: '', offers: [], stages: ['prototype', 'demo', 'vertical_slice', 'nearly_done'], delivery: 'email', consent: true, lang: 'ka' });
  });

  test('შემოწმება ფოკუსით; დაკეცილ ნაწილში შეცდომა თავისით იხსნება; მეილის შესწორება და დამატებითი ველები', async ({ page }) => {
    const calls = await mockSupabase(page, { db: db({ name: '', email: '' }) });
    await open(page);
    await submit(page);
    await expect(page.locator('[data-msg]')).toHaveText('ჩაწერე გამომცემლის სახელი.');
    await expect(page.getByLabel('გამომცემლის სახელი')).toBeFocused();
    await expect(page.getByLabel('გამომცემლის სახელი')).toHaveAttribute('aria-invalid', 'true');
    await page.getByLabel('გამომცემლის სახელი').fill('Realfox');
    await page.getByLabel('საკონტაქტო მეილი').fill('not-an-email');
    await submit(page);
    await expect(page.getByLabel('საკონტაქტო მეილი')).toBeFocused();
    await page.getByLabel('საკონტაქტო მეილი').fill('New@Realfox.example');
    await pick(page);
    await agree(page);
    await openMore(page);
    await page.getByLabel('ვებსაიტი').fill('http://realfox.example');
    await openMore(page);
    await submit(page);
    await expect(page.getByLabel('ვებსაიტი')).toBeFocused();
    await page.getByLabel('ვებსაიტი').fill('realfox.example');
    await page.getByLabel('ქვეყანა').selectOption('PL');
    for (const s of ['პროტოტიპი', 'Vertical slice', 'თითქმის მზა']) await page.locator('[data-group="stages"] .pub-pick', { hasText: s }).click();
    await page.locator('.pub-pick', { hasText: 'მარკეტინგი' }).click();
    await page.getByLabel('რამდენ დღეში პასუხობთ').fill('5');
    await submit(page);
    await expect(page.locator('[data-done]')).toBeVisible();
    expect(sent(calls)).toHaveLength(1);
    expect(sent(calls)[0].p).toMatchObject({ contact_email: 'new@realfox.example', site: 'https://realfox.example', country: 'PL', stages: ['demo'], offers: ['marketing'], response_days: 5 });
  });

  for (const [state, text] of [['used', 'უკვე გამოყენებულია'], ['expired', 'ვადა გაუვიდა'], ['cancelled', 'აღარ მოქმედებს'], ['invalid', 'ბმული არასწორია']]) {
    test(`ბმული არ მუშაობს: ${state}`, async ({ page }) => {
      await mockSupabase(page, { db: { 'rpc/publisher_invite': { state, ...(state === 'used' ? { slug: 'realfox' } : {}) } } });
      await page.goto(`/publishers/join/?t=${TOKEN}`);
      await expect(page.locator('[data-closed-text]')).toContainText(text);
      await expect(page.locator('[data-form]')).toBeHidden();
      await expect(page.locator('[data-closed-page]')).toBeVisible({ visible: state === 'used' });
    });
  }

  test('პასუხები გაგზავნისას: დაკავებული მეილი, ამასობაში გამოყენებული ბმული, ხელით დამტკიცება, ბაზის შეცდომა', async ({ page }) => {
    let reply = { state: 'email' };
    await mockSupabase(page, { db: db({}, () => reply) });
    await open(page);
    await pick(page);
    await agree(page);
    await submit(page);
    await expect(page.locator('[data-msg]')).toContainText('უკვე დარეგისტრირებულია');
    await expect(page.getByLabel('საკონტაქტო მეილი')).toBeFocused();
    reply = { state: 'ok', status: 'pending', slug: null };
    await submit(page);
    await expect(page.locator('[data-done]')).toContainText('GGI-ის გუნდი გადახედავს');
    await expect(page.locator('[data-done-page]')).toBeHidden();
    reply = { state: 'used' };
    await open(page);
    await pick(page);
    await agree(page);
    await submit(page);
    await expect(page.locator('[data-closed-text]')).toContainText('უკვე გამოყენებულია');
    await expect(page.locator('[data-form]')).toBeHidden();
  });

  test('შესული წევრი ირჩევს: კაბინეტი ან მხოლოდ მეილი', async ({ page }) => {
    let reply = { state: 'exists' };
    const calls = await mockSupabase(page, { signedIn: true, db: db({}, () => reply) });
    await open(page);
    await expect(page.locator('[data-guest]')).toBeHidden();
    await expect(page.getByRole('radio', { name: /საიტის კაბინეტით/ })).toBeChecked();
    await pick(page);
    await agree(page);
    await submit(page);
    await expect(page.locator('[data-msg]')).toContainText('უკვე აქვს გამომცემლის კაბინეტი');
    await page.getByRole('radio', { name: /მხოლოდ მეილით/ }).check();
    reply = OK;
    await submit(page);
    await expect(page.locator('[data-done]')).toBeVisible();
    expect(sent(calls).map((b) => b.p.delivery)).toEqual(['account', 'email']);
  });

  test('ინგლისური: ტექსტები, შეცდომა და ენა', async ({ page }) => {
    const calls = await mockSupabase(page, { db: db({ name: '' }) });
    await open(page, '/en');
    await expect(page.locator('h1')).toHaveText('Join as a publisher');
    await page.getByRole('button', { name: 'Confirm' }).click();
    await expect(page.locator('[data-msg]')).toHaveText('Enter the publisher name.');
    await page.getByLabel('Publisher name').fill('Realfox');
    await page.locator('.pub-pick', { hasText: 'Puzzle' }).first().click();
    await page.locator('.pub-pick', { hasText: 'PC' }).click();
    await page.getByRole('checkbox', { name: /I agree/ }).check();
    await page.getByRole('button', { name: 'Confirm' }).click();
    await expect(page.locator('[data-done]')).toContainText('You are in!');
    expect(sent(calls)[0].p.lang).toBe('en');
  });

  test('375px: ეკრანს არ სცდება', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 800 });
    await mockSupabase(page, { db: db() });
    await page.goto('/publishers/join/');
    await noOverflow(page, expect);
    await open(page);
    await page.locator('.pub-more-genres summary').click();
    await openMore(page);
    await noOverflow(page, expect);
  });
});
