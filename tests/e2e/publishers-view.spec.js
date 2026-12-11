// ერთი გამომცემლის გვერდი (/publishers/view/?s=…): კრიტერიუმები, აღწერა, შეთავაზებები, pitch-ის მოთხოვნა, პასუხის დრო,
// მიღების გზა, წესები, pitch-ის ღილაკი; საკონტაქტო არასდროს ჩანს; ვერ მოიძებნა; ტექსტის უსაფრთხოება; 375px.
import { test, expect } from '@playwright/test';
import { mockSupabase, XSS } from './mock.js';
import { PUB, LIST, byslug, noOverflow } from './publishers-fixtures.js';

test.describe('გამომცემლის გვერდი', () => {
  test('ყველა ველი ჩანს, საკონტაქტო არა; ღილაკი pitch-ის გვერდზე მიდის', async ({ page }) => {
    // ბაზის საჯარო ფუნქცია საკონტაქტოს არ აბრუნებს; აქ მაინც ვამატებთ, რომ დავრწმუნდეთ: გვერდი მას არ აჩვენებს.
    const row = PUB({ is_demo: false, slug: 'realfox', name: 'Realfox Publishing', contact_email: 'secret@realfox.example', contact_phone: '+995 555 000 000', site: 'https://www.realfox.example/games' });
    const calls = await mockSupabase(page, { db: { 'rpc/publisher_get': (b) => (b?.p_slug === 'realfox' ? [row] : []) } });
    await page.goto('/publishers/view/?s=realfox');
    await expect(page.locator('h1')).toHaveText('Realfox Publishing');
    await expect(page).toHaveTitle(/^Realfox Publishing — გამომცემლები — GGI$/);
    expect(calls.find((c) => c.table === 'rpc/publisher_get').body).toEqual({ p_slug: 'realfox' });
    await expect(page.locator('[data-logo]')).toHaveText('RP');
    await expect(page.locator('[data-demo]')).toBeHidden();
    await expect(page.locator('[data-place]')).toHaveText('პოლონეთი');
    await expect(page.locator('[data-geo]')).toHaveText('უცხოური');
    await expect(page.locator('[data-status]')).toHaveText('იღებს pitch-ებს');
    await expect(page.locator('[data-about]')).toContainText('small, distinctive PC');
    await expect(page.locator('[data-site-link]')).toHaveText('realfox.example');
    await expect(page.locator('[data-site-link]')).toHaveAttribute('rel', /noopener/);
    await expect(page.locator('[data-genres] .pub-chip')).toHaveText(['Indie', 'Simulation', 'Strategy']);
    await expect(page.locator('[data-platforms]')).toHaveText('PC · Console');
    await expect(page.locator('[data-stages]')).toHaveText('დემო / Vertical slice');
    await expect(page.locator('[data-budget]')).toHaveText('$20k–$150k');
    await expect(page.locator('[data-offers] .pub-chip')).toHaveText(['დაფინანსება', 'მარკეტინგი', 'პორტირება']);
    await expect(page.locator('[data-wants]')).toHaveText('Trailer required; pitch deck up to 10 slides.');
    await expect(page.locator('[data-resp]')).toHaveText('~7 დღეში');
    await expect(page.locator('[data-how]')).toHaveText('საიტის კაბინეტში და მეილით');
    await expect(page.locator('[data-published]')).toHaveText('24');
    await expect(page.locator('.pub-rules li')).toHaveCount(3);
    await expect(page.locator('.pubv-contacts')).toContainText('საჯაროდ არ ჩანს');
    await expect(page.getByRole('link', { name: 'გაუგზავნე pitch' })).toHaveAttribute('href', /\/dev\/(pitch\/)?$/);
    const text = await page.locator('main').innerText();
    expect(text).not.toContain('secret@realfox.example');
    expect(text).not.toContain('555 000 000');
  });

  test('დემო: ნიშანი, შენიშვნა, საიტი არ ჩანს; პაუზაზე მყოფის სტატუსი', async ({ page }) => {
    await mockSupabase(page, { db: { 'rpc/publisher_get': byslug } });
    await page.goto('/publishers/view/?s=demo-saturn-lane-interactive');
    await expect(page.locator('h1')).toHaveText('Demo Saturn Lane Interactive');
    await expect(page.locator('[data-demo]')).toBeVisible();
    await expect(page.locator('[data-demo-note]')).toContainText('გამოგონილია');
    await expect(page.locator('[data-site]')).toBeHidden();
    await expect(page.locator('[data-status]')).toHaveText('დაპაუზებულია 2027-02-01-მდე');
    await expect(page.locator('[data-budget]')).toHaveText('ბიუჯეტი არ არის მითითებული');
  });

  test('ვერ მოიძებნა, ცუდი ბმული და ბაზის შეცდომა', async ({ page }) => {
    const calls = await mockSupabase(page, { db: { 'rpc/publisher_get': [] } });
    await page.goto('/publishers/view/?s=nobody');
    await expect(page.locator('[data-state]')).toContainText('ვერ მოიძებნა');
    await expect(page.locator('[data-state] a')).toHaveAttribute('href', /\/publishers\/$/);
    await expect(page.locator('[data-view]')).toBeHidden();
    await page.goto('/publishers/view/?s=%3Cscript%3E');
    await expect(page.locator('[data-state]')).toContainText('ბმული არასწორია');
    expect(calls.filter((c) => c.table === 'rpc/publisher_get')).toHaveLength(1);
    await page.goto('/publishers/view/');
    await expect(page.locator('[data-state]')).toContainText('ბმული არასწორია');
    const p2 = await page.context().newPage();
    await mockSupabase(p2, { fail: { 'rpc/publisher_get': { status: 500, message: 'boom' } } });
    await p2.goto('/publishers/view/?s=realfox');
    await expect(p2.locator('[data-state]')).toContainText('ვერ ჩაიტვირთა');
  });

  test('ბაზის ტექსტი HTML-ად არ ჩაიწერება; javascript: საიტი არ ხდება ბმული', async ({ page }) => {
    await mockSupabase(page, { db: { 'rpc/publisher_get': [PUB({ is_demo: false, name: XSS, about: XSS, pitch_wants: XSS, budget: XSS, site: 'javascript:window.__xss=1' })] } });
    await page.goto('/publishers/view/?s=demo-quietfox-publishing');
    await expect(page.locator('h1')).toHaveText(XSS);
    await expect(page.locator('[data-about]')).toHaveText(XSS);
    await expect(page.locator('[data-site]')).toBeHidden();
    expect(await page.evaluate(() => window.__xss)).toBeUndefined();
    await expect(page.locator('main img, main script')).toHaveCount(0);
  });

  test('შესული დეველოპერი ხედავს, რომელი მისი თამაში ემთხვევა', async ({ page }) => {
    await mockSupabase(page, {
      signedIn: true,
      db: {
        'rpc/publisher_get': byslug,
        'rpc/my_pitchable_games': [
          { game_slug: 'hellven', studio_slug: 's', genres: ['Strategy'], platforms: ['pc'], pitch_id: null, pitch_status: null },
          { game_slug: 'mobile-only', studio_slug: 's', genres: ['Strategy'], platforms: ['mobile'], pitch_id: null, pitch_status: null },
        ],
      },
    });
    await page.goto('/publishers/view/?s=demo-quietfox-publishing');
    await expect(page.locator('[data-match-lead]')).toHaveText('ემთხვევა შენს თამაშს:');
    await expect(page.locator('[data-match-detail]')).toHaveText('Hellven · Strategy');
  });

  test('375px: ეკრანს არ სცდება', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 800 });
    await mockSupabase(page, { db: { 'rpc/publisher_get': [PUB({ name: 'Demo Extraordinarily Longnamed Publishing House International Ltd' })] } });
    await page.goto(`/publishers/view/?s=${LIST[2].slug}`);
    await expect(page.locator('[data-view]')).toBeVisible();
    await noOverflow(page, expect);
  });
});
