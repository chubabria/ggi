// მეილის ბმულები: /publishers/answer/?t=&a= და /publishers/manage/?t=[&a=]. მეილის სკანერი ბმულს წინასწარ ხსნის,
// ამიტომ გახსნა არაფერს ცვლის: მხოლოდ კითხულობს (token_delivery, manage_by_token 'status'); პასუხი და მოქმედება ღილაკით.
import { test, expect } from '@playwright/test';
import { mockSupabase } from './mock.js';
import { TOKEN, noOverflow } from './publishers-fixtures.js';

const rpc = (calls, name) => calls.filter((c) => c.table === `rpc/${name}`);

test.describe('პასუხი მეილის ბმულით', () => {
  test('გახსნა არ პასუხობს; დადასტურების შემდეგ იგზავნება', async ({ page }) => {
    const calls = await mockSupabase(page, { db: { 'rpc/token_delivery': { state: 'ok', game: 'hellven', status: 'sent' }, 'rpc/answer_by_token': 'ok' } });
    await page.goto(`/publishers/answer/?t=${TOKEN}&a=interested`);
    await expect(page.locator('[data-game]')).toHaveText('Hellven');
    await expect(page.locator('[data-pick="interested"]')).toHaveAttribute('aria-pressed', 'true');
    await page.waitForLoadState('networkidle');
    expect(rpc(calls, 'token_delivery').map((c) => c.body)).toEqual([{ p_token: TOKEN }]);
    expect(rpc(calls, 'answer_by_token')).toHaveLength(0);
    await expect(page.locator('[data-reasons]')).toBeHidden();
    await page.getByRole('button', { name: 'დაადასტურე: მაინტერესებს' }).click();
    await expect(page.locator('[data-msg]')).toHaveText('მადლობა! პასუხი გადაეცა დეველოპერს.');
    expect(rpc(calls, 'answer_by_token').map((c) => c.body)).toEqual([{ p_token: TOKEN, p_answer: 'interested', p_reason: '', p_note: '' }]);
    await expect(page.locator('[data-controls]')).toBeHidden();
    await expect(page.locator('[data-current]')).toHaveText('ახლანდელი პასუხი: მაინტერესებს');
  });

  test('„არ მერგება“: მიზეზი და შენიშვნა (არასავალდებულო)', async ({ page }) => {
    const calls = await mockSupabase(page, { db: { 'rpc/token_delivery': { state: 'ok', game: 'hellven', status: 'sent' }, 'rpc/answer_by_token': 'ok' } });
    await page.goto(`/publishers/answer/?t=${TOKEN}&a=declined`);
    const reasons = page.locator('[data-reasons]');
    await expect(reasons).toBeVisible();
    await expect(reasons.locator('legend')).toContainText('მიზეზი');
    await reasons.locator('.pub-pick', { hasText: 'სტადია ადრეა' }).click();
    await page.getByLabel(/შენიშვნა დეველოპერს/).fill('  ვერტიკალური ნაწილის შემდეგ მოგვწერეთ  ');
    await page.getByRole('button', { name: 'დაადასტურე: არ მერგება' }).click();
    await expect(page.locator('[data-msg]')).toHaveText('მადლობა! პასუხი გადაეცა დეველოპერს.');
    expect(rpc(calls, 'answer_by_token')[0].body).toEqual({ p_token: TOKEN, p_answer: 'declined', p_reason: 'too_early', p_note: 'ვერტიკალური ნაწილის შემდეგ მოგვწერეთ' });
  });

  test('პასუხის გარეშე ბმული: სამი ღილაკი, არჩევის შემდეგ დადასტურება', async ({ page }) => {
    const calls = await mockSupabase(page, { db: { 'rpc/token_delivery': { state: 'ok', game: 'unknown-game', status: 'more_info' }, 'rpc/answer_by_token': 'already' } });
    await page.goto(`/publishers/answer/?t=${TOKEN}`);
    await expect(page.locator('[data-game]')).toHaveText('unknown-game');
    await expect(page.locator('[data-current]')).toHaveText('ახლანდელი პასუხი: მეტი ინფორმაცია მინდა');
    await expect(page.locator('[data-pick="more_info"]')).toBeHidden(); // იგივე მეორედ არა
    await expect(page.locator('[data-send]')).toBeHidden();
    await page.locator('[data-pick="interested"]').click();
    await page.getByRole('button', { name: 'დაადასტურე: მაინტერესებს' }).click();
    await expect(page.locator('[data-msg]')).toHaveText('ამ თამაშზე უკვე უპასუხე. პასუხი არ შეცვლილა.');
    expect(rpc(calls, 'answer_by_token')).toHaveLength(1);
  });

  test('უკვე უპასუხა: ღილაკები არ ჩანს', async ({ page }) => {
    const calls = await mockSupabase(page, { db: { 'rpc/token_delivery': { state: 'ok', game: 'hellven', status: 'declined' } } });
    await page.goto(`/publishers/answer/?t=${TOKEN}&a=interested`);
    await expect(page.locator('[data-current]')).toHaveText('ახლანდელი პასუხი: არ მერგება');
    await expect(page.locator('[data-controls]')).toBeHidden();
    await expect(page.locator('[data-msg]')).toHaveText('ამ თამაშზე უკვე უპასუხე. პასუხი არ შეცვლილა.');
    expect(rpc(calls, 'answer_by_token')).toHaveLength(0);
  });

  test('არასწორი და ვადაგასული ბმული', async ({ page }) => {
    const calls = await mockSupabase(page, { db: { 'rpc/token_delivery': { state: 'expired' } } });
    await page.goto('/publishers/answer/?t=nope&a=interested');
    await expect(page.locator('[data-state]')).toHaveText('ბმული აღარ მუშაობს: თამაში ამოღებულია ან ბმული არასწორია.');
    await expect(page.locator('[data-panel]')).toBeHidden();
    expect(rpc(calls, 'token_delivery')).toHaveLength(0);
    await page.goto(`/publishers/answer/?t=${TOKEN}&a=interested`);
    await expect(page.locator('[data-state]')).toHaveText('ბმულს ვადა გაუვიდა. პასუხისთვის მოგვწერე.');
    await page.goto(`/en/publishers/answer/?t=${TOKEN}&a=interested`); // ინგლისურენოვანი გამომცემელი ამ ბმულს იღებს
    await expect(page.locator('[data-state]')).toHaveText('This link has expired. Please contact us to answer.');
    await expect(page.locator('h1')).toHaveText('Your answer');
  });

  test('ინგლისური ბმული (/en/) ინგლისურად იხსნება; 375px', async ({ browser, baseURL }) => {
    const context = await browser.newContext({ baseURL, locale: 'en-US', viewport: { width: 375, height: 800 } });
    const page = await context.newPage();
    await mockSupabase(page, { db: { 'rpc/token_delivery': { state: 'ok', game: 'hellven', status: 'sent' } } });
    await page.goto(`/en/publishers/answer/?t=${TOKEN}&a=more_info`);
    await expect(page.getByRole('button', { name: 'Confirm: Need more info' })).toBeVisible();
    await expect(page.locator('[data-answer]')).toHaveAttribute('lang', 'en');
    await noOverflow(page, expect);
    await context.close();
  });
});

test.describe('პაუზა და გამოწერა მეილის ბმულით', () => {
  const STATUS = { state: 'ok', name: 'Demo Quietfox Publishing', paused: false, paused_until: null, email_freq: 'weekly' };

  test('a=unsubscribe: გახსნისას მხოლოდ კითხულობს; ღილაკით უქმდება', async ({ page }) => {
    const calls = await mockSupabase(page, {
      db: { 'rpc/manage_by_token': (b) => (b.p_action === 'unsubscribe' ? { ...STATUS, email_freq: 'never', paused: true } : STATUS) },
    });
    await page.goto(`/publishers/manage/?t=${TOKEN}&a=unsubscribe`);
    await expect(page.locator('[data-name]')).toHaveText('Demo Quietfox Publishing');
    await expect(page.locator('[data-st-pause]')).toHaveText('იღებს თამაშებს');
    await expect(page.locator('[data-st-mail]')).toHaveText('მეილი: კვირაში ერთხელ, ერთ წერილად');
    await page.waitForLoadState('networkidle');
    expect(rpc(calls, 'manage_by_token').map((c) => c.body)).toEqual([{ p_token: TOKEN, p_action: 'status', p_until: null }]);
    const visible = await page.locator('[data-act]:visible').evaluateAll((els) => els.map((e) => e.dataset.act));
    expect(visible).toEqual(['unsubscribe', 'pause']);
    await expect(page.locator('[data-act="unsubscribe"]')).toHaveClass(/focus/);
    await page.locator('[data-do="unsubscribe"]').click();
    await expect(page.locator('[data-msg]')).toHaveText('გამოწერა გაუქმდა.');
    expect(rpc(calls, 'manage_by_token')[1].body).toEqual({ p_token: TOKEN, p_action: 'unsubscribe', p_until: null });
    await expect(page.locator('[data-st-pause]')).toHaveText('დაპაუზებულია');
    const after = await page.locator('[data-act]:visible').evaluateAll((els) => els.map((e) => e.dataset.act));
    expect(after.sort()).toEqual(['resume', 'subscribe']);
  });

  test('პაუზა თარიღით: ცუდი თარიღი ჩერდება, კარგი იგზავნება; დაბრუნება', async ({ page }) => {
    let st = STATUS;
    const calls = await mockSupabase(page, {
      db: { 'rpc/manage_by_token': (b) => {
        if (b.p_action === 'pause') st = { ...st, paused: true, paused_until: b.p_until };
        if (b.p_action === 'resume') st = { ...st, paused: false, paused_until: null };
        return st;
      } },
    });
    await page.goto(`/publishers/manage/?t=${TOKEN}&a=pause`);
    await expect(page.locator('[data-act="pause"]')).toHaveClass(/focus/);
    await page.locator('[data-until]').fill('2020-01-01');
    await page.locator('[data-do="pause"]').click();
    await expect(page.locator('[data-msg]')).toHaveText('თარიღი უნდა იყოს მომავალში, ერთ წლამდე.');
    expect(rpc(calls, 'manage_by_token')).toHaveLength(1);
    const next = new Date(Date.now() + 30 * 864e5).toISOString().slice(0, 10);
    await page.locator('[data-until]').fill(next);
    await page.locator('[data-do="pause"]').click();
    await expect(page.locator('[data-msg]')).toHaveText('დაპაუზებულია.');
    expect(rpc(calls, 'manage_by_token')[1].body).toEqual({ p_token: TOKEN, p_action: 'pause', p_until: next });
    await expect(page.locator('[data-st-pause]')).toHaveText(`დაპაუზებულია ${next}-მდე`);
    await page.locator('[data-do="resume"]').click();
    await expect(page.locator('[data-msg]')).toHaveText('დაბრუნდი: თამაშები ისევ მოვა.');
    await expect(page.locator('[data-st-pause]')).toHaveText('იღებს თამაშებს');
  });

  test('არასწორი და ვადაგასული ბმული; ინგლისური', async ({ page }) => {
    const calls = await mockSupabase(page, { db: { 'rpc/manage_by_token': { state: 'invalid' } } });
    await page.goto('/publishers/manage/');
    await expect(page.locator('[data-state]')).toHaveText('ბმული აღარ მუშაობს ან არასწორია. გამოიყენე ბოლო მეილის ბმული ან მოგვწერე.');
    expect(rpc(calls, 'manage_by_token')).toHaveLength(0);
    await page.goto(`/publishers/manage/?t=${TOKEN}`);
    await expect(page.locator('[data-state]')).toContainText('ბმული აღარ მუშაობს');
    await expect(page.locator('[data-panel]')).toBeHidden();
    await page.goto(`/en/publishers/manage/?t=${TOKEN}`);
    await expect(page.locator('h1')).toHaveText('Pause and email settings');
    await expect(page.locator('[data-state]')).toHaveText('This link no longer works or is wrong. Use the link from your latest email or contact us.');
  });

  test('375px: ეკრანს არ სცდება', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 800 });
    await mockSupabase(page, { db: { 'rpc/manage_by_token': STATUS } });
    await page.goto(`/publishers/manage/?t=${TOKEN}`);
    await expect(page.locator('[data-panel]')).toBeVisible();
    await noOverflow(page, expect);
  });
});
