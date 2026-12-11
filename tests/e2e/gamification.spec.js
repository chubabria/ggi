// აქტივობის ქულები და „მაქვს ეს თამაში“: რა იგზავნება ბაზაში, როდის, და რას ხედავს მომხმარებელი.
import { test, expect } from '@playwright/test';
import { mockSupabase, USER, OTHER, openMenu } from './mock.js';

const acts = (calls, kind) => calls.filter((c) => c.table === 'rpc/log_activity' && (!kind || c.body?.k === kind)).map((c) => c.body);
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
// ყალბი YouTube: ფლეერი მაშინვე „უკრავს“ 3-წამიან ვიდეოს. ნამდვილ YouTube-ს ტესტი არ ეხება.
const FAKE_YT = `window.YT = { PlayerState: { PLAYING: 1 }, Player: function (el, o) { el.setAttribute('data-fake-player', o.videoId); this.getDuration = () => 3; setTimeout(() => o.events.onStateChange({ data: 1 }), 30); } }; window.onYouTubeIframeAPIReady && window.onYouTubeIframeAPIReady();`;
async function mockYouTube(page) {
  const hits = [];
  await page.route('https://i.ytimg.com/**', (r) => r.fulfill({ status: 200, contentType: 'image/png', body: PNG }));
  await page.route('https://www.youtube.com/**', (r) => { hits.push(r.request().url()); return r.fulfill({ status: 200, contentType: 'text/javascript', body: FAKE_YT }); });
  return hits;
}
const newsUrl = async (page) => {
  await page.goto('/news/');
  return page.locator('main a[href*="/news/"]').first().getAttribute('href');
};

test.describe('აქტივობის ქულები', () => {
  test('შესული წევრის შემოსვლა დღეში ერთხელ ითვლება და ქულა ეკრანზე ჩანს', async ({ page }) => {
    const calls = await mockSupabase(page, { signedIn: true, db: { 'rpc/log_activity': 1 } });
    await page.goto('/');
    await expect(page.locator('[data-toast]')).toHaveText('+1 ქულა');
    await page.goto('/games/');
    await page.goto('/studios/');
    await page.waitForLoadState('networkidle');
    expect(acts(calls, 'visit')).toHaveLength(1);
  });

  test('სტუმარზე არაფერი იგზავნება', async ({ page }) => {
    const calls = await mockSupabase(page);
    await page.addInitScript(() => { window.GGI_READ_MS = 300; });
    await page.goto(await newsUrl(page));
    await page.mouse.wheel(0, 20000);
    await page.waitForTimeout(1200);
    expect(acts(calls)).toEqual([]);
  });

  test('სიახლე ითვლება მხოლოდ ბოლომდე ჩასქროლვის და დროის გასვლის შემდეგ', async ({ page }) => {
    const calls = await mockSupabase(page, { signedIn: true, db: { 'rpc/log_activity': 1 } });
    await page.addInitScript(() => { window.GGI_READ_MS = 600; });
    await page.setViewportSize({ width: 800, height: 300 }); // რომ ბოლო თავიდანვე არ ჩანდეს
    const href = await newsUrl(page);
    await page.goto(href);
    await page.waitForTimeout(1300);
    expect(acts(calls, 'read')).toEqual([]); // დრო გავიდა, მაგრამ არ ჩაუსქროლავს
    await page.locator('[data-read] > :last-child').scrollIntoViewIfNeeded();
    await expect.poll(() => acts(calls, 'read')).toEqual([{ k: 'read', r: href.split('/').filter(Boolean).pop() }]);
    await page.reload();
    await page.locator('[data-read] > :last-child').scrollIntoViewIfNeeded();
    await page.waitForTimeout(1300);
    expect(acts(calls, 'read')).toHaveLength(1); // მეორედ იგივე სიახლე აღარ იგზავნება
  });

  test('მაღაზიაზე გადასვლა ითვლება თამაშის სახელით', async ({ page, context }) => {
    const calls = await mockSupabase(page, { signedIn: true, db: { 'rpc/log_activity': 1 } });
    await context.route(/itch\.io/, (r) => r.fulfill({ status: 200, contentType: 'text/html', body: '<p>store</p>' }));
    await page.goto('/games/hellven/');
    await page.locator('[data-store-link]').click();
    await expect.poll(() => acts(calls, 'store')).toEqual([{ k: 'store', r: 'hellven' }]);
  });

  test('დღის ლიმიტზე (0 ქულა) შეტყობინება არ ჩანს', async ({ page }) => {
    await mockSupabase(page, { signedIn: true, db: { 'rpc/log_activity': 0 } });
    await page.goto('/');
    await page.waitForLoadState('networkidle');
    await expect(page.locator('[data-toast]')).toHaveCount(0);
  });
});

test.describe('ვიდეოები', () => {
  test('მენიუში ჩანს; სია ტიპით, არხით და სტუდიით; დაჭერამდე YouTube-ს არაფერი ეგზავნება', async ({ page }) => {
    await mockSupabase(page);
    const hits = await mockYouTube(page);
    await page.goto('/');
    await openMenu(page);
    await page.getByRole('navigation', { name: 'მთავარი მენიუ' }).getByRole('link', { name: 'ვიდეოები' }).click();
    await expect(page).toHaveURL(/\/videos\/$/);
    await expect(page.locator('[data-video]')).toHaveCount(2);
    const review = page.locator('[data-video="bbbbbbbbbbb"]');
    await expect(review).toContainText('რევიუ');
    await expect(review).toContainText('საცდელი არხი');
    await expect(review.getByRole('link', { name: 'Anti-Gaming Studio' })).toBeVisible();
    await page.waitForLoadState('networkidle');
    expect(hits).toEqual([]);
  });

  test('ნაყურები ვიდეო ქულას იძლევა და ინიშნება ნანახად', async ({ page }) => {
    const calls = await mockSupabase(page, { signedIn: true, db: { 'rpc/log_activity': 2 } });
    await mockYouTube(page);
    await page.goto('/videos/');
    const card = page.locator('[data-video="aaaaaaaaaaa"]');
    await expect(card.locator('[data-watched]')).toBeHidden();
    await card.getByRole('button', { name: /ჩართე ვიდეო/ }).click();
    await expect(card.locator('[data-fake-player="aaaaaaaaaaa"]')).toBeAttached();
    await page.waitForTimeout(1500);
    expect(acts(calls, 'watch')).toEqual([]); // 3 წამიდან 1.5 გავიდა: ჯერ არ ითვლება
    await expect.poll(() => acts(calls, 'watch'), { timeout: 8000 }).toEqual([{ k: 'watch', r: 'aaaaaaaaaaa' }]);
    await expect(card.locator('[data-watched]')).toBeVisible();
    await expect(page.locator('[data-toast]')).toHaveText('+2 ქულა');
  });

  test('სტუმარს ვიდეო ეჩვენება, ქულა არ ირიცხება', async ({ page }) => {
    const calls = await mockSupabase(page);
    await mockYouTube(page);
    await page.goto('/videos/');
    await page.locator('[data-video="aaaaaaaaaaa"] [data-play]').click();
    await expect(page.locator('[data-video="aaaaaaaaaaa"] [data-watched]')).toBeVisible({ timeout: 8000 });
    expect(acts(calls)).toEqual([]);
  });
});

test.describe('„მაქვს ეს თამაში“', () => {
  const box = (page) => page.locator('[data-own-game]');
  const claims = (calls, method) => calls.filter((c) => c.table === 'game_claims' && c.method === method);

  test('სტუმარს შესვლას სთავაზობს', async ({ page }) => {
    await mockSupabase(page);
    await page.goto('/games/hellven/');
    await expect(box(page).getByRole('link', { name: 'შედი ანგარიშში' })).toBeVisible();
    await expect(box(page).locator('[data-open]')).toBeHidden();
  });

  test('წევრი აგზავნის განაცხადს მტკიცებულებით; იგზავნება მხოლოდ თამაში და ჩანაწერი', async ({ page }) => {
    const calls = await mockSupabase(page, { signedIn: true });
    await page.goto('/games/hellven/');
    await box(page).getByRole('button', { name: /მაქვს ეს თამაში/ }).click();
    await box(page).getByLabel('მტკიცებულება').fill('  steamcommunity.com/id/tester  ');
    await box(page).getByRole('button', { name: 'გაგზავნა' }).click();
    await expect(box(page).getByText('განხილვაშია')).toBeVisible();
    expect(claims(calls, 'POST').map((c) => c.body)).toEqual([{ game_slug: 'hellven', note: 'steamcommunity.com/id/tester' }]);
  });

  test('მტკიცებულების გარეშე არ იგზავნება', async ({ page }) => {
    const calls = await mockSupabase(page, { signedIn: true });
    await page.goto('/games/hellven/');
    await box(page).getByRole('button', { name: /მაქვს ეს თამაში/ }).click();
    await box(page).getByRole('button', { name: 'გაგზავნა' }).click();
    await page.waitForTimeout(200);
    expect(claims(calls, 'POST')).toEqual([]);
  });

  for (const [status, text] of [['pending', 'განხილვაშია'], ['approved', 'დადასტურებულია'], ['rejected', 'უარყოფილია']]) {
    test(`მდგომარეობა „${status}“ ჩანს და ხელახლა გაგზავნა არ შეიძლება`, async ({ page }) => {
      await mockSupabase(page, { signedIn: true, db: { game_claims: [{ game_slug: 'hellven', user_id: USER.id, status }] } });
      await page.goto('/games/hellven/');
      await expect(box(page).getByText(text, { exact: true })).toBeVisible();
      await expect(box(page).locator('[data-open]')).toBeHidden();
    });
  }

  test('განუხილავ განაცხადს აუქმებს', async ({ page }) => {
    const calls = await mockSupabase(page, { signedIn: true, db: { game_claims: [{ game_slug: 'hellven', user_id: USER.id, status: 'pending' }] } });
    await page.goto('/games/hellven/');
    await box(page).getByRole('button', { name: 'გაუქმება' }).click();
    await expect(box(page).getByRole('button', { name: /მაქვს ეს თამაში/ })).toBeVisible();
    expect(claims(calls, 'DELETE')[0].query).toEqual({ game_slug: 'eq.hellven', user_id: `eq.${USER.id}`, status: 'eq.pending' });
  });

  test('ბაზის შეცდომა ჩანს და ფორმა რჩება', async ({ page }) => {
    await mockSupabase(page, { signedIn: true, fail: { game_claims: { status: 500, code: 'XX000', message: 'boom' } } });
    await page.goto('/games/hellven/');
    await box(page).getByRole('button', { name: /მაქვს ეს თამაში/ }).click();
    await box(page).getByLabel('მტკიცებულება').fill('ბმული');
    await box(page).getByRole('button', { name: 'გაგზავნა' }).click();
    await expect(box(page).getByText('ვერ მოხერხდა. სცადე ცოტა ხანში.')).toBeVisible();
    await expect(box(page).getByLabel('მტკიცებულება')).toBeVisible();
  });

  test('მოდერატორი გუნდის გვერდზე ადასტურებს და უარყოფს; საკუთარს ვერ ეხება', async ({ page }) => {
    const calls = await mockSupabase(page, { signedIn: true, db: {
      'rpc/my_rank': 1, 'rpc/staff_users': [], reviews: [], mod_log: [],
      profiles: [{ id: OTHER.id, username: 'gamer_one', display_name: 'გეიმერი' }, { id: USER.id, username: 'tester', display_name: 'ტესტერი' }],
      game_claims: [
        { user_id: OTHER.id, game_slug: 'hellven', note: 'steamcommunity.com/id/gamer', status: 'pending', created_at: '2026-12-01T10:00:00Z' },
        { user_id: OTHER.id, game_slug: 'sunrise', note: '<img src=x onerror="window.__xss=1">', status: 'pending', created_at: '2026-12-02T10:00:00Z' },
        { user_id: USER.id, game_slug: 'they', note: 'ჩემი', status: 'pending', created_at: '2026-12-03T10:00:00Z' },
      ],
    } });
    // განაცხადები გუნდის გვერდის რიგშია (დეტალური ტესტი: admin-queue.spec.js).
    await page.goto('/admin/#queue/claims');
    const claim = (slug, uid = OTHER.id) => page.locator(`[data-queue-item="claims:${uid}:${slug}"]`);
    await expect(page.locator('[data-queue-item]')).toHaveCount(3);
    await expect(claim('hellven')).toContainText('steamcommunity.com/id/gamer');
    expect(await page.evaluate(() => window.__xss)).toBeUndefined();
    await expect(claim('they', USER.id).getByRole('button')).toHaveCount(0);
    await claim('hellven').getByRole('button', { name: 'დადასტურება' }).click();
    const decided = () => calls.filter((c) => c.table === 'rpc/decide_claim').map((c) => c.body);
    await expect.poll(decided).toEqual([{ target: OTHER.id, slug: 'hellven', ok: true }]);
    await claim('sunrise').getByRole('button', { name: 'უარყოფა' }).click();
    await expect.poll(() => decided()[1]).toEqual({ target: OTHER.id, slug: 'sunrise', ok: false });
  });
});
