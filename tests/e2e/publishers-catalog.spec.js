// გამომცემლების კატალოგი (/publishers/): დალაგება, ფილები, ფილტრები და მისამართი, ცარიელი შედეგი, დემო და პაუზა,
// დეველოპერის ზოლი, ტექსტის უსაფრთხოება, ვიწრო ეკრანი და მთავარი მენიუს ბმული.
import { test, expect } from '@playwright/test';
import { mockSupabase, openMenu, XSS } from './mock.js';
import { LIST, ORDER, PUB, noOverflow } from './publishers-fixtures.js';

const cards = (page) => page.locator('[data-grid] [data-card]');
const names = (page) => cards(page).locator('.pub-ttl').allTextContents();
const openFilters = async (page) => {
  const more = page.locator('[data-more]');
  if (await more.isVisible() && (await more.getAttribute('aria-expanded')) !== 'true') await more.click();
};

test.describe('გამომცემლების კატალოგი', () => {
  test('სია: ჯერ ვინც იღებს, მერე ანბანით; დემო ნიშანი, პაუზა მკრთალია, ფილების რიცხვები', async ({ page }) => {
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await mockSupabase(page, { db: { 'rpc/publisher_list': LIST } });
    await page.goto('/publishers/');
    await expect(page.locator('h1')).toHaveText('გამომცემლები');
    await expect(cards(page)).toHaveCount(6);
    expect(await names(page)).toEqual(ORDER);
    await expect(page.locator('[data-count]')).toHaveText('6 გამომცემელი 6-დან');
    await expect(cards(page).locator('.pub-demo')).toHaveCount(5);
    await expect(cards(page).filter({ hasText: 'Realfox' }).locator('.pub-demo')).toHaveCount(0);
    const paused = cards(page).last();
    await expect(paused).toHaveClass(/paused/);
    await expect(paused.locator('.pub-status')).toHaveText('დაპაუზებულია 2027-02-01-მდე');
    expect(Number(await paused.evaluate((e) => getComputedStyle(e).opacity))).toBeLessThan(0.7);
    await expect(cards(page).first().locator('.pub-status')).toHaveText('იღებს pitch-ებს');
    // ბარათის შიგთავსი (Demo Rkinis Kari): ადგილი, წარმომავლობა, შეთავაზებები, კრიტერიუმები, ბიუჯეტი, მიღების გზა
    const rk = cards(page).filter({ hasText: 'Demo Rkinis Kari' });
    await expect(rk.locator('.pub-logo')).toHaveText('RK');
    await expect(rk.locator('.pub-card-place')).toContainText('საქართველო, ბათუმი');
    await expect(rk.locator('.pub-geo')).toHaveText('ქართული');
    await expect(rk.locator('.pub-chip')).toHaveText(['დაფინანსება', 'QA']);
    await expect(rk.locator('.pub-crit')).toContainText('ჟანრი: Action, საშინელება');
    await expect(rk.locator('.pub-crit')).toContainText('სტადია: პროტოტიპი / დემო');
    await expect(rk.locator('.pub-budget')).toHaveText('₾5 000-მდე');
    await expect(rk.locator('.pub-how')).toHaveText('მეილით');
    await expect(rk).toHaveAttribute('href', /\/publishers\/view\/\?s=demo-rkinis-kari$/);
    await expect(cards(page).filter({ hasText: 'Demo Orbit Pear Mobile' }).locator('.pub-budget')).toHaveText('ბიუჯეტი არ არის მითითებული');
    // ფილები: ყველა, ქართული, უცხოური, იღებს ახლა
    await expect(page.locator('[data-n="all"]')).toHaveText('6');
    await expect(page.locator('[data-n="geo"]')).toHaveText('2');
    await expect(page.locator('[data-n="intl"]')).toHaveText('4');
    await expect(page.locator('[data-n="open"]')).toHaveText('5');
    // როგორ მუშაობს, დამატება, წესები, შენიშვნა
    await expect(page.locator('#how li')).toHaveCount(3);
    await expect(page.locator('.pub-rules li')).toHaveCount(3);
    await expect(page.locator('.pub-rules')).toContainText('GGI დაკავშირებაში ფულს არ იღებს');
    await expect(page.getByRole('link', { name: 'დაემატე როგორც გამომცემელი' })).toHaveAttribute('href', /\/publishers\/join\/$/);
    await expect(page.getByRole('link', { name: 'გამომცემელი ხარ? დაემატე' })).toHaveAttribute('href', /\/publishers\/join\/$/);
    await expect(page.locator('[data-note]')).toContainText('დემო');
    await expect(page.locator('[data-devbar]')).toBeHidden(); // სტუმარი
    expect(errors).toEqual([]);
  });

  test('ფილტრები: ფილა, ჟანრი, სტადია, ძებნა; ჩიპები, მისამართი, გასუფთავება, ცარიელი შედეგი', async ({ page }) => {
    await mockSupabase(page, { db: { 'rpc/publisher_list': LIST } });
    await page.goto('/publishers/');
    await expect(cards(page)).toHaveCount(6);

    await page.locator('[data-tab="geo"]').click();
    await expect(page.locator('[data-tab="geo"]')).toHaveAttribute('aria-pressed', 'true');
    expect(await names(page)).toEqual(['Demo Mtsvane Kva Games', 'Demo Rkinis Kari']);
    await expect(page.locator('[data-count]')).toHaveText('2 გამომცემელი 6-დან');
    await expect(page).toHaveURL(/\?tab=geo$/);

    await page.locator('[data-tab="all"]').click();
    await openFilters(page);
    await page.getByLabel('ჟანრი').selectOption('Puzzle');
    expect(await names(page)).toEqual(['Demo Mtsvane Kva Games', 'Demo Orbit Pear Mobile']);
    await page.getByLabel('სტადია').selectOption('nearly_done');
    expect(await names(page)).toEqual(['Demo Mtsvane Kva Games']);
    await expect(page).toHaveURL(/genre=Puzzle/);
    await expect(page).toHaveURL(/stage=nearly_done/);
    await expect(page.locator('.pub-fchip')).toHaveText([/თავსატეხი/, /თითქმის მზა/]);
    // ჩიპით მოხსნა
    await page.getByRole('button', { name: 'სტადია: თითქმის მზა — მოხსნა' }).click();
    await expect(cards(page)).toHaveCount(2);

    // ცარიელი შედეგი და „ფილტრების მოხსნა“
    await page.getByLabel('პლატფორმა').selectOption('console');
    await expect(cards(page)).toHaveCount(0);
    await expect(page.locator('[data-none]')).toBeVisible();
    await expect(page.locator('[data-none]')).toContainText('ამ ფილტრებით გამომცემელი ვერ მოიძებნა');
    await page.locator('[data-none] [data-clear]').click();
    await expect(cards(page)).toHaveCount(6);
    await expect(page.locator('.pub-count [data-clear]')).toBeHidden();
    await expect(page).toHaveURL(/\/publishers\/$/);

    // ძებნა სახელით და ქალაქით
    await page.getByRole('searchbox', { name: 'მოძებნე გამომცემელი' }).fill('batumi');
    expect(await names(page)).toEqual(['Demo Rkinis Kari']);
    await page.locator('.pub-count [data-clear]').click();
    await expect(cards(page)).toHaveCount(6);
  });

  test('ფილტრები მისამართიდან; შეთავაზება და „იღებს ახლა“', async ({ page }) => {
    await mockSupabase(page, { db: { 'rpc/publisher_list': LIST } });
    await page.goto('/publishers/?offer=funding&tab=open');
    expect(await names(page)).toEqual(['Demo Quietfox Publishing', 'Demo Rkinis Kari']);
    await openFilters(page);
    await expect(page.getByLabel('რას გვთავაზობს')).toHaveValue('funding');
    await expect(page.locator('[data-tab="open"]')).toHaveAttribute('aria-pressed', 'true');
  });

  test('ბაზის ტექსტი HTML-ად არ ჩაიწერება', async ({ page }) => {
    await mockSupabase(page, { db: { 'rpc/publisher_list': [PUB({ name: XSS, budget: XSS, city: XSS, slug: 'x-pub' })] } });
    await page.goto('/publishers/');
    await expect(cards(page)).toHaveCount(1);
    await expect(cards(page).locator('.pub-ttl')).toHaveText(XSS);
    expect(await page.evaluate(() => window.__xss)).toBeUndefined();
    await expect(page.locator('[data-grid] img, [data-grid] script')).toHaveCount(0);
  });

  test('ცუდი slug-ის ჩანაწერი არ ჩანს; ბაზის შეცდომაზე ტექსტი', async ({ page }) => {
    await mockSupabase(page, { db: { 'rpc/publisher_list': [PUB(), PUB({ slug: 'javascript:alert(1)', name: 'Bad' })] } });
    await page.goto('/publishers/');
    await expect(cards(page)).toHaveCount(1);
    const p2 = await page.context().newPage();
    await mockSupabase(p2, { fail: { 'rpc/publisher_list': { status: 500, message: 'boom' } } });
    await p2.goto('/publishers/');
    await expect(p2.locator('[data-state]')).toContainText('ვერ ჩაიტვირთა');
    await expect(p2.locator('[data-grid] [data-card]')).toHaveCount(0);
  });

  test('შესული დეველოპერი: „შენი N თამაში ემთხვევა M გამომცემელს“', async ({ page }) => {
    const calls = await mockSupabase(page, {
      signedIn: true,
      db: {
        'rpc/publisher_list': LIST,
        'rpc/my_pitchable_games': [
          { game_slug: 'hellven', studio_slug: 's', genres: ['Puzzle'], platforms: ['pc'], pitch_id: null, pitch_status: null },
          { game_slug: 'other-game', studio_slug: 's', genres: ['Roguelike'], platforms: ['pc'], pitch_id: null, pitch_status: null },
          { game_slug: 'nomatch', studio_slug: 's', genres: ['Sports'], platforms: ['pc'], pitch_id: null, pitch_status: null },
        ],
      },
    });
    await page.goto('/publishers/');
    const bar = page.locator('[data-devbar]');
    await expect(bar).toBeVisible();
    await expect(bar).toContainText('შენი 2 თამაში ემთხვევა 2 გამომცემელს.');
    await expect(bar).toContainText('Hellven → 1, other-game → 1.');
    await expect(bar.getByRole('link', { name: 'გამომცემელს ვეძებ' })).toHaveAttribute('href', /\/dev\/(pitch\/)?$/);
    expect(calls.filter((c) => c.table === 'rpc/my_pitchable_games')).toHaveLength(1);
  });

  test('შესული წევრი თამაშის გარეშე: ზოლი არ ჩანს', async ({ page }) => {
    await mockSupabase(page, { signedIn: true, db: { 'rpc/publisher_list': LIST, 'rpc/my_pitchable_games': [] } });
    await page.goto('/publishers/');
    await expect(cards(page)).toHaveCount(6);
    await page.waitForLoadState('networkidle');
    await expect(page.locator('[data-devbar]')).toBeHidden();
  });

  test('375px: ეკრანს არ სცდება, ფილტრები ღილაკის ქვეშაა, ფოკუსი ჩანს', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 800 });
    await mockSupabase(page, { db: { 'rpc/publisher_list': [...LIST, PUB({ slug: 'long', name: 'Demo Extraordinarily Longnamed Publishing House International' })] } });
    await page.goto('/publishers/');
    await expect(cards(page)).toHaveCount(7);
    await noOverflow(page, expect);
    const more = page.locator('[data-more]');
    await expect(more).toBeVisible();
    await expect(page.getByLabel('ჟანრი')).toBeHidden();
    await more.click();
    await expect(more).toHaveAttribute('aria-expanded', 'true');
    await expect(page.getByLabel('ჟანრი')).toBeVisible();
    await page.getByLabel('ჟანრი').selectOption('Puzzle');
    await expect(page.locator('[data-badge]')).toHaveText('1');
    await noOverflow(page, expect);
    // ბარათის ფოკუსი შიგნით იხატება (clip-path ჭრის გარე კონტურს)
    const first = cards(page).first();
    await first.focus();
    await page.keyboard.press('Shift+Tab');
    await page.keyboard.press('Tab');
    await expect(first).toBeFocused();
    expect(await first.evaluate((e) => getComputedStyle(e).outlineOffset)).toBe('-4px');
  });

  test('მთავარ მენიუში „გამომცემლები“ ვაკანსიებსა და ფინანსებს შორისაა (ორივე მენიუში)', async ({ page }) => {
    await mockSupabase(page, { db: { 'rpc/publisher_list': LIST } });
    await page.goto('/');
    const labels = async (sel) => page.locator(`${sel} a`).evaluateAll((els) => els.map((e) => e.textContent.trim()));
    for (const sel of ['#main-menu', '[data-nav-strip]']) {
      const l = await labels(sel);
      const i = l.indexOf('გამომცემლები');
      expect(i, sel).toBeGreaterThan(0);
      expect(l[i - 1], sel).toBe('ვაკანსიები');
      expect(l[i + 1], sel).toBe('ფინანსები');
    }
    await openMenu(page);
    await page.getByRole('navigation', { name: 'მთავარი მენიუ' }).getByRole('link', { name: 'გამომცემლები', exact: true }).click();
    await expect(page).toHaveURL(/\/publishers\/$/);
    await expect(page.locator('#main-menu a[aria-current="page"]')).toHaveText('გამომცემლები');
    await expect(page.locator('[data-nav-strip] a[aria-current="page"]')).toHaveText('გამომცემლები');
  });
});
