// დეველოპერის კაბინეტი: სტუდიის მოთხოვნა, საკუთარი თამაშების ტესტები და ანგარიშები; გუნდის გვერდზე მოთხოვნების განხილვა.
import { test, expect } from '@playwright/test';
import { mockSupabase, USER, OTHER, XSS } from './mock.js';

const C1 = 'aaaaaaaa-1111-4000-8000-00000000000a';
const C2 = 'bbbbbbbb-1111-4000-8000-00000000000b';
const C3 = 'cccccccc-1111-4000-8000-00000000000c';
const T1 = 'aaaaaaaa-0000-4000-8000-00000000000a';
const T2 = 'bbbbbbbb-0000-4000-8000-00000000000b';
const STUDIO = 'anti-gaming-studio';
const BUILD = 'https://antigaming.itch.io/hellven-playtest';
const NOTE = 'სტუდიის დამფუძნებელი ვარ; მოგწერთ სტუდიის ოფიციალური მეილიდან.';
const FOCUS = 'შეამოწმე პირველი ორი დონე: მართვა და სირთულე.';

const claim = (over = {}) => ({ id: C1, studio_slug: STUDIO, status: 'pending', reason: '', created_at: '2026-12-01T10:00:00Z', decided_at: null, games: [], ...over });
const approved = (over = {}) => claim({ status: 'approved', decided_at: '2026-12-02T10:00:00Z', games: ['hellven', 'sunrise'], ...over });
const devTest = (over = {}) => ({
  id: T1, game_slug: 'hellven', build_url: BUILD, focus: FOCUS, platforms: 'Windows', status: 'open',
  closes_at: '2031-03-10T19:59:59Z', created_at: '2026-12-01T10:00:00Z', closed_at: null, reports: 2, ...over,
});
const devReport = (over = {}) => ({
  username: 'gamer_one', display_name: 'გეიმერი', device: 'Windows 11', minutes: 90, liked: 'ხმა', problems: `კარი არ იღება ${XSS}`, ideas: 'რუკა',
  status: 'new', created_at: '2026-12-05T10:00:00Z', ...over,
});
const rpc = (calls, name) => calls.filter((c) => c.table === `rpc/${name}`).map((c) => c.body);
const args = (calls, name) => rpc(calls, name).filter((b) => b && Object.keys(b).length);
const game = (page, slug) => page.locator(`[data-game-list] [data-game="${slug}"]`);
const noOverflow = async (page) => expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), 'ჰორიზონტალური გადახვევა').toBeLessThanOrEqual(0);
const noXss = async (page) => expect(await page.evaluate(() => window.__xss)).toBeUndefined();

test.describe('კაბინეტი: წვდომა', () => {
  test('სტუმარი ხედავს, რა არის კაბინეტი, და შესვლის ბმულს; ფორმა დამალულია', async ({ page }) => {
    const calls = await mockSupabase(page);
    await page.goto('/dev/');
    await expect(page.getByRole('heading', { name: 'დეველოპერის კაბინეტი', level: 1 })).toBeVisible();
    await expect(page.locator('[data-dev] [data-state]')).toHaveText('კაბინეტი ანგარიშით მუშაობს.');
    await expect(page.locator('[data-guest] a')).toHaveAttribute('href', '/login/?next=%2Fdev%2F');
    await expect(page.locator('[data-view]')).toBeHidden();
    expect(rpc(calls, 'my_studios')).toEqual([]);
    await noOverflow(page);
  });

  test('ბმულები კაბინეტში: ტესტირების გვერდი, სტუდიის გვერდი (სტუდია მიჰყვება) და საიტის ძირი', async ({ page }) => {
    await mockSupabase(page, { signedIn: true, db: { 'rpc/my_studios': [] } });
    await page.goto('/playtests/');
    await expect(page.locator('[data-dev-link]')).toHaveAttribute('href', /\/dev\/$/);
    await expect(page.locator('footer a', { hasText: 'დეველოპერებისთვის' })).toHaveAttribute('href', /\/dev\/$/);
    await page.goto(`/studios/${STUDIO}/`);
    await page.locator('[data-own-studio] a').click();
    await expect(page).toHaveURL(new RegExp(`/dev/\\?studio=${STUDIO}$`));
    await expect(page.locator('[data-claim-form] select')).toHaveValue(STUDIO);
    await page.goto('/dev/?studio=<script>');
    await expect(page.locator('[data-claim-form] select')).toHaveValue('');
    await noXss(page);
  });

  test('სია ვერ ჩაიტვირთა: გასაგები შეტყობინება, ფორმა არ ჩანს', async ({ page }) => {
    await mockSupabase(page, { signedIn: true, fail: { 'rpc/my_studios': { status: 500, message: 'boom' } } });
    await page.goto('/dev/');
    await expect(page.locator('[data-dev] [data-state]')).toHaveText('კაბინეტი ვერ ჩაიტვირთა. სცადე გვერდის განახლება.');
    await expect(page.locator('[data-view]')).toBeHidden();
  });
});

test.describe('კაბინეტი: სტუდიის მოთხოვნა', () => {
  test('ახალი წევრი აგზავნის მოთხოვნას; მოკლე ახსნა ბაზამდე არ მიდის', async ({ page }) => {
    let mine = [];
    const calls = await mockSupabase(page, { signedIn: true, db: {
      'rpc/my_studios': () => mine,
      'rpc/claim_studio': (b) => { mine = [claim({ studio_slug: b.p_studio })]; return 'ok'; },
    } });
    await page.goto('/dev/');
    const form = page.locator('[data-claim-form]');
    await expect(form).toBeVisible();
    await expect(page.locator('[data-my-games]')).toBeHidden();
    await expect(page.locator('[data-my-claims]')).toBeHidden();

    await form.locator('select').selectOption(STUDIO);
    await form.locator('textarea').fill('ა'.repeat(20)); // ბრაუზერის შემოწმებას გადის, ჩვენსას ჰარების მოჭრის შემდეგ ვერა
    await form.locator('textarea').fill(`${' '.repeat(15)}მოკლე ტექსტი`);
    await form.getByRole('button', { name: 'მოთხოვნის გაგზავნა' }).click();
    await expect(page.locator('[data-claim-msg]')).toContainText('მინიმუმ 20 სიმბოლო');
    expect(args(calls, 'claim_studio')).toEqual([]);

    await form.locator('textarea').fill(`  ${NOTE} `);
    await form.getByRole('button', { name: 'მოთხოვნის გაგზავნა' }).click();
    await expect(page.locator('[data-claim-msg]')).toHaveText('მოთხოვნა გაგზავნილია. ადმინი გადაამოწმებს და პასუხი აქვე გამოჩნდება.');
    expect(args(calls, 'claim_studio')).toEqual([{ p_studio: STUDIO, p_note: NOTE }]);
    const card = page.locator(`[data-claim-list] [data-claim="${STUDIO}"]`);
    await expect(card.locator('[data-claim-status]')).toHaveText('განიხილება');
    await expect(form.locator('textarea')).toHaveValue('');
    // იმავე სტუდიაზე მეორედ ვეღარ აირჩევს.
    await expect(form.locator(`option[value="${STUDIO}"]`)).toHaveCount(0);
    await expect(form.locator('option[value="abelix-games"]')).toHaveCount(1);
    await noOverflow(page);
  });

  test('ბაზის უარი გასაგებ ენაზე: უკვე არსებობს, ძალიან ბევრია', async ({ page }) => {
    await mockSupabase(page, { signedIn: true, db: { 'rpc/my_studios': [], 'rpc/claim_studio': 'exists' } });
    await page.goto('/dev/');
    const form = page.locator('[data-claim-form]');
    await form.locator('select').selectOption(STUDIO);
    await form.locator('textarea').fill(NOTE);
    await form.getByRole('button', { name: 'მოთხოვნის გაგზავნა' }).click();
    await expect(page.locator('[data-claim-msg]')).toHaveText('ამ სტუდიაზე მოთხოვნა უკვე გაქვს.');
    await expect(page.locator('[data-claim-msg]')).toHaveClass(/err/);
    await expect(form.locator('textarea')).toHaveValue(NOTE); // ნაწერი არ იკარგება
  });

  test('ზღვარზე ბაზა უარს ამბობს და წევრი ხედავს, რატომ', async ({ page }) => {
    await mockSupabase(page, { signedIn: true, db: { 'rpc/my_studios': [] }, fail: { 'rpc/claim_studio': { status: 400, message: 'too many claims' } } });
    await page.goto('/dev/');
    const form = page.locator('[data-claim-form]');
    await form.locator('select').selectOption(STUDIO);
    await form.locator('textarea').fill(NOTE);
    await form.getByRole('button', { name: 'მოთხოვნის გაგზავნა' }).click();
    await expect(page.locator('[data-claim-msg]')).toContainText('ძალიან ბევრი მოთხოვნა');
  });

  test('განსახილველს აუქმებს; უარყოფილზე ხედავს მიზეზს და თავიდან შეუძლია გაგზავნა', async ({ page }) => {
    let mine = [claim(), claim({ id: C2, studio_slug: 'abelix-games', status: 'rejected', reason: `მეილი სტუდიის არ არის ${XSS}`, decided_at: '2026-12-03T10:00:00Z' })];
    const calls = await mockSupabase(page, { signedIn: true, db: {
      'rpc/my_studios': () => mine,
      'rpc/withdraw_studio_claim': () => { mine = mine.slice(1); return true; },
    } });
    await page.goto('/dev/');
    const pending = page.locator(`[data-claim="${STUDIO}"]`);
    const rejected = page.locator('[data-claim="abelix-games"]');
    await expect(rejected.locator('[data-claim-status]')).toHaveText('უარყოფილია');
    await expect(rejected).toContainText('მიზეზი: მეილი სტუდიის არ არის <img');
    await expect(rejected.locator('[data-withdraw]')).toHaveCount(0);
    await expect(page.locator('[data-claim-form] option[value="abelix-games"]')).toHaveCount(1);
    await expect(page.locator(`[data-claim-form] option[value="${STUDIO}"]`)).toHaveCount(0);
    await expect(page.locator('[data-my-games]')).toBeHidden(); // დამტკიცებამდე სამართავი არაფერია

    await pending.locator('[data-withdraw]').click();
    await expect(pending).toHaveCount(0);
    expect(args(calls, 'withdraw_studio_claim')).toEqual([{ cid: C1 }]);
    await expect(page.locator(`[data-claim-form] option[value="${STUDIO}"]`)).toHaveCount(1);
    await noXss(page);
  });
});

test.describe('კაბინეტი: ჩემი თამაშები', () => {
  const devDb = (over = {}) => ({
    'rpc/my_studios': [approved()],
    'rpc/dev_playtests': [devTest(), devTest({ id: T2, status: 'closed', closes_at: null, closed_at: '2026-11-20T10:00:00Z', reports: 3 })],
    'rpc/dev_reports': [devReport(), devReport({ username: 'tester_two', display_name: '', status: 'useful', problems: 'მენიუ ფანჯრის რეჟიმში არ იხსნება.', minutes: null })],
    ...over,
  });

  test('ხედავს სტუდიის თამაშებს: ღია ტესტი, დახურული ტესტი და თამაში ტესტის გარეშე', async ({ page }) => {
    await mockSupabase(page, { signedIn: true, db: devDb() });
    await page.goto('/dev/');
    const a = game(page, 'hellven');
    await expect(a.locator('[data-test-state]')).toHaveText('ტესტი ღიაა');
    await expect(a).toContainText(FOCUS);
    await expect(a.getByRole('link', { name: BUILD })).toHaveAttribute('rel', 'noopener noreferrer');
    await expect(a.locator('[data-show-reports]').first()).toHaveText('ანგარიშები (2)');
    await expect(a.locator('[data-past-test]')).toHaveCount(1);
    await expect(a.locator('[data-past-test] [data-show-reports]')).toHaveText('ანგარიშები (3)');
    const b = game(page, 'sunrise');
    await expect(b.locator('[data-test-state]')).toHaveText('ტესტი არ არის');
    await expect(b.locator('[data-start]')).toBeVisible();
    await expect(b.locator('[data-open-form]')).toBeHidden();
    await expect(page.locator(`[data-claim="${STUDIO}"] [data-claim-status]`)).toHaveText('დამტკიცებულია');
    await noOverflow(page);
  });

  test('კითხულობს ანგარიშებს: ავტორი, ტექსტი, გუნდის შეფასება; ქულის ღილაკი არ აქვს', async ({ page, context }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write']).catch(() => {});
    const calls = await mockSupabase(page, { signedIn: true, db: devDb() });
    await page.goto('/dev/');
    const a = game(page, 'hellven');
    await a.locator('[data-show-reports]').first().click();
    expect(args(calls, 'dev_reports')).toEqual([{ pid: T1 }]);
    const r = a.locator('[data-report="gamer_one"]');
    await expect(r).toContainText('კარი არ იღება <img');
    await expect(r).toContainText('1 სთ 30 წთ');
    await expect(r.getByRole('link', { name: 'გეიმერი' })).toHaveAttribute('href', /\/profile\/\?u=gamer_one$/);
    await expect(r).not.toContainText('გუნდმა სასარგებლოდ ჩათვალა');
    await expect(a.locator('[data-report="tester_two"]')).toContainText('გუნდმა სასარგებლოდ ჩათვალა');
    await expect(a.locator('[data-verdict]')).toHaveCount(0);
    await expect(a.locator('[data-digest]')).toBeVisible();
    // მეორე დაჭერა კეცავს.
    await a.locator('[data-show-reports]').first().click();
    await expect(a.locator('[data-reports]').first()).toBeHidden();
    await noXss(page);
    await noOverflow(page);
  });

  test('ასწორებს ღია ტესტს: ფორმა შევსებულია, არასწორი ბმული ბაზამდე არ მიდის', async ({ page }) => {
    const calls = await mockSupabase(page, { signedIn: true, db: devDb() });
    await page.goto('/dev/');
    const a = game(page, 'hellven');
    await a.locator('[data-edit]').click();
    const form = a.locator('[data-edit-form]');
    await expect(form.locator('[name="url"]')).toHaveValue(BUILD);
    await expect(form.locator('[name="focus"]')).toHaveValue(FOCUS);
    await expect(form.locator('[name="platforms"]')).toHaveValue('Windows');
    await form.locator('[name="url"]').fill('https://x');
    await form.getByRole('button', { name: 'შენახვა' }).click();
    await expect(a.locator('.msg.err')).toBeVisible();
    expect(args(calls, 'edit_playtest')).toEqual([]);
    await form.locator('[name="url"]').fill('https://antigaming.itch.io/hellven-v2');
    await form.locator('[name="platforms"]').fill('Windows, Linux');
    await form.getByRole('button', { name: 'შენახვა' }).click();
    await expect.poll(() => args(calls, 'edit_playtest').length).toBe(1);
    expect(args(calls, 'edit_playtest')[0]).toMatchObject({ pid: T1, p_url: 'https://antigaming.itch.io/hellven-v2', p_focus: FOCUS, p_platforms: 'Windows, Linux' });
    await expect.poll(() => rpc(calls, 'dev_playtests').length).toBeGreaterThanOrEqual(2); // სია ახლდება
  });

  test('ხურავს ორი დაჭერით', async ({ page }) => {
    const calls = await mockSupabase(page, { signedIn: true, db: devDb() });
    await page.goto('/dev/');
    const a = game(page, 'hellven');
    await a.locator('[data-close]').click();
    await expect(a).toContainText('დახურვის შემდეგ ახალი ანგარიში აღარ მიიღება');
    expect(args(calls, 'close_playtest')).toEqual([]);
    await a.locator('[data-close]').click();
    await expect.poll(() => args(calls, 'close_playtest')).toEqual([{ pid: T1 }]);
  });

  test('ხსნის ტესტს თამაშზე, რომელსაც ტესტი არ აქვს; ბაზის უარს გასაგებად ხედავს', async ({ page }) => {
    let tests = [];
    const calls = await mockSupabase(page, { signedIn: true, db: {
      'rpc/my_studios': [approved()],
      'rpc/dev_playtests': () => tests,
      'rpc/open_playtest': (b) => { tests = [devTest({ id: T2, game_slug: b.p_game, build_url: b.p_url, focus: b.p_focus, platforms: b.p_platforms, closes_at: null, reports: 0 })]; return T2; },
    } });
    await page.goto('/dev/');
    const b = game(page, 'sunrise');
    await b.locator('[data-start]').click();
    const form = b.locator('[data-open-form]');
    await expect(form).toBeVisible();
    await expect(form).toContainText('ფაილს GGI არ ინახავს');
    await form.locator('[name="url"]').fill('https://antigaming.itch.io/sunrise-test');
    await form.locator('[name="focus"]').fill('მოკლე');
    await form.getByRole('button', { name: 'ტესტის გახსნა' }).click();
    expect(args(calls, 'open_playtest')).toEqual([]);
    await form.locator('[name="focus"]').fill(FOCUS);
    await form.getByRole('button', { name: 'ტესტის გახსნა' }).click();
    await expect.poll(() => args(calls, 'open_playtest').length).toBe(1);
    expect(args(calls, 'open_playtest')[0]).toMatchObject({ p_game: 'sunrise', p_url: 'https://antigaming.itch.io/sunrise-test', p_focus: FOCUS, p_closes_at: null });
    await expect(game(page, 'sunrise').locator('[data-test-state]')).toHaveText('ტესტი ღიაა');
    await expect(game(page, 'hellven').locator('[data-test-state]')).toHaveText('ტესტი არ არის');
  });

  test('უფლება გაუქმდა ან თამაში სხვის ხელშია: ბაზა უარს ამბობს და კაბინეტი ხსნის, რატომ', async ({ page }) => {
    await mockSupabase(page, { signedIn: true, db: { 'rpc/my_studios': [approved()], 'rpc/dev_playtests': [] }, fail: { 'rpc/open_playtest': { status: 400, message: 'forbidden' } } });
    await page.goto('/dev/');
    const a = game(page, 'hellven');
    await a.locator('[data-start]').click();
    await a.locator('[name="url"]').fill(BUILD);
    await a.locator('[name="focus"]').fill(FOCUS);
    await a.locator('[data-open-form]').getByRole('button', { name: 'ტესტის გახსნა' }).click();
    await expect(a.locator('.msg.err')).toContainText('ამ თამაშის მართვის უფლება არ გაქვს');
  });

  test('დამტკიცებული სტუდია თამაშის გარეშე: სამართავი არაფერია და ასე წერია', async ({ page }) => {
    const calls = await mockSupabase(page, { signedIn: true, db: { 'rpc/my_studios': [approved({ games: [] })] } });
    await page.goto('/dev/');
    await expect(page.locator(`[data-claim="${STUDIO}"]`)).toContainText('კატალოგში თამაში ჯერ არ აქვს');
    await expect(page.locator('[data-my-games]')).toBeHidden();
    expect(rpc(calls, 'dev_playtests')).toEqual([]);
  });
});

// ── გუნდის გვერდი ───────────────────────────────────────────────────────────
const staffClaim = (over = {}) => ({
  id: C1, user_id: OTHER.id, username: 'gamer_one', display_name: 'გეიმერი', studio_slug: STUDIO, note: `${NOTE} ${XSS}`, status: 'pending', reason: '',
  created_at: '2026-12-01T10:00:00Z', decided_at: null, ...over,
});
const adminDb = (rank, over = {}) => ({
  'rpc/my_rank': rank, reviews: [], game_claims: [], 'rpc/staff_users': [], 'rpc/staff_rewards': [], 'rpc/staff_playtests': [],
  profiles: [{ id: USER.id, username: 'tester', display_name: 'ტესტერი' }, { id: OTHER.id, username: 'gamer_one', display_name: 'გეიმერი' }],
  mod_log: [
    { id: 4, actor_id: OTHER.id, action: 'playtest_open', target_user: null, detail: { playtest: T1, game: 'hellven', by: 'dev' }, created_at: '2026-12-06T10:00:00Z' },
    { id: 3, actor_id: USER.id, action: 'studio_revoke', target_user: OTHER.id, detail: { studio: 'abelix-games', reason: 'სტუდიიდან წავიდა' }, created_at: '2026-12-05T10:00:00Z' },
    { id: 2, actor_id: USER.id, action: 'studio_approve', target_user: OTHER.id, detail: { studio: STUDIO }, created_at: '2026-12-04T10:00:00Z' },
    { id: 1, actor_id: USER.id, action: 'catalog_sync', target_user: null, detail: { changed: 111, games: 111 }, created_at: '2026-12-03T10:00:00Z' },
  ],
  'rpc/staff_studio_claims': [
    staffClaim(),
    staffClaim({ id: C2, user_id: USER.id, username: 'tester', display_name: 'ტესტერი', studio_slug: 'abelix-games', note: 'ჩემი საკუთარი მოთხოვნა, ადმინი ვარ.' }),
    staffClaim({ id: C3, studio_slug: 'abelix-games', status: 'approved', note: 'დამტკიცებული დეველოპერი, გადამოწმებულია.', decided_at: '2026-12-02T10:00:00Z' }),
  ],
  ...over,
});
const card = (page, id) => page.locator('[data-studio-claims] article').nth(id);

test.describe('გუნდის გვერდი: დეველოპერები', () => {
  test('მოდერატორი განყოფილებას ვერ ხედავს და არც კატალოგს აგზავნის', async ({ page }) => {
    const calls = await mockSupabase(page, { signedIn: true, db: adminDb(1) });
    await page.goto('/admin/#developers');
    await expect(page.locator('[data-my-role]')).toHaveText('მოდერატორი');
    await expect(page.locator('[data-developers-admin]')).toBeHidden();
    expect(rpc(calls, 'sync_catalog')).toEqual([]);
    expect(rpc(calls, 'staff_studio_claims')).toEqual([]);
  });

  test('სუპერ ადმინი საკუთარ მოთხოვნას თვითონ წყვეტს: ღილაკები ჩანს, გვერდით შენიშვნა', async ({ page }) => {
    const calls = await mockSupabase(page, { signedIn: true, db: adminDb(3) });
    await page.goto('/admin/#developers');
    const own = card(page, 1);
    await expect(own.locator('[data-self-ok]')).toHaveText('საკუთარი განაცხადია. სუპერ ადმინი თვითონ წყვეტს; ჟურნალში ცალკე აღინიშნება.');
    await expect(own).not.toContainText('სხვა ადმინი');
    await own.locator('[data-approve]').click();
    await expect.poll(() => rpc(calls, 'decide_studio_claim').filter((b) => b?.cid)).toEqual([{ cid: C2, verdict: 'approved', p_reason: '' }]);
  });

  test('ადმინის გვერდი გახსნისას ბაზას მთელ კატალოგს უგზავნის და მოთხოვნებს აჩვენებს', async ({ page }) => {
    const calls = await mockSupabase(page, { signedIn: true, db: adminDb(2) });
    await page.goto('/admin/#developers');
    const box = page.locator('[data-developers-admin]');
    await expect(box).toBeVisible();
    await expect(box.locator('[data-claim-group="pending"]')).toHaveText('განსახილველი (2)');
    await expect(box.locator('[data-claim-group="approved"]')).toHaveText('დამტკიცებული დეველოპერები (1)');
    const sent = args(calls, 'sync_catalog');
    expect(sent).toHaveLength(1);
    expect(Object.keys(sent[0].p_map).length).toBeGreaterThan(100);
    // ჟანრიც და პლატფორმებიც მიდის (018: გამომცემლების დამთხვევისთვის).
    expect(sent[0].p_map.hellven).toMatchObject({ studio: STUDIO, genre: expect.any(String), platforms: expect.any(Array) });

    const a = card(page, 0);
    await expect(a).toContainText('გეიმერი @gamer_one');
    await expect(a.getByRole('link', { name: 'Anti-Gaming Studio' })).toHaveAttribute('href', new RegExp(`/studios/${STUDIO}/$`));
    await expect(a).toContainText(`${NOTE} <img`);
    await expect(a).toContainText(/თამაშები \(\d+\): .*Hellven/);
    await expect(a.locator('[data-approve]')).toBeVisible();
    // საკუთარ მოთხოვნაზე ღილაკები არ არის.
    const own = card(page, 1);
    await expect(own).toContainText('საკუთარ მოთხოვნას სხვა ადმინი განიხილავს.');
    await expect(own.locator('button')).toHaveCount(0);
    // ჟურნალი: სტუდიის სახელი, მიზეზი და ვინ გახსნა ტესტი.
    const log = page.locator('[data-log]');
    await expect(log.locator('[data-log-row="studio_approve"]')).toContainText('დაუმტკიცა სტუდია: გეიმერი — Anti-Gaming Studio');
    await expect(log.locator('[data-log-row="studio_revoke"]')).toContainText('მიზეზი: სტუდიიდან წავიდა');
    await expect(log.locator('[data-log-row="catalog_sync"]')).toContainText('განაახლა ბაზაში: თამაშების სია — 111 ცვლილება');
    await expect(log.locator('[data-log-row="playtest_open"]')).toContainText('თამაშის დეველოპერი');
    await noXss(page);
    await noOverflow(page);
  });

  test('ამტკიცებს: ჯერ კატალოგი მიდის, მერე გადაწყვეტილება', async ({ page }) => {
    const calls = await mockSupabase(page, { signedIn: true, db: adminDb(2) });
    await page.goto('/admin/#developers');
    await card(page, 0).locator('[data-approve]').click();
    await expect.poll(() => args(calls, 'decide_studio_claim')).toEqual([{ cid: C1, verdict: 'approved', p_reason: '' }]);
    const order = calls.filter((c) => ['rpc/sync_catalog', 'rpc/decide_studio_claim'].includes(c.table)).map((c) => c.table);
    expect(order).toEqual(['rpc/sync_catalog', 'rpc/sync_catalog', 'rpc/decide_studio_claim']);
    await expect.poll(() => rpc(calls, 'staff_studio_claims').length).toBeGreaterThanOrEqual(2); // სია ახლდება
  });

  test('უარსა და გაუქმებას მიზეზი სჭირდება', async ({ page }) => {
    const calls = await mockSupabase(page, { signedIn: true, db: adminDb(2) });
    await page.goto('/admin/#developers');
    const a = card(page, 0);
    await a.locator('[data-reject]').click();
    await expect(a.locator('.msg.err')).toContainText('ჩაწერე მიზეზი');
    expect(args(calls, 'decide_studio_claim')).toEqual([]);
    await a.locator('[name="reason"]').fill('  მეილი სტუდიის არ არის ');
    await a.locator('[data-reject]').click();
    await expect.poll(() => args(calls, 'decide_studio_claim')).toEqual([{ cid: C1, verdict: 'rejected', p_reason: 'მეილი სტუდიის არ არის' }]);

    const ok = page.locator('[data-studio-claims] article', { has: page.locator('[data-revoke]') });
    await expect(ok).toHaveCount(1);
    await ok.locator('[data-revoke]').click();
    await expect(ok.locator('.msg.err')).toContainText('ჩაწერე მიზეზი');
    await ok.locator('[name="reason"]').fill('სტუდიიდან წავიდა');
    await ok.locator('[data-revoke]').click();
    await expect.poll(() => args(calls, 'decide_studio_claim')[1]).toEqual({ cid: C3, verdict: 'revoked', p_reason: 'სტუდიიდან წავიდა' });
  });

  test('კატალოგი ვერ გაიგზავნა: გაფრთხილება ჩანს და დამტკიცება არ სრულდება', async ({ page }) => {
    const calls = await mockSupabase(page, { signedIn: true, db: adminDb(2), fail: { 'rpc/sync_catalog': { status: 400, message: 'bad catalog' } } });
    await page.goto('/admin/#developers');
    await expect(page.locator('[data-catalog-msg]')).toContainText('თამაშების სია ბაზაში ვერ განახლდა');
    const a = card(page, 0);
    await a.locator('[data-approve]').click();
    await expect(a.locator('.msg.err')).toHaveText('თამაშების სია ბაზაში ვერ განახლდა.');
    expect(args(calls, 'decide_studio_claim')).toEqual([]);
  });

  test('მოთხოვნა არ არის: ცარიელი მდგომარეობა', async ({ page }) => {
    await mockSupabase(page, { signedIn: true, db: adminDb(2, { 'rpc/staff_studio_claims': [] }) });
    await page.goto('/admin/#developers');
    await expect(page.locator('[data-studio-claims]')).toHaveText('მოთხოვნა ჯერ არ არის.');
  });
});
