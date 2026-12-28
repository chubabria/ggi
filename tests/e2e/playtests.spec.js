// „გატესტე თამაში“: თამაშის გვერდის ბლოკი (სტუმარი, წევრი), ტესტების სია, ბარათის ნიშანი და მართვა გუნდის გვერდზე.
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import { mockSupabase, USER, OTHER, XSS } from './mock.js';

// დემოები ნამდვილი მონაცემიდან ითვლება (Steam-იდან ყოველდღე ახლდება), რომ სიის ცვლილებამ ტესტი არ გატეხოს.
const STATS = JSON.parse(fs.readFileSync('src/data/game-stats.json', 'utf8'));
const STEAM_TESTS = Object.entries(STATS).filter(([, s]) => s.store === 'steam' && ['open', 'request'].includes(s.playtest)).map(([slug, s]) => ({ slug, mode: s.playtest }));
const DEMOS = Object.entries(STATS).filter(([, s]) => s.store === 'steam' && s.demo).map(([slug, s]) => ({ slug, url: `https://store.steampowered.com/app/${s.demo}/` }));
// ბარათი, რომელიც თვითონ არის დემო, პროლოგი ან playtest (edition ფაილში), „სცადე უფასოდ“ ფილტრშია, თუნდაც Steam-ის დემო არ ჰქონდეს.
const EDITIONS = fs.readdirSync('src/content/games').filter((f) => f.endsWith('.md') && /^edition:/m.test(fs.readFileSync(`src/content/games/${f}`, 'utf8'))).map((f) => ({ slug: f.slice(0, -3) }));
const TRY = new Set([...DEMOS, ...STEAM_TESTS, ...EDITIONS].map((g) => g.slug)).size;

const T1 = 'aaaaaaaa-0000-4000-8000-00000000000a';
const T2 = 'bbbbbbbb-0000-4000-8000-00000000000b';
const T3 = 'cccccccc-0000-4000-8000-00000000000c';
const R1 = 'dddddddd-0000-4000-8000-00000000000d';
const R2 = 'eeeeeeee-0000-4000-8000-00000000000e';
const BUILD = 'https://antigaming.itch.io/hellven-playtest';
const LONG = 'პირველ დონეზე კარი არ იღება, თუ გასაღებს ზურგიდან მიუახლოვდები. ორჯერ მომიწია თავიდან დაწყება.';

// საჯარო სიის ერთი ჩანაწერი (playtest_list). სტუმართან build_url ყოველთვის null-ია.
const item = (over = {}) => ({
  id: T1, game_slug: 'hellven', focus: 'შეამოწმე პირველი ორი დონე: მართვა და სირთულე.', platforms: 'Windows', status: 'open',
  closes_at: '2031-03-10T19:59:59Z', created_at: '2026-12-01T10:00:00Z', closed_at: null, reports: 4, build_url: null, mine: null, ...over,
});
const closed = (over = {}) => item({ id: T2, status: 'closed', closes_at: null, closed_at: '2026-11-20T10:00:00Z', reports: 7, ...over });
const myReport = (over = {}) => ({
  playtest_id: T1, game_slug: 'hellven', device: 'Windows 11, GTX 1060', minutes: 45, liked: 'ატმოსფერო', problems: LONG, ideas: '',
  status: 'new', created_at: '2026-12-05T10:00:00Z', updated_at: '2026-12-05T10:00:00Z', ...over,
});
const rpc = (calls, name) => calls.filter((c) => c.table === `rpc/${name}`).map((c) => c.body);
const block = (page) => page.locator('[data-playtest]');
const here = (page) => page.locator('[data-playtest-here]');
const noOverflow = async (page) => expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), 'ჰორიზონტალური გადახვევა').toBeLessThanOrEqual(0);
const noXss = async (page) => expect(await page.evaluate(() => window.__xss)).toBeUndefined();

test.describe('თამაშის გვერდი: სტუმარი', () => {
  test('ტესტის გარეშე ბლოკი და ნიშანი არ ჩანს', async ({ page }) => {
    await mockSupabase(page, { db: { 'rpc/playtest_list': [item({ game_slug: 'sunrise' })] } });
    await page.goto('/games/hellven/');
    await expect(page.getByRole('heading', { name: 'რევიუები', exact: true })).toBeVisible();
    await page.waitForLoadState('networkidle');
    await expect(block(page)).toBeHidden();
    await expect(here(page)).toBeHidden();
  });

  test('ღია ტესტი: ხედავს აღწერას და შესვლის ბმულს, ვერსიის ბმულს ვერა', async ({ page }) => {
    // ბაზა სტუმარს ბმულს არ უბრუნებს; აქ განზრახ ვაბრუნებთ, რომ გვერდიც არ აჩვენებდეს.
    const calls = await mockSupabase(page, { db: { 'rpc/playtest_list': [closed(), item({ build_url: BUILD, focus: `შეამოწმე პირველი დონე ${XSS}` })] } });
    await page.goto('/games/hellven/');
    const b = block(page);
    await expect(b.getByRole('heading', { name: 'გატესტე თამაში' })).toBeVisible();
    await expect(b.locator('[data-pt-status]')).toHaveText('ღიაა');
    await expect(b.locator('[data-pt-focus]')).toContainText('შეამოწმე პირველი დონე <img');
    await expect(b.locator('[data-pt-facts]')).toContainText('Windows');
    await expect(b.locator('[data-pt-facts]')).toContainText('2031');
    await expect(b.locator('[data-pt-facts] dd').last()).toHaveText('4');
    await expect(b.locator('[data-pt-guest]')).toContainText('+15 ქულა');
    await expect(b.getByRole('link', { name: 'შედი ანგარიშში' })).toHaveAttribute('href', '/login/?next=%2Fgames%2Fhellven%2F');
    await expect(b.locator('[data-pt-member]')).toBeHidden();
    await expect(b.locator('[data-pt-form]')).toBeHidden();
    await expect(b.locator('[data-pt-mine]')).toBeHidden();
    expect(await page.content()).not.toContain(BUILD);
    await expect(here(page)).toBeVisible();
    await expect(here(page)).toHaveAttribute('href', '#playtest');
    expect(rpc(calls, 'my_reports')).toEqual([]);
    await noXss(page);
    await noOverflow(page);
  });

  test('დასრულებული ტესტი: მოკლე ცნობა, შესვლა და ფორმა აღარ არის', async ({ page }) => {
    await mockSupabase(page, { db: { 'rpc/playtest_list': [closed()] } });
    await page.goto('/games/hellven/');
    const b = block(page);
    await expect(b.locator('[data-pt-status]')).toHaveText('დასრულდა');
    await expect(b.locator('[data-pt-facts]')).toContainText('დასრულდა');
    await expect(b.locator('[data-pt-facts] dd').last()).toHaveText('7');
    await expect(b.locator('[data-pt-guest]')).toBeHidden();
    await expect(b.locator('[data-pt-form]')).toBeHidden();
    await expect(here(page)).toBeHidden();
  });

  test('ვადაგასული ტესტი ღიად არ ჩანს, თუნდაც სია ძველი იყოს', async ({ page }) => {
    await mockSupabase(page, { db: { 'rpc/playtest_list': [item({ closes_at: '2026-01-01T00:00:00Z' })] } });
    await page.goto('/games/hellven/');
    await expect(block(page).locator('[data-pt-status]')).toHaveText('დასრულდა');
    await expect(block(page).locator('[data-pt-guest]')).toBeHidden();
    await expect(here(page)).toBeHidden();
  });

  test('სია ვერ ჩაიტვირთა: გვერდი ბლოკის გარეშე მუშაობს', async ({ page }) => {
    await mockSupabase(page, { fail: { 'rpc/playtest_list': { status: 500, message: 'boom' } } });
    await page.goto('/games/hellven/');
    await expect(page.locator('h1')).toHaveText('Hellven');
    await page.waitForLoadState('networkidle');
    await expect(block(page)).toBeHidden();
    await expect(here(page)).toBeHidden();
  });

  test('ბმულით მოსული (#playtest) პირდაპირ ბლოკზე ხვდება', async ({ page }) => {
    await mockSupabase(page, { db: { 'rpc/playtest_list': [item()] } });
    await page.goto('/games/hellven/#playtest');
    await expect(block(page)).toBeInViewport();
  });
});

test.describe('თამაშის გვერდი: წევრი', () => {
  test('ხედავს ვერსიის ბმულს და აგზავნის ანგარიშს', async ({ page }) => {
    let sent = false;
    const calls = await mockSupabase(page, { signedIn: true, db: {
      'rpc/playtest_list': () => [item({ build_url: BUILD, reports: sent ? 5 : 4, mine: sent ? 'new' : null })],
      'rpc/my_reports': () => (sent ? [myReport()] : []),
      'rpc/submit_report': () => { sent = true; return 'ok'; },
    } });
    await page.goto('/games/hellven/');
    const b = block(page);
    const link = b.locator('[data-pt-build]');
    await expect(link).toBeVisible();
    await expect(link).toHaveAttribute('href', BUILD);
    await expect(link).toHaveAttribute('target', '_blank');
    await expect(link).toHaveAttribute('rel', 'noopener noreferrer');
    await expect(b.locator('[data-pt-guest]')).toBeHidden();
    await expect(b.locator('[data-pt-mine]')).toBeHidden();
    await expect(b.locator('[data-pt-form-title]')).toHaveText('დაწერე ანგარიში');
    await expect(b.locator('[data-pt-withdraw]')).toBeHidden();
    await noOverflow(page);

    await b.locator('#pt-device').fill('  Windows 11, GTX 1060 ');
    await b.locator('#pt-minutes').fill('45');
    await b.locator('#pt-problems').fill(LONG);
    await b.locator('#pt-liked').fill('ატმოსფერო');
    await b.getByRole('button', { name: 'ანგარიშის გაგზავნა' }).click();
    await expect(b.locator('[data-pt-msg]')).toHaveText('ანგარიში გაგზავნილია. წაიკითხავს GGI-ს გუნდი და თამაშის დეველოპერი.');
    expect(rpc(calls, 'submit_report')).toEqual([{ pid: T1, p_device: 'Windows 11, GTX 1060', p_minutes: 45, p_liked: 'ატმოსფერო', p_problems: LONG, p_ideas: '' }]);
    await expect(b.locator('[data-pt-mine-tag]')).toHaveText('განხილვაშია');
    await expect(b.locator('[data-pt-facts] dd').last()).toHaveText('5');
    await expect(b.locator('#pt-device')).toHaveValue('Windows 11, GTX 1060');
    await expect(b.getByRole('button', { name: 'ცვლილების შენახვა' })).toBeVisible();
    await expect(b.locator('[data-pt-withdraw]')).toBeVisible();
  });

  test('ბმული, რომელიც https არ არის, არ იხსნება', async ({ page }) => {
    for (const bad of ['javascript:alert(1)', 'http://example.com/demo', null]) {
      await mockSupabase(page, { signedIn: true, db: { 'rpc/playtest_list': [item({ build_url: bad })], 'rpc/my_reports': [] } });
      await page.goto('/games/hellven/');
      await expect(block(page).locator('[data-pt-build-note]')).toHaveText('სატესტო ვერსიის ბმული ვერ ჩაიტვირთა. სცადე გვერდის განახლება.');
      await expect(block(page).locator('[data-pt-build]')).toBeHidden();
      expect(await block(page).locator('[data-pt-build]').getAttribute('href')).toBeNull();
      await page.unrouteAll({ behavior: 'ignoreErrors' });
    }
  });

  test('ძალიან მოკლე ანგარიში არ იგზავნება', async ({ page }) => {
    const calls = await mockSupabase(page, { signedIn: true, db: { 'rpc/playtest_list': [item({ build_url: BUILD })], 'rpc/my_reports': [] } });
    await page.goto('/games/hellven/');
    const b = block(page);
    await b.locator('#pt-device').fill('PC');
    await b.locator('#pt-problems').fill('ჭედავს');
    await b.getByRole('button', { name: 'ანგარიშის გაგზავნა' }).click();
    await expect(b.locator('[data-pt-msg]')).toContainText('მინიმუმ 30 სიმბოლო');
    await expect(b.locator('[data-pt-msg]')).toHaveClass(/err/);
    expect(rpc(calls, 'submit_report')).toEqual([]);
    await expect(b.locator('#pt-problems')).toHaveValue('ჭედავს');
  });

  test('გაგზავნილ ანგარიშს ასწორებს; გაუქმებას მეორე დაჭერა სჭირდება', async ({ page }) => {
    let mine = myReport();
    const calls = await mockSupabase(page, { signedIn: true, db: {
      'rpc/playtest_list': () => [item({ build_url: BUILD, mine: mine ? 'new' : null })],
      'rpc/my_reports': () => (mine ? [mine] : []),
      'rpc/submit_report': (body) => { mine = myReport({ ideas: body.p_ideas }); return 'updated'; },
      'rpc/withdraw_report': () => { mine = null; return true; },
    } });
    await page.goto('/games/hellven/');
    const b = block(page);
    await expect(b.locator('[data-pt-mine-text]')).toContainText('შეგიძლია შეასწორო ან გააუქმო');
    await expect(b.locator('#pt-device')).toHaveValue('Windows 11, GTX 1060');
    await expect(b.locator('#pt-minutes')).toHaveValue('45');
    await expect(b.locator('#pt-problems')).toHaveValue(LONG);
    await expect(b.locator('[data-pt-form-title]')).toHaveText('შენი ანგარიში');

    await b.locator('#pt-ideas').fill('რუკა დაამატეთ');
    await b.getByRole('button', { name: 'ცვლილების შენახვა' }).click();
    await expect(b.locator('[data-pt-msg]')).toHaveText('ანგარიში შესწორდა.');
    expect(rpc(calls, 'submit_report')[0]).toMatchObject({ pid: T1, p_ideas: 'რუკა დაამატეთ', p_minutes: 45 });
    await expect(b.locator('#pt-ideas')).toHaveValue('რუკა დაამატეთ');

    const out = b.locator('[data-pt-withdraw]');
    await out.click();
    await expect(out).toHaveText('დაადასტურე გაუქმება');
    expect(rpc(calls, 'withdraw_report')).toEqual([]);
    await out.click();
    await expect(b.locator('[data-pt-msg]')).toHaveText('ანგარიში გაუქმდა.');
    expect(rpc(calls, 'withdraw_report')).toEqual([{ pid: T1 }]);
    await expect(b.locator('[data-pt-mine]')).toBeHidden();
    await expect(b.locator('#pt-device')).toHaveValue('');
    await expect(b.getByRole('button', { name: 'ანგარიშის გაგზავნა' })).toBeVisible();
    await expect(out).toBeHidden();
  });

  test('შეფასებული ანგარიში აღარ იცვლება: სასარგებლო და უარყოფილი', async ({ page }) => {
    await mockSupabase(page, { signedIn: true, db: { 'rpc/playtest_list': [item({ build_url: BUILD, mine: 'useful' })], 'rpc/my_reports': [myReport({ status: 'useful' })] } });
    await page.goto('/games/hellven/');
    await expect(block(page).locator('[data-pt-mine-tag]')).toHaveText('სასარგებლოა');
    await expect(block(page).locator('[data-pt-mine-text]')).toContainText('+15 ქულა');
    await expect(block(page).locator('[data-pt-form]')).toBeHidden();
    await expect(block(page).locator('[data-pt-build]')).toBeVisible();

    await page.unrouteAll({ behavior: 'ignoreErrors' });
    await mockSupabase(page, { signedIn: true, db: { 'rpc/playtest_list': [item({ build_url: BUILD, mine: 'rejected' })], 'rpc/my_reports': [myReport({ status: 'rejected' })] } });
    await page.goto('/games/hellven/');
    await expect(block(page).locator('[data-pt-mine-tag]')).toHaveText('არ ჩაითვალა');
    await expect(block(page).locator('[data-pt-form]')).toBeHidden();
  });

  test('დასრულებულ ტესტზე ჩანს საკუთარი ანგარიშის მდგომარეობა, ფორმა არა', async ({ page }) => {
    await mockSupabase(page, { signedIn: true, db: { 'rpc/playtest_list': [closed({ mine: 'new' })], 'rpc/my_reports': [myReport({ playtest_id: T2 })] } });
    await page.goto('/games/hellven/');
    await expect(block(page).locator('[data-pt-mine-text]')).toHaveText('შენი ანგარიში გაგზავნილია და გუნდის შეფასებას ელოდება.');
    await expect(block(page).locator('[data-pt-form]')).toBeHidden();
    await expect(block(page).locator('[data-pt-member]')).toBeHidden();
  });

  for (const [code, text] of [['closed', 'ტესტი უკვე დახურულია, ანგარიში აღარ მიიღება.'], ['locked', 'ანგარიში უკვე შეფასებულია და აღარ იცვლება.'], ['unknown', 'ასეთი ტესტი ვერ მოიძებნა. განაახლე გვერდი.']]) {
    test(`ბაზის უარი „${code}“ წევრს გასაგებად ეუბნება`, async ({ page }) => {
      await mockSupabase(page, { signedIn: true, db: { 'rpc/playtest_list': [item({ build_url: BUILD })], 'rpc/my_reports': [], 'rpc/submit_report': code } });
      await page.goto('/games/hellven/');
      const b = block(page);
      await b.locator('#pt-device').fill('PC');
      await b.locator('#pt-problems').fill(LONG);
      await b.getByRole('button', { name: 'ანგარიშის გაგზავნა' }).click();
      await expect(b.locator('[data-pt-msg]')).toHaveText(text);
      await expect(b.locator('[data-pt-msg]')).toHaveClass(/err/);
    });
  }

  test('სერვერის შეცდომაზე ტექსტი არ იკარგება', async ({ page }) => {
    await mockSupabase(page, { signedIn: true, db: { 'rpc/playtest_list': [item({ build_url: BUILD })], 'rpc/my_reports': [] }, fail: { 'rpc/submit_report': { status: 500, message: 'boom' } } });
    await page.goto('/games/hellven/');
    const b = block(page);
    await b.locator('#pt-device').fill('PC');
    await b.locator('#pt-problems').fill(LONG);
    await b.getByRole('button', { name: 'ანგარიშის გაგზავნა' }).click();
    await expect(b.locator('[data-pt-msg]')).toHaveText('ვერ მოხერხდა. სცადე ცოტა ხანში.');
    await expect(b.locator('#pt-problems')).toHaveValue(LONG);
    await expect(b.getByRole('button', { name: 'ანგარიშის გაგზავნა' })).toBeEnabled();
  });
});

test.describe('ტესტების გვერდი', () => {
  test('ღია და დასრულებული ტესტები თამაშის სახელით და ბმულით', async ({ page }) => {
    await mockSupabase(page, { db: { 'rpc/playtest_list': [
      item({ focus: `შეამოწმე მართვა ${XSS}` }),
      item({ id: T3, game_slug: 'amoghebuli-tamashi' }),
      closed({ game_slug: 'sunrise' }),
    ] } });
    await page.goto('/playtests/');
    const open = page.locator('[data-open-list] [data-test]');
    await expect(open).toHaveCount(1); // კატალოგში არარსებული თამაშის ტესტი არ ჩანს
    await expect(open.getByRole('heading', { name: 'Hellven' })).toBeVisible();
    await expect(open).toContainText('Anti-Gaming Studio');
    await expect(open).toContainText('შეამოწმე მართვა <img');
    await expect(open).toContainText('Windows');
    await expect(open).toContainText('2031');
    await expect(open.getByRole('link', { name: 'გატესტე და დაწერე ანგარიში' })).toHaveAttribute('href', /\/games\/hellven\/#playtest$/);
    await expect(open.locator('img')).toHaveAttribute('src', /.+/);
    const past = page.locator('[data-past-list] [data-test]');
    await expect(past).toHaveCount(1);
    await expect(past.getByRole('link', { name: 'Sunrise' })).toHaveAttribute('href', /\/games\/sunrise\/#playtest$/);
    await expect(past).toContainText('ანგარიშები: 7');
    await expect(page.locator('[data-state]')).toBeHidden();
    await expect(page.locator('[data-mine]')).toHaveCount(0);
    expect(await page.content()).not.toContain('itch.io');
    await noXss(page);
    await noOverflow(page);
  });

  test('წევრი ხედავს საკუთარი ანგარიშის მდგომარეობას', async ({ page }) => {
    await mockSupabase(page, { signedIn: true, db: { 'rpc/playtest_list': [item({ build_url: BUILD, mine: 'new' }), closed({ game_slug: 'sunrise', mine: 'useful' })] } });
    await page.goto('/playtests/');
    await expect(page.locator('[data-open-list] [data-mine="new"]')).toHaveText('შენი ანგარიში: განხილვაშია');
    await expect(page.locator('[data-open-list]').getByRole('link', { name: 'ნახე ტესტი' })).toBeVisible();
    await expect(page.locator('[data-past-list] [data-mine="useful"]')).toHaveText('შენი ანგარიში: სასარგებლოა');
    expect(await page.content()).not.toContain(BUILD); // ბმული მხოლოდ თამაშის გვერდზეა
  });

  test('ცარიელი სია და შეცდომა', async ({ page }) => {
    await mockSupabase(page, { db: { 'rpc/playtest_list': [] } });
    await page.goto('/playtests/');
    await expect(page.locator('[data-state]')).toContainText('ამჟამად ღია ტესტი არ არის');
    await expect(page.locator('[data-open]')).toBeHidden();
    await expect(page.locator('[data-past]')).toBeHidden();
    await expect(page.getByRole('link', { name: 'როგორ მუშაობს' })).toHaveAttribute('href', /\/how-we-work\/#developers$/);
    await expect(page.locator('[data-dev-link]')).toHaveAttribute('href', /\/dev\/$/);

    await page.unrouteAll({ behavior: 'ignoreErrors' });
    await mockSupabase(page, { fail: { 'rpc/playtest_list': { status: 500, message: 'boom' } } });
    await page.goto('/playtests/');
    await expect(page.locator('[data-state]')).toHaveText('ტესტების სია ვერ ჩაიტვირთა. სცადე გვერდის განახლება.');
    await expect(page.locator('[data-state]')).toHaveClass(/err/);
  });

  // თუ ოდესმე Steam-ზე არც ერთი დემო არ დარჩა, განყოფილება ქრება და ეს ტესტები შესამოწმებელს ვეღარ პოულობს.
  test.beforeEach(({}, info) => {
    test.skip(/დემო/.test(info.title) && DEMOS.length === 0, 'კატალოგში დღეს დემო არ არის');
    test.skip(/Steam-ის ტესტ/.test(info.title) && STEAM_TESTS.length === 0, 'Steam-ზე დღეს ღია ტესტი არ არის');
  });

  test('დემოები ბაზის გარეშეც ჩანს: ცარიელ სიაზეც და შეცდომაზეც', async ({ page }) => {
    await mockSupabase(page, { db: { 'rpc/playtest_list': [] } });
    await page.goto('/playtests/');
    await expect(page.locator('[data-state]')).toHaveText(`GGI-ზე ამჟამად ღია ტესტი არ არის. როგორც კი დეველოპერი ვერსიას დადებს, აქ გამოჩნდება. მანამდე ნახე ${STEAM_TESTS.length ? 'Steam-ის ტესტები და ' : ''}დემოები ქვემოთ.`);
    const cards = page.locator('[data-demos] [data-demo]');
    await expect(cards).toHaveCount(DEMOS.length);
    await expect(page.getByRole('heading', { name: 'ითამაშე ახლავე: დემოები' })).toBeVisible();
    await expect(page.locator('[data-demos] .section-head span')).toHaveText(`${DEMOS.length} თამაში`);
    for (const d of DEMOS) {
      const card = page.locator(`[data-demo="${d.slug}"]`);
      await expect(card.locator('h3 a')).toHaveAttribute('href', new RegExp(`/games/${d.slug}/$`));
      const btn = card.locator('[data-demo-link]');
      await expect(btn).toHaveAttribute('href', d.url);
      await expect(btn).toHaveAttribute('target', '_blank');
      await expect(btn).toHaveAttribute('rel', 'noopener');
      await expect(btn).toHaveAccessibleName(/^ითამაშე დემო: .+/);
    }
    // გამოუსვლელი თამაშები სიის თავშია.
    const order = await cards.evaluateAll((els) => els.map((e) => e.querySelector('.tag').classList.contains('good')));
    expect(order).toEqual([...order].sort((a, b) => a - b));
    await page.getByRole('link', { name: 'ყველა ქართული თამაშის დემოს' }).click();
    await expect(page).toHaveURL(/#demos$/);
    await expect(page.locator('#demos')).toBeInViewport();
    await noOverflow(page);

    await page.unrouteAll({ behavior: 'ignoreErrors' });
    await mockSupabase(page, { fail: { 'rpc/playtest_list': { status: 500, message: 'boom' } } });
    await page.goto('/playtests/');
    await expect(page.locator('[data-state]')).toHaveClass(/err/);
    await expect(page.locator('[data-demos] [data-demo]')).toHaveCount(DEMOS.length);
  });

  test('ღია ტესტი დემოებზე მაღლაა, დასრულებული დაბლა', async ({ page }) => {
    await mockSupabase(page, { db: { 'rpc/playtest_list': [item(), closed({ game_slug: 'sunrise' })] } });
    await page.goto('/playtests/');
    await expect(page.locator('[data-open-list] [data-test]')).toHaveCount(1);
    await expect(page.locator('[data-state]')).toBeHidden();
    const y = (sel) => page.locator(sel).evaluate((el) => el.getBoundingClientRect().top + window.scrollY);
    expect(await y('[data-open]')).toBeLessThan(await y('[data-demos]'));
    expect(await y('[data-demos]')).toBeLessThan(await y('[data-past]'));
    await noOverflow(page);
  });

  test('უფასო თამაშების ბმული კატალოგს უფასოზე ფილტრავს; „აქვს დემო“ ფილტრი დემოიან თამაშებს ტოვებს', async ({ page }) => {
    await mockSupabase(page, { db: { 'rpc/playtest_list': [] } });
    await page.goto('/playtests/');
    const free = page.locator('[data-free-games] a');
    const n = Number((await free.textContent()).match(/\d+/)[0]);
    expect(n).toBeGreaterThan(0);
    await free.click();
    await expect(page).toHaveURL(/\/games\/\?price=free$/);
    await expect(page.locator('[data-count]')).toHaveText(String(n));
    await expect(page.locator('.tile[data-key="price"]')).toHaveAttribute('aria-pressed', 'true');

    // „სცადე უფასოდ“ ფილა: დემო ან Steam Playtest. დემოს ნიშანი მხოლოდ დემოიან ბარათზეა.
    await page.goto('/games/');
    const tile = page.locator('.tile[data-key="try"]');
    await expect(tile).toContainText('სცადე უფასოდ');
    await expect(tile).toContainText('დემო ან Steam Playtest');
    await tile.click();
    await expect(page).toHaveURL(/\?try=1$/);
    const tryIt = TRY;
    await expect(page.locator('[data-count]')).toHaveText(String(tryIt));
    await expect(tile.locator('.tile-n')).toHaveText(String(tryIt));
    await expect(page.locator('#games [data-facets]:visible')).toHaveCount(Math.min(12, tryIt));
    await expect(page.locator('#games [data-facets]:visible').filter({ has: page.locator('[data-demo-tag], [data-steam-playtest-tag], [data-edition]') })).toHaveCount(Math.min(12, tryIt));
    await expect(page.locator('#games [data-demo-tag]')).toHaveCount(DEMOS.length); // დანარჩენ ბარათებზე ნიშანი არ არის
  });

  test('Steam-ის ტესტები ბაზის გარეშეც ჩანს: რეჟიმი, ბმული თამაშის Steam-გვერდზე, ჯერ ყველასთვის ღია', async ({ page }) => {
    await mockSupabase(page, { fail: { 'rpc/playtest_list': { status: 500, message: 'boom' } } });
    await page.goto('/playtests/');
    await expect(page.locator('[data-state]')).toHaveClass(/err/);
    const cards = page.locator('[data-steam-playtests] [data-steam-playtest]');
    await expect(cards).toHaveCount(STEAM_TESTS.length);
    await expect(page.getByRole('heading', { name: 'Steam-ზე ღია ტესტები' })).toBeVisible();
    await expect(page.locator('[data-steam-count]')).toHaveText(`${STEAM_TESTS.length} თამაში`);
    for (const t of STEAM_TESTS) {
      const card = page.locator(`[data-steam-playtest="${t.slug}"]`);
      await expect(card).toHaveAttribute('data-mode', t.mode);
      await expect(card.locator('.tag')).toHaveText(t.mode === 'open' ? 'ყველასთვის ღიაა' : 'წვდომა მოთხოვნით');
      await expect(card.locator('h3 a')).toHaveAttribute('href', new RegExp(`/games/${t.slug}/$`));
      const btn = card.locator('[data-steam-playtest-link]');
      await expect(btn).toHaveAttribute('href', /^https:\/\/store\.steampowered\.com\/app\/\d+/);
      await expect(btn).toHaveAttribute('target', '_blank');
      await expect(btn).toHaveAttribute('rel', 'noopener');
      await expect(btn).toHaveAccessibleName(/^შეუერთდი ტესტს Steam-ზე: .+/);
    }
    const modes = await cards.evaluateAll((els) => els.map((e) => e.dataset.mode !== 'open'));
    expect(modes).toEqual([...modes].sort((a, b) => a - b));
    await page.getByRole('link', { name: 'Steam-ზე ღია ტესტებს' }).click();
    await expect(page.locator('#steam-playtests')).toBeInViewport();
    const y = (sel) => page.locator(sel).evaluate((el) => el.getBoundingClientRect().top + window.scrollY);
    if (DEMOS.length) expect(await y('[data-steam-playtests]')).toBeLessThan(await y('[data-demos]'));
    await noOverflow(page);
  });

  test('Steam-ის ტესტი მეორედ არ ჩანს, თუ იმავე თამაშზე GGI-ის ტესტია ღია; ყველა დაფარულზე განყოფილება ქრება', async ({ page }) => {
    const first = STEAM_TESTS[0].slug;
    await mockSupabase(page, { db: { 'rpc/playtest_list': [item({ game_slug: first }), closed({ game_slug: STEAM_TESTS.at(-1).slug })] } });
    await page.goto('/playtests/');
    await expect(page.locator(`[data-open-list] [data-test="${first}"]`)).toBeVisible();
    await expect(page.locator(`[data-steam-playtest="${first}"]`)).toBeHidden();
    await expect(page.locator('[data-steam-playtests] [data-steam-playtest]:visible')).toHaveCount(STEAM_TESTS.length - 1);
    if (STEAM_TESTS.length > 1) {
      await expect(page.locator('[data-steam-count]')).toHaveText(`${STEAM_TESTS.length - 1} თამაში`);
      await expect(page.locator(`[data-steam-playtest="${STEAM_TESTS.at(-1).slug}"]`)).toBeVisible(); // დასრულებული GGI ტესტი არ ფარავს
    }
    await noOverflow(page);

    await page.unrouteAll({ behavior: 'ignoreErrors' });
    await mockSupabase(page, { db: { 'rpc/playtest_list': STEAM_TESTS.map((t, i) => item({ id: `aaaaaaaa-0000-4000-8000-0000000000${String(10 + i)}`, game_slug: t.slug })) } });
    await page.goto('/playtests/');
    await expect(page.locator('[data-open-list] [data-test]')).toHaveCount(STEAM_TESTS.length);
    await expect(page.locator('[data-steam-playtests]')).toBeHidden();
  });

  test('თამაშის გვერდი: Steam-ის ტესტის ღილაკი და ახსნა მხოლოდ იმ თამაშზე, რომელზეც ტესტი ღიაა', async ({ page }) => {
    await mockSupabase(page, { db: { 'rpc/playtest_list': [] } });
    for (const t of [STEAM_TESTS.find((x) => x.mode === 'open'), STEAM_TESTS.find((x) => x.mode === 'request')].filter(Boolean)) {
      await page.goto(`/games/${t.slug}/`);
      const box = page.locator('.steam-test');
      await expect(box).toHaveAttribute('data-steam-playtest', t.mode);
      await expect(box).toContainText(t.mode === 'open' ? 'ყველასთვის ღიაა' : 'მოთხოვნითაა');
      const btn = box.locator('[data-steam-playtest-link]');
      await expect(btn).toHaveText(/შეუერთდი Playtest-ს/);
      await expect(btn).toHaveAttribute('href', await page.locator('[data-store-link]').getAttribute('href'));
      await expect(btn).toHaveAttribute('target', '_blank');
      await expect(btn).toHaveAttribute('rel', 'noopener');
      await expect(page.locator('.side [data-steam-playtest-tag]')).toHaveText('Steam Playtest');
      await noOverflow(page);
    }
    await page.goto('/games/hellven/');
    await expect(page.getByRole('heading', { name: 'რევიუები', exact: true })).toBeVisible();
    await expect(page.locator('.steam-test')).toHaveCount(0);
    await expect(page.locator('[data-steam-playtest-tag]')).toHaveCount(0);

    // ძველი ბმული (?try=playtest) „სცადე უფასოდ“ ფილას რთავს; Steam Playtest-ის ნიშანი მხოლოდ ასეთ ბარათზეა.
    await page.goto('/games/?try=playtest');
    await expect(page.locator('.tile[data-key="try"]')).toHaveAttribute('aria-pressed', 'true');
    await expect(page).toHaveURL(/\?try=1$/);
    await expect(page.locator('[data-count]')).toHaveText(String(TRY));
    await expect(page.locator('#games [data-steam-playtest-tag]')).toHaveCount(STEAM_TESTS.length);
    // სია ნაწილებად იხსნება: Steam-ის ტესტების რაოდენობა ყოველდღე იცვლება და ნაწილი „მეტის“ ქვეშ შეიძლება მოხვდეს.
    const more = page.locator('[data-more]');
    while (await more.isVisible()) await more.click();
    await expect(page.locator('#games [data-facets]:visible [data-steam-playtest-tag]')).toHaveCount(STEAM_TESTS.length);
  });

  test('თამაშის გვერდი: დემოს ღილაკი მხოლოდ დემოიან თამაშზე', async ({ page }) => {
    await mockSupabase(page, { db: { 'rpc/playtest_list': [] } });
    const d = DEMOS[0];
    await page.goto(`/games/${d.slug}/`);
    const btn = page.locator('[data-demo-link]');
    await expect(btn).toHaveCount(1);
    await expect(btn).toHaveText(/ითამაშე უფასო დემო/);
    await expect(btn).toHaveAttribute('href', d.url);
    await expect(btn).toHaveAttribute('target', '_blank');
    await expect(btn).toHaveAttribute('rel', 'noopener');
    await expect(page.locator('.side [data-demo-tag]')).toHaveText('დემო');
    expect(await btn.getAttribute('href')).not.toBe(await page.locator('[data-store-link]').getAttribute('href'));
    await noOverflow(page);

    await page.goto('/games/hellven/'); // itch.io-ზეა: დემოს Steam არ იცის
    await expect(page.getByRole('heading', { name: 'რევიუები', exact: true })).toBeVisible();
    await expect(page.locator('[data-demo-link]')).toHaveCount(0);
    await expect(page.locator('.side [data-demo-tag]')).toHaveCount(0);
  });

  test('წესების გვერდზე არის ტესტირების განყოფილება და ქულა', async ({ page }) => {
    await mockSupabase(page);
    await page.goto('/how-we-work/#playtests');
    await expect(page.locator('#playtests')).toHaveText('გატესტე თამაში');
    await expect(page.locator('tr', { hasText: 'ტესტის ანგარიში, რომელიც გუნდმა სასარგებლოდ ჩათვალა' }).locator('td.num')).toHaveText('+15');
  });
});

test.describe('ბარათის ნიშანი „ტესტირება ღიაა“', () => {
  const tag = (page, slug) => page.locator(`[data-playtest-tag="${slug}"]`).first();

  test('ჩანს მხოლოდ იმ თამაშზე, რომელზეც ღია ტესტია, და ბაზას ყოველ გვერდზე არ ეკითხება', async ({ page }) => {
    const calls = await mockSupabase(page, { db: { 'rpc/playtest_list': [item(), closed({ game_slug: 'sunrise' })] } });
    // კატალოგი პირველ 12 ბარათს აჩვენებს, ამიტომ ამ სტუდიის თამაშებს ვეძებთ.
    await page.goto('/games/?developer=Anti-Gaming+Studio');
    await expect(page.locator('#games [data-facets]:visible')).not.toHaveCount(0);
    await expect(tag(page, 'hellven')).toBeVisible();
    await expect(tag(page, 'hellven')).toHaveText('ტესტირება ღიაა');
    await expect(tag(page, 'sunrise')).toBeHidden();
    await expect(tag(page, 'they')).toBeHidden();
    expect(rpc(calls, 'playtest_list')).toHaveLength(1);
    await page.goto('/studios/anti-gaming-studio/');
    await expect(tag(page, 'hellven')).toBeVisible();
    expect(rpc(calls, 'playtest_list')).toHaveLength(1);
    expect(await page.evaluate(() => sessionStorage.getItem('ggi-open-tests'))).toMatch(/^\{"t":\d+,"slugs":\["hellven"\]\}$/);
  });

  test('ღია ტესტის გარეშე ან შეცდომისას ნიშანი არსად ჩანს', async ({ page }) => {
    await mockSupabase(page, { fail: { 'rpc/playtest_list': { status: 500, message: 'boom' } } });
    await page.goto('/games/');
    await page.waitForLoadState('networkidle');
    await expect(page.locator('[data-playtest-tag]:visible')).toHaveCount(0);
    expect(await page.evaluate(() => sessionStorage.getItem('ggi-open-tests'))).toBeNull();
  });

  test('კატალოგის ფილტრში ტესტირების ჯგუფი აღარ არის: სია ცალკე გვერდზეა', async ({ page }) => {
    await mockSupabase(page);
    await page.goto('/games/');
    await expect(page.locator('[data-key="playtest"]')).toHaveCount(0);
    await expect(page.getByRole('link', { name: 'გატესტე თამაში →' })).toHaveAttribute('href', /\/playtests\/$/);
  });
});

// ── გუნდის გვერდი ───────────────────────────────────────────────────────────
const staffTest = (over = {}) => ({
  id: T1, game_slug: 'hellven', build_url: BUILD, focus: 'შეამოწმე პირველი ორი დონე: მართვა და სირთულე.', platforms: 'Windows', status: 'open',
  closes_at: '2031-03-10T19:59:59Z', created_at: '2026-12-01T10:00:00Z', closed_at: null, fresh: 2, useful: 1, rejected: 0, ...over,
});
const staffReport = (over = {}) => ({
  id: R1, user_id: OTHER.id, username: 'gamer_one', display_name: 'გეიმერი', device: 'Windows 11', minutes: 90, liked: 'ხმა',
  problems: `კარი არ იღება ${XSS}`, ideas: 'რუკა', status: 'new', created_at: '2026-12-05T10:00:00Z', updated_at: '2026-12-05T10:00:00Z', ...over,
});
const adminDb = (rank, over = {}) => ({
  'rpc/my_rank': rank, reviews: [], game_claims: [], 'rpc/staff_users': [], 'rpc/staff_rewards': [],
  profiles: [{ id: USER.id, username: 'tester', display_name: 'ტესტერი' }, { id: OTHER.id, username: 'gamer_one', display_name: 'გეიმერი' }],
  mod_log: [
    { id: 2, actor_id: USER.id, action: 'report_useful', target_user: OTHER.id, detail: { playtest: T1, game: 'hellven' }, created_at: '2026-12-06T10:00:00Z' },
    { id: 1, actor_id: USER.id, action: 'playtest_open', target_user: null, detail: { playtest: T1, game: 'hellven' }, created_at: '2026-12-01T10:00:00Z' },
  ],
  'rpc/staff_playtests': [staffTest(), staffTest({ id: T2, game_slug: 'sunrise', status: 'closed', closes_at: null, closed_at: '2026-11-20T10:00:00Z', fresh: 0, useful: 3, rejected: 1 })],
  'rpc/staff_reports': [staffReport(), staffReport({ id: R2, user_id: USER.id, username: 'tester', display_name: 'ტესტერი', problems: 'ჩემი საკუთარი ანგარიში, საკმაოდ გრძელი.', status: 'useful' })],
  ...over,
});
const row = (page, slug) => page.locator(`[data-playtest-list] [data-playtest="${slug}"]`);
const args = (calls, name) => rpc(calls, name).filter((b) => b && Object.keys(b).length);

test.describe('გუნდის გვერდი: ტესტირება', () => {
  test('მოდერატორი ხედავს ტესტებს და ანგარიშებს, მაგრამ ვერ ხსნის და ვერ ხურავს', async ({ page }) => {
    const calls = await mockSupabase(page, { signedIn: true, db: adminDb(1) });
    await page.goto('/admin/#playtests');
    await expect(page.locator('[data-my-role]')).toHaveText('მოდერატორი');
    await expect(page.locator('[data-playtest-form]')).toBeHidden();
    const a = row(page, 'hellven');
    await expect(a).toContainText('Hellven');
    await expect(a).toContainText('ღიაა');
    await expect(a).toContainText('ახალი: 2 · სასარგებლო: 1 · უარყოფილი: 0');
    await expect(a.getByRole('link', { name: BUILD })).toHaveAttribute('rel', 'noopener noreferrer');
    await expect(a.locator('[data-edit]')).toHaveCount(0);
    await expect(a.locator('[data-close]')).toHaveCount(0);
    await expect(row(page, 'sunrise')).toContainText('დახურულია');

    await a.locator('[data-show-reports]').click();
    // რიგიც კითხულობს იმ ტესტის ანგარიშებს, რომელსაც ახალი აქვს; დახურულ, ახლის გარეშე ტესტს არავინ კითხულობს.
    expect(args(calls, 'staff_reports').length).toBeGreaterThan(0);
    expect(args(calls, 'staff_reports').every((b) => b.pid === T1)).toBe(true);
    const r = a.locator('[data-report="gamer_one"]');
    await expect(r).toContainText('კარი არ იღება <img');
    await expect(r).toContainText('1 სთ 30 წთ');
    await r.locator('[data-verdict="useful"]').click();
    await expect.poll(() => args(calls, 'decide_report')).toEqual([{ rid: R1, verdict: 'useful' }]);
    await noXss(page);
    await noOverflow(page);
  });

  test('საკუთარ ანგარიშს ვერ აფასებს; შეფასებულის შეცვლა შეიძლება', async ({ page }) => {
    await mockSupabase(page, { signedIn: true, db: adminDb(2) });
    await page.goto('/admin/#playtests');
    await row(page, 'hellven').locator('[data-show-reports]').click();
    const own = row(page, 'hellven').locator('[data-report="tester"]');
    await expect(own).toContainText('საკუთარ ანგარიშს გუნდის სხვა წევრი აფასებს.');
    await expect(own.getByRole('button')).toHaveCount(0);
    const other = row(page, 'hellven').locator('[data-report="gamer_one"]');
    await expect(other.locator('[data-verdict="useful"]')).toHaveText('სასარგებლოა (+15)');
    await expect(other.locator('[data-verdict="rejected"]')).toHaveText('არ ითვლება');
  });

  test('უკვე სასარგებლო ანგარიშზე რჩება მხოლოდ უარყოფა; ცარიელი სია', async ({ page }) => {
    await mockSupabase(page, { signedIn: true, db: adminDb(2, { 'rpc/staff_reports': (body) => (body.pid === T1 ? [staffReport({ status: 'useful' })] : []) }) });
    await page.goto('/admin/#playtests');
    await row(page, 'hellven').locator('[data-show-reports]').click();
    const r = row(page, 'hellven').locator('[data-report="gamer_one"]');
    await expect(r.locator('[data-verdict="rejected"]')).toBeVisible();
    await expect(r.locator('[data-verdict="useful"]')).toHaveCount(0);
    await row(page, 'sunrise').locator('[data-show-reports]').click();
    await expect(row(page, 'sunrise').locator('[data-reports]')).toContainText('ანგარიში ჯერ არ არის.');
    await expect(row(page, 'sunrise').locator('[data-digest]')).toHaveCount(0);
  });

  test('შეჯამების კოპირება დეველოპერისთვის', async ({ page, context, browserName }) => {
    test.skip(browserName !== 'chromium');
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    await mockSupabase(page, { signedIn: true, db: adminDb(2, { 'rpc/staff_reports': [staffReport({ problems: 'კარი არ იღება' }), staffReport({ id: R2, username: 'spam', display_name: null, status: 'rejected', problems: 'aaaa' })] }) });
    await page.goto('/admin/#playtests');
    await row(page, 'hellven').locator('[data-show-reports]').click();
    await row(page, 'hellven').locator('[data-digest]').click();
    await expect(row(page, 'hellven').locator('[data-reports] .msg.ok')).toContainText('შეჯამება დაკოპირდა');
    const text = await page.evaluate(() => navigator.clipboard.readText());
    expect(text.replace(/\r\n/g, '\n')).toBe(['Hellven: ტესტის ანგარიშები (GGI)', 'რა მოწმდებოდა: შეამოწმე პირველი ორი დონე: მართვა და სირთულე.', 'ანგარიში: 1', '',
      '1. გეიმერი (@gamer_one) · Windows 11 · 1 სთ 30 წთ', 'მოეწონა: ხმა', 'პრობლემები: კარი არ იღება', 'რას შეცვლიდა: რუკა'].join('\n'));
  });

  test('ადმინი ხსნის ტესტს: ფორმა აგზავნის სწორ მონაცემებს', async ({ page }) => {
    const calls = await mockSupabase(page, { signedIn: true, db: adminDb(2, { 'rpc/open_playtest': T3 }) });
    await page.goto('/admin/#playtests');
    const form = page.locator('[data-playtest-form]');
    await expect(form).toBeVisible();
    await form.locator('[name="game"]').selectOption({ label: 'They' });
    await form.locator('[name="url"]').fill('https://antigaming.itch.io/they-demo');
    await form.locator('[name="focus"]').fill('შეამოწმე, გასაგებია თუ არა პირველი თავსატეხი.');
    await form.locator('[name="platforms"]').fill('Windows, Linux');
    await form.locator('[name="closes"]').fill('2031-05-20');
    await form.getByRole('button', { name: 'ტესტის გახსნა' }).click();
    await expect(page.locator('[data-playtest-msg]')).toHaveText('ტესტი გაიხსნა და უკვე ჩანს თამაშის გვერდზე.');
    expect(args(calls, 'open_playtest')).toEqual([{ p_game: 'they', p_url: 'https://antigaming.itch.io/they-demo', p_focus: 'შეამოწმე, გასაგებია თუ არა პირველი თავსატეხი.',
      p_platforms: 'Windows, Linux', p_closes_at: '2031-05-20T23:59:59+04:00' }]);
    await expect(form.locator('[name="url"]')).toHaveValue('');
    expect(rpc(calls, 'staff_playtests').length).toBeGreaterThanOrEqual(2);
  });

  test('ფორმა აჩერებს წარსულ ვადას; ბაზის უარი გასაგებად ჩანს', async ({ page }) => {
    const calls = await mockSupabase(page, { signedIn: true, db: adminDb(2), fail: { 'rpc/open_playtest': { status: 400, message: 'already open' } } });
    await page.goto('/admin/#playtests');
    const form = page.locator('[data-playtest-form]');
    await form.locator('[name="game"]').selectOption('hellven');
    await form.locator('[name="url"]').fill('https://antigaming.itch.io/hellven-2');
    await form.locator('[name="focus"]').fill('შეამოწმე მეორე დონის ბოსი.');
    await form.locator('[name="closes"]').fill('2020-01-01');
    await form.getByRole('button', { name: 'ტესტის გახსნა' }).click();
    await expect(page.locator('[data-playtest-msg]')).toHaveText('ვადა მომავალში უნდა იყოს.');
    expect(args(calls, 'open_playtest')).toEqual([]);
    await form.locator('[name="closes"]').fill('');
    await form.getByRole('button', { name: 'ტესტის გახსნა' }).click();
    await expect(page.locator('[data-playtest-msg]')).toHaveText('ამ თამაშზე ღია ტესტი უკვე არის. ჯერ ის დახურე ან შეასწორე.');
    await expect(form.locator('[name="focus"]')).toHaveValue('შეამოწმე მეორე დონის ბოსი.');
  });

  test('ადმინი ასწორებს ღია ტესტს და ხურავს ორი დაჭერით', async ({ page }) => {
    const calls = await mockSupabase(page, { signedIn: true, db: adminDb(2) });
    await page.goto('/admin/#playtests');
    const a = row(page, 'hellven');
    await expect(row(page, 'sunrise').locator('[data-edit], [data-close]')).toHaveCount(0);
    const ef = a.locator('[data-edit-form]');
    await expect(ef).toBeHidden();
    await a.locator('[data-edit]').click();
    await expect(ef.locator('[name="url"]')).toHaveValue(BUILD);
    await expect(ef.locator('[name="focus"]')).toHaveValue('შეამოწმე პირველი ორი დონე: მართვა და სირთულე.');
    await expect(ef.locator('[name="closes"]')).toHaveValue('2031-03-10');
    await ef.locator('[name="url"]').fill('https://antigaming.itch.io/hellven-v2');
    await ef.locator('[name="closes"]').fill('2031-04-01');
    await ef.getByRole('button', { name: 'შენახვა' }).click();
    await expect.poll(() => args(calls, 'edit_playtest')).toEqual([{ pid: T1, p_url: 'https://antigaming.itch.io/hellven-v2', p_focus: 'შეამოწმე პირველი ორი დონე: მართვა და სირთულე.',
      p_platforms: 'Windows', p_closes_at: '2031-04-01T23:59:59+04:00' }]);

    const end = row(page, 'hellven').locator('[data-close]');
    await end.click();
    await expect(row(page, 'hellven').locator('.msg').last()).toContainText('დააჭირე კიდევ ერთხელ');
    expect(args(calls, 'close_playtest')).toEqual([]);
    await end.click();
    await expect.poll(() => args(calls, 'close_playtest')).toEqual([{ pid: T1 }]);
  });

  test('ჟურნალში ტესტის მოქმედებები თამაშის სახელით ჩანს', async ({ page }) => {
    await mockSupabase(page, { signedIn: true, db: adminDb(2) });
    await page.goto('/admin/#playtests');
    await expect(page.locator('[data-log-row="playtest_open"]')).toContainText('ტესტერი — გახსნა ტესტი: Hellven');
    await expect(page.locator('[data-log-row="report_useful"]')).toContainText('ტესტერი — ჩათვალა სასარგებლოდ ანგარიში: გეიმერი — hellven');
  });

  test('ტესტი ჯერ არ არის', async ({ page }) => {
    await mockSupabase(page, { signedIn: true, db: adminDb(2, { 'rpc/staff_playtests': [] }) });
    await page.goto('/admin/#playtests');
    await expect(page.locator('[data-playtest-list]')).toHaveText('ტესტი ჯერ არ გახსნილა.');
  });
});
