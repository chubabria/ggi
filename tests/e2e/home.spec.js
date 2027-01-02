// მთავარი გვერდი (დიზაინი „HomeNew“, 2026-12-18): ბანერი ორი გზით, სიახლეების ზოლი, „გატესტე ახლა“, თამაშები, გამომცემლები, ქულები.
// ძველი ვერსიის (სლაიდერი, მიზნის ბარათი, რეკლამა) ტესტები git-ის ისტორიაშია; თვითონ ვერსია: src/views/legacy/HomeSlider.astro.
import { test, expect } from '@playwright/test';
import { mockSupabase } from './mock.js';

test.beforeEach(async ({ page }) => { await mockSupabase(page, { db: { 'rpc/playtest_list': [] } }); });

const noOverflow = async (page) => expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
const stats = (page) => page.locator('[data-home-stats] a.stat');
const rows = (page) => page.locator('[data-home-news] a.tick');
const cards = (page) => page.locator('[data-home-tests] [data-test-card]');
const day = (n) => new Date(Date.now() + n * 864e5).toISOString();
// GGI-ს ღია ტესტი (playtest_list-ის ჩანაწერი). თამაში კატალოგშია: ab-aeterno-ს Steam Playtest-იც აქვს.
const ggiTest = (slug = 'ab-aeterno', extra = {}) => ({ id: 'aaaaaaaa-0000-4000-8000-00000000000a', game_slug: slug, focus: 'პირველი 30 წუთი და მართვა გეიმპადით.', platforms: 'Windows',
  status: 'open', closes_at: day(10), closed_at: null, reports: 3, mine: null, ...extra });

test.describe('მთავარი გვერდი', () => {
  test('სლაიდერი აღარ არის; ბანერში ერთი სათაური და ორი გზა', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('[data-slider]')).toHaveCount(0);
    await expect(page.locator('h1')).toHaveCount(1);
    await page.locator('[data-home-dev]').click();
    await expect(page).toHaveURL(/\/dev\/pitch\/$/);
    await page.goto('/');
    await page.locator('[data-home-gamer]').click();
    await expect(page).toHaveURL(/#tests$/);
    await expect(page.locator('#tests')).toBeInViewport();
  });

  test('ბანერის ციფრები: თამაში და სტუდია თავის გვერდს ემთხვევა, ტესტი და დემო ტესტების გვერდს', async ({ page }) => {
    await page.goto('/');
    await expect(stats(page)).toHaveCount(4);
    const got = await stats(page).evaluateAll((els) => els.map((a) => ({ key: a.dataset.stat, n: Number(a.querySelector('b').textContent), label: a.querySelector('span').textContent.trim(), href: a.getAttribute('href') })));
    expect(got.map((s) => s.label)).toEqual(['თამაში', 'სტუდია', 'ღია ტესტი', 'დემო']);
    for (const s of got) expect(s.n, s.label).toBeGreaterThan(0);
    const [games, studios, tests, demos] = got;
    await page.goto(games.href);
    await expect(page.locator('#games .cell')).toHaveCount(games.n);
    await page.goto(studios.href);
    await expect(page.locator('#studios [data-card]:visible')).toHaveCount(studios.n); // დამალული ახალი გუნდები არ ითვლება
    expect(tests.href).toBe('#tests');
    await page.goto(demos.href);
    await expect(page.locator('[data-steam-playtest]')).toHaveCount(tests.n);
    await expect(page.locator('[data-demo]')).toHaveCount(demos.n);
  });

  test('სიახლეების ზოლი: ყველაზე ახალი ამბები; ამბავი თავის გვერდზე იხსნება', async ({ page }) => {
    await page.goto('/');
    await expect(rows(page)).toHaveCount(3);
    // ფართო ეკრანზე ორი ჩანს, მესამე ვიწროზე.
    if (page.viewportSize().width > 640) await expect(rows(page).nth(2)).toBeHidden();
    else await expect(rows(page).nth(2)).toBeVisible();
    const title = (await rows(page).first().locator('.ttl').textContent()).trim();
    await rows(page).first().click();
    await expect(page.locator('h1')).toHaveText(title);
    await page.goto('/news/');
    await expect(page.locator('[data-lead] .ttl')).toHaveText(title);
  });

  test('ამბის დრო ბრაუზერში ითვლება: დღეს საათი, გუშინ „გუშინ“, უფრო ადრე თარიღი', async ({ page }) => {
    await page.goto('/');
    const first = await rows(page).first().locator('[data-when]').evaluate((el) => ({ ...el.dataset }));
    const at = (days) => new Date(Date.parse(`${first.key}T08:00:00Z`) + days * 864e5); // 12:00 საქართველოს დროით
    for (const [days, text] of [[0, first.time], [1, `გუშინ, ${first.time}`], [3, `${first.day}, ${first.time}`]]) {
      await page.clock.setFixedTime(at(days));
      await page.goto('/');
      await expect(rows(page).first().locator('[data-when]')).toHaveText(text);
    }
  });

  test('გატესტე ახლა: GGI-ს ტესტის გარეშე ოთხი Steam-ის ბარათი; ბარათი თამაშის გვერდზე მიდის', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('[data-ggi-test]')).toBeHidden();
    await expect(cards(page)).toHaveCount(4);
    for (const c of await cards(page).all()) await expect(c).toBeVisible();
    const name = (await cards(page).first().locator('.ttl').textContent()).trim();
    await cards(page).first().click();
    await expect(page.locator('h1')).toHaveText(name);
  });

  test('GGI-ს ღია ტესტი: დიდი ბარათი ფოკუსით, ვადით და ქულით; იმავე თამაშის Steam-ბარათი არ მეორდება; ციფრი იზრდება', async ({ page }) => {
    await mockSupabase(page, { db: { 'rpc/playtest_list': [ggiTest(), ggiTest('hellven', { id: 'aaaaaaaa-0000-4000-8000-00000000000b', status: 'closed' })] } });
    await page.goto('/');
    const card = page.locator('[data-ggi-test]');
    await expect(card).toBeVisible();
    await expect(card.locator('.g-tag')).toHaveText('GGI ტესტი');
    await expect(card.locator('.g-focus')).toContainText('პირველი 30 წუთი და მართვა გეიმპადით.');
    await expect(card.locator('.g-meta')).toContainText('ვადა:');
    await expect(card.locator('.g-pts b')).toHaveText('+15');
    await expect(card.locator('.g-go')).toHaveAttribute('href', /\/games\/ab-aeterno\/#playtest$/);
    // ab-aeterno-ს Steam-ბარათი დამალულია, ხილული სულ ორია (GGI-ს ბარათი ორ სვეტს იკავებს).
    await expect(cards(page).and(page.locator('[data-test-card="ab-aeterno"]'))).toBeHidden();
    await expect(page.locator('[data-home-tests] [data-test-card]:visible')).toHaveCount(2);
    // დახურული ტესტი არ ჩანს და არ ითვლება.
    const tests = page.locator('[data-stat="tests"]');
    const built = await page.evaluate(async () => (await (await fetch('/playtests/')).text()).match(/data-steam-playtest="/g).length);
    await expect(tests.locator('b')).toHaveText(String(built + 1));
    await noOverflow(page);
  });

  test('ბაზა არ პასუხობს: ჩანს მხოლოდ Steam-ის სია, შეცდომა არ ჩანს', async ({ page }) => {
    await mockSupabase(page, { fail: { 'rpc/playtest_list': { status: 500, code: 'XX000', message: 'failed' } } });
    await page.goto('/');
    await expect(cards(page)).toHaveCount(4);
    await expect(page.locator('[data-ggi-test]')).toBeHidden();
  });

  test('თამაშები: ოთხი, ყველაზე მეტი Steam-რევიუთი, კლებადობით', async ({ page }) => {
    await page.goto('/');
    const games = page.locator('[data-home-games] a.game');
    await expect(games).toHaveCount(4);
    const totals = (await games.locator('[data-store-rating]').allTextContents()).map((t) => {
      expect(t).toMatch(/^Steam: \d+% დადებითი · [\d ]+ რევიუ$/);
      return Number(t.match(/· ([\d ]+) რევიუ$/)[1].replace(/ /g, ''));
    });
    expect(totals).toEqual([...totals].sort((a, b) => b - a));
    const name = (await games.first().locator('.ttl').textContent()).trim();
    await games.first().click();
    await expect(page.locator('h1')).toHaveText(name);
  });

  test('გამომცემლების ბლოკი და ქულები თავის გვერდებზე მიდის; გვერდი ეკრანს არ სცდება', async ({ page }) => {
    await page.goto('/');
    await noOverflow(page);
    const pub = page.locator('[data-home-pub]');
    await expect(pub.locator('.pub-steps li')).toHaveCount(3);
    await pub.getByRole('link', { name: 'Join as a publisher' }).click();
    await expect(page).toHaveURL(/\/publishers\/join\/$/);
    await page.goto('/');
    await expect(page.locator('[data-home-points] .pt b')).toHaveText(['+15', '+5', '+3']);
    await page.locator('[data-home-points] a').click();
    await expect(page).toHaveURL(/\/rewards\/$/);
  });

  for (const width of [375, 768]) {
    test(`${width}px: ეკრანს არ სცდება; სიახლე სამია, ბარათები ერთმანეთის ქვემოთ`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await page.goto('/');
      await noOverflow(page);
      if (width < 641) {
        await expect(rows(page).nth(2)).toBeVisible();
        const xs = await cards(page).evaluateAll((els) => els.map((e) => Math.round(e.getBoundingClientRect().left)));
        expect(new Set(xs).size).toBe(1);
      }
    });
  }
});
