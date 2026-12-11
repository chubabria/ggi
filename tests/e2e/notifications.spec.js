// შეტყობინებები (/notifications/): სია, წაუკითხავის გამოყოფა, წაკითხულად მონიშვნა, საკონტაქტოს ბმული, ცარიელი და სტუმრის ხედი.
import { test, expect } from '@playwright/test';
import { mockSupabase, XSS } from './mock.js';

const ago = (min) => new Date(Date.now() - min * 60000).toISOString();
const notice = (over = {}) => ({ id: 3, kind: 'pitch_answer', data: { game: 'hellven', publisher: 'Quietfox', answer: 'interested' }, created_at: ago(5), read_at: null, ...over });
const rpc = (calls, name) => calls.filter((c) => c.table === `rpc/${name}`).map((c) => c.body);
const noOverflow = async (page) => expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), 'ჰორიზონტალური გადახვევა').toBeLessThanOrEqual(0);
const item = (page, id) => page.locator(`[data-notice="${id}"]`);

test('სტუმარი: შესვლის ბმული, ბაზას არ ეკითხება', async ({ page }) => {
  const calls = await mockSupabase(page);
  await page.goto('/notifications/');
  await expect(page.getByRole('heading', { level: 1, name: 'შეტყობინებები' })).toBeVisible();
  await expect(page.locator('[data-state]')).toHaveText('შეტყობინებების სანახავად შედი ანგარიშში.');
  await expect(page.locator('[data-guest] a')).toHaveAttribute('href', '/login/?next=%2Fnotifications%2F');
  await expect(page.locator('[data-list]')).toBeHidden();
  expect(rpc(calls, 'my_notifications')).toEqual([]);
});

test('სია: ტექსტი, დრო, წაუკითხავი გამოყოფილია, ნახვისას წაკითხულად ინიშნება', async ({ page }) => {
  await page.addInitScript(() => { window.__unread = []; window.addEventListener('ggi:unread', (e) => window.__unread.push(e.detail)); });
  const calls = await mockSupabase(page, { signedIn: true, db: {
    'rpc/my_notifications': [
      notice(),
      notice({ id: 2, data: { game: 'hellven', publisher: `Pub ${XSS}`, answer: 'more_info' }, created_at: '2026-12-03T08:00:00Z' }),
      notice({ id: 1, kind: 'pitch_sent', data: { game: 'unknown-game', count: 2 }, created_at: '2026-12-02T08:00:00Z', read_at: '2026-12-02T09:00:00Z' }),
    ],
    'rpc/mark_notifications_read': 2,
    'rpc/unread_notifications': 0,
  } });
  await page.goto('/notifications/');
  await expect(page.locator('[data-items] li')).toHaveCount(3);
  const a = item(page, 3);
  await expect(a.locator('.nt-title')).toHaveText('Quietfox დაინტერესდა „Hellven“-ით ახალი');
  await expect(a.locator('.nt-title')).toHaveAttribute('href', /\/dev\/replies\/$/);
  await expect(a.locator('.nt-text')).toHaveText('საკონტაქტო ახლა ჩანს შენს კაბინეტში.');
  await expect(a.locator('.nt-when')).toHaveText('5 წუთის წინ');
  await expect(a).toHaveAttribute('data-tone', 'good');
  await expect(a).not.toHaveClass(/read/);
  const b = item(page, 2);
  await expect(b.locator('.nt-title')).toContainText('<img src=x');
  await expect(b).toHaveAttribute('data-tone', 'info');
  const c = item(page, 1);
  await expect(c).toHaveClass(/read/);
  await expect(c.locator('.nt-new')).toHaveCount(0);
  await expect(c.locator('.nt-title')).toHaveText('„unknown-game“ გაეგზავნა ახალ გამომცემელს');
  await expect(c.locator('.nt-title')).toHaveAttribute('href', /\/dev\/$/);
  await expect(page.locator('[data-state]')).toHaveText('2 ახალი შეტყობინება.');
  await expect(page.getByRole('link', { name: 'ნახე საკონტაქტო' })).toHaveAttribute('href', /\/dev\/replies\/$/);
  await expect.poll(() => rpc(calls, 'mark_notifications_read')).toEqual([{ p_ids: [3, 2] }]);
  await expect.poll(() => page.evaluate(() => window.__unread)).toEqual([0]);
  expect(await page.evaluate(() => window.__xss)).toBeUndefined();
});

test('ყველა წაკითხულია: მონიშვნა არ იგზავნება; საკონტაქტოს ღილაკი მხოლოდ დაინტერესებაზე', async ({ page }) => {
  const calls = await mockSupabase(page, { signedIn: true, db: { 'rpc/my_notifications': [notice({ kind: 'pitch_returned', data: { game: 'hellven', note: 'დაამატე ტრეილერი' }, read_at: ago(1) })] } });
  await page.goto('/notifications/');
  await expect(item(page, 3).locator('.nt-text')).toHaveText('გუნდის შენიშვნა: დაამატე ტრეილერი');
  await expect(page.locator('[data-after]')).toBeVisible();
  await expect(page.getByRole('link', { name: 'ნახე საკონტაქტო' })).toHaveCount(0);
  await expect(page.locator('[data-state]')).toBeHidden();
  expect(rpc(calls, 'mark_notifications_read')).toEqual([]);
});

test('რევიუ დაიმალა / ისევ ჩანს: მიზეზი და ბმული თამაშის გვერდზე', async ({ page }) => {
  await mockSupabase(page, { signedIn: true, db: {
    'rpc/my_notifications': [
      notice({ id: 12, kind: 'review_restored', data: { review: 'r1', game: 'hellven' }, created_at: ago(2) }),
      notice({ id: 11, kind: 'review_hidden', data: { review: 'r1', game: 'hellven', reason: `სპამი ${XSS}` }, created_at: ago(30) }),
    ],
    'rpc/mark_notifications_read': 2,
    'rpc/unread_notifications': 0,
  } });
  await page.goto('/notifications/');
  const hid = item(page, 11);
  await expect(hid.locator('.nt-title')).toHaveText('„Hellven“: შენი რევიუ გუნდმა დამალა ახალი');
  await expect(hid.locator('.nt-title')).toHaveAttribute('href', /\/games\/hellven\/#reviews$/);
  await expect(hid.locator('.nt-text')).toContainText('მიზეზი: სპამი <img src=x');
  await expect(hid).toHaveAttribute('data-tone', 'warn');
  const back = item(page, 12);
  await expect(back.locator('.nt-title')).toHaveText('„Hellven“: შენი რევიუ ისევ ჩანს ახალი');
  await expect(back.locator('.nt-text')).toHaveText('გუნდმა დამალვა მოხსნა.');
  await expect(back).toHaveAttribute('data-tone', 'good');
  await expect(page.getByRole('link', { name: 'ნახე საკონტაქტო' })).toHaveCount(0);
  await back.locator('.nt-title').click();
  await expect(page).toHaveURL(/\/games\/hellven\/#reviews$/);
  await expect(page.locator('#reviews')).toBeVisible();
});

test('ცარიელი სია', async ({ page }) => {
  await mockSupabase(page, { signedIn: true, db: { 'rpc/my_notifications': [] } });
  await page.goto('/notifications/');
  await expect(page.locator('[data-empty]')).toContainText('შეტყობინება ჯერ არ არის');
  await expect(page.locator('[data-list]')).toBeHidden();
  await expect(page.locator('[data-after]')).toBeHidden();
});

test('ჩატვირთვის შეცდომა', async ({ page }) => {
  await mockSupabase(page, { signedIn: true, fail: { 'rpc/my_notifications': { status: 500, message: 'boom' } } });
  await page.goto('/notifications/');
  await expect(page.locator('[data-state]')).toHaveText('შეტყობინებები ვერ ჩაიტვირთა. სცადე გვერდის განახლება.');
});

test('375px: გვერდზე გადახვევა არ არის', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 800 });
  await mockSupabase(page, { signedIn: true, db: { 'rpc/my_notifications': [notice({ data: { game: 'hellven', publisher: 'P'.repeat(120), answer: 'interested' } })] } });
  await page.goto('/notifications/');
  await expect(page.getByRole('link', { name: 'ნახე საკონტაქტო' })).toBeVisible();
  await noOverflow(page);
});
