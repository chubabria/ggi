// ანალიტიკა ადმინისთვის (/admin/analytics/): ვინ ხედავს, რა იხატება, რა იგზავნება სერვერულ ფუნქციაში და რა ხდება, როცა რამე არ მუშაობს.
import { test, expect } from '@playwright/test';
import { mockSupabase, XSS } from './mock.js';
import { EVENTS } from '../../src/lib/insights.js';

// მოვლენების რაოდენობა სიიდან ითვლება: ახალი მოვლენის დამატება ამ ტესტს არ ტეხს.
const ALL_EVENTS = Object.keys(EVENTS).length;

const day = (back) => new Date(Date.now() - back * 864e5).toISOString().slice(0, 10);
const visits = (over = {}) => ({
  days: 30, at: '2026-12-09T08:30:00.000Z',
  totals: { sessions: 30, bounces: 9, views: 90, visitors: 22, members: 4 },
  daily: [{ day: day(2), views: 20, visitors: 6, sessions: 7 }, { day: day(1), views: 40, visitors: 11, sessions: 14 }, { day: day(0), views: 30, visitors: 9, sessions: 9 }],
  sections: [{ section: 'games', views: 50, visitors: 20 }, { section: '', views: 25, visitors: 18 }, { section: 'posts', views: 15, visitors: 6 }],
  leave: [{ section: 'games', seconds: 65, scroll: 0.62, leaves: 40 }, { section: '', seconds: 12, scroll: 0.3, leaves: 20 }],
  exits: [{ section: 'games', exits: 12 }, { section: '', exits: 10 }],
  pages: [{ path: '/games/hellven/', views: 22, visitors: 14 }, { path: '/', views: 25, visitors: 18 }],
  events: [{ event: 'filter', total: 9, visitors: 5 }, { event: 'comment_add', total: 2, visitors: 2 }],
  sources: [{ source: '$direct', sessions: 18 }, { source: 'facebook.com', sessions: 12 }],
  devices: [{ device: 'Mobile', visitors: 15 }, { device: 'Desktop', visitors: 7 }],
  funnels: [
    { key: 'signin', steps: [22, 6, 4] }, { key: 'store', steps: [20, 1] }, { key: 'post', steps: [6, 3, 1] }, { key: 'comment', steps: [5, 2] },
    { key: 'playtest', steps: [0, 0, 0] }, { key: 'event', steps: [3, 0, 0] }, { key: 'news', steps: [8, 8] }, { key: 'video', steps: [4, 2, 1] },
  ],
  ...over,
});
const feature = (key, group, total, d30, d7, users, last = null) => ({ key, group, total, d30, d7, users, last });
const stats = (over = {}) => ({
  members: { total: 20, new_7: 2, new_30: 5, profile: 8, browsed: 12, reacted: 6, wrote: 3, any: 13, active_30: 4 },
  features: [
    feature('reviews', 'write', 4, 2, 1, 3, '2026-12-08T10:00:00Z'), feature('posts', 'write', 3, 1, 0, 2, '2026-11-20T10:00:00Z'),
    feature('events', 'write', 2, 0, 0, 1, '2026-09-01T10:00:00Z'), feature('claims', 'react', 0, 0, 0, 0),
    feature('post_likes', 'react', 7, 3, 1, 5, '2026-12-07T10:00:00Z'), feature('activity_visit', 'browse', 60, 30, 9, 12, '2026-12-09T07:00:00Z'),
  ],
  weeks: Array.from({ length: 12 }, (_, i) => ({ week: day((11 - i) * 7), signups: i % 3, active: i })),
  ...over,
});
const db = (rank, over = {}) => ({ 'rpc/my_rank': rank, 'rpc/staff_stats': stats(), 'fn/admin-analytics': visits(), ...over });
const sent = (calls) => calls.filter((c) => c.fn === 'admin-analytics').map((c) => c.body);
const root = (page) => page.locator('[data-insights]');

test.describe('ანალიტიკა: წვდომა', () => {
  test('სტუმარი გადადის შესვლაზე და არაფერი იტვირთება', async ({ page }) => {
    const calls = await mockSupabase(page, { db: db(0) });
    await page.goto('/admin/analytics/');
    await expect(page).toHaveURL(/\/login\/\?next=%2Fadmin%2Fanalytics%2F$/);
    expect(sent(calls)).toEqual([]);
  });

  for (const [rank, who] of [[0, 'ჩვეულებრივი წევრი'], [1, 'მოდერატორი']]) {
    test(`${who} ვერაფერს ხედავს და მონაცემს არც ითხოვს`, async ({ page }) => {
      const calls = await mockSupabase(page, { signedIn: true, db: db(rank) });
      await page.goto('/admin/analytics/');
      await expect(page.getByText('ეს გვერდი მხოლოდ ადმინისთვისაა.')).toBeVisible();
      await expect(page.locator('[data-view]')).toBeHidden();
      expect(sent(calls)).toEqual([]);
      expect(calls.filter((c) => c.table === 'rpc/staff_stats')).toEqual([]);
    });
  }

  test('მოდერატორს გუნდის გვერდზე ბმული არ უჩანს, ადმინს უჩანს და გვერდი იხსნება', async ({ page }) => {
    await mockSupabase(page, { signedIn: true, db: db(1) });
    await page.goto('/admin/');
    await expect(page.locator('[data-my-role]')).toHaveText('მოდერატორი');
    await expect(page.locator('[data-insights-link]')).toBeHidden();

    await page.unrouteAll({ behavior: 'ignoreErrors' });
    await mockSupabase(page, { signedIn: true, db: db(2) });
    await page.goto('/admin/');
    await page.locator('[data-insights-link] a').click();
    await expect(page).toHaveURL(/\/admin\/analytics\/$/);
    await expect(page.locator('[data-visit-tiles]')).toBeVisible();
  });
});

test.describe('ანალიტიკა: ადმინი', () => {
  test('ვიზიტების რიცხვები, დღეების გრაფიკი და ცხრილის ვერსია', async ({ page }) => {
    await mockSupabase(page, { signedIn: true, db: db(2) });
    await page.goto('/admin/analytics/');
    const tiles = page.locator('[data-visit-tiles] [data-tile]');
    await expect(tiles).toHaveCount(5);
    await expect(tiles.nth(0)).toContainText('22');
    await expect(tiles.nth(1)).toContainText('30');
    await expect(tiles.nth(2)).toContainText('ვიზიტზე 3.0 გვერდი');
    await expect(tiles.nth(3)).toContainText('30%');
    await expect(tiles.nth(4)).toContainText('18%');
    await expect(page.locator('[data-at]')).toContainText('მონაცემი:');

    const chart = page.locator('#visits [data-chart]');
    await expect(chart.locator('.col')).toHaveCount(30);
    const last = chart.locator('.col').last();
    await expect(last).toHaveAttribute('aria-label', /: 9 ვიზიტორი$/);
    expect(await last.locator('.bar').evaluate((el) => el.getBoundingClientRect().height)).toBeGreaterThan(40);
    expect(await chart.locator('.col').first().locator('.bar').evaluate((el) => el.getBoundingClientRect().height)).toBe(0);
    await last.focus(); // კლავიატურითაც ჩანს მნიშვნელობა
    expect(await last.evaluate((el) => getComputedStyle(el, '::after').content)).toContain(': 9');
    await chart.locator('summary').click();
    await expect(chart.locator('tbody tr')).toHaveCount(30);
    await expect(chart.locator('tbody tr').last()).toContainText('9');
  });

  test('ძაბრები: სად იკარგებიან, ყველაზე დიდი დანაკარგი მონიშნულია', async ({ page }) => {
    await mockSupabase(page, { signedIn: true, db: db(2) });
    await page.goto('/admin/analytics/');
    await expect(page.locator('[data-funnel]')).toHaveCount(8);
    const signin = page.locator('[data-funnel="signin"]');
    await expect(signin.locator('h4')).toHaveText('შესვლა და რეგისტრაცია');
    await expect(signin.locator('.sum')).toHaveText('22-დან ბოლომდე მივიდა 4 (18%)');
    await expect(signin.locator('[data-step]')).toHaveCount(3);
    await expect(signin.locator('[data-step]').nth(1)).toContainText('2. გახსნა შესვლის გვერდი');
    await expect(signin.locator('[data-step]').nth(1)).toContainText('6 · 27%');
    await expect(signin.locator('.lost.worst')).toHaveCount(1);
    await expect(signin.locator('.lost.worst')).toContainText('16 არ გადავიდა (გადავიდა 27%)');
    await expect(signin.locator('[data-lost]').nth(1)).toContainText('2 არ გადავიდა (გადავიდა 67%)');
    // ზოლის სიგრძე პირველი ნაბიჯის წილია
    const widths = await signin.locator('.meter span').evaluateAll((els) => els.map((el) => Math.round(el.getBoundingClientRect().width / el.parentElement.getBoundingClientRect().width * 100)));
    expect(widths).toEqual([100, 27, 18]);

    await expect(page.locator('[data-funnel="playtest"]')).toContainText('ამ პერიოდში პირველ ნაბიჯამდე არავინ მისულა.');
    await expect(page.locator('[data-funnel="playtest"] [data-step]')).toHaveCount(0);
    await expect(page.locator('[data-funnel="news"] [data-lost]')).toHaveCount(0); // არავინ დაკარგულა
  });

  test('რას აკეთებენ: გამოუყენებელი მოქმედებაც ჩანს და მონიშნულია', async ({ page }) => {
    await mockSupabase(page, { signedIn: true, db: db(2) });
    await page.goto('/admin/analytics/');
    await expect(page.locator('[data-event]')).toHaveCount(ALL_EVENTS);
    await expect(page.locator('[data-event]').first()).toHaveAttribute('data-event', 'filter');
    await expect(page.locator('[data-event="filter"] .num').first()).toHaveText('9');
    await expect(page.locator('[data-event="comment_add"] .tag')).toHaveCount(0);
    await expect(page.locator('[data-event="post_create"]')).toContainText('არ გამოუყენებიათ');
    await expect(page.locator('[data-event] .tag.quiet')).toHaveCount(ALL_EVENTS - 2); // ყველა, გარდა ორისა, რომელიც მონაცემში გამოიყენეს
  });

  test('განყოფილებები: ნახვა, დრო, სქროლი და გასვლა; გაუხსნელი განყოფილება მონიშნულია', async ({ page }) => {
    await mockSupabase(page, { signedIn: true, db: db(2) });
    await page.goto('/admin/analytics/');
    const games = page.locator('[data-section="games"] td');
    await expect(games.nth(0)).toHaveText('თამაშები');
    await expect(games.nth(2)).toHaveText('50');
    await expect(games.nth(4)).toHaveText('1 წთ 5 წმ');
    await expect(games.nth(5)).toHaveText('62%');
    await expect(games.nth(6)).toHaveText('12 · 40%');
    await expect(page.locator('[data-section="home"] td').first()).toHaveText('მთავარი');
    await expect(page.locator('[data-section="jobs"]')).toContainText('არავის გაუხსნია');
    await expect(page.locator('[data-page]').first()).toContainText('/games/hellven/');
    await expect(page.locator('[data-source]').first()).toContainText('პირდაპირ');
    await expect(page.locator('[data-device]').first()).toContainText('ტელეფონი');
  });

  test('წევრები ბაზიდან: გზა რეგისტრაციის შემდეგ, კვირები და ფიჩერები', async ({ page }) => {
    await mockSupabase(page, { signedIn: true, db: db(2) });
    await page.goto('/admin/analytics/');
    const tiles = page.locator('[data-member-tiles] [data-tile]');
    await expect(tiles).toHaveCount(5);
    await expect(tiles.nth(0)).toContainText('20');
    await expect(tiles.nth(3)).toContainText('წევრების 20%');
    await expect(tiles.nth(4)).toContainText('7');
    await expect(page.locator('[data-path]')).toHaveCount(6);
    await expect(page.locator('[data-path="wrote"]')).toContainText('3 · 15%');
    await expect(page.locator('#members [data-chart]')).toHaveCount(2);
    await expect(page.locator('#members [data-chart]').first().locator('.col')).toHaveCount(12);

    await expect(page.locator('[data-feature]')).toHaveCount(6);
    await expect(page.locator('[data-feature="reviews"]')).toHaveAttribute('data-state', 'used');
    await expect(page.locator('[data-feature="reviews"] .tag')).toHaveCount(0);
    await expect(page.locator('[data-feature="events"]')).toContainText('30 დღეა არავის');
    await expect(page.locator('[data-feature="claims"]')).toContainText('არავის გამოუყენებია');
    await expect(page.locator('[data-feature="claims"] td').last()).toHaveText('—');
  });

  test('ერთი შეხედვით: დასკვნები რიცხვებით', async ({ page }) => {
    await mockSupabase(page, { signedIn: true, db: db(2) });
    await page.goto('/admin/analytics/');
    await expect(page.locator('[data-highlight="members"]')).toContainText('20 წევრიდან 13-მა (65%)');
    await expect(page.locator('[data-highlight="unused"]')).toContainText('„მაქვს ეს თამაში“');
    await expect(page.locator('[data-highlight="stale"]')).toContainText('ივენთის დამატება');
    await expect(page.locator('[data-highlight="drop"]')).toContainText('„თამაშიდან მაღაზიაში“');
    await expect(page.locator('[data-highlight="drop"]')).toContainText('20-დან მხოლოდ 1 გადავიდა (5%)');
    await expect(page.locator('[data-highlight="exit"]')).toContainText('„თამაშები“');
    await expect(page.locator('[data-highlight="quiet"]')).toContainText('პოსტის გამოქვეყნება');
  });

  test('პერიოდის შეცვლა აგზავნის days-ს, „განახლება“ fresh-ს; გვერდი ანალიტიკაში არ იწერება', async ({ page }) => {
    const calls = await mockSupabase(page, { signedIn: true, db: db(2, { 'fn/admin-analytics': (body) => visits({ days: body.days, totals: { sessions: body.days, bounces: 1, views: body.days * 2, visitors: body.days, members: 0 } }) }) });
    await page.goto('/admin/analytics/');
    await expect(page.locator('#visits [data-chart] .col')).toHaveCount(30);
    expect(sent(calls)).toEqual([{ days: 30 }]);

    await page.selectOption('#period', '7');
    await expect(page.locator('#visits [data-chart] .col')).toHaveCount(7);
    await expect(page.locator('[data-visit-tiles] [data-tile]').nth(1)).toContainText('7');
    await page.selectOption('#period', '90');
    await expect(page.locator('#visits [data-chart] .col')).toHaveCount(90);
    await expect(page.locator('#visits .cols')).toHaveClass(/dense/);
    await page.locator('[data-refresh]').click();
    await expect.poll(() => sent(calls)).toEqual([{ days: 30 }, { days: 7 }, { days: 90 }, { days: 90, fresh: true }]);
    // წევრების ნაწილი პერიოდზე არ არის დამოკიდებული: ბაზას ერთხელ ეკითხება
    expect(calls.filter((c) => c.table === 'rpc/staff_stats')).toHaveLength(1);
    await expect(page.locator('main')).toHaveClass(/ph-no-capture/);
  });

  test('სახელები PostHog-იდან და ბაზიდან ტექსტად ჩანს, კოდად არ სრულდება', async ({ page }) => {
    await mockSupabase(page, { signedIn: true, db: db(2, {
      'fn/admin-analytics': visits({
        sections: [{ section: XSS, views: 3, visitors: 1 }], pages: [{ path: `/${XSS}/`, views: 3, visitors: 1 }],
        events: [{ event: XSS, total: 2, visitors: 1 }], sources: [{ source: XSS, sessions: 2 }], devices: [{ device: XSS, visitors: 1 }],
        funnels: [{ key: XSS, steps: [9, 3] }],
      }),
      'rpc/staff_stats': stats({ features: [feature(XSS, XSS, 1, 1, 1, 1, XSS)] }),
    }) });
    await page.goto('/admin/analytics/');
    await expect(page.locator('[data-page]').first()).toContainText('<img src=x');
    await expect(page.locator('[data-source]').first()).toContainText('<script>');
    await expect(page.locator('[data-feature]').first()).toContainText('<img src=x');
    await expect(page.locator('[data-funnel] h4')).toContainText('<img src=x');
    expect(await page.evaluate(() => window.__xss)).toBeUndefined();
    await expect(root(page).locator('img, script')).toHaveCount(0);
  });

  test('ცარიელი საიტი: ნულები და ტირეები, შეცდომის გარეშე', async ({ page }) => {
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await mockSupabase(page, { signedIn: true, db: db(2, {
      'fn/admin-analytics': visits({ totals: { sessions: 0, bounces: 0, views: 0, visitors: 0, members: 0 }, daily: [], sections: [], leave: [], exits: [], pages: [], events: [], sources: [], devices: [], funnels: [{ key: 'signin', steps: [0, 0, 0] }] }),
      'rpc/staff_stats': stats({ members: { total: 0, new_7: 0, new_30: 0, profile: 0, browsed: 0, reacted: 0, wrote: 0, any: 0, active_30: 0 }, features: [feature('reviews', 'write', 0, 0, 0, 0)], weeks: [] }),
    }) });
    await page.goto('/admin/analytics/');
    await expect(page.getByText('ამ პერიოდში ვიზიტი არ დაფიქსირებულა.')).toBeVisible();
    await expect(page.locator('[data-visit-tiles] [data-tile]').nth(3)).toContainText('—');
    await expect(page.locator('[data-path="any"]')).toContainText('0 · —');
    // დასკვნა მხოლოდ ორია: ფიჩერი არავის გამოუყენებია და ვიზიტების მონაცემი ჯერ ცოტაა
    await expect(page.locator('[data-highlight]')).toHaveCount(2);
    await expect(page.locator('[data-highlight="unused"]')).toBeVisible();
    await expect(page.locator('[data-highlight="few"]')).toContainText('დასკვნა ნაადრევია');
    expect(errors).toEqual([]);
  });
});

test.describe('ანალიტიკა: როცა რამე არ მუშაობს', () => {
  const SETUP = [
    ['not configured', { status: 503, error: 'not configured' }, 'PostHog-ის გასაღები აკლია'],
    ['missing', { status: 404 }, 'სერვერული ფუნქცია Supabase-ზე არ დევს'],
    ['posthog key', { status: 502, error: 'posthog key' }, 'PostHog-მა გასაღები არ მიიღო'],
  ];
  for (const [code, bad, text] of SETUP) {
    test(`${code}: ინსტრუქცია ჩანს, წევრების ნაწილი მაინც მუშაობს`, async ({ page }) => {
      await mockSupabase(page, { signedIn: true, db: db(2), fail: { 'fn/admin-analytics': bad } });
      await page.goto('/admin/analytics/');
      const box = page.locator('[data-visits-msg]');
      await expect(box).toBeVisible();
      await expect(box).toHaveAttribute('data-code', code);
      await expect(box).toContainText(text);
      await expect(box.locator('ol li')).toHaveCount(3);
      await expect(box).toContainText('POSTHOG_PERSONAL_API_KEY');
      await expect(page.locator('[data-visit-tiles]')).toHaveCount(0);
      await expect(page.locator('[data-member-tiles] [data-tile]')).toHaveCount(5);
      await expect(page.locator('[data-highlight="members"]')).toBeVisible();
      await expect(page.locator('[data-highlight="drop"]')).toHaveCount(0);
    });
  }

  test('PostHog დატვირთულია: მოკლე შეტყობინება ინსტრუქციის გარეშე', async ({ page }) => {
    await mockSupabase(page, { signedIn: true, db: db(2), fail: { 'fn/admin-analytics': { status: 502, error: 'posthog busy' } } });
    await page.goto('/admin/analytics/');
    await expect(page.locator('[data-visits-msg]')).toHaveText('PostHog-ი ახლა დატვირთულია. სცადე რამდენიმე წუთში.'); // ზედმეტი „undefined“-ის გარეშე
    await expect(page.locator('[data-visits-msg] ol')).toHaveCount(0);
  });

  test('Supabase-ის კარიბჭემ არ მიუშვა (Verify JWT): ნათქვამია, რა გამოირთოს; ფუნქციის საკუთარი 401 სხვა ტექსტია', async ({ page }) => {
    await mockSupabase(page, { signedIn: true, db: db(2), fail: { 'fn/admin-analytics': { status: 401, code: 'UNAUTHORIZED_INVALID_JWT_FORMAT' } } });
    await page.goto('/admin/analytics/');
    await expect(page.locator('[data-visits-msg]')).toHaveAttribute('data-code', 'gateway');
    await expect(page.locator('[data-visits-msg]')).toContainText('გამორთე „Verify JWT with legacy secret“');
    await expect(page.locator('[data-visits-msg] ol')).toHaveCount(0);
    await expect(page.locator('[data-member-tiles] [data-tile]')).toHaveCount(5);

    await page.unrouteAll({ behavior: 'ignoreErrors' });
    await mockSupabase(page, { signedIn: true, db: db(2), fail: { 'fn/admin-analytics': { status: 401, error: 'not signed in' } } });
    await page.reload();
    await expect(page.locator('[data-visits-msg]')).toHaveAttribute('data-code', 'not signed in');
    await expect(page.locator('[data-visits-msg]')).toContainText('ჯერ შედი ანგარიშში.');
  });

  test('ბაზის შეცდომა: ვიზიტები ჩანს, წევრების ადგილას შეტყობინებაა', async ({ page }) => {
    await mockSupabase(page, { signedIn: true, db: db(2), fail: { 'rpc/staff_stats': { status: 400, message: 'forbidden' } } });
    await page.goto('/admin/analytics/');
    await expect(page.locator('[data-visit-tiles] [data-tile]')).toHaveCount(5);
    await expect(page.locator('[data-members-msg]')).toHaveText('წევრების სტატისტიკა ვერ ჩაიტვირთა. სცადე ცოტა ხანში.');
    await expect(page.locator('[data-member-tiles]')).toHaveCount(0);
  });

  test('შეცდომის შემდეგ „განახლება“ მონაცემს აბრუნებს და შეტყობინება ქრება', async ({ page }) => {
    let down = true;
    await mockSupabase(page, { signedIn: true, db: db(2, { 'fn/admin-analytics': () => (down ? { error: 'posthog failed' } : visits()) }) });
    await page.goto('/admin/analytics/');
    await expect(page.locator('[data-visits-msg]')).toHaveText('ვიზიტების მონაცემი ვერ ჩაიტვირთა. სცადე ცოტა ხანში.');
    down = false;
    await page.locator('[data-refresh]').click();
    await expect(page.locator('[data-visit-tiles] [data-tile]')).toHaveCount(5);
    await expect(page.locator('[data-visits-msg]')).toBeHidden();
  });
});

test('ანალიტიკა: ეკრანს არ სცდება და კონსოლში შეცდომა არ არის', async ({ page }) => {
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await mockSupabase(page, { signedIn: true, db: db(2, { 'fn/admin-analytics': (body) => visits({ days: body.days }) }) });
  await page.goto('/admin/analytics/');
  await expect(page.locator('[data-feature]')).toHaveCount(6);
  await page.selectOption('#period', '90');
  await expect(page.locator('#visits [data-chart] .col')).toHaveCount(90);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow, 'ჰორიზონტალური გადახვევა').toBeLessThanOrEqual(0);
  // გრაფიკის სვეტები ბარათს არ სცდება
  const fits = await page.locator('#visits [data-chart]').evaluate((el) => el.querySelector('.cols').getBoundingClientRect().right <= el.getBoundingClientRect().right + 0.5);
  expect(fits).toBe(true);
  expect(errors).toEqual([]);
});
