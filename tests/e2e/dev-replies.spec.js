// „პასუხები“ (/dev/replies/): pitch-ების ჩანართები, გამომცემლების პასუხები, საკონტაქტო, შეჩერება, გაგრძელება და ამოღება.
import { test, expect } from '@playwright/test';
import { mockSupabase, XSS } from './mock.js';

const P1 = 'aaaaaaaa-6666-4000-8000-00000000000a';
const P2 = 'bbbbbbbb-6666-4000-8000-00000000000b';
const pitch = (over = {}) => ({
  id: P1, game_slug: 'hellven', studio_slug: 'anti-gaming-studio', stage: 'demo', needs: ['marketing'], deck_path: null, trailer_url: 'https://youtu.be/abc12345',
  build_url: 'https://studio.itch.io/hellven', note: '', status: 'live', staff_note: '', created_at: '2026-12-01T10:00:00Z', updated_at: '2026-12-02T10:00:00Z',
  reviewed_at: '2026-12-02T10:00:00Z', mine: true, sent: 3, seen: 2, interested: 1, more_info: 1, declined: 0, ...over,
});
const reply = (over = {}) => ({
  delivery_id: 'd-1', publisher_slug: 'quietfox', publisher_name: 'Quietfox Publishing', country: 'PL', site: '', status: 'sent', reason: '', note: '', seen: false,
  created_at: '2026-12-03T10:00:00Z', answered_at: null, contact_email: null, contact_phone: null, ...over,
});
const REPLIES = [
  reply({ status: 'interested', answered_at: '2026-12-05T10:00:00Z', contact_email: 'deals@quietfox.example', contact_phone: '+48 600 100 200', note: 'მოგწერთ ხვალ.' }),
  reply({ delivery_id: 'd-2', publisher_name: `Mtsvane Kva ${XSS}`, status: 'more_info', answered_at: '2026-12-04T10:00:00Z', note: `ბილდის ბმული ${XSS}` }),
  reply({ delivery_id: 'd-3', publisher_name: 'Pixelharbor', status: 'sent', seen: true }),
  reply({ delivery_id: 'd-4', publisher_name: 'Orbit Pear', status: 'declined', reason: 'genre', answered_at: '2026-12-04T09:00:00Z', note: 'მობილურს ველოდით.' }),
];
const rpc = (calls, name) => calls.filter((c) => c.table === `rpc/${name}`).map((c) => c.body);
const noOverflow = async (page) => expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), 'ჰორიზონტალური გადახვევა').toBeLessThanOrEqual(0);
const noXss = async (page) => expect(await page.evaluate(() => window.__xss)).toBeUndefined();

test.describe('პასუხები: წვდომა და ცარიელი', () => {
  test('სტუმარი: შესვლის ბმული, ბაზის გამოძახება არ არის', async ({ page }) => {
    const calls = await mockSupabase(page);
    await page.goto('/dev/replies/');
    await expect(page.getByRole('heading', { name: 'პასუხები', level: 1 })).toBeVisible();
    await expect(page.locator('[data-replies] [data-state]')).toHaveText('პასუხების სანახავად შედი ანგარიშში.');
    await expect(page.locator('[data-guest] a')).toHaveAttribute('href', '/login/?next=%2Fdev%2Freplies%2F');
    await expect(page.locator('[data-view]')).toBeHidden();
    expect(rpc(calls, 'my_pitches')).toEqual([]);
  });

  test('pitch არ არის: ცარიელი მდგომარეობა და ბმული ფორმაზე', async ({ page }) => {
    await mockSupabase(page, { signedIn: true, db: { 'rpc/my_pitches': [] } });
    await page.goto('/dev/replies/');
    const none = page.locator('[data-none]');
    await expect(none).toBeVisible();
    await expect(none).toContainText('pitch ჯერ არ გაგიგზავნია');
    await expect(none.locator('a')).toHaveAttribute('href', /\/dev\/pitch\/$/);
    await expect(page.locator('[data-new-pitch]')).toHaveAttribute('href', /\/dev\/pitch\/$/);
    await expect(page.locator('[data-view]')).toBeHidden();
  });

  test('სია ვერ ჩაიტვირთა', async ({ page }) => {
    await mockSupabase(page, { signedIn: true, fail: { 'rpc/my_pitches': { status: 500, message: 'boom' } } });
    await page.goto('/dev/replies/');
    await expect(page.locator('[data-replies] [data-state]')).toHaveText('პასუხები ვერ ჩაიტვირთა. სცადე გვერდის განახლება.');
  });
});

test.describe('პასუხები: სია', () => {
  test('ჩანართები რიცხვებით, პასუხები, საკონტაქტო და კოპირება', async ({ page, context, browserName }) => {
    if (browserName === 'chromium') await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    const calls = await mockSupabase(page, { signedIn: true, db: {
      'rpc/my_pitches': [pitch(), pitch({ id: P2, game_slug: 'sunrise', status: 'live', sent: 0, seen: 0, interested: 0, more_info: 0 })],
      'rpc/my_pitch_replies': (b) => (b.p_pitch === P1 ? REPLIES : []),
    } });
    await page.goto('/dev/replies/');
    const tabs = page.getByRole('group', { name: 'თამაში' }).locator('button');
    await expect(tabs).toHaveCount(2);
    await expect(tabs.nth(0)).toHaveAttribute('aria-pressed', 'true');
    await expect(tabs.nth(0)).toContainText('Hellven');
    await expect(tabs.nth(0).locator('.n')).toHaveText('3');
    await expect(tabs.nth(1).locator('.n')).toHaveText('0');
    await expect(page.locator('[data-pitch-status]')).toHaveText('იგზავნება');
    await expect(page.locator('[data-status]')).toContainText('გაეგზავნა 3 · ნანახია 2 · მაინტერესებს 1 · მეტი ინფო 1');

    const rows = page.locator('[data-list] article');
    await expect(rows).toHaveCount(4);
    await expect(rows.nth(0)).toHaveAttribute('data-reply-status', 'interested');
    await expect(rows.nth(0).locator('.st')).toHaveText('მაინტერესებს');
    await expect(rows.nth(0).locator('.wh')).toContainText('უპასუხა');
    await expect(rows.nth(0).locator('.ini')).toHaveText('QP');
    await expect(rows.nth(0).locator('.note')).toHaveText('მოგწერთ ხვალ.');
    const contact = rows.nth(0).locator('[data-contact]');
    await expect(contact.locator('[data-email]')).toHaveText('deals@quietfox.example');
    await expect(contact.locator('[data-email]')).toHaveAttribute('href', 'mailto:deals@quietfox.example');
    await expect(contact.locator('[data-phone]')).toHaveAttribute('href', 'tel:+48600100200');
    await contact.locator('[data-copy-email]').click();
    await expect(contact.locator('.ok')).toHaveText('მეილი დაკოპირდა.');
    if (browserName === 'chromium') expect(await page.evaluate(() => navigator.clipboard.readText())).toBe('deals@quietfox.example');
    await contact.locator('[data-copy-phone]').click();
    await expect(contact.locator('.ok')).toHaveText('ტელეფონი დაკოპირდა.');

    // საკონტაქტო მხოლოდ იქ, სადაც ბაზამ დააბრუნა
    await expect(page.locator('[data-contact]')).toHaveCount(1);
    await expect(rows.nth(1).locator('.st')).toHaveText('მეტი ინფო უნდა');
    await expect(rows.nth(1).locator('.note')).toHaveText(`ითხოვს: ბილდის ბმული ${XSS}`);
    await expect(rows.nth(2).locator('.st')).toHaveText('ნანახია');
    await expect(rows.nth(2).locator('.wh')).toContainText('გაიგზავნა');
    await expect(rows.nth(3).locator('.note')).toHaveText('მიზეზი: ჟანრი არ გვერგება. მობილურს ველოდით.');
    await noXss(page);

    // მეორე ჩანართი: ცარიელი
    await tabs.nth(1).click();
    await expect(tabs.nth(1)).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('[data-empty]')).toContainText('„Sunrise“ ჯერ არც ერთ კრიტერიუმს არ ემთხვევა');
    expect(rpc(calls, 'my_pitch_replies').map((b) => b.p_pitch)).toEqual([P1, P2]);
  });

  test('?game= ირჩევს ჩანართს; დაბრუნებული და განსახილველი pitch', async ({ page }) => {
    await mockSupabase(page, { signedIn: true, db: {
      'rpc/my_pitches': [pitch({ status: 'pending', sent: 0 }), pitch({ id: P2, game_slug: 'sunrise', status: 'returned', staff_note: `ტრეილერი აკლია ${XSS}`, sent: 0 })],
      'rpc/my_pitch_replies': [],
    } });
    await page.goto('/dev/replies/?game=sunrise');
    await expect(page.locator('[data-tab="sunrise"]')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('[data-pitch-status]')).toHaveText('დაბრუნდა შენიშვნით');
    await expect(page.locator('[data-returned]')).toContainText(`ტრეილერი აკლია ${XSS}`);
    await expect(page.locator('[data-returned] [data-fix]')).toHaveAttribute('href', /\/dev\/pitch\/\?game=sunrise$/);
    await expect(page.locator('[data-pause]')).toHaveCount(0);
    await expect(page.locator('[data-withdraw]')).toBeVisible();
    await noXss(page);
    await page.locator('[data-tab="hellven"]').click();
    await expect(page.locator('[data-pitch-status]')).toHaveText('განიხილება GGI-ში');
    await expect(page.locator('[data-pending] a')).toHaveAttribute('href', /\/dev\/pitch\/\?game=hellven$/);
    await expect(page.locator('[data-empty]')).toContainText('GGI-ის გუნდი ამოწმებს');
  });
});

test.describe('პასუხები: მართვა', () => {
  test('შეჩერება → ბანერი და გაგრძელება', async ({ page }) => {
    let status = 'live';
    const calls = await mockSupabase(page, { signedIn: true, db: {
      'rpc/my_pitches': () => [pitch({ status })],
      'rpc/my_pitch_replies': [],
      'rpc/pause_pitch': () => { status = 'paused'; return null; },
      'rpc/resume_pitch': () => { status = 'live'; return 2; },
    } });
    await page.goto('/dev/replies/');
    await expect(page.locator('[data-paused]')).toHaveCount(0);
    await page.locator('[data-pause]').click();
    await expect(page.locator('[data-paused]')).toHaveText('შეჩერებულია: ახალ გამომცემლებს აღარ ეგზავნება');
    await expect(page.locator('[data-pitch-status]')).toHaveText('შეჩერებულია');
    await expect(page.locator('[data-msg]')).toContainText('შეჩერდა');
    await expect(page.locator('[data-pause]')).toHaveCount(0);
    await page.locator('[data-resume]').click();
    await expect(page.locator('[data-msg]')).toHaveText('გაგრძელდა. ახალი მიმღები: 2.');
    await expect(page.locator('[data-pause]')).toBeVisible();
    expect(rpc(calls, 'pause_pitch')).toEqual([{ p_id: P1 }]);
    expect(rpc(calls, 'resume_pitch')).toEqual([{ p_id: P1 }]);
  });

  test('ამოღება: ჯერ დადასტურება ახსნით, „არა“ არაფერს აკეთებს', async ({ page }) => {
    let status = 'live';
    const calls = await mockSupabase(page, { signedIn: true, db: {
      'rpc/my_pitches': () => [pitch({ status })],
      'rpc/my_pitch_replies': () => (status === 'withdrawn' ? [] : REPLIES.slice(2, 3)),
      'rpc/withdraw_pitch': () => { status = 'withdrawn'; return null; },
    } });
    await page.goto('/dev/replies/');
    await expect(page.locator('[data-withdraw-note]')).toHaveText('ამოღებისას გაგზავნილი pitch-ები უქმდება; მასალა გამომცემლებს აღარ უჩანთ.');
    const ask = page.locator('[data-confirm]');
    await expect(ask).toBeHidden();
    await page.locator('[data-withdraw]').click();
    await expect(ask).toBeVisible();
    await expect(page.locator('[data-withdraw]')).toHaveAttribute('aria-expanded', 'true');
    await expect(ask).toContainText('გაგზავნილი pitch-ები გაუქმდება');
    await expect(ask.locator('[data-withdraw-no]')).toBeFocused();
    await ask.locator('[data-withdraw-no]').click();
    await expect(ask).toBeHidden();
    expect(rpc(calls, 'withdraw_pitch')).toEqual([]);

    await page.locator('[data-withdraw]').click();
    await ask.locator('[data-withdraw-yes]').click();
    await expect(page.locator('[data-msg]')).toHaveText('ამოღებულია. გაგზავნილი pitch-ები გაუქმდა.');
    await expect(page.locator('[data-pitch-status]')).toHaveText('ამოღებულია');
    await expect(page.locator('[data-withdraw]')).toHaveCount(0);
    await expect(page.locator('[data-withdraw-note]')).toBeHidden();
    await expect(page.locator('[data-withdrawn]')).toBeVisible();
    expect(rpc(calls, 'withdraw_pitch')).toEqual([{ p_id: P1 }]);
  });

  test('ბაზის უარი: გასაგები შეტყობინება', async ({ page }) => {
    await mockSupabase(page, { signedIn: true, db: { 'rpc/my_pitches': [pitch()], 'rpc/my_pitch_replies': [] }, fail: { 'rpc/pause_pitch': { status: 400, message: 'bad state' } } });
    await page.goto('/dev/replies/');
    await page.locator('[data-pause]').click();
    await expect(page.locator('[data-msg]')).toHaveText('ეს მოქმედება ახლა შეუძლებელია. განაახლე გვერდი.');
  });

  test('375px: ჰორიზონტალური გადახვევა არ არის', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 800 });
    await mockSupabase(page, { signedIn: true, db: {
      'rpc/my_pitches': [pitch(), pitch({ id: P2, game_slug: 'sunrise' })],
      'rpc/my_pitch_replies': [...REPLIES, reply({ delivery_id: 'd-9', status: 'interested', publisher_name: 'A'.repeat(70), contact_email: `${'x'.repeat(60)}@very-long-domain-name.example` })],
    } });
    await page.goto('/dev/replies/');
    await expect(page.locator('[data-list] article')).toHaveCount(5);
    await page.locator('[data-withdraw]').click();
    await noOverflow(page);
  });
});

test('კაბინეტიდან ბმულები გამომცემლების გვერდებზე', async ({ page }) => {
  await mockSupabase(page, { signedIn: true, db: {
    'rpc/my_studios': [{ id: 'aaaaaaaa-1111-4000-8000-00000000000a', studio_slug: 'anti-gaming-studio', status: 'approved', reason: '', created_at: '2026-12-01T10:00:00Z', decided_at: '2026-12-02T10:00:00Z', games: ['hellven'] }],
    'rpc/dev_playtests': [], 'rpc/my_cards': [],
  } });
  await page.goto('/dev/');
  const box = page.locator('[data-pitch-links]');
  await expect(box).toBeVisible();
  await expect(box.locator('[data-pitch-link]')).toHaveAttribute('href', /\/dev\/pitch\/$/);
  await expect(box.locator('[data-replies-link]')).toHaveAttribute('href', /\/dev\/replies\/$/);
});
