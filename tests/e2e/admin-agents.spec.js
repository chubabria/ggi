// გუნდის გვერდი, „აგენტები“: ვინ ხედავს, რა ჩანს ფორმაში და რა იგზავნება ბაზაში.
import fs from 'node:fs';
import { test, expect } from '@playwright/test';
import { mockSupabase, USER, XSS } from './mock.js';
import { clean } from '../../src/lib/agent-settings.js';

const FILE = clean(JSON.parse(fs.readFileSync(new URL('../../agents/config.json', import.meta.url), 'utf8'))).settings;
const stored = (over = () => {}) => { const s = structuredClone(FILE); over(s); return s; };
const db = (rank, info = null, over = {}) => ({
  'rpc/my_rank': rank,
  profiles: [{ id: USER.id, username: 'tester', display_name: 'ტესტერი' }],
  'rpc/agent_settings_info': info,
  ...over,
});
const sent = (calls) => calls.filter((c) => c.table === 'rpc/set_agent_settings').map((c) => c.body.p);
const section = (page) => page.locator('[data-agents-admin]');

test.describe('აგენტები: წვდომა', () => {
  test('მოდერატორს განყოფილება არ უჩანს და ბაზას არ ეკითხება', async ({ page }) => {
    const calls = await mockSupabase(page, { signedIn: true, db: db(1) });
    await page.goto('/admin/#agents');
    await expect(page.locator('[data-my-role]')).toHaveText('მოდერატორი');
    await expect(section(page)).toBeHidden();
    expect(calls.filter((c) => c.table === 'rpc/agent_settings_info')).toHaveLength(0);
  });

  test('ადმინი ხედავს; სანამ არავის შეუნახავს, ჩანს კოდის პარამეტრები', async ({ page }) => {
    await mockSupabase(page, { signedIn: true, db: db(2) });
    await page.goto('/admin/#agents');
    const box = section(page);
    await expect(box).toBeVisible();
    await expect(box.locator('[data-agents-saved]')).toContainText('ჯერ არავის შეუცვლია');
    await expect(box.locator('[name="studios.enabled"]')).toBeChecked({ checked: FILE.studios.enabled });
    await expect(box.locator('[name="studios.maxPerRun"]')).toHaveValue(String(FILE.studios.maxPerRun));
    await expect(box.locator('[name="jobs.recheckDays"]')).toHaveValue(String(FILE.jobs.recheckDays));
    await expect(box.getByText('მტკიცებულების წესები')).toBeVisible();
  });
});

test.describe('აგენტები: ადმინი', () => {
  test('ბაზაში შენახული ჩანს, ვინ და როდის შეინახა; სახელი კოდად არ სრულდება', async ({ page }) => {
    const info = { settings: stored((s) => { s.jobs.enabled = false; s.watch.newsDays = 14; s.watch.developerAliases = { 'happy-bat-games': ['DIG Games'] }; }), updated_at: '2026-12-08T10:00:00Z', updated_by: `ბოსი ${XSS}` };
    await mockSupabase(page, { signedIn: true, db: db(2, info) });
    await page.goto('/admin/#agents');
    const box = section(page);
    await expect(box.locator('[data-agents-saved]')).toContainText('ბოლოს შეინახა ბოსი <img');
    await expect(box.locator('[name="jobs.enabled"]')).not.toBeChecked();
    await expect(box.locator('[data-agents-group="jobs"]')).toHaveClass(/off/);
    await expect(box.locator('[name="watch.newsDays"]')).toHaveValue('14');
    await expect(box.locator('[name="aliases"]')).toHaveValue('happy-bat-games: DIG Games');
    expect(await page.evaluate(() => window.__xss)).toBeUndefined();
  });

  test('ცვლის ჩამრთველს, რიცხვს და სახელებს: ბაზაში მიდის მთელი, შემოწმებული ობიექტი', async ({ page }) => {
    const calls = await mockSupabase(page, { signedIn: true, db: db(2, { settings: stored(), updated_at: '2026-12-08T10:00:00Z', updated_by: 'ტესტერი' }) });
    await page.goto('/admin/#agents');
    const box = section(page);
    await box.locator('[name="studios.sources.itch"]').uncheck();
    await box.locator('[name="studios.maxPerRun"]').fill('3');
    await box.locator('[name="aliases"]').fill('happy-bat-games: DIG Games, Happy Bat');
    await box.getByRole('button', { name: 'პარამეტრების შენახვა' }).click();
    await expect(box.locator('[data-agents-msg]')).toContainText('შეინახა');
    const want = stored((s) => { s.studios.sources.itch = false; s.studios.maxPerRun = 3; s.watch.developerAliases = { 'happy-bat-games': ['DIG Games', 'Happy Bat'] }; });
    expect(sent(calls)).toEqual([want]);
  });

  test('უცვლელ ფორმას არ აგზავნის; „გაუქმება“ აბრუნებს შენახულს', async ({ page }) => {
    const calls = await mockSupabase(page, { signedIn: true, db: db(2, { settings: stored(), updated_at: '2026-12-08T10:00:00Z', updated_by: 'ტესტერი' }) });
    await page.goto('/admin/#agents');
    const box = section(page);
    await box.getByRole('button', { name: 'პარამეტრების შენახვა' }).click();
    await expect(box.locator('[data-agents-msg]')).toHaveText('არაფერი შეცვლილა.');
    await box.locator('[name="watch.enabled"]').uncheck();
    await expect(box.locator('[data-agents-group="watch"]')).toHaveClass(/off/);
    await box.getByRole('button', { name: 'ცვლილებების გაუქმება' }).click();
    await expect(box.locator('[name="watch.enabled"]')).toBeChecked();
    await expect(box.locator('[data-agents-group="watch"]')).not.toHaveClass(/off/);
    expect(sent(calls)).toHaveLength(0);
  });

  test('არასწორ სახელების სიას არ აგზავნის და ამბობს, რა არის არასწორი', async ({ page }) => {
    const calls = await mockSupabase(page, { signedIn: true, db: db(2) });
    await page.goto('/admin/#agents');
    const box = section(page);
    await box.locator('[name="aliases"]').fill('ასეთი-სტუდია-არ-არის: X');
    await box.getByRole('button', { name: 'პარამეტრების შენახვა' }).click();
    await expect(box.locator('[data-agents-msg]')).toContainText('მისამართი');
    await box.locator('[name="aliases"]').fill('no-such-studio-here: X');
    await box.getByRole('button', { name: 'პარამეტრების შენახვა' }).click();
    await expect(box.locator('[data-agents-msg]')).toContainText('კატალოგში არ არის');
    expect(sent(calls)).toHaveLength(0);
  });

  test('ბაზის უარი ჩანს გასაგებ ტექსტად', async ({ page }) => {
    await mockSupabase(page, { signedIn: true, db: db(2), fail: { 'rpc/set_agent_settings': { message: 'forbidden' } } });
    await page.goto('/admin/#agents');
    const box = section(page);
    await box.getByRole('button', { name: 'პარამეტრების შენახვა' }).click();
    await expect(box.locator('[data-agents-msg]')).toHaveText('ამის უფლება არ გაქვს.');
  });

  test('ჟურნალში ჩანს, რა შეიცვალა', async ({ page }) => {
    const mod_log = [{ id: 5, actor_id: USER.id, action: 'agents_settings', target_user: null, detail: { first: false, changed: { 'studios.sources.itch': false } }, created_at: '2026-12-08T10:00:00Z' }];
    await mockSupabase(page, { signedIn: true, db: db(2, null, { mod_log }) });
    await page.goto('/admin/#agents');
    await expect(page.locator('[data-log-row="agents_settings"]')).toContainText('ტესტერი — შეცვალა პარამეტრები: აგენტები — სად ეძებს სტუდიებს, „itch.io“: გამორთო');
  });
});
