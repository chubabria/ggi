// გუნდის დეშბორდი (ფინანსები, ბოლო მოქმედებები) და აგენტების შენახვის ზოლი.
import fs from 'node:fs';
import { test, expect } from '@playwright/test';
import { mockSupabase, USER, OTHER, XSS } from './mock.js';
import { clean } from '../../src/lib/agent-settings.js';

const FILE = clean(JSON.parse(fs.readFileSync(new URL('../../agents/config.json', import.meta.url), 'utf8'))).settings;
const db = (rank, over = {}) => ({
  'rpc/my_rank': rank,
  profiles: [{ id: OTHER.id, username: 'gamer_one', display_name: `გეიმერი ${XSS}` }, { id: USER.id, username: 'tester', display_name: 'ტესტერი' }],
  mod_log: [
    { id: 2, actor_id: USER.id, action: 'points', target_user: OTHER.id, detail: { points: 40, reason: 'ტურნირი' }, created_at: '2026-12-03T10:00:00Z' },
    { id: 1, actor_id: USER.id, action: 'review_hide', target_user: OTHER.id, detail: { reason: 'სპამი' }, created_at: '2026-12-02T11:00:00Z' },
  ],
  'rpc/agent_settings_info': { settings: FILE, updated_at: '2026-12-08T10:00:00Z', updated_by: 'ტესტერი' },
  ...over,
});
const noOverflow = (page) => page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);

test.describe('დეშბორდი', () => {
  test('ფინანსები: მიზნები და ექვსი თვის სვეტები საჯარო ჟურნალიდან', async ({ page }) => {
    await mockSupabase(page, { signedIn: true, db: db(1) });
    await page.goto('/admin/');
    const money = page.locator('[data-dash-money]');
    await expect(money).toBeVisible();
    await expect(page.getByRole('heading', { name: 'დონაცია და ფინანსები' })).toBeVisible();
    await expect(page.locator('#dashboard').getByRole('link', { name: /საჯარო ფინანსები/ })).toHaveAttribute('href', /\/finances\/$/);
    await expect(money.locator('[data-dash-month]')).toHaveCount(6);
    await expect(money.locator('[data-dash-month]').first()).toHaveAttribute('aria-label', /შემოსავალი .*, ხარჯი /);
    await expect(money.locator('[data-dash-goal]').first().locator('[role="progressbar"]')).toHaveAttribute('aria-valuenow', /\d+/);
    await expect(money.locator('[data-dash-when]').first()).not.toBeEmpty();
    expect(await noOverflow(page)).toBe(true);
    await page.setViewportSize({ width: 375, height: 812 });
    expect(await noOverflow(page)).toBe(true);
    if (process.env.DASH_SHOTS) await page.screenshot({ path: `${process.env.DASH_SHOTS}/dash-${test.info().project.name}.png`, fullPage: true });
  });

  test('ბოლო მოქმედებები: ჟურნალის ჩანაწერები, ტექსტი კოდად არ სრულდება', async ({ page }) => {
    await mockSupabase(page, { signedIn: true, db: db(1) });
    await page.goto('/admin/');
    const rows = page.locator('[data-dash-recent] [data-dash-act]');
    await expect(rows).toHaveCount(2);
    await expect(rows.first()).toContainText('ტესტერი');
    await expect(rows.first()).toContainText('გეიმერი <img');
    await expect(page.locator('[data-dash-recent]').locator('..').getByRole('link', { name: /მთელი ჟურნალი/ }).first()).toBeVisible();
    expect(await page.evaluate(() => window.__xss)).toBeUndefined();
  });

  test('კონტენტი: საიტის რაოდენობები; ფიჩერების ცხრილი მოდერატორს არ უჩანს და ბაზას არ ეკითხება', async ({ page }) => {
    const calls = await mockSupabase(page, { signedIn: true, db: db(1) });
    await page.goto('/admin/');
    const tiles = page.locator('[data-dash-content] [data-dash-tile]');
    await expect(tiles).toHaveCount(5);
    await expect(tiles.filter({ hasText: 'თამაში' })).toHaveAttribute('href', /\/games\/$/);
    await expect(tiles.first().locator('b')).toHaveText(/^\d+$/);
    await expect(page.locator('[data-dash-recent] [data-dash-act]')).toHaveCount(2);
    await expect(page.locator('[data-dash-usage]')).toBeHidden();
    expect(calls.filter((c) => c.table === 'rpc/staff_stats')).toHaveLength(0);
  });

  test('კონტენტი: ადმინს უჩანს მოკლე ცხრილი, მდგარ ფიჩერს ყვითელი ნიშანი აქვს', async ({ page }) => {
    const f = (key, users, d30, total, last) => ({ key, group: 'write', users, d30, d7: 0, total, last });
    await mockSupabase(page, { signedIn: true, db: db(2, { 'rpc/staff_stats': { members: {}, weeks: [], features: [
      f('reviews', 14, 9, 30, '2026-12-08T10:00:00Z'), f('posts', 11, 6, 20, '2026-12-09T10:00:00Z'),
      f('playtest_reports', 4, 0, 5, '2026-11-02T10:00:00Z'), f('events', 0, 0, 0, null),
    ] } }) });
    await page.goto('/admin/');
    const rows = page.locator('[data-dash-usage] [data-dash-feature]');
    await expect(rows).toHaveCount(4);
    await expect(rows.first()).toContainText('რევიუ თამაშზე');
    await expect(rows.first()).toContainText('08.12');
    await expect(page.locator('[data-dash-feature="playtest_reports"] .flag')).toHaveText('30 დღეა არავის');
    await expect(page.locator('[data-dash-feature="events"] .flag')).toHaveText('არავის გამოუყენებია');
    await page.setViewportSize({ width: 375, height: 812 });
    expect(await noOverflow(page)).toBe(true);
  });

  test('ცარიელი ჟურნალი', async ({ page }) => {
    await mockSupabase(page, { signedIn: true, db: db(1, { mod_log: [] }) });
    await page.goto('/admin/');
    await expect(page.locator('[data-dash-recent]')).toHaveText('ჟურნალი ცარიელია.');
  });
});

test.describe('აგენტები: შენახვის ზოლი', () => {
  test('ითვლის შეუნახავ ცვლილებებს და გაუქმებისას ნულდება', async ({ page }) => {
    await mockSupabase(page, { signedIn: true, db: db(2) });
    await page.goto('/admin/#agents');
    const bar = page.locator('[data-agents-bar]');
    await expect(bar.locator('[data-agents-state]')).toHaveText('ცვლილება არ არის');
    await page.locator('[name="studios.maxPerRun"]').fill(String(FILE.studios.maxPerRun + 1));
    await page.locator('[name="jobs.enabled"]').click();
    await expect(bar.locator('[data-agents-state]')).toHaveText('2 შეუნახავი ცვლილება');
    await expect(bar).toHaveAttribute('data-dirty', '');
    await bar.getByRole('button', { name: 'ცვლილებების გაუქმება' }).click();
    await expect(bar.locator('[data-agents-state]')).toHaveText('ცვლილება არ არის');
    await expect(bar).not.toHaveAttribute('data-dirty', '');
  });

  test('ზოლი ეკრანის ძირს ეკვრის და გვერდს ჰორიზონტალურ სქროლს არ აძლევს', async ({ page }) => {
    await mockSupabase(page, { signedIn: true, db: db(2) });
    await page.goto('/admin/#agents');
    const bar = page.locator('[data-agents-bar]');
    await expect(bar).toBeVisible();
    await page.evaluate(() => window.scrollTo(0, 0));
    const vh = page.viewportSize().height;
    const box = await bar.boundingBox();
    expect(box.y + box.height).toBeLessThanOrEqual(vh);
    expect(box.y + box.height).toBeGreaterThan(vh - 40);
    expect(await noOverflow(page)).toBe(true);
    await page.setViewportSize({ width: 375, height: 812 });
    expect(await noOverflow(page)).toBe(true);
    if (process.env.DASH_SHOTS) await page.screenshot({ path: `${process.env.DASH_SHOTS}/agents-${test.info().project.name}.png` });
  });
});
