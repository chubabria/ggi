// თამაშების კატალოგი (/games/): ფილები, ძებნა, სიები, დალაგება, „მეტის ჩვენება“. ლოგიკა: src/lib/catalog.js.
import { test, expect } from '@playwright/test';
import { mockSupabase } from './mock.js';
import { kaCompare } from '../../src/lib/ka.js';

test.beforeEach(async ({ page }) => { await mockSupabase(page); });

// მოსალოდნელი რიცხვები გვერდის მონაცემებიდან ითვლება (data-facets), რომ კატალოგის გაზრდამ ტესტი არ გატეხოს.
const PAGE = 12;
const open = async (page, path = '/games/') => {
  await page.goto(path);
  await expect(page.locator('[data-catalog]')).toHaveAttribute('data-ready', '');
};
const visible = (page) => page.locator('#games [data-facets]:visible');
const tile = (page, key, value = '') => page.locator(`.tile[data-key="${key}"][data-value="${value}"]`);
const select = (page, key) => page.locator(`[data-select="${key}"]`);
const toggle = (page) => page.locator('[data-filters-toggle]');
const chip = (page, key) => page.locator(`[data-chip="${key}"]`);
const more = (page) => page.locator('[data-more]');
const games = (page) => page.locator('#games [data-facets]').evaluateAll((els) => els.map((e) => ({ ...JSON.parse(e.dataset.facets), name: e.dataset.name, reviews: Number(e.dataset.reviews) })));
const has = (f, key, ...values) => values.some((v) => (f[key] || []).includes(v));
const names = (page) => visible(page).locator('.ttl').allTextContents();
// სულ რამდენი მოიძებნა (რიცხვი ზემოთ) და რამდენი ბარათი ჩანს (არაუმეტეს 12).
const expectFound = async (page, n) => {
  await expect(page.locator('[data-count]')).toHaveText(String(n));
  await expect(visible(page)).toHaveCount(Math.min(PAGE, n));
};
const phone = (page) => page.viewportSize().width <= 640;
// ტელეფონზე სიები „ფილტრები“ ღილაკის უკანაა.
const openLists = async (page) => { if (phone(page) && (await toggle(page).getAttribute('aria-expanded')) !== 'true') await toggle(page).click(); };
const noOverflow = async (page) => expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);

test.describe('თამაშების კატალოგი', () => {
  test('თავიდან: პირველი 12 ბარათი, ფილებზე ნამდვილი რიცხვები, „ყველა“ ჩართულია', async ({ page }) => {
    await open(page);
    const all = await games(page);
    expect(all.length).toBeGreaterThan(PAGE);
    await expectFound(page, all.length);
    await expect(tile(page, 'all')).toHaveAttribute('aria-pressed', 'true');
    await expect(tile(page, 'all').locator('.tile-n')).toHaveText(String(all.length));
    await expect(tile(page, 'status', 'released').locator('.tile-n')).toHaveText(String(all.filter((f) => has(f, 'status', 'released')).length));
    await expect(tile(page, 'status', 'upcoming').locator('.tile-n')).toHaveText(String(all.filter((f) => !has(f, 'status', 'released')).length));
    await expect(tile(page, 'price', 'free').locator('.tile-n')).toHaveText(String(all.filter((f) => has(f, 'price', 'free')).length));
    await expect(tile(page, 'try', '1').locator('.tile-n')).toHaveText(String(all.filter((f) => f.try.length > 0).length));
    for (const key of ['status', 'price', 'try']) for (const t of await page.locator(`.tile[data-key="${key}"]`).all()) await expect(t).toHaveAttribute('aria-pressed', 'false');
    await expect(more(page)).toHaveText(`მეტის ჩვენება (${all.length - PAGE})`);
    await expect(page.locator('[data-clear]:visible')).toHaveCount(0);
    await expect(page.locator('[data-chip]')).toHaveCount(0);
    // ნაგულისხმევი რიგი: ჯერ გამოშვებული, სახელით.
    await expect(visible(page).locator('.pill.status.released')).toHaveCount(PAGE);
    expect(await names(page)).toEqual(all.filter((f) => has(f, 'status', 'released')).map((f) => f.name).sort(kaCompare).slice(0, PAGE));
    await expect(page.getByRole('link', { name: 'დაამატე თამაში' })).toHaveAttribute('href', /\/how-we-work\/#catalog$/);
    await noOverflow(page);
  });

  test('ფილები: უფასო, სტატუსი, სცადე უფასოდ; „ყველა“ ფილებს ხსნის', async ({ page }) => {
    await open(page);
    const all = await games(page);
    const free = all.filter((f) => has(f, 'price', 'free'));
    expect(free.length).toBeGreaterThan(0);

    await tile(page, 'price', 'free').click();
    await expectFound(page, free.length);
    await expect(tile(page, 'price', 'free')).toHaveAttribute('aria-pressed', 'true');
    await expect(tile(page, 'all')).toHaveAttribute('aria-pressed', 'false');
    await expect(page).toHaveURL(/\?price=free$/);
    await expect(chip(page, 'free')).toHaveText('უფასო');
    await expect(visible(page).first().locator('.price.free')).toHaveText('უფასო');

    // ფილები ერთად მუშაობს („და“); სტატუსის ორი ფილიდან ერთია ჩართული.
    await tile(page, 'status', 'released').click();
    await expectFound(page, free.filter((f) => has(f, 'status', 'released')).length);
    await expect(page).toHaveURL(/\?status=released&price=free$/);
    await tile(page, 'status', 'upcoming').click();
    await expect(tile(page, 'status', 'released')).toHaveAttribute('aria-pressed', 'false');
    await expectFound(page, free.filter((f) => !has(f, 'status', 'released')).length);
    await tile(page, 'status', 'upcoming').click(); // მეორე დაჭერა თიშავს
    await expectFound(page, free.length);

    await tile(page, 'all').click();
    await expectFound(page, all.length);
    await expect(page).toHaveURL(/\/games\/$/);
    await expect(tile(page, 'price', 'free')).toHaveAttribute('aria-pressed', 'false');

    const tryIt = all.filter((f) => f.try.length > 0).length;
    expect(tryIt).toBeGreaterThan(0);
    await tile(page, 'try', '1').click();
    await expectFound(page, tryIt);
    await expect(page).toHaveURL(/\?try=1$/);
    await expect(visible(page).filter({ has: page.locator('[data-demo-tag], [data-steam-playtest-tag], [data-edition]') })).toHaveCount(Math.min(PAGE, tryIt));
  });

  test('სიები: დეველოპერი, ჟანრი და პლატფორმა ერთად მუშაობს; ჩიპი თავის ფილტრს ხსნის', async ({ page }) => {
    await open(page);
    const all = await games(page);
    const dev = all.filter((f) => has(f, 'developer', 'Anti-Gaming Studio'));
    expect(dev.length).toBeGreaterThan(1);
    if (phone(page)) {
      await expect(select(page, 'developer')).toBeHidden();
      await expect(toggle(page)).toHaveAttribute('aria-expanded', 'false');
      await expect(page.locator('[data-filters-n]')).toBeHidden();
    } else {
      await expect(toggle(page)).toBeHidden();
    }
    await openLists(page);
    await select(page, 'developer').selectOption('Anti-Gaming Studio');
    await expectFound(page, dev.length);
    await expect(page).toHaveURL(/\?developer=Anti-Gaming\+Studio$/);
    await expect(chip(page, 'developer')).toHaveText('Anti-Gaming Studio');

    await select(page, 'genre').selectOption('Horror');
    const horror = dev.filter((f) => has(f, 'genre', 'Horror'));
    await expectFound(page, horror.length);
    expect(await names(page)).toContain('They');
    await select(page, 'platform').selectOption('Windows');
    await expectFound(page, horror.filter((f) => has(f, 'platform', 'Windows')).length);
    if (phone(page)) await expect(page.locator('[data-filters-n]')).toHaveText('3');

    await chip(page, 'genre').click();
    await expect(select(page, 'genre')).toHaveValue('');
    await expectFound(page, dev.filter((f) => has(f, 'platform', 'Windows')).length);
    await expect(chip(page, 'genre')).toHaveCount(0);
    await page.locator('.gclear').click();
    await expectFound(page, all.length);
    await expect(select(page, 'developer')).toHaveValue('');
    await expect(page).toHaveURL(/\/games\/$/);
    await noOverflow(page);
  });

  test('ძებნა სახელსა და დეველოპერში, რეგისტრის გარეშე', async ({ page }) => {
    await open(page);
    const all = await games(page);
    const find = (q) => all.filter((f) => f.name.toLowerCase().includes(q) || (f.developer[0] || '').toLowerCase().includes(q));
    const input = page.getByRole('searchbox', { name: 'მოძებნე თამაში ან დეველოპერი' });

    await input.fill('THEY');
    await expectFound(page, find('they').length);
    expect(await names(page)).toContain('They');
    await expect(page).toHaveURL(/\?q=THEY$/);
    await expect(chip(page, 'q')).toHaveText('„THEY“');

    await input.fill('anti-gaming');
    expect(find('anti-gaming').length).toBeGreaterThan(1);
    await expectFound(page, find('anti-gaming').length);

    // ძებნა ფილასთან ერთად.
    await tile(page, 'price', 'free').click();
    await expectFound(page, find('anti-gaming').filter((f) => has(f, 'price', 'free')).length);
    await chip(page, 'q').click();
    await expect(input).toHaveValue('');
    await expectFound(page, all.filter((f) => has(f, 'price', 'free')).length);
  });

  test('დალაგება: პოპულარული და ანბანით; გასუფთავება დალაგებას არ ცვლის', async ({ page }) => {
    await open(page);
    const all = await games(page);
    const sort = page.getByRole('combobox', { name: 'დალაგება' });
    await sort.selectOption('pop');
    await expect(page).toHaveURL(/\?sort=pop$/);
    const top = await names(page);
    const reviews = top.map((n) => all.find((f) => f.name === n).reviews);
    expect(reviews).toEqual([...reviews].sort((a, b) => b - a));
    expect(reviews[0]).toBe(Math.max(...all.map((f) => f.reviews)));
    await expect(page.locator('[data-chip]')).toHaveCount(0); // დალაგება ფილტრი არ არის

    await sort.selectOption('az');
    expect(await names(page)).toEqual(all.map((f) => f.name).sort(kaCompare).slice(0, PAGE));
    await tile(page, 'price', 'free').click();
    await page.locator('.gclear').click();
    await expect(sort).toHaveValue('az');
    await expect(page).toHaveURL(/\?sort=az$/);
    await sort.selectOption('def');
    await expect(page).toHaveURL(/\/games\/$/);
  });

  test('„მეტის ჩვენება“ თორმეტს ამატებს; ფილტრის შეცვლა სიას თავიდან იწყებს', async ({ page }) => {
    await open(page);
    const all = await games(page);
    await more(page).click();
    await expect(visible(page)).toHaveCount(Math.min(2 * PAGE, all.length));
    await expect(more(page)).toHaveText(`მეტის ჩვენება (${all.length - 2 * PAGE})`);
    await expect(page.locator('[data-count]')).toHaveText(String(all.length));
    // ბარათების რიგი არ ირევა: პირველი 12 იგივეა.
    expect((await names(page)).slice(0, PAGE)).toEqual(all.filter((f) => has(f, 'status', 'released')).map((f) => f.name).sort(kaCompare).slice(0, PAGE));

    await tile(page, 'status', 'released').click();
    const released = all.filter((f) => has(f, 'status', 'released')).length;
    await expect(visible(page)).toHaveCount(Math.min(PAGE, released));
    // როცა ყველაფერი ეტევა, ღილაკი არ ჩანს.
    await tile(page, 'status', 'upcoming').click();
    await tile(page, 'try', '1').click();
    const few = all.filter((f) => !has(f, 'status', 'released') && f.try.length > 0).length;
    expect(few).toBeLessThanOrEqual(PAGE);
    await expectFound(page, few);
    await expect(more(page)).toBeHidden();
  });

  test('ცარიელი შედეგი: შეტყობინება და ფილტრების მოხსნა', async ({ page }) => {
    await open(page);
    const all = await games(page);
    await page.locator('[data-q]').fill('zzzzqqq');
    await expectFound(page, 0);
    await expect(page.getByText('ამ ფილტრებით ვერაფერი მოიძებნა')).toBeVisible();
    await expect(more(page)).toBeHidden();
    await page.getByRole('button', { name: 'ფილტრების მოხსნა' }).click();
    await expectFound(page, all.length);
    await expect(page.getByText('ამ ფილტრებით ვერაფერი მოიძებნა')).toBeHidden();
    await expect(page.locator('[data-q]')).toHaveValue('');
    await expect(page).toHaveURL(/\/games\/$/);
  });

  test('ბმულით გაზიარებული ფილტრი იხსნება ჩართული; ძველი ბმულებიც მუშაობს', async ({ page }) => {
    await open(page, '/games/?price=free&genre=Horror&q=the&sort=az');
    const all = await games(page);
    const want = all.filter((f) => has(f, 'price', 'free') && has(f, 'genre', 'Horror') && (f.name.toLowerCase().includes('the') || (f.developer[0] || '').toLowerCase().includes('the')));
    expect(want.length).toBeGreaterThan(0);
    await expectFound(page, want.length);
    expect(await names(page)).toEqual(want.map((f) => f.name).sort(kaCompare).slice(0, PAGE));
    await expect(tile(page, 'price', 'free')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('[data-q]')).toHaveValue('the');
    await expect(page.getByRole('combobox', { name: 'დალაგება' })).toHaveValue('az');
    await openLists(page);
    await expect(select(page, 'genre')).toHaveValue('Horror');
    await expect(page.locator('[data-chip]')).toHaveCount(3);

    // ძველი ფორმატი: ?status=prototype, ?try=demo, რამდენიმე მნიშვნელობა მძიმით.
    await open(page, '/games/?status=prototype&platform=Windows,Linux');
    await expect(tile(page, 'status', 'upcoming')).toHaveAttribute('aria-pressed', 'true');
    await expectFound(page, all.filter((f) => !has(f, 'status', 'released') && has(f, 'platform', 'Windows')).length);
    await expect(page).toHaveURL(/\?status=upcoming&platform=Windows$/);
    await open(page, '/games/?try=demo');
    await expect(tile(page, 'try', '1')).toHaveAttribute('aria-pressed', 'true');
    await expectFound(page, all.filter((f) => f.try.length > 0).length);
  });

  test('მისამართში ჩაწერილი უცნობი მნიშვნელობა არაფერს ტეხს', async ({ page }) => {
    await open(page, '/games/?price=%3Cscript%3E&genre=Nope&sort=x&status=y&foo=bar');
    await expectFound(page, (await games(page)).length);
    await expect(page.locator('[data-chip]')).toHaveCount(0);
    await open(page, `/games/?q=${encodeURIComponent('<img src=x onerror=alert(1)>')}`);
    await expectFound(page, 0);
    await expect(chip(page, 'q')).toHaveText('„<img src=x onerror=alert(1)>“'); // ტექსტად ჩანს, HTML-ად არ სრულდება
    await expect(chip(page, 'q').locator('img')).toHaveCount(0);
  });

  test('კლავიატურით: ფილა Enter-ით, ჩიპის მოხსნის შემდეგ ფოკუსი არ იკარგება', async ({ page }) => {
    await open(page);
    const all = await games(page);
    await tile(page, 'price', 'free').focus();
    await page.keyboard.press('Enter');
    await expectFound(page, all.filter((f) => has(f, 'price', 'free')).length);
    await tile(page, 'status', 'released').focus();
    await page.keyboard.press('Space');
    await expect(page.locator('[data-chip]')).toHaveCount(2);
    await chip(page, 'status').focus();
    await page.keyboard.press('Enter');
    await expect(chip(page, 'free')).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(page.locator('[data-q]')).toBeFocused();
    await expectFound(page, all.length);
  });

  test('ტელეფონი: ფილები ერთ რიგად ცურდება, სიები ღილაკით იხსნება', async ({ page }) => {
    await open(page);
    test.skip(!phone(page), 'მხოლოდ ტელეფონზე');
    const tiles = page.locator('[data-tiles]');
    expect(await tiles.evaluate((el) => el.scrollWidth > el.clientWidth)).toBe(true);
    await expect(tile(page, 'all').locator('.tile-sub')).toBeHidden();
    await expect(select(page, 'platform')).toBeHidden();
    await toggle(page).click();
    await expect(toggle(page)).toHaveAttribute('aria-expanded', 'true');
    for (const key of ['platform', 'genre', 'developer']) await expect(select(page, key)).toBeVisible();
    for (const el of [toggle(page), select(page, 'genre'), page.locator('[data-sort]'), page.locator('[data-q]')]) expect((await el.boundingBox()).height).toBeGreaterThanOrEqual(44);
    await noOverflow(page);
    await toggle(page).click();
    await expect(select(page, 'platform')).toBeHidden();
  });
});

// სტუდიების კატალოგის ფილტრები ცალკეა: tests/e2e/studios.spec.js
