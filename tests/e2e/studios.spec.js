// სტუდიების კატალოგი (/studios/): ციფრები, ტიპი, ძებნა, ქალაქი, პლატფორმა, დალაგება, მისამართი,
// და „ახალი გუნდები და ღია როლები“ (ვაკანსიები აწყობილია, პოსტები ბაზიდან მოდის).
// მოსალოდნელი რიცხვები გვერდის მონაცემებიდან ითვლება (data-*), რომ კატალოგის გაზრდამ ტესტი არ გატეხოს.
import { test, expect } from '@playwright/test';
import { mockSupabase, profile, XSS } from './mock.js';
import { kaCompare } from '../../src/lib/ka.js';

const P = (n) => `aaaaaaaa-0000-4000-8000-00000000b0${String(n).padStart(2, '0')}`;
const post = (n, over = {}) => ({
  id: P(n), kind: 'team', title: `პოსტი ${n}`, excerpt: 'მოკლე ტექსტი', game_slug: null, username: 'gamer_one', display_name: 'გეიმერი',
  created_at: new Date(Date.now() - n * 3600e3).toISOString(), edited: false, comments: 0, likes: 0, liked: false, ...over,
});

const cards = (page) => page.locator('#studios [data-card]');
const shown = (page) => page.locator('#studios [data-card]:visible');
// მთავარი სია: „გუნდი“ (ვისაც ჯერ საჩვენებელი არაფერი აქვს) მხოლოდ თავის ჩანართში ჩანს.
const rows = (page) => cards(page).evaluateAll((els) => els.filter((e) => e.dataset.type !== 'early').map((e) => ({
  type: e.dataset.type, name: e.dataset.name, city: e.dataset.city, games: Number(e.dataset.games),
  platforms: e.dataset.platforms ? e.dataset.platforms.split('|') : [], focus: e.dataset.focus ? e.dataset.focus.split('|') : [],
})));
const shownNames = (page) => shown(page).evaluateAll((els) => els.map((e) => e.dataset.name));
const seg = (page, type) => page.locator(`.seg [data-type="${type}"]`);
const clear = (page) => page.locator('.cat-bar [data-clear]');
// ვიწრო ეკრანზე ქალაქი და პლატფორმა „ფილტრები“ ღილაკის ქვეშაა.
const openFilters = async (page) => {
  const more = page.locator('[data-more]');
  if (await more.isVisible() && (await more.getAttribute('aria-expanded')) !== 'true') await more.click();
};
const noOverflow = async (page) => expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);

test.describe('სტუდიების კატალოგი', () => {
  test.beforeEach(async ({ page }) => { await mockSupabase(page, { db: { 'rpc/post_feed': [] } }); });

  test('თავიდან ყველა ჩანს; ციფრები ბარათებს ემთხვევა', async ({ page }) => {
    await page.goto('/studios/');
    const all = await rows(page);
    expect(all.length).toBeGreaterThan(5);
    await expect(shown(page)).toHaveCount(all.length);
    await expect(page.locator('[data-shown]')).toHaveText(String(all.length));
    const solo = all.filter((r) => r.type === 'solo').length;
    expect(solo).toBeGreaterThan(0);
    expect(all.length - solo).toBeGreaterThan(0);
    await expect(page.locator('[data-n="studio"]')).toHaveText(String(all.length - solo));
    await expect(page.locator('[data-n="solo"]')).toHaveText(String(solo));
    await expect(seg(page, 'all')).toHaveAttribute('aria-pressed', 'true');
    await expect(clear(page)).toBeHidden();
    // ბარათი ბმულია და ღილაკად არ იქცევა (ტიპის ღილაკების სკრიპტი მას არ ეხება).
    expect(await cards(page).evaluateAll((els) => els.some((e) => e.hasAttribute('aria-pressed')))).toBe(false);
    await expect(page.locator('[data-none]')).toBeHidden();
    await expect(page.locator('[data-add]')).toBeVisible();
    await expect(page.locator('[data-add]')).toHaveAttribute('href', /\/how-we-work\/#studios$/);
    await noOverflow(page);
  });

  test('გუნდი ცალკე ჩანართშია და მთავარ სიაში არ ჩანს', async ({ page }) => {
    await page.goto('/studios/');
    const early = await cards(page).evaluateAll((els) => els.filter((e) => e.dataset.type === 'early').map((e) => e.dataset.name));
    expect(early.length).toBeGreaterThan(0);
    for (const name of early) expect(await shownNames(page)).not.toContain(name);
    await expect(page.locator('[data-early-note]')).toBeHidden();
    await seg(page, 'early').click();
    await expect(shown(page)).toHaveCount(early.length);
    expect((await shownNames(page)).sort()).toEqual([...early].sort());
    await expect(page.locator('[data-early-note]')).toBeVisible();
    await expect(page).toHaveURL(/type=early/);
    // არცერთს არ აქვს თამაში კატალოგში.
    expect(await shown(page).evaluateAll((els) => els.every((e) => e.dataset.games === '0'))).toBe(true);
    await clear(page).click();
    await expect(page.locator('[data-early-note]')).toBeHidden();
    await noOverflow(page);
  });

  test('ტიპი: სოლო და სტუდია; „გასუფთავება“ ყველას აბრუნებს', async ({ page }) => {
    await page.goto('/studios/');
    const all = await rows(page);
    const solo = all.filter((r) => r.type === 'solo').length;

    await seg(page, 'solo').click();
    await expect(shown(page)).toHaveCount(solo);
    await expect(seg(page, 'solo')).toHaveAttribute('aria-pressed', 'true');
    await expect(seg(page, 'all')).toHaveAttribute('aria-pressed', 'false');
    await expect(page).toHaveURL(/\/studios\/\?type=solo$/);
    await expect(page.locator('[data-shown]')).toHaveText(String(solo));
    expect(await shown(page).evaluateAll((els) => els.every((e) => e.dataset.type === 'solo'))).toBe(true);

    await seg(page, 'studio').focus();
    await page.keyboard.press('Enter'); // კლავიატურით
    await expect(shown(page)).toHaveCount(all.length - solo);
    await expect(page).toHaveURL(/\?type=studio$/);

    await clear(page).click();
    await expect(shown(page)).toHaveCount(all.length);
    await expect(page).toHaveURL(/\/studios\/$/);
    await expect(clear(page)).toBeHidden();
  });

  test('ზედა ციფრზე დაჭერა ტიპს ირჩევს და კატალოგთან ჩამოდის', async ({ page }) => {
    await page.goto('/studios/');
    const all = await rows(page);
    await page.locator('[data-pick="solo"]').click();
    await expect(page).toHaveURL(/\?type=solo#catalog$/);
    await expect(shown(page)).toHaveCount(all.filter((r) => r.type === 'solo').length);
    await expect(page.locator('#catalog h2')).toBeInViewport();
    await page.locator('.tile.roles').click();
    await expect(page).toHaveURL(/#forming$/);
    await expect(page.locator('#forming h2')).toBeInViewport();
  });

  test('ძებნა სახელით; ვერაფერი მოიძებნა → ახსნა და გასუფთავება', async ({ page }) => {
    await page.goto('/studios/');
    const all = await rows(page);
    const q = page.locator('[data-q]');
    await q.fill('ANTI-gaming');
    await expect(shown(page)).toHaveCount(1);
    await expect(shown(page).first()).toContainText('Anti-Gaming Studio');
    await expect(page).toHaveURL(/\?q=ANTI-gaming$/);

    await q.fill('zzzz-ar-arsebobs');
    await expect(shown(page)).toHaveCount(0);
    await expect(page.locator('[data-shown]')).toHaveText('0');
    const none = page.locator('[data-none]');
    await expect(none).toContainText('ამ ფილტრებით ვერაფერი მოიძებნა');
    await none.getByRole('button', { name: 'ფილტრების გასუფთავება' }).click();
    await expect(shown(page)).toHaveCount(all.length);
    await expect(q).toHaveValue('');
    await expect(none).toBeHidden();
  });

  test('ქალაქი და პლატფორმა ერთად = და; ვიწრო ეკრანზე ღილაკზე არჩეულის რაოდენობა ჩანს', async ({ page }) => {
    await page.goto('/studios/');
    const all = await rows(page);
    const city = 'თბილისი';
    const inCity = all.filter((r) => r.city === city);
    expect(inCity.length).toBeGreaterThan(1);
    const platform = inCity.find((r) => r.platforms.length)?.platforms[0];
    expect(platform).toBeTruthy();

    await openFilters(page);
    await page.locator('select[data-city]').selectOption(city);
    await expect(shown(page)).toHaveCount(inCity.length);
    await page.locator('select[data-platform]').selectOption(platform);
    await expect(shown(page)).toHaveCount(inCity.filter((r) => r.platforms.includes(platform)).length);
    await expect(page).toHaveURL(new RegExp(`city=${encodeURIComponent(city)}&platform=${platform}$`));
    if (await page.locator('[data-more]').isVisible()) await expect(page.locator('[data-filter-count]')).toHaveText('2');
    await noOverflow(page);

    await clear(page).click();
    await expect(shown(page)).toHaveCount(all.length);
    await expect(page.locator('select[data-city]')).toHaveValue('');
    await expect(page.locator('select[data-platform]')).toHaveValue('');
    await expect(page.locator('[data-filter-count]')).toBeHidden();
  });

  test('დალაგება: ანბანით და თამაშების რაოდენობით; დალაგება ფილტრად არ ითვლება', async ({ page }) => {
    await page.goto('/studios/');
    const before = await shownNames(page);
    await page.locator('[data-sort]').selectOption('az');
    await expect(page).toHaveURL(/\?sort=az$/);
    // რიგი ბრაუზერის ენის მონაცემებზე არ არის დამოკიდებული (QA 2.1): ჯერ ქართული სახელები, მერე ლათინური.
    const expected = [...before].sort((a, b) => kaCompare(a.toLowerCase(), b.toLowerCase()));
    const sorted = await shownNames(page);
    expect(sorted).toEqual(expected);
    const firstLatin = sorted.findIndex((n) => /^[a-z]/i.test(n));
    const lastGeorgian = sorted.findLastIndex((n) => /^[ა-ჿ]/.test(n));
    expect(lastGeorgian).toBeGreaterThan(-1);
    expect(lastGeorgian).toBeLessThan(firstLatin);
    expect(expected).not.toEqual(before);
    await expect(clear(page)).toBeHidden();
    // „აქ არ ხარ?“ ბარათი ბოლოში რჩება.
    expect(await page.locator('#studios > :last-child').getAttribute('data-add')).not.toBeNull();

    await page.locator('[data-sort]').selectOption('games');
    const games = await shown(page).evaluateAll((els) => els.map((e) => Number(e.dataset.games)));
    expect(games).toEqual([...games].sort((a, b) => b - a));
    expect(games[0]).toBeGreaterThan(0);

    // ტიპის შეცვლა დალაგებას ინარჩუნებს, გასუფთავებაც.
    await seg(page, 'solo').click();
    await expect(page).toHaveURL(/\?type=solo&sort=games$/);
    await clear(page).click();
    await expect(page).toHaveURL(/\?sort=games$/);
  });

  test('მისამართიდან აღდგება; უცნობი მნიშვნელობა იგნორირდება და მისამართი სუფთავდება', async ({ page }) => {
    await page.goto('/studios/');
    const all = await rows(page);
    await page.goto(`/studios/?type=solo&city=${encodeURIComponent('თბილისი')}&sort=az`);
    await expect(shown(page)).toHaveCount(all.filter((r) => r.type === 'solo' && r.city === 'თბილისი').length);
    await expect(seg(page, 'solo')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('select[data-city]')).toHaveValue('თბილისი');
    await expect(page.locator('[data-sort]')).toHaveValue('az');
    // ვიწრო ეკრანზე არჩეული ფილტრი დამალული არ რჩება.
    await expect(page.locator('select[data-city]')).toBeVisible();

    await page.goto(`/studios/?type=team&city=${encodeURIComponent('პარიზი')}&platform=Amiga&sort=random`);
    await expect(shown(page)).toHaveCount(all.length);
    await expect(page).toHaveURL(/\/studios\/$/);
  });

  test('ძებნის ტექსტი მისამართიდან კოდად არ სრულდება', async ({ page }) => {
    await page.goto(`/studios/?q=${encodeURIComponent(XSS)}`);
    await expect(page.locator('[data-none]')).toBeVisible();
    await expect(page.locator('[data-q]')).toHaveValue(XSS.slice(0, 60));
    expect(await page.evaluate(() => window.__xss)).toBeUndefined();
    await noOverflow(page);
  });

  test('სტუდიის გვერდის თემა კატალოგში იმავე ფილტრით გადადის და იხსნება', async ({ page }) => {
    await page.goto('/studios/anti-gaming-studio/');
    await page.locator('a.tag', { hasText: 'ინდი' }).click();
    await expect(page).toHaveURL(/\/studios\/\?focus=/);
    const chip = page.locator('[data-focus-chip]');
    await expect(chip).toBeVisible();
    await expect(chip).toContainText('ინდი');
    const all = await rows(page); // სიას მხოლოდ მას შემდეგ ვკითხულობთ, რაც ახალი გვერდი დაიხატა (მისამართი უფრო ადრე იცვლება)
    await expect(shown(page)).toHaveCount(all.filter((r) => r.focus.includes('ინდი')).length);
    await expect(shown(page).filter({ hasText: 'Anti-Gaming Studio' })).toHaveCount(1);
    await chip.click();
    await expect(shown(page)).toHaveCount(all.length);
    await expect(chip).toBeHidden();
    await expect(page).toHaveURL(/\/studios\/$/);
  });

  test('ბარათი სტუდიის გვერდზე გადადის', async ({ page }) => {
    await page.goto('/studios/?q=Anti-Gaming');
    await shown(page).first().click();
    await expect(page).toHaveURL(/\/studios\/anti-gaming-studio\/$/);
    await expect(page.locator('h1')).toContainText('Anti-Gaming Studio');
  });
});

test.describe('ახალი გუნდები და ღია როლები', () => {
  const posts = (page) => page.locator('#forming [data-fpost="post"]');
  const role = (page, key) => page.locator(`#forming [data-role="${key}"]`);
  const visible = (page) => page.locator('#forming [data-fpost]:visible');

  test('პოსტები „ვეძებ გუნდს“ ვაკანსიების წინ ჩანს; ტექსტი კოდად არ სრულდება', async ({ page }) => {
    const calls = await mockSupabase(page, { db: { 'rpc/post_feed': [
      post(1, { title: 'ვეძებ Unity პროგრამისტს', excerpt: 'პატარა გუნდი ვართ', comments: 4 }),
      post(2, { title: XSS, excerpt: XSS, display_name: XSS }),
      { id: 'ცუდი', title: 'არასწორი ჩანაწერი' },
      post(3, { title: null }),
    ] } });
    await page.goto('/studios/');
    await expect(posts(page)).toHaveCount(2);
    await expect(page.locator('[data-team-count]')).toHaveText('2');
    const first = posts(page).first();
    await expect(first).toContainText('ვეძებ Unity პროგრამისტს');
    await expect(first).toContainText('ვეძებ გუნდს');
    await expect(first).toContainText('გეიმერი');
    await expect(first).toContainText('კომენტარი: 4');
    await expect(first.locator('.frole')).toHaveText(['პროგრამისტი']);
    await expect(first.locator('a.fgo')).toHaveAttribute('href', new RegExp(`/posts/view/\\?id=${P(1)}$`));
    // პოსტები სიის თავშია.
    expect(await page.locator('#forming [data-fpost]').first().getAttribute('data-fpost')).toBe('post');
    await expect(posts(page).nth(1).locator('h3')).toHaveText(XSS);
    expect(await page.evaluate(() => window.__xss)).toBeUndefined();
    expect(await posts(page).nth(1).locator('img, script').count()).toBe(0);

    const feed = calls.filter((c) => c.table === 'rpc/post_feed');
    expect(feed).toHaveLength(1);
    expect(feed[0].body).toEqual({ p_kind: 'team', p_game: null, p_author: null, p_before: null, p_limit: 8 });
    await noOverflow(page);
  });

  test('ბევრი პოსტი: ციფრი „8+“', async ({ page }) => {
    await mockSupabase(page, { db: { 'rpc/post_feed': Array.from({ length: 8 }, (_, i) => post(i + 1)) } });
    await page.goto('/studios/');
    await expect(posts(page)).toHaveCount(8);
    await expect(page.locator('[data-team-count]')).toHaveText('8+');
  });

  test('ბაზა არ პასუხობს: ვაკანსიები რჩება, პოსტები არ ჩანს', async ({ page }) => {
    await mockSupabase(page, { fail: { 'rpc/post_feed': { status: 500, message: 'boom' } } });
    await page.goto('/studios/');
    await page.waitForLoadState('networkidle');
    await expect(posts(page)).toHaveCount(0);
    await expect(page.locator('[data-team-count]')).toHaveText('0');
    await expect(page.locator('#forming h2')).toBeVisible();
    await expect(shown(page).first()).toBeVisible(); // კატალოგი მუშაობს
  });

  test('როლის ღილაკი განცხადებებს ფილტრავს; ცარიელ როლზე ახსნა ჩანს', async ({ page }) => {
    await mockSupabase(page, { db: { 'rpc/post_feed': [
      post(1, { title: 'ვეძებ პროგრამისტს', excerpt: 'Godot' }),
      post(2, { title: '3D არტისტი მჭირდება', excerpt: 'სტილიზებული მოდელები' }),
    ] } });
    await page.goto('/studios/');
    await expect(posts(page)).toHaveCount(2);
    const all = await page.locator('#forming [data-fpost]').evaluateAll((els) => els.map((e) => (e.dataset.roles || '').split(' ').filter(Boolean)));
    // „ყველა როლზე“ პირველი რვა ვაკანსია ჩანს (და პოსტები); როლის არჩევისას ყველა, რომელიც ამ როლს ეხება (QA 5.1).
    const extra = await page.locator('#forming [data-fpost][data-extra]').count();
    await expect(visible(page)).toHaveCount(all.length - extra);
    await expect(role(page, 'all')).toHaveAttribute('aria-pressed', 'true');

    for (const key of ['art', 'dev', 'design', 'audio', 'qa']) {
      await role(page, key).click();
      const n = all.filter((r) => r.includes(key)).length;
      await expect(role(page, key)).toHaveAttribute('aria-pressed', 'true');
      await expect(role(page, 'all')).toHaveAttribute('aria-pressed', 'false');
      await expect(visible(page)).toHaveCount(n);
      const none = page.locator('[data-posts-none]');
      if (n === 0) await expect(none).toHaveText('ამ როლზე ახლა განცხადება არ არის.');
      else await expect(none).toBeHidden();
    }
    await role(page, 'art').click();
    await expect(posts(page).filter({ hasText: '3D არტისტი მჭირდება' })).toBeVisible();
    await expect(posts(page).filter({ hasText: 'ვეძებ პროგრამისტს' })).toBeHidden();

    await role(page, 'all').click();
    await expect(visible(page)).toHaveCount(all.length - extra);
    await expect(page.locator('#forming [data-fpost][data-extra]:visible')).toHaveCount(0);
    await noOverflow(page);
  });

  test('„გამოაქვეყნე განცხადება“ პოსტის ფორმას „ვეძებ გუნდს“ კატეგორიით ხსნის', async ({ page }) => {
    await mockSupabase(page, { signedIn: true, db: { profile_stats: [profile()], 'rpc/post_feed': [] } });
    await page.goto('/studios/');
    await page.locator('#forming .forming-add').click();
    await expect(page).toHaveURL(/\/posts\/new\/\?kind=team$/);
    await expect(page.locator('[data-write] [data-form] input[name="kind"][value="team"]')).toBeChecked();
  });

  test('ქვედა ბმულები ვაკანსიებზე და პოსტების ლენტზე გადადის', async ({ page }) => {
    await mockSupabase(page, { db: { 'rpc/post_feed': [] } });
    await page.goto('/studios/');
    await expect(page.locator('.forming-more a').first()).toHaveAttribute('href', /\/jobs\/$/);
    await page.locator('.forming-more a').nth(1).click();
    await expect(page).toHaveURL(/\/posts\/\?kind=team$/);
  });
});
