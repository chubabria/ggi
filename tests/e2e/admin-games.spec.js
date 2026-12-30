// თამაშების კონტროლი (/admin/games/) და სტუდიის პასუხი (/studio-answer/): ვინ ხედავს, რა იგზავნება ბაზაში და რომ დაჭერის გარეშე არაფერი იგზავნება.
import fs from 'node:fs';
import { test, expect } from '@playwright/test';
import { mockSupabase, XSS } from './mock.js';

// საცდელ სიაში ნომრები გამოგონილია (99…): ნამდვილი თამაში კატალოგში შეიძლება შევიდეს და აქედან გაქრეს.
const REJECTED = JSON.parse(fs.readFileSync('tests/e2e/fixtures/agents/watch/rejected.json', 'utf8'));
const DIG = REJECTED.filter((r) => r.matched === 'DIG Games');
const GROUP = 'happy-bat-games--dig-games';
const TOKEN = 'ab'.repeat(32);
const GAME = 'hellven';

// ბაზის ასლი მეხსიერებაში: რასაც გვერდი აკეთებს, შემდეგ game_control()-ში ჩანს.
function base(over = {}) {
  const s = { blocks: [], returns: [], names: [], letters: [], ...over };
  const letter = (id) => s.letters.find((l) => l.id === id);
  return {
    s,
    db: {
      'rpc/my_rank': 2,
      'rpc/game_control': () => s,
      'rpc/block_game': (b) => { s.blocks.unshift({ slug: b.p_slug, name: b.p_name, reasons: b.p_reasons, note: b.p_note, at: '2026-12-28T10:00:00Z', by: 'ბოსი' }); return 'sent'; },
      'rpc/unblock_game': (b) => { s.blocks = s.blocks.filter((x) => x.slug !== b.p_slug); return 'sent'; },
      'rpc/return_games': (b) => { s.returns.push(...b.p_games.map((g) => ({ ...g, studio: b.p_studio, at: '2026-12-28T10:00:00Z' }))); return 'sent'; },
      'rpc/undo_return': (b) => { s.returns = s.returns.filter((r) => !b.p_keys.includes(r.key)); return 'sent'; },
      'rpc/save_studio_letter': (b) => { const l = { id: 'l1', group: b.p_group, token: TOKEN, lang: b.p_lang, subject: b.p_subject, body: b.p_body, channels: {} }; s.letters = [l]; return l; },
      'rpc/send_studio_letter': (b) => { Object.assign(letter(b.p_id), { email_state: 'queued', email_kind: 'first', email_to: b.p_to }); return 'sent'; },
      'rpc/mark_letter_channel': (b) => { letter(b.p_id).channels = b.p_sent ? { [b.p_channel]: '2026-12-28T10:00:00Z' } : {}; return letter(b.p_id); },
    },
  };
}
const sent = (calls, fn) => calls.filter((c) => c.table === `rpc/${fn}`).map((c) => c.body);
const open = async (page, over, fail) => {
  const b = base(over);
  const calls = await mockSupabase(page, { signedIn: true, db: b.db, fail });
  await page.goto('/admin/games/');
  await expect(page.locator('[data-view]')).toBeVisible();
  if (!fail) await expect(page.locator(`[data-group="${GROUP}"] [data-write]`)).toBeEnabled();
  return { calls, s: b.s };
};
const tab = (page, id) => page.locator(`[data-tab="${id}"]`);
const group = (page) => page.locator(`[data-group="${GROUP}"]`);

test.describe('თამაშების კონტროლი: წვდომა', () => {
  test('სტუმარი შესვლაზე გადადის; მოდერატორი ვერაფერს ხედავს', async ({ page }) => {
    await mockSupabase(page, {});
    await page.goto('/admin/games/');
    await expect(page).toHaveURL(/\/login\/\?next=%2Fadmin%2Fgames%2F$/);
    await page.unrouteAll({ behavior: 'ignoreErrors' });
    const calls = await mockSupabase(page, { signedIn: true, db: { 'rpc/my_rank': 1 } });
    await page.goto('/admin/games/');
    await expect(page.getByText('ეს გვერდი მხოლოდ ადმინისთვისაა.')).toBeVisible();
    await expect(page.locator('[data-view]')).toBeHidden();
    expect(sent(calls, 'game_control')).toEqual([]);
  });

  test('სანამ მიგრაცია არ გაშვებულა: სიები ჩანს, მოქმედება გათიშულია და გვერდი ამბობს, რატომ', async ({ page }) => {
    await open(page, {}, { 'rpc/game_control': { status: 404, code: 'PGRST202', message: 'Could not find the function public.game_control in the schema cache' } });
    await expect(page.locator('[data-off]')).toContainText('მიგრაცია 027');
    await expect(group(page)).toContainText('რატომ დაიბლოკა');
    await expect(group(page).locator('[data-write]')).toBeDisabled();
    await expect(page.locator('[data-criteria] li')).toHaveCount(6);
  });
});

test.describe('თამაშების კონტროლი: გადატანა', () => {
  test('დაბლოკილს ორი მიზეზი და მკვლევრის დასკვნა აქვს; კრიტერიუმები მუდამ ჩანს', async ({ page }) => {
    await open(page);
    await expect(page.locator('[data-criteria]')).toContainText('ერთი თამაში, ერთი ბარათი');
    await expect(group(page).locator('.gc-why li')).toHaveCount(2);
    await expect(group(page).locator('[data-finding]')).toContainText('დიდი ალბათობით');
    await expect(tab(page, 'blocked').locator('b')).toHaveText(String(REJECTED.filter((r) => r.tries > 1).length));
    await tab(page, 'retry').click();
    await expect(page.locator('[data-retry]')).toHaveCount(1);
    await expect(page.locator('[data-retry] .gc-why li')).toHaveCount(1);
  });

  test('დამატებული თამაში ორი მიზეზით იბლოკება და გაუქმებით ბრუნდება', async ({ page }) => {
    const { calls } = await open(page);
    await tab(page, 'added').click();
    await page.locator('[data-q]').fill('hellven');
    const row = page.locator(`[data-added="${GAME}"]`);
    await row.getByRole('button', { name: /^დაბლოკე/ }).click();
    const go = row.locator('[data-go]');
    await expect(go).toBeDisabled();
    await row.getByLabel('კატალოგში უკვე გვაქვს').check();
    await expect(go).toBeDisabled(); await expect(go).toHaveText('აირჩიე კიდევ 1 მიზეზი');
    await row.getByLabel('დეველოპერმა მოითხოვა წაშლა').check();
    await row.getByLabel('შენიშვნა, თუ გინდა').fill(XSS);
    await go.click();
    await expect(page.locator('[data-toast]')).toContainText('დაბლოკილებში გადავიდა');
    expect(sent(calls, 'block_game')).toEqual([{ p_slug: GAME, p_name: expect.any(String), p_reasons: ['duplicate', 'dev_request'], p_note: XSS }]);
    await expect(row).toHaveCount(0);
    await tab(page, 'blocked').click();
    const card = page.locator(`[data-mine="${GAME}"]`);
    await expect(card.locator('.gc-why li')).toHaveCount(2);
    await expect(card).toContainText('<img src=x'); expect(await page.evaluate(() => window.__xss)).toBeUndefined();
    await card.getByRole('button', { name: 'დააბრუნე კატალოგში' }).click();
    await expect(card).toHaveCount(0);
    await page.locator('[data-toast] button').click(); // გაუქმება: იგივე მიზეზებით ბრუნდება
    await expect(card).toBeVisible();
    expect(sent(calls, 'block_game')).toHaveLength(2);
  });

  test('უარნათქვამი თამაში ცალკე ბრუნდება, მერე მთელი ჯგუფი დადასტურებით', async ({ page }) => {
    const { calls } = await open(page);
    const first = [...DIG].sort((a, b) => a.name.localeCompare(b.name))[0];
    await group(page).getByRole('button', { name: `დააბრუნე: ${first.name}`, exact: true }).click();
    await expect(page.locator('[data-toast]')).toContainText('თავიდან შემოწმდება');
    expect(sent(calls, 'return_games')).toEqual([{ p_studio: 'happy-bat-games', p_games: [{ key: first.key, name: first.name }], p_developer: null }]);
    await tab(page, 'retry').click();
    await expect(page.locator('[data-returned]')).toContainText(first.name);
    await tab(page, 'blocked').click();
    await group(page).getByRole('button', { name: 'ყველა მართლა მათია' }).click();
    expect(sent(calls, 'return_games')).toHaveLength(1); // ჯერ მხოლოდ კითხვაა
    await group(page).getByRole('button', { name: 'ვადასტურებ' }).click();
    await expect(group(page)).toHaveCount(0);
    expect(sent(calls, 'return_games')[1]).toMatchObject({ p_developer: 'DIG Games' });
    expect(sent(calls, 'return_games')[1].p_games).toHaveLength(DIG.length - 1);
  });
});

test.describe('კითხვა სტუდიას', () => {
  test('მეილი მხოლოდ დაჭერით იგზავნება; წერილის გახსნა არაფერს აგზავნის', async ({ page }) => {
    const { calls } = await open(page);
    await group(page).locator('[data-write]').click();
    const box = page.locator('[data-letter]');
    await expect(box.locator('textarea')).toHaveValue(/\{link\}/);
    await expect(box.getByLabel('მისამართი')).toHaveValue('studio@example.test');
    expect([...sent(calls, 'save_studio_letter'), ...sent(calls, 'send_studio_letter')]).toEqual([]);
    await box.locator('textarea').fill('ბმულის გარეშე ტექსტი, რომელიც საკმარისად გრძელია');
    await box.locator('[data-send]').click();
    await expect(page.locator('[data-toast]')).toContainText('{link}');
    expect(sent(calls, 'send_studio_letter')).toEqual([]);
    await box.locator('textarea').fill('გამარჯობა, რომელია თქვენი? {link}');
    await box.locator('[data-send]').click();
    await expect(page.locator('[data-toast]')).toContainText('რიგშია');
    expect(sent(calls, 'save_studio_letter')[0]).toMatchObject({ p_group: GROUP, p_developer: 'DIG Games', p_lang: 'ka', p_body: 'გამარჯობა, რომელია თქვენი? {link}' });
    expect(sent(calls, 'save_studio_letter')[0].p_games).toHaveLength(DIG.length);
    expect(sent(calls, 'send_studio_letter')).toEqual([{ p_id: 'l1', p_to: 'studio@example.test' }]);
    await expect(box.locator('[data-send]')).toHaveCount(0);
  });

  test('სხვა პლატფორმა: ტექსტი ბმულით კოპირდება, გვერდი იხსნება, „მიწერილია“ მხოლოდ დადასტურებით', async ({ page, context }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    await context.route('https://www.facebook.com/**', (r) => r.fulfill({ status: 200, contentType: 'text/html', body: 'ok' }));
    const { calls } = await open(page);
    await group(page).locator('[data-write]').click();
    const row = page.locator('[data-channel="facebook"]');
    const popup = page.waitForEvent('popup');
    await row.getByRole('button', { name: 'გახსენი: Facebook' }).click();
    expect((await popup).url()).toContain('facebook.com/HappyBatGames');
    await page.bringToFront();
    expect(await page.evaluate(() => navigator.clipboard.readText())).toContain(`/studio-answer/?t=${TOKEN}`);
    expect(sent(calls, 'mark_letter_channel')).toEqual([]);
    await row.getByRole('button', { name: /მივწერე/ }).click();
    await expect(row).toContainText('მიწერილია');
    expect(sent(calls, 'mark_letter_channel')).toEqual([{ p_id: 'l1', p_channel: 'facebook', p_sent: true }]);
    expect(sent(calls, 'send_studio_letter')).toEqual([]);
  });

  test('7 დღის მერე „შეახსენე“ ღილაკად ჩნდება და თავისით არაფერი იგზავნება; ნაწილობრივი პასუხი თამაშებს აბრუნებს', async ({ page }) => {
    const l = { id: 'l1', group: GROUP, token: TOKEN, lang: 'ka', subject: 'თემა', body: 'ტექსტი, რომელიც გაიგზავნა: {link}', channels: {}, email_state: 'sent', email_to: 'studio@example.test' };
    const old = new Date(Date.now() - 8 * 864e5).toISOString();
    const { calls } = await open(page, { letters: [{ ...l, first_sent_at: old }] });
    await group(page).locator('[data-write]').click();
    await expect(page.locator('[data-send]')).toHaveText('შეახსენე');
    expect(sent(calls, 'send_studio_letter')).toEqual([]);

    await page.unrouteAll({ behavior: 'ignoreErrors' });
    const b = await open(page, { letters: [{ ...l, first_sent_at: old, answered_at: new Date().toISOString(), answer: 'part', answer_games: [DIG[0].name, DIG[1].name], answer_note: XSS }] });
    await expect(page.locator('[data-answer-box]')).toContainText('მხოლოდ ნაწილი');
    expect(sent(b.calls, 'return_games')).toEqual([]);
    await page.getByRole('button', { name: 'დააბრუნე ეს 2 თამაში' }).click();
    await expect(page.locator('[data-toast]')).toContainText('2 თამაში');
    expect(sent(b.calls, 'return_games')[0].p_games.map((g) => g.name).sort()).toEqual([DIG[0].name, DIG[1].name].sort());
    expect(await page.evaluate(() => window.__xss)).toBeUndefined();
  });
});

test.describe('სტუდიის პასუხი', () => {
  const question = { state: 'open', studio: 'Happy Bat Games', developer: 'DIG Games', games: ['Dust On Wheels', XSS], answer: null };

  test('არაფერია წინასწარ არჩეული და გახსნა არაფერს აგზავნის; ნაწილზე თამაშებს ირჩევს', async ({ page }) => {
    const calls = await mockSupabase(page, { db: { 'rpc/studio_question': question, 'rpc/answer_studio_question': 'ok' } });
    await page.goto(`/studio-answer/?t=${TOKEN}`);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('„DIG Games“ თქვენი სახელია?');
    await expect(page.locator('input:checked')).toHaveCount(0);
    await page.locator('[data-send]').click();
    await expect(page.locator('[data-msg]')).toHaveText('ჯერ აირჩიეთ პასუხი.');
    await page.getByText('მხოლოდ ნაწილი').click();
    await page.locator('[data-send]').click();
    await expect(page.locator('[data-msg]')).toContainText('მონიშნეთ თამაშები');
    expect(sent(calls, 'answer_studio_question')).toEqual([]);
    await page.getByLabel('Dust On Wheels').check();
    await page.locator('[data-send]').click();
    await expect(page.locator('[data-msg]')).toContainText('მადლობა');
    expect(sent(calls, 'answer_studio_question')).toEqual([{ p_token: TOKEN, p_reply: 'part', p_games: ['Dust On Wheels'], p_note: '' }]);
    expect(await page.evaluate(() => window.__xss)).toBeUndefined();
  });

  test('ინგლისურად და არასწორი ბმულით', async ({ page }) => {
    const calls = await mockSupabase(page, { db: { 'rpc/studio_question': question } });
    await page.goto(`/en/studio-answer/?t=${TOKEN}`);
    await expect(page.getByText('Yes, all of them are ours')).toBeVisible();
    await page.goto('/studio-answer/?t=nope');
    await expect(page.locator('[data-state]')).toContainText('ბმული არასწორია');
    await expect(page.locator('[data-form]')).toBeHidden();
    expect(sent(calls, 'studio_question')).toHaveLength(1);
  });
});
