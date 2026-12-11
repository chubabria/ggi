// ჯილდოები: საჯარო გვერდი (სია, პირობები, აღება, გათამაშებაში ჩაწერა, საკუთარი ჯილდოები) და მართვა გუნდის გვერდზე.
import { test, expect } from '@playwright/test';
import { mockSupabase, profile, USER, XSS } from './mock.js';

const A = 'aaaaaaaa-0000-4000-8000-000000000001';
const B = 'bbbbbbbb-0000-4000-8000-000000000002';
const C = 'cccccccc-0000-4000-8000-000000000003';
const D = 'dddddddd-0000-4000-8000-000000000004';
const reward = (over = {}) => ({
  id: A, title: 'Hellven-ის Steam გასაღები', description: 'სრული თამაში Steam-ზე.', sponsor: 'Studio X', kind: 'claim', quantity: 3,
  min_points: 0, min_month: 0, status: 'open', closes_at: null, created_at: '2026-12-01T10:00:00Z', ended_at: null, entrants: 0, taken: 1,
  winners: [{ username: 'gamer_one', display_name: 'გეიმერი' }], mine: null, ...over,
});
const raffle = (over = {}) => reward({ id: B, title: 'Sunrise-ის გათამაშება', kind: 'raffle', quantity: 1, entrants: 12, taken: 0, winners: [], ...over });
const won = (over = {}) => ({ reward_id: A, title: 'Hellven-ის Steam გასაღები', sponsor: 'Studio X', kind: 'claim', code: 'ABCDE-12345-FGHIJ', note: 'გააქტიურე Steam-ში: Games → Activate a Product.', won_at: '2026-12-05T10:00:00Z', ...over });
// შესული წევრი: 30 ქულა (დონე „მოთამაშე“), ამ თვეში 12, როლი rank.
const member = (rank = 0, over = {}) => ({ profile_stats: [profile()], 'rpc/my_place': [{ place: 2, points: 12, members: 9 }], 'rpc/my_rank': rank, ...over });
const rpc = (calls, name) => calls.filter((c) => c.table === `rpc/${name}`).map((c) => c.body);
const card = (page, id) => page.locator(`[data-open-list] [data-reward="${id}"]`);

test.describe('ჯილდოების გვერდი: სტუმარი', () => {
  test('ხედავს გასაცემ ჯილდოებს პირობებით და შესვლის ბმულს', async ({ page }) => {
    await mockSupabase(page, { db: { 'rpc/reward_list': [reward({ min_points: 75, min_month: 10, closes_at: '2030-01-15T19:59:59Z' }), raffle()] } });
    await page.goto('/rewards/');
    const a = card(page, A);
    await expect(a.getByRole('heading', { name: 'Hellven-ის Steam გასაღები' })).toBeVisible();
    await expect(a).toContainText('ვინც მოასწრებს');
    await expect(a).toContainText('გვჩუქნის: Studio X');
    await expect(a).toContainText('2 / 3');
    const bar = a.getByRole('progressbar', { name: 'მარაგი' });
    await expect(bar).toHaveAttribute('aria-valuetext', 'დარჩა 2 / 3');
    await expect(bar).toHaveAttribute('aria-valuenow', '2');
    await expect(a).toHaveAttribute('data-tier', '3'); // 75 ქულა = „მიმომხილველი“, მესამე დონე
    await expect(a.locator('.rw-hex')).toHaveText('3');
    await expect(a).toContainText('დონე „მიმომხილველი“ ან მაღალი (75 ქულა) · ამ თვეში მინიმუმ 10 ქულა');
    await expect(a).toContainText('2030');
    await expect(a.locator('[data-winners]')).toContainText('უკვე მიიღეს: გეიმერი');
    await expect(a.getByRole('link', { name: 'შედი ანგარიშში' })).toHaveAttribute('href', /\/login\/$/);
    const b = card(page, B);
    await expect(b).toContainText('გათამაშება');
    await expect(b).toContainText('ყველა წევრისთვის');
    await expect(b.locator('dd').nth(1)).toHaveText('12');
    await expect(b.getByRole('progressbar')).toHaveCount(0); // გათამაშებას მარაგის ზოლი არ აქვს
    await expect(b.locator('.rw-hex')).toHaveCount(0);
    await expect(page.locator('[data-mine]')).toBeHidden();
    await expect(page.locator('[data-me-line]')).toBeHidden();
    await expect(page.locator('[data-state]')).toBeHidden();
    await expect(page.locator('main').getByRole('button')).toHaveCount(0); // ზედა ზოლის მენიუს ღილაკი არ ითვლება
  });

  test('დასრულებულები: გამარჯვებულები პროფილის ბმულით, გაუქმებული ცალკე', async ({ page }) => {
    await mockSupabase(page, { db: { 'rpc/reward_list': [
      raffle({ status: 'done', ended_at: '2026-12-06T10:00:00Z', taken: 1, winners: [{ username: 'gamer_one', display_name: 'გეიმერი' }] }),
      reward({ id: C, status: 'done', ended_at: '2026-12-04T10:00:00Z', taken: 2, quantity: 2, winners: [{ username: 'gamer_one', display_name: 'გეიმერი' }, { username: 'plain', display_name: null }] }),
      reward({ id: D, title: 'ბეტა-ტესტი', status: 'cancelled', ended_at: '2026-12-03T10:00:00Z', taken: 0, winners: [] }),
    ] } });
    await page.goto('/rewards/');
    await expect(page.locator('[data-open]')).toBeHidden();
    await expect(page.locator('[data-state]')).toHaveText('ამჟამად გასაცემი ჯილდო არ არის. როგორც კი გამოჩნდება, აქ დაიწერება.');
    const past = page.locator('[data-past-list] [data-reward]');
    await expect(past).toHaveCount(3);
    await expect(past.nth(0)).toContainText('გათამაშდა');
    await expect(past.nth(0)).toContainText('მონაწილე: 12');
    await expect(past.nth(0).locator('[data-winners]')).toHaveText('გამარჯვებული: გეიმერი');
    await expect(past.nth(0).getByRole('link', { name: 'გეიმერი' })).toHaveAttribute('href', /\/profile\/\?u=gamer_one$/);
    await expect(past.nth(1).locator('[data-winners]')).toHaveText('მიიღო: გეიმერი, plain');
    await expect(past.nth(1)).toContainText('გაიცა: 2 / 2');
    await expect(past.nth(2)).toContainText('გაუქმდა');
    await expect(past.nth(2)).toContainText('ჯილდო არ გაცემულა.');
  });

  test('ჯილდოების გარეშე და ჩატვირთვის შეცდომაზე', async ({ page }) => {
    await mockSupabase(page, { db: { 'rpc/reward_list': [] } });
    await page.goto('/rewards/');
    await expect(page.locator('[data-state]')).toHaveText('ამჟამად გასაცემი ჯილდო არ არის. როგორც კი გამოჩნდება, აქ დაიწერება.');
    await expect(page.locator('[data-past]')).toBeHidden();
    await page.unrouteAll({ behavior: 'ignoreErrors' });
    await mockSupabase(page, { fail: { 'rpc/reward_list': { status: 500, message: 'boom' } } });
    await page.goto('/rewards/');
    await expect(page.locator('[data-state]')).toHaveText('ჯილდოები ვერ ჩაიტვირთა. სცადე გვერდის განახლება.');
  });

  test('სხვისი ტექსტი კოდად არ სრულდება', async ({ page }) => {
    await mockSupabase(page, { db: { 'rpc/reward_list': [
      reward({ title: `თამაში ${XSS}`, description: XSS, sponsor: XSS, winners: [{ username: 'x', display_name: XSS }] }),
      raffle({ status: 'done', ended_at: '2026-12-06T10:00:00Z', title: XSS, winners: [{ username: 'y', display_name: XSS }] }),
    ] } });
    await page.goto('/rewards/');
    await expect(card(page, A)).toContainText('<img src=x');
    await expect(page.locator('[data-past-list]')).toContainText('<script>');
    expect(await page.evaluate(() => window.__xss)).toBeUndefined();
  });
});

test.describe('ჯილდოების გვერდი: წევრი', () => {
  test('ხედავს თავის დონეს და თვის ქულას', async ({ page }) => {
    await mockSupabase(page, { signedIn: true, db: member(0, { 'rpc/reward_list': [reward()] }) });
    await page.goto('/rewards/');
    await expect(page.locator('[data-me-line]')).toHaveText('შენი დონე: მოთამაშე · 30 ქულა · ამ თვეში 12 ქულა. რაზე გროვდება');
  });

  test('იღებს ჯილდოს: გასაღები და მითითება ჩნდება „ჩემს ჯილდოებში“', async ({ page }) => {
    let list = [reward()];
    let mine = [];
    const calls = await mockSupabase(page, { signedIn: true, db: member(0, {
      'rpc/reward_list': () => list, 'rpc/my_rewards': () => mine,
      'rpc/claim_reward': () => { list = [reward({ taken: 2, mine: 'won' })]; mine = [won()]; return 'ok'; },
    }) });
    await page.goto('/rewards/');
    await expect(page.locator('[data-mine]')).toBeHidden();
    await expect(card(page, A)).toContainText('მიღების შემთხვევაში შენი სახელი ამ გვერდზე გამოჩნდება.');
    await card(page, A).getByRole('button', { name: 'აღება' }).click();
    await expect(card(page, A).locator('.msg.ok').last()).toHaveText('მიღებულია. ნახე ზემოთ, „ჩემი ჯილდოები“.');
    expect(rpc(calls, 'claim_reward')).toEqual([{ rid: A }]);
    const mineCard = page.locator(`[data-won="${A}"]`);
    await expect(mineCard.locator('[data-code]')).toHaveText('ABCDE-12345-FGHIJ');
    await expect(mineCard.locator('[data-note]')).toHaveText('გააქტიურე Steam-ში: Games → Activate a Product.');
    await expect(mineCard).toContainText('გვჩუქნის: Studio X');
    await expect(card(page, A).getByRole('button')).toHaveCount(0);
    await expect(card(page, A)).toContainText('1 / 3');
  });

  test('გასაღების კოპირება', async ({ page, context }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    await mockSupabase(page, { signedIn: true, db: member(0, { 'rpc/reward_list': [reward({ mine: 'won' })], 'rpc/my_rewards': [won(), won({ reward_id: C, title: 'ბეტა-ტესტი', code: null, note: 'მოგვწერე ჯგუფში.' })] }) });
    await page.goto('/rewards/');
    const first = page.locator(`[data-won="${A}"]`);
    await first.getByRole('button', { name: 'კოპირება' }).click();
    await expect(first.locator('.msg')).toHaveText('გასაღები დაკოპირდა.');
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe('ABCDE-12345-FGHIJ');
    const second = page.locator(`[data-won="${C}"]`);
    await expect(second.locator('[data-code]')).toHaveCount(0);
    await expect(second.getByRole('button')).toHaveCount(0);
    await expect(second.locator('[data-note]')).toHaveText('მოგვწერე ჯგუფში.');
  });

  test('დონე ან თვის ქულა არ ჰყოფნის: ღილაკის ნაცვლად ჩანს, რამდენი აკლია', async ({ page }) => {
    const calls = await mockSupabase(page, { signedIn: true, db: member(0, { 'rpc/reward_list': [reward({ min_points: 75 }), raffle({ min_points: 25, min_month: 20 })] }) });
    await page.goto('/rewards/');
    await expect(card(page, A).locator('[data-gate="points"]')).toHaveText('გაკლია 45 ქულა საჭირო დონემდე.');
    await expect(card(page, B).locator('[data-gate="month"]')).toHaveText('ამ თვეში გაკლია კიდევ 8 ქულა.');
    // ჩაკეტილის ზოლი: რამდენი ქულა აქვს პირობიდან (30 ქულა, ამ თვეში 12)
    const lockA = card(page, A).getByRole('progressbar', { name: 'ქულა პირობამდე' });
    await expect(lockA).toHaveAttribute('aria-valuetext', 'დონემდე 30 / 75 ქულა');
    await expect(lockA).toHaveAttribute('aria-valuemax', '75');
    await expect(card(page, A).locator('.rw-gate-n')).toHaveText('30 / 75 ქულა');
    await expect(card(page, B).getByRole('progressbar', { name: 'ქულა პირობამდე' })).toHaveAttribute('aria-valuetext', 'ამ თვეში 12 / 20 ქულა');
    await expect(page.locator('[data-open-list]').getByRole('button')).toHaveCount(0);
    expect(rpc(calls, 'claim_reward')).toEqual([]);
  });

  test('გათამაშება: ჩაწერა და ამოწერა', async ({ page }) => {
    let list = [raffle()];
    const calls = await mockSupabase(page, { signedIn: true, db: member(0, {
      'rpc/reward_list': () => list,
      'rpc/enter_reward': () => { list = [raffle({ entrants: 13, mine: 'entered' })]; return 'ok'; },
      'rpc/leave_reward': () => { list = [raffle()]; return true; },
    }) });
    await page.goto('/rewards/');
    await card(page, B).getByRole('button', { name: 'მონაწილეობა' }).click();
    await expect(card(page, B).locator('.msg.ok')).toHaveText('ჩაწერილი ხარ. წარმატებები!');
    await expect(card(page, B)).toContainText('ჩაწერილი ხარ');
    await expect(card(page, B).locator('dd').nth(1)).toHaveText('13');
    await expect(card(page, B).getByRole('button', { name: 'მონაწილეობა' })).toHaveCount(0);
    await card(page, B).getByRole('button', { name: 'ამოწერა' }).click();
    await expect(card(page, B).locator('.msg.ok')).toHaveText('ამოწერილი ხარ.');
    await expect(card(page, B).getByRole('button', { name: 'მონაწილეობა' })).toBeVisible();
    expect(rpc(calls, 'enter_reward')).toEqual([{ rid: B }]);
    expect(rpc(calls, 'leave_reward')).toEqual([{ rid: B }]);
  });

  test('ბაზის უარი და შეცდომა ბარათზევე ჩანს', async ({ page }) => {
    await mockSupabase(page, { signedIn: true, db: member(0, { 'rpc/reward_list': [reward(), raffle()], 'rpc/claim_reward': 'closed' }), fail: { 'rpc/enter_reward': { status: 500, message: 'boom' } } });
    await page.goto('/rewards/');
    await card(page, A).getByRole('button', { name: 'აღება' }).click();
    await expect(card(page, A).locator('.msg.err')).toHaveText('ეს ჯილდო უკვე დახურულია.');
    await card(page, B).getByRole('button', { name: 'მონაწილეობა' }).click();
    await expect(card(page, B).locator('.msg.err')).toHaveText('ვერ მოხერხდა. სცადე ცოტა ხანში.');
    await expect(card(page, A).locator('.msg.err')).toHaveCount(0); // ჩანს მხოლოდ ბოლო მოქმედების პასუხი
  });

  test('ვადაგასულ ჯილდოზე ღილაკი აღარ არის', async ({ page }) => {
    await mockSupabase(page, { signedIn: true, db: member(0, { 'rpc/reward_list': [reward({ closes_at: '2026-01-01T00:00:00Z' }), raffle({ closes_at: '2026-01-01T00:00:00Z' })] }) });
    await page.goto('/rewards/');
    await expect(card(page, A)).toContainText('ვადა გავიდა.');
    await expect(card(page, B)).toContainText('ჩაწერა დასრულდა. გათამაშება მალე ჩატარდება.');
    await expect(page.locator('[data-open-list]').getByRole('button')).toHaveCount(0);
  });

  test('ადმინი ვერ მონაწილეობს და ხედავს მართვის ბმულს', async ({ page }) => {
    await mockSupabase(page, { signedIn: true, db: member(2, { 'rpc/reward_list': [reward(), raffle()] }) });
    await page.goto('/rewards/');
    await expect(page.locator('[data-me-line]')).toContainText('ჯილდოებს შენ მართავ');
    await expect(page.locator('[data-me-line]').getByRole('link', { name: 'ჯილდოების მართვა →' })).toHaveAttribute('href', /\/admin\/#rewards$/);
    await expect(card(page, A).locator('[data-gate="staff"]')).toBeVisible();
    await expect(card(page, B).locator('[data-gate="staff"]')).toBeVisible();
    await expect(page.locator('[data-open-list]').getByRole('button')).toHaveCount(0);
  });

  test('დასრულებულში ჩანს, რომ თვითონ მიიღო', async ({ page }) => {
    await mockSupabase(page, { signedIn: true, db: member(0, { 'rpc/reward_list': [raffle({ status: 'done', ended_at: '2026-12-06T10:00:00Z', taken: 1, mine: 'won', winners: [{ username: 'tester', display_name: 'ტესტერი' }] })], 'rpc/my_rewards': [won({ reward_id: B, kind: 'raffle' })] }) });
    await page.goto('/rewards/');
    await expect(page.locator(`[data-past-list] [data-reward="${B}"]`)).toContainText('შენ მიიღე');
    await expect(page.locator(`[data-won="${B}"] [data-code]`)).toBeVisible();
  });

  test('გრძელი ტექსტი და გასაღები ეკრანს არ სცდება', async ({ page }) => {
    const long = 'ძალიანგრძელისიტყვაგამყოფისგარეშე'.repeat(6);
    await mockSupabase(page, { signedIn: true, db: member(0, {
      'rpc/reward_list': [reward({ title: long.slice(0, 80), description: long, sponsor: long.slice(0, 60), min_points: 1200, min_month: 9999, winners: Array.from({ length: 30 }, (_, i) => ({ username: `user_${i}`, display_name: `მომხმარებელი ${i}` })) })],
      'rpc/my_rewards': [won({ code: 'X'.repeat(200), note: long })],
    }) });
    await page.goto('/rewards/');
    await expect(card(page, A)).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
  });
});

// ── გუნდის გვერდი ───────────────────────────────────────────────────────────
const staffReward = (over = {}) => ({ id: A, title: 'Hellven-ის Steam გასაღები', kind: 'claim', status: 'open', quantity: 3, taken: 1, entrants: 0, codes_free: 1, winner_note: 'გააქტიურე Steam-ში', closes_at: null, created_at: '2026-12-01T10:00:00Z', ...over });
const adminDb = (rank, over = {}) => ({
  'rpc/my_rank': rank, reviews: [], game_claims: [], 'rpc/staff_users': [], mod_log: [], profiles: [{ id: USER.id, username: 'tester', display_name: 'ტესტერი' }],
  'rpc/staff_rewards': [staffReward(), staffReward({ id: B, title: 'Sunrise-ის გათამაშება', kind: 'raffle', quantity: 1, taken: 0, entrants: 4, codes_free: 0 }),
    staffReward({ id: C, title: 'ძველი ჯილდო', status: 'done', taken: 3, codes_free: 0 })],
  ...over,
});
const row = (page, id) => page.locator(`[data-reward-list] [data-reward="${id}"]`);
const fill = async (page, over = {}) => {
  const f = { title: 'Sunrise-ის გასაღები', sponsor: 'Studio Y', description: 'თამაშის სრული ვერსია', kind: 'raffle', quantity: '2', min_points: '75', min_month: '10', closes: '2031-05-20', note: 'გააქტიურე Steam-ში', ...over };
  const form = page.locator('[data-reward-form]');
  await form.locator('[name="title"]').fill(f.title);
  await form.locator('[name="sponsor"]').fill(f.sponsor);
  await form.locator('[name="description"]').fill(f.description);
  await form.locator('[name="kind"]').selectOption(f.kind);
  await form.locator('[name="quantity"]').fill(f.quantity);
  await form.locator('[name="min_points"]').selectOption(f.min_points);
  await form.locator('[name="min_month"]').fill(f.min_month);
  await form.locator('[name="closes"]').fill(f.closes);
  await form.locator('[name="note"]').fill(f.note);
  return form;
};

test.describe('გუნდის გვერდი: ჯილდოები', () => {
  test('მოდერატორს განყოფილება არ უჩანს და სია არ იკითხება', async ({ page }) => {
    const calls = await mockSupabase(page, { signedIn: true, db: adminDb(1) });
    await page.goto('/admin/#rewards');
    await expect(page.locator('[data-my-role]')).toHaveText('მოდერატორი');
    await expect(page.locator('[data-rewards-admin]')).toBeHidden();
    expect(calls.filter((c) => c.table === 'rpc/staff_rewards')).toEqual([]);
  });

  test('ადმინი ხედავს ჯილდოებს; დასრულებულზე ღილაკები აღარ არის', async ({ page }) => {
    await mockSupabase(page, { signedIn: true, db: adminDb(2) });
    await page.goto('/admin/#rewards');
    await expect(row(page, A)).toContainText('ვინც მოასწრებს');
    await expect(row(page, A)).toContainText('გაცემულია 1 / 3');
    await expect(row(page, A)).toContainText('თავისუფალი გასაღები: 1');
    await expect(row(page, A)).toContainText('გამარჯვებული ხედავს: გააქტიურე Steam-ში');
    await expect(row(page, A).locator('[data-draw]')).toHaveCount(0);
    await expect(row(page, B)).toContainText('ჩაწერილია 4');
    await expect(row(page, B).locator('[data-draw]')).toBeEnabled();
    await expect(row(page, C)).toContainText('დასრულდა');
    await expect(row(page, C).getByRole('button')).toHaveCount(0);
    await expect(row(page, C).locator('textarea')).toHaveCount(0);
  });

  test('ახალი ჯილდოს დამატება აგზავნის სწორ მონაცემებს', async ({ page }) => {
    const calls = await mockSupabase(page, { signedIn: true, db: adminDb(2, { 'rpc/create_reward': D }) });
    await page.goto('/admin/#rewards');
    const form = await fill(page);
    await expect(page.locator('[data-kind-help]')).toContainText('მსურველები ეწერებიან');
    await form.getByRole('button', { name: 'ჯილდოს დამატება' }).click();
    await expect(page.locator('[data-reward-msg]')).toHaveText('ჯილდო დაემატა. გასაღებები დაამატე ქვემოთ.');
    expect(rpc(calls, 'create_reward')).toEqual([{ p_title: 'Sunrise-ის გასაღები', p_description: 'თამაშის სრული ვერსია', p_sponsor: 'Studio Y', p_kind: 'raffle', p_quantity: 2,
      p_min_points: 75, p_min_month: 10, p_winner_note: 'გააქტიურე Steam-ში', p_closes_at: '2031-05-20T23:59:59+04:00' }]);
    await expect(form.locator('[name="title"]')).toHaveValue('');
    expect(calls.filter((c) => c.table === 'rpc/staff_rewards').length).toBeGreaterThanOrEqual(2);
  });

  test('არასწორი ფორმა არ იგზავნება; ბაზის უარი გასაგებად ჩანს', async ({ page }) => {
    const calls = await mockSupabase(page, { signedIn: true, db: adminDb(2), fail: { 'rpc/create_reward': { status: 400, message: 'bad reward' } } });
    await page.goto('/admin/#rewards');
    const form = await fill(page, { closes: '2020-01-01' });
    await form.getByRole('button', { name: 'ჯილდოს დამატება' }).click();
    await expect(page.locator('[data-reward-msg]')).toHaveText('ვადა მომავალში უნდა იყოს.');
    expect(rpc(calls, 'create_reward')).toEqual([]);
    await form.locator('[name="closes"]').fill('');
    await form.getByRole('button', { name: 'ჯილდოს დამატება' }).click();
    await expect(page.locator('[data-reward-msg]')).toHaveText('ჯილდოს მონაცემები არასწორია. შეამოწმე ველები.');
    expect(rpc(calls, 'create_reward')).toHaveLength(1);
    expect(rpc(calls, 'create_reward')[0].p_closes_at).toBeNull();
  });

  test('გასაღებების დამატება: თითო ხაზზე ერთი, გამეორების გარეშე; ზედმეტი არ იგზავნება', async ({ page }) => {
    const calls = await mockSupabase(page, { signedIn: true, db: adminDb(2, { 'rpc/add_reward_codes': 1 }) });
    await page.goto('/admin/#rewards');
    const area = row(page, A).locator('textarea');
    await area.fill('AAAA-1\nBBBB-2\n');
    await row(page, A).getByRole('button', { name: 'გასაღებების დამატება' }).click();
    await expect(row(page, A).locator('.msg.err')).toHaveText('ზედმეტია: ამ ჯილდოზე კიდევ 1 გასაღების ადგილია.');
    expect(rpc(calls, 'add_reward_codes')).toEqual([]);
    await area.fill('  AAAA-1  \n\nAAAA-1\n');
    await row(page, A).getByRole('button', { name: 'გასაღებების დამატება' }).click();
    await expect.poll(() => rpc(calls, 'add_reward_codes')).toEqual([{ rid: A, codes: ['AAAA-1'] }]);
    await row(page, B).getByRole('button', { name: 'გასაღებების დამატება' }).click();
    await expect(row(page, B).locator('.msg.err')).toHaveText('ჩასვი მინიმუმ ერთი გასაღები, თითო ხაზზე ერთი.');
  });

  test('გათამაშებას ორი დაჭერა სჭირდება', async ({ page }) => {
    const calls = await mockSupabase(page, { signedIn: true, db: adminDb(2, { 'rpc/draw_reward': 1 }) });
    await page.goto('/admin/#rewards');
    const draw = row(page, B).locator('[data-draw]');
    await draw.click();
    await expect(row(page, B).locator('.msg')).toContainText('გათამაშება ერთხელ ტარდება და შედეგი აღარ იცვლება (მონაწილე: 4)');
    await expect(draw).toHaveText('დადასტურება');
    expect(rpc(calls, 'draw_reward')).toEqual([]);
    await draw.click();
    await expect.poll(() => rpc(calls, 'draw_reward')).toEqual([{ rid: B }]);
  });

  test('მონაწილეების გარეშე გათამაშების ღილაკი გამორთულია; ბაზის უარი ჩანს', async ({ page }) => {
    await mockSupabase(page, { signedIn: true, db: adminDb(2, { 'rpc/staff_rewards': [staffReward({ id: B, kind: 'raffle', entrants: 0 }), staffReward({ id: D, kind: 'raffle', entrants: 2 })] }), fail: { 'rpc/draw_reward': { status: 400, message: 'no entrants' } } });
    await page.goto('/admin/#rewards');
    await expect(row(page, B).locator('[data-draw]')).toBeDisabled();
    await row(page, D).locator('[data-draw]').click();
    await row(page, D).locator('[data-draw]').click();
    await expect(row(page, D).locator('.msg.err')).toHaveText('გათამაშებაში ჯერ არავინ ჩაწერილა.');
  });

  test('დახურვასაც ორი დაჭერა სჭირდება', async ({ page }) => {
    const calls = await mockSupabase(page, { signedIn: true, db: adminDb(2, { 'rpc/end_reward': 'done' }) });
    await page.goto('/admin/#rewards');
    const end = row(page, A).locator('[data-end]');
    await end.click();
    await expect(row(page, A).locator('.msg')).toContainText('დახურვის შემდეგ დარჩენილი აღარ გაიცემა');
    expect(rpc(calls, 'end_reward')).toEqual([]);
    await end.click();
    await expect.poll(() => rpc(calls, 'end_reward')).toEqual([{ rid: A }]);
  });

  test('ჟურნალში ჯილდოს მოქმედებები სათაურით ჩანს', async ({ page }) => {
    await mockSupabase(page, { signedIn: true, db: adminDb(2, { mod_log: [
      { id: 4, actor_id: USER.id, action: 'reward_end', target_user: null, detail: { reward: 'ბეტა-ტესტი', status: 'cancelled', unused_codes: 0 }, created_at: '2026-12-07T10:00:00Z' },
      { id: 3, actor_id: USER.id, action: 'reward_draw', target_user: null, detail: { reward: 'Sunrise-ის გათამაშება', entrants: 12, winners: 1, unused_codes: 0 }, created_at: '2026-12-06T10:00:00Z' },
      { id: 2, actor_id: USER.id, action: 'reward_codes', target_user: null, detail: { reward: 'Hellven-ის Steam გასაღები', added: 3 }, created_at: '2026-12-05T10:00:00Z' },
      { id: 1, actor_id: USER.id, action: 'reward_create', target_user: null, detail: { reward: 'Hellven-ის Steam გასაღები', kind: 'claim', quantity: 3 }, created_at: '2026-12-04T10:00:00Z' },
    ] }) });
    await page.goto('/admin/#rewards');
    const rows = page.locator('[data-log] [data-log-row]');
    await expect(rows).toHaveCount(4);
    await expect(rows.nth(0)).toContainText('ტესტერი — დახურა ჯილდო: ბეტა-ტესტი — გაუქმდა');
    await expect(rows.nth(1)).toContainText('ჩაატარა გათამაშება: Sunrise-ის გათამაშება — მონაწილე: 12, გამარჯვებული: 1');
    await expect(rows.nth(2)).toContainText('დაამატა გასაღებები: Hellven-ის Steam გასაღები — 3 გასაღები');
    await expect(rows.nth(3)).toContainText('დაამატა ჯილდო: Hellven-ის Steam გასაღები — ვინც მოასწრებს, 3 ცალი');
    await expect(page.locator('[data-log]')).not.toContainText('წაშლილი ანგარიში');
  });

  test('მართვის განყოფილება ეკრანს არ სცდება', async ({ page }) => {
    await mockSupabase(page, { signedIn: true, db: adminDb(2) });
    await page.goto('/admin/#rewards');
    await expect(row(page, A)).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
  });
});

test('ჯილდოების გვერდზე გადასასვლელი ბმულები და წესები', async ({ page }) => {
  await mockSupabase(page, { db: { 'rpc/reward_list': [] } });
  await page.goto('/');
  await page.getByRole('contentinfo').getByRole('link', { name: 'ჯილდოები' }).click();
  await expect(page).toHaveURL(/\/rewards\/$/);
  await expect(page.getByRole('heading', { level: 1, name: 'ჯილდოები' })).toBeVisible();
  // გვერდითი სვეტი: ქულის წესები levels.js-იდან
  const side = page.getByRole('complementary', { name: 'ჯილდოების წესები' });
  await expect(side).toContainText('+5გამოქვეყნებული რევიუ');
  await expect(side).toContainText('მაქსიმუმ 6 ქულა');
  await expect(side.getByRole('link', { name: 'ყველა წესი →' })).toHaveAttribute('href', /\/how-we-work\/#points$/);
  await page.getByRole('main').getByRole('link', { name: 'წესებში', exact: true }).click();
  await expect(page).toHaveURL(/\/how-we-work\/#rewards$/);
  await expect(page.getByRole('heading', { level: 2, name: 'ჯილდოები' })).toBeInViewport();
  await expect(page.getByRole('main')).toContainText('გათამაშება ერთხელ ტარდება და შედეგს ვერავინ ცვლის, ვერც გუნდი.');
});
