// GGI-ის სიახლეების გამოწერა პირადი ბმულით (/subscribe/#t=…) და გუნდის გვერდის „გამოწერები“.
import fs from 'node:fs';
import { test, expect } from '@playwright/test';
import { mockSupabase, XSS } from './mock.js';

const TOKEN = `ZW58MTc5OTk5OTk5OXxhQGIuY28.${'0a'.repeat(16)}`;
const LEAVE = 'aaaaaaaa-0000-4000-8000-000000000001';
const LINE = 'GGI (ggi.ge) will send news about Georgian games, studios and events to this address, once a month at most.';
const NEWS = { id: 'news', title: 'GGI news', sentence: LINE, leave: null };
const GAME = { id: 'game', title: 'A game', sentence: 'GGI will send letters about one game, once a month at most.', leave: null };
const OPEN = { state: 'open', email: 'team@acme.example', topics: [NEWS] };
const rpc = (calls, name) => calls.filter((c) => c.table === `rpc/${name}`);
const go = (page) => page.getByRole('button', { name: 'Subscribe', exact: true });

test.describe('გამოწერის გვერდი', () => {
  test('გახსნა არ იწერს; ღილაკი იწერს ზუსტად ნაჩვენებ წინადადებას; გასაღები მისამართიდან ქრება', async ({ page }) => {
    const calls = await mockSupabase(page, { db: { 'rpc/news_link': OPEN, 'rpc/news_subscribe': { state: 'ok', leave: { news: LEAVE } }, 'rpc/unsubscribe': true } });
    await page.goto(`/en/subscribe/#t=${TOKEN}`);
    await expect(page.locator('[data-mail]')).toHaveText('team@acme.example');
    await expect(page.locator('[data-line]')).toHaveText(LINE);
    await expect(page).toHaveURL(/\/en\/subscribe\/$/);
    await expect(page.locator('[data-box] input')).toHaveCount(0);
    await expect(page.locator('[data-box] button:visible')).toHaveCount(1);
    await page.waitForLoadState('networkidle');
    expect(rpc(calls, 'news_link').map((c) => c.body)).toEqual([{ p_token: TOKEN, p_lang: 'en' }]);
    expect(rpc(calls, 'news_subscribe')).toEqual([]);
    await go(page).click();
    await expect(page.locator('[data-msg]')).toHaveText('Done, you are subscribed. We will not send a confirmation email.');
    expect(rpc(calls, 'news_subscribe').map((c) => c.body)).toEqual([{ p_token: TOKEN, p_lang: 'en', p_topics: [{ id: 'news', sentence: LINE }] }]);
    await expect(go(page)).toBeHidden();
    await page.getByRole('button', { name: 'Unsubscribe' }).click();
    await expect(page.locator('[data-msg]')).toHaveText('You have unsubscribed. You will no longer get these emails.');
    expect(rpc(calls, 'unsubscribe').map((c) => c.body)).toEqual([{ t: LEAVE }]);
    await expect(go(page)).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
  });

  test('მეორე ენაზე გადასვლისას ბმული მუშაობს', async ({ page }) => {
    const calls = await mockSupabase(page, { db: { 'rpc/news_link': OPEN } });
    await page.goto(`/en/subscribe/#t=${TOKEN}`);
    await expect(page.locator('[data-box]')).toBeVisible();
    await page.locator('[data-lang-switch] a[data-lang-link="ka"]').click();
    await expect(page.getByRole('button', { name: 'გამოწერა', exact: true })).toBeVisible();
    await expect(page).toHaveURL(/:\d+\/subscribe\/$/);
    expect(rpc(calls, 'news_link').at(-1).body).toEqual({ p_token: TOKEN, p_lang: 'ka' });
  });

  test('დამატებითი თემა ცალკე, მოუნიშნავი ველია', async ({ page }) => {
    const calls = await mockSupabase(page, { db: { 'rpc/news_link': { ...OPEN, topics: [NEWS, GAME] }, 'rpc/news_subscribe': { state: 'ok', leave: { news: LEAVE } } } });
    await page.goto(`/en/subscribe/#t=${TOKEN}`);
    const tick = page.getByRole('checkbox', { name: GAME.sentence });
    await expect(tick).not.toBeChecked();
    await go(page).click();
    await expect(page.locator('[data-msg]')).toHaveClass(/ok/);
    expect(rpc(calls, 'news_subscribe')[0].body.p_topics).toEqual([{ id: 'news', sentence: LINE }]);
    await go(page).click(); // მხოლოდ მეორე თემაა დარჩენილი და არ არის მონიშნული
    await expect(page.locator('[data-msg]')).toHaveText('Tick what you would like to get.');
    await tick.check();
    await go(page).click();
    await expect.poll(() => rpc(calls, 'news_subscribe').length).toBe(2);
    expect(rpc(calls, 'news_subscribe')[1].body.p_topics).toEqual([{ id: 'game', sentence: GAME.sentence }]);
  });

  test('უკვე გამოწერილი: ღილაკი „Unsubscribe“', async ({ page }) => {
    await mockSupabase(page, { db: { 'rpc/news_link': { ...OPEN, topics: [{ ...NEWS, leave: LEAVE }] } } });
    await page.goto(`/en/subscribe/#t=${TOKEN}`);
    await expect(page.locator('[data-msg]')).toHaveText('This address is already subscribed.');
    await expect(go(page)).toBeHidden();
    await expect(page.getByRole('button', { name: 'Unsubscribe' })).toBeVisible();
  });

  for (const [name, hash, db, text] of [
    ['უბმულოდ', '', {}, 'This page opens with the personal link GGI sends by email.'],
    ['ვადაგასული', `#t=${TOKEN}`, { 'rpc/news_link': { state: 'expired' } }, 'This link has expired. Reply to our email and we will send a new one.'],
    ['არასწორი', `#t=${TOKEN}`, { 'rpc/news_link': { state: 'invalid' } }, 'The link is incomplete. Open it straight from the email.'],
  ]) {
    test(`${name}: ღილაკი არ ჩანს`, async ({ page }) => {
      const calls = await mockSupabase(page, { db });
      await page.goto(`/en/subscribe/${hash}`);
      await expect(page.locator('[data-msg]')).toHaveText(text);
      await expect(page.locator('[data-box]')).toBeHidden();
      if (!hash) expect(rpc(calls, 'news_link')).toEqual([]);
    });
  }

  test('ტექსტი შეიცვალა ან სერვერი არ პასუხობს: არაფერი იწერება და ჩანს, რატომ', async ({ page }) => {
    await mockSupabase(page, { db: { 'rpc/news_link': OPEN, 'rpc/news_subscribe': { state: 'changed' } } });
    await page.goto(`/en/subscribe/#t=${TOKEN}`);
    await go(page).click();
    await expect(page.locator('[data-msg]')).toHaveText('The text has changed in the meantime. Please read the new one and press again.');
    await expect(go(page)).toBeEnabled();
  });
});

test.describe('გუნდის გვერდი: გამოწერები', () => {
  const LIST = [
    { email: 'on@acme.example', topic: 'news', title: 'GGI-ის სიახლეები', lang: 'en', sentence: LINE, consented_at: '2027-01-12T10:00:00Z', withdrawn_at: null },
    { email: 'off@acme.example', topic: 'news', title: 'GGI-ის სიახლეები', lang: 'ka', sentence: XSS, consented_at: '2027-01-12T10:00:00Z', withdrawn_at: '2027-01-13T10:00:00Z' },
  ];
  const db = (rank) => ({ 'rpc/my_rank': rank, 'rpc/staff_news_consents': LIST,
    'rpc/create_news_links': { expires_at: '2027-03-03T10:00:00Z', links: [{ email: 'new@acme.example', state: 'new', token: TOKEN }, { email: 'off@acme.example', state: 'left' }] } });

  test('ბმულები სიაზე: ცხრილი და ფაილი', async ({ page }) => {
    const calls = await mockSupabase(page, { signedIn: true, db: db(2) });
    await page.goto('/admin/#subscriptions');
    await page.getByRole('button', { name: 'შექმენი ბმულები' }).click();
    await expect(page.locator('[data-subs-msg]')).toHaveText('მისამართი ვერ ვიპოვე. ჩასვი თითო ხაზზე ერთი.');
    await page.getByLabel('მისამართები').fill('Acme <NEW@acme.example>\noff@acme.example');
    await page.getByRole('button', { name: 'შექმენი ბმულები' }).click();
    await expect(page.locator('[data-subs-sum]')).toContainText('ბმული: 1 · გააუქმა, აღარ მისწერო: 1');
    expect(rpc(calls, 'create_news_links').map((c) => c.body)).toEqual([{ p_emails: ['new@acme.example', 'off@acme.example'], p_lang: 'en' }]);
    await expect(page.locator('[data-link-state="new"] td').nth(1)).toContainText(`/en/subscribe/#t=${TOKEN}`);
    const [file] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'გადმოწერე ფაილი (CSV)' }).click()]);
    expect(file.suggestedFilename()).toBe('ggi-subscribe-links.csv');
    const csv = fs.readFileSync(await file.path(), 'utf8');
    expect(csv).toContain(`/en/subscribe/#t=${TOKEN}"`);
    expect(csv).toContain('"off@acme.example","left",""');
  });

  test('ვინ გამოიწერა: სია, რიცხვები, ფაილი; ტექსტი კოდად არ სრულდება', async ({ page }) => {
    await mockSupabase(page, { signedIn: true, db: db(2) });
    await page.goto('/admin/#subscriptions');
    await expect(page.locator('[data-subs-count]')).toHaveText('მოქმედი: 1 · გაუქმებული: 1');
    await expect(page.locator('[data-sub]')).toHaveCount(2);
    await expect(page.locator('[data-sub="on"]')).toContainText('on@acme.example');
    await expect(page.locator('[data-sub="off"]')).toContainText(XSS);
    expect(await page.evaluate(() => window.__xss)).toBeUndefined();
    const [file] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'გადმოწერე სია (CSV)' }).click()]);
    expect(file.suggestedFilename()).toBe('ggi-subscribers.csv');
    expect(fs.readFileSync(await file.path(), 'utf8')).toContain('"on@acme.example","news","en"');
  });

  test('მოდერატორს არ უჩანს', async ({ page }) => {
    const calls = await mockSupabase(page, { signedIn: true, db: db(1) });
    await page.goto('/admin/#subscriptions');
    await expect(page.locator('#dashboard')).toBeVisible();
    await expect(page.locator('#subscriptions')).toBeHidden();
    await page.waitForLoadState('networkidle');
    expect(rpc(calls, 'staff_news_consents')).toEqual([]);
  });
});
