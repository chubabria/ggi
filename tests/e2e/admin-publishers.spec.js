// გუნდის გვერდი → გამომცემლები: რიგის ორი ტიპი (განაცხადი, pitch) და გამომცემლების სია (src/lib/team-publishers.js, src/pages/admin.astro).
import { test, expect } from '@playwright/test';
import { mockSupabase, USER, OTHER, XSS } from './mock.js';

const PUB = 'bbbbbbbb-0000-4000-8000-0000000000a1'; // განაცხადი
const PUB2 = 'bbbbbbbb-0000-4000-8000-0000000000a2'; // დამტკიცებული
const PUB3 = 'bbbbbbbb-0000-4000-8000-0000000000a3'; // შეჩერებული
const X1 = 'bbbbbbbb-0000-4000-8000-0000000000c1'; // pitch
const M1 = 'bbbbbbbb-0000-4000-8000-0000000000d1';
const M2 = 'bbbbbbbb-0000-4000-8000-0000000000d2';
const M3 = 'bbbbbbbb-0000-4000-8000-0000000000d3';
const DECK = `${OTHER.id}/bbbbbbbb-0000-4000-8000-0000000000e1.pdf`;

const ago = (ms) => new Date(Date.now() - ms).toISOString();
const H = 36e5;
const D = 24 * H;

const publisher = (over = {}) => ({
  id: PUB, slug: 'demo-pixelharbor', name: 'Demo Pixelharbor', country: 'NL', city: '', site: 'https://pixelharbor.example/', contact_email: 'hello@pixelharbor.example',
  contact_phone: '', about: 'ვეძებთ როგლაიკებს', delivery: 'email', owner_id: null, owner_username: null, applicant_username: null, status: 'pending', reason: '',
  paused: false, paused_until: null, accepting: false, genres: ['Roguelike', 'Action'], platforms: ['pc'], stages: ['demo', 'nearly_done'], offers: ['marketing'],
  budget: '', pitch_wants: '', response_days: 7, games_published: null, lang: 'en', email_freq: 'weekly', is_demo: true, created_at: ago(1 * D), updated_at: ago(1 * D),
  decided_at: null, deliveries: 0, ...over,
});
const pitch = (over = {}) => ({
  id: X1, user_id: OTHER.id, username: 'gamer_one', display_name: 'გეიმერი', game_slug: 'hellven', studio_slug: 'anti-gaming-studio', genres: ['Puzzle', 'Simulation'],
  platforms: ['pc', 'mobile'], stage: 'demo', needs: ['funding', 'marketing'], deck_path: DECK, trailer_url: 'https://www.youtube.com/watch?v=abc', build_url: 'https://example.itch.io/hellven',
  note: 'გვინდა გამომცემელი', status: 'pending', staff_note: '', excluded: [], created_at: ago(2 * D), updated_at: ago(2 * D), reviewed_at: null, deliveries: 0,
  matches: [
    { id: M1, slug: 'demo-mtsvane', name: 'Demo Mtsvane Kva Games', is_demo: true, delivery: 'account', excluded: false, already_sent: false },
    { id: M2, slug: 'quietfox', name: 'Quietfox Publishing', is_demo: false, delivery: 'account', excluded: false, already_sent: false },
    { id: M3, slug: 'orbit-pear', name: 'Orbit Pear Mobile', is_demo: false, delivery: 'email', excluded: true, already_sent: false },
  ],
  ...over,
});

const db = (rank, over = {}) => ({
  'rpc/my_rank': rank, reviews: [], 'rpc/staff_users': [],
  profiles: [{ id: OTHER.id, username: 'gamer_one', display_name: 'გეიმერი' }, { id: USER.id, username: 'tester', display_name: 'ტესტერი' }],
  mod_log: [
    { id: 3, actor_id: USER.id, action: 'pitch_approve', target_user: OTHER.id, detail: { pitch: X1, game: 'hellven', count: 2, excluded: 1 }, created_at: '2026-12-03T10:00:00Z' },
    { id: 2, actor_id: USER.id, action: 'publisher_suspend', target_user: null, detail: { publisher: 'demo-old', name: 'Demo Old', reason: 'დემო ჩანაწერი' }, created_at: '2026-12-02T10:00:00Z' },
    { id: 1, actor_id: USER.id, action: 'publisher_approve', target_user: null, detail: { publisher: 'quietfox', name: 'Quietfox Publishing' }, created_at: '2026-12-01T10:00:00Z' },
  ],
  'rpc/staff_content': [], game_claims: [], 'rpc/staff_events': [], 'rpc/staff_studio_claims': [], 'rpc/staff_cards': [], 'rpc/staff_playtests': [], 'rpc/staff_reports': [],
  'rpc/staff_publishers': [
    publisher(),
    publisher({ id: PUB2, slug: 'quietfox', name: 'Quietfox Publishing', status: 'approved', accepting: true, is_demo: false, delivery: 'account', owner_username: 'qf', deliveries: 3, created_at: ago(30 * D) }),
    publisher({ id: PUB3, slug: 'demo-old', name: 'Demo Old', status: 'paused', reason: 'დემო ჩანაწერი', created_at: ago(40 * D) }),
  ],
  'rpc/staff_publisher_invites': { auto: true, invites: [] },
  'rpc/staff_pitches': [pitch(), pitch({ id: 'bbbbbbbb-0000-4000-8000-0000000000c9', game_slug: 'sunrise', status: 'live', reviewed_at: ago(D) })],
  ...over,
});
// გადაწყვეტილებას იმახსოვრებს: გადაწყვეტილი სიიდან ქრება ან სტატუსს იცვლის, როგორც ნამდვილ ბაზაში.
function liveDb(rank, over = {}) {
  const d = db(rank, over);
  return {
    ...d,
    'rpc/decide_publisher': (b) => {
      const p = d['rpc/staff_publishers'].find((x) => x.id === b.p_id);
      if (p) Object.assign(p, { status: b.p_verdict, reason: b.p_verdict === 'approved' ? '' : b.p_reason, accepting: b.p_verdict === 'approved' });
      return null;
    },
    'rpc/decide_pitch': (b) => {
      const x = d['rpc/staff_pitches'].find((y) => y.id === b.p_id);
      if (x) x.status = b.p_verdict === 'approved' ? 'live' : 'returned';
      return b.p_verdict === 'approved' ? 1 : 0;
    },
  };
}
const rpc = (calls, name) => calls.filter((c) => c.table === `rpc/${name}`).map((c) => c.body);
const item = (page, key) => page.locator(`[data-queue-item="${key}"]`);
const chip = (page, id) => page.locator(`[data-queue-kind="${id}"]`);
const noOverflow = async (page) => expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);

test.describe('გუნდის გვერდი: გამომცემლები', () => {
  test('ორი ახალი ტიპი რიგშია: ფილტრი, რიცხვები, დეშბორდი', async ({ page }) => {
    await mockSupabase(page, { signedIn: true, db: db(2) });
    await page.goto('/admin/');
    await expect(page.locator('[data-waiting-total]')).toHaveText('2');
    await expect(page.locator('[data-waiting-row="publishers"]')).toHaveText(/გამომცემლის განაცხადი\s*1\s*1 დღე/);
    await expect(page.locator('[data-waiting-row="pitches"]')).toHaveText(/pitch გამომცემლებს\s*1\s*2 დღე/);
    await page.locator('[data-waiting-row="pitches"]').click();
    await expect(page).toHaveURL(/\/admin\/#queue\/pitches$/);
    await expect(chip(page, 'pitches')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('[data-queue-item]')).toHaveCount(1);
    await expect(item(page, `pitches:${X1}`)).toBeVisible();
    await chip(page, 'all').click();
    await expect(page.locator('[data-queue-left]')).toHaveText('2');
    await expect(chip(page, 'publishers')).toHaveText('გამომცემლის განაცხადი1');
    await expect(chip(page, 'pitches')).toHaveText('pitch გამომცემლებს1');
    // ძველი ჯერ: pitch 2 დღისაა, განაცხადი 1 დღის.
    expect(await page.locator('[data-queue-list] > [data-kind]').evaluateAll((els) => els.map((e) => e.dataset.kind))).toEqual(['pitches', 'publishers']);
    await expect(page.getByRole('navigation', { name: 'გუნდის მენიუ' }).locator('[data-badge="all"]')).toHaveText('2');
  });

  test('განაცხადის ბარათი: სახელი, ქვეყანა, საიტი, მიწოდება, მეილი, კრიტერიუმები, შესამოწმებელი; ტექსტი კოდად არ სრულდება', async ({ page }) => {
    await mockSupabase(page, { signedIn: true, db: db(2, { 'rpc/staff_publishers': [publisher({ name: XSS, about: XSS, budget: XSS })] }) });
    await page.goto('/admin/#queue/publishers');
    const card = item(page, `publishers:${PUB}`);
    await expect(card.locator('.q-kind')).toHaveText('გამომცემლის განაცხადი');
    await expect(card.locator('.q-tag')).toHaveText(['დემო']);
    await expect(card.locator('[data-q-who]')).toHaveText(XSS);
    const facts = card.locator('[data-q-facts] > *');
    await expect(facts).toHaveText(['ნიდერლანდები', 'pixelharbor.example ↗', 'მეილით, ანგარიშის გარეშე', 'მეილი: hello@pixelharbor.example', 'პასუხი ~7 დღეში']);
    await expect(card.locator('[data-q-facts] a')).toHaveAttribute('href', 'https://pixelharbor.example/');
    await expect(card.locator('[data-q-facts] a')).toHaveAttribute('rel', /noopener/);
    await expect(card.locator('[data-q-chips] li')).toHaveText(['Roguelike', 'Action', 'PC', 'დემო', 'თითქმის მზა', 'მარკეტინგი']);
    await expect(card.locator('[data-q-check]')).toHaveText('შესამოწმებელი: საიტი ცოცხალია, გამოცემული თამაშები ჩანს, მეილი კორპორატიულია.');
    await expect(card.locator('[data-q-body] dd')).toHaveText([XSS, XSS]);
    await expect(card.getByRole('button', { name: 'დამტკიცება' })).toBeVisible();
    await expect(card.getByRole('button', { name: 'უარი მიზეზით' })).toBeVisible();
    expect(await page.evaluate(() => window.__xss)).toBeUndefined();
    await expect(page.locator('[data-queue-list] img, [data-queue-list] script')).toHaveCount(0);
  });

  test('განაცხადი: დამტკიცება და უარი მიზეზით', async ({ page }) => {
    const second = 'bbbbbbbb-0000-4000-8000-0000000000a4';
    const calls = await mockSupabase(page, { signedIn: true, db: liveDb(2, { 'rpc/staff_publishers': [publisher(), publisher({ id: second, name: 'Spam Corp', is_demo: false, created_at: ago(H) })] }) });
    await page.goto('/admin/#queue/publishers');
    await item(page, `publishers:${PUB}`).getByRole('button', { name: 'დამტკიცება' }).click();
    await expect.poll(() => rpc(calls, 'decide_publisher')).toEqual([{ p_id: PUB, p_verdict: 'approved', p_reason: '' }]);
    await expect(page.locator(`[data-queue-done="publishers:${PUB}"]`)).toContainText('დამტკიცდა · გამომცემლის განაცხადი: Demo Pixelharbor');
    await expect(chip(page, 'publishers')).toHaveText('გამომცემლის განაცხადი1');

    const spam = item(page, `publishers:${second}`);
    await spam.getByRole('button', { name: 'უარი მიზეზით' }).click();
    const why = spam.getByLabel('უარის მიზეზი');
    await expect(why).toBeFocused();
    await why.fill('ა');
    await why.press('Enter');
    await expect(spam.locator('.msg.err')).toContainText('3 სიმბოლოდან');
    expect(rpc(calls, 'decide_publisher')).toHaveLength(1);
    await why.fill('საიტი არ მუშაობს');
    await spam.getByRole('button', { name: 'უარი მიზეზით' }).click();
    await expect.poll(() => rpc(calls, 'decide_publisher')[1]).toEqual({ p_id: second, p_verdict: 'rejected', p_reason: 'საიტი არ მუშაობს' });
    await expect(page.locator(`[data-queue-done="publishers:${second}"]`)).toContainText('უარყოფილია');
    await expect(page.locator('[data-queue-left]')).toHaveText('1'); // pitch რჩება
  });

  test('pitch-ის ბარათი: თამაში, ჟანრი, პლატფორმა, სტადია, ავტორი, ფაილები, დამთხვევები', async ({ page }) => {
    const calls = await mockSupabase(page, { signedIn: true, db: db(2) });
    await page.goto('/admin/#queue/pitches');
    const card = item(page, `pitches:${X1}`);
    await expect(card.locator('.q-kind')).toHaveText('pitch გამომცემლებთან');
    await expect(card.locator('[data-q-who]')).toHaveAttribute('href', /\/games\/hellven\/$/);
    await expect(card.locator('[data-q-facts] > *')).toHaveText(['თავსატეხი, სიმულაცია · PC, Mobile · დემო', /^სტუდია: /, 'ავტორი: გეიმერი']);
    await expect(card.locator('[data-q-facts] a')).toHaveAttribute('href', /\/profile\/\?u=gamer_one$/);
    await expect(card.locator('[data-q-chips] li')).toHaveText(['დაფინანსება', 'მარკეტინგი']);
    await expect(card.locator('[data-q-file]')).toHaveText(['▤deck', '▶ტრეილერი', '⛓ბილდი']);
    await expect(card.locator('[data-q-file="trailer"]')).toHaveAttribute('href', 'https://www.youtube.com/watch?v=abc');
    await expect(card.locator('[data-q-file="build"]')).toHaveAttribute('rel', /noopener/);
    await expect(card.locator('[data-q-matches] .q-crit-label')).toHaveText('ემთხვევა 3 გამომცემელს; ზედმეტის მოხსნა შეგიძლია:');
    await expect(card.locator('[data-q-match] b')).toHaveText(['Demo Mtsvane Kva Games', 'Quietfox Publishing', 'Orbit Pear Mobile']);
    // ბაზაში უკვე მოხსნილი მოხსნილად ჩანს.
    await expect(card.locator(`[data-q-exclude="${M3}"]`)).toHaveAttribute('aria-pressed', 'true');
    await expect(card.locator(`[data-q-exclude="${M3}"]`)).toHaveAccessibleName('Orbit Pear Mobile: სიიდან მოხსნა');
    await expect(card.locator(`[data-q-match="${M3}"] small`)).toHaveText('მეილით · მოხსნილია');
    await expect(card.getByRole('button', { name: 'დამტკიცება და გაგზავნა' })).toBeVisible();
    await expect(card.getByRole('button', { name: 'დაბრუნება შენიშვნით' })).toBeVisible();

    // deck პირადია: ბმული დაჭერისას იქმნება და ახალ ჩანართში იხსნება.
    // ახალი ჩანართი გვერდის ყალბ Supabase-ს ვერ ხედავს: ფაილს კონტექსტის დონეზე ვპასუხობთ.
    await page.context().route('**/storage/v1/object/sign/**', (route) => route.fulfill({ status: 200, contentType: 'text/plain', body: 'deck' }));
    const popup = page.waitForEvent('popup');
    await card.locator('[data-q-file="deck"]').click();
    const tab = await popup;
    await tab.waitForURL(/token=test-token/);
    expect(tab.url()).toContain(`/storage/v1/object/sign/pitch-decks/${DECK}?token=test-token`);
    expect(calls.filter((c) => c.storage === 'sign').map((c) => c.path)).toEqual([`pitch-decks/${DECK}`]);
  });

  test('pitch: ✕ გამომცემელს ხსნის, ↺ აბრუნებს; დამტკიცება მოხსნილებს აგზავნის', async ({ page }) => {
    const calls = await mockSupabase(page, { signedIn: true, db: liveDb(2) });
    await page.goto('/admin/#queue/pitches');
    const card = item(page, `pitches:${X1}`);
    const x1 = card.locator(`[data-q-exclude="${M1}"]`);
    await expect(x1).toHaveAttribute('aria-pressed', 'false');
    await x1.click();
    await expect(x1).toHaveAttribute('aria-pressed', 'true');
    await expect(x1).toHaveText('↺');
    await expect(card.locator(`[data-q-match="${M1}"]`)).toHaveClass(/off/);
    await expect(card.locator('[data-q-left]')).toContainText('მოხსნილია: 2');
    await card.locator(`[data-q-exclude="${M3}"]`).click(); // ბაზაში მოხსნილი ბრუნდება
    await expect(card.locator(`[data-q-exclude="${M3}"]`)).toHaveAttribute('aria-pressed', 'false');
    await card.getByRole('button', { name: 'დამტკიცება და გაგზავნა' }).click();
    await expect.poll(() => rpc(calls, 'decide_pitch')).toEqual([{ p_id: X1, p_verdict: 'approved', p_note: '', p_exclude: [M1] }]);
    await expect(page.locator(`[data-queue-done="pitches:${X1}"]`)).toContainText('დამტკიცდა, გაეგზავნა 1 გამომცემელს · pitch გამომცემლებთან: Hellven');
    await expect(chip(page, 'pitches')).toHaveText('pitch გამომცემლებს0');
  });

  test('pitch: დაბრუნება შენიშვნით', async ({ page }) => {
    const calls = await mockSupabase(page, { signedIn: true, db: liveDb(2) });
    await page.goto('/admin/#queue/pitches');
    const card = item(page, `pitches:${X1}`);
    await card.getByRole('button', { name: 'დაბრუნება შენიშვნით' }).click();
    const note = card.getByRole('textbox', { name: 'შენიშვნა დეველოპერს' });
    await expect(note).toBeFocused();
    await expect(note).toHaveAttribute('maxlength', '600');
    await expect(note).toHaveAttribute('placeholder', /deck ძველ ბილდზეა/);
    await card.getByRole('button', { name: 'დაბრუნება შენიშვნით' }).click();
    await expect(card.locator('.msg.err')).toContainText('ჩაწერე შენიშვნა');
    expect(rpc(calls, 'decide_pitch')).toEqual([]);
    await card.getByRole('button', { name: 'გაუქმება' }).click();
    await expect(card.getByRole('button', { name: 'დაბრუნება შენიშვნით' })).toBeFocused();
    await card.getByRole('button', { name: 'დაბრუნება შენიშვნით' }).click();
    await note.fill('deck ძველ ბილდზეა,\nგანაახლე');
    await card.getByRole('button', { name: 'დაბრუნება შენიშვნით' }).click();
    await expect.poll(() => rpc(calls, 'decide_pitch')).toEqual([{ p_id: X1, p_verdict: 'returned', p_note: 'deck ძველ ბილდზეა,\nგანაახლე', p_exclude: [] }]);
    await expect(page.locator(`[data-queue-done="pitches:${X1}"]`)).toContainText('დაბრუნდა შენიშვნით');
  });

  test('საკუთარ pitch-ზე ღილაკები არ ჩანს; ბაზის უარი ბარათზე ჩანს', async ({ page }) => {
    await mockSupabase(page, { signedIn: true, db: db(2, { 'rpc/staff_pitches': [pitch({ user_id: USER.id })] }), fail: { 'rpc/decide_publisher': { status: 400, code: 'P0001', message: 'not yourself' } } });
    await page.goto('/admin/#queue');
    const own = item(page, `pitches:${X1}`);
    await expect(own.locator('[data-q-self]')).toHaveText('საკუთარ pitch-ს სხვა ადმინი განიხილავს.');
    await expect(own.getByRole('button', { name: 'დამტკიცება და გაგზავნა' })).toHaveCount(0);
    const card = item(page, `publishers:${PUB}`);
    await card.getByRole('button', { name: 'დამტკიცება' }).click();
    await expect(card.locator('.msg.err')).toHaveText('საკუთარ თავზე ეს მოქმედება არ შეიძლება.');
    await expect(page.locator('[data-queue-done]')).toHaveCount(0);
  });

  test('სუპერ ადმინი საკუთარ pitch-სა და განაცხადს თვითონ წყვეტს; ჟურნალში ცალკე ჩანს', async ({ page }) => {
    const d = liveDb(3, {
      'rpc/staff_pitches': [pitch({ user_id: USER.id })],
      'rpc/staff_publishers': [publisher({ owner_id: USER.id, owner_username: 'tester', delivery: 'account' })],
    });
    d.mod_log = [{ id: 9, actor_id: USER.id, action: 'pitch_approve', target_user: USER.id, detail: { pitch: X1, game: 'hellven', count: 1, excluded: 0, self: true }, created_at: '2026-12-03T10:00:00Z' }];
    const calls = await mockSupabase(page, { signedIn: true, db: d });
    await page.goto('/admin/#queue');
    const own = item(page, `pitches:${X1}`);
    await expect(own.locator('[data-q-self-ok]')).toHaveText('საკუთარი განაცხადია. სუპერ ადმინი თვითონ წყვეტს; ჟურნალში ცალკე აღინიშნება.');
    await expect(own.locator('[data-q-self]')).toHaveCount(0);
    const pub = item(page, `publishers:${PUB}`);
    await expect(pub.locator('[data-q-self-ok]')).toHaveText('საკუთარი განაცხადია. სუპერ ადმინი თვითონ წყვეტს; ჟურნალში ცალკე აღინიშნება.');
    await expect(pub.getByRole('button', { name: 'დამტკიცება' })).toBeVisible();
    await own.getByRole('button', { name: 'დამტკიცება და გაგზავნა' }).click();
    await expect.poll(() => rpc(calls, 'decide_pitch').map((b) => b.p_verdict)).toEqual(['approved']);
    await expect(page.locator(`[data-queue-done="pitches:${X1}"]`)).toBeVisible();
    await page.goto('/admin/#log');
    await expect(page.locator('[data-log] [data-log-row="pitch_approve"]').first()).toContainText('— საკუთარი განაცხადი');
  });

  test('ვერ ჩატვირთული სია ნულად არ ჩანს', async ({ page }) => {
    await mockSupabase(page, { signedIn: true, db: db(2), fail: { 'rpc/staff_pitches': { status: 500, message: 'boom' } } });
    await page.goto('/admin/#queue');
    await expect(page.locator('[data-queue-failed]')).toHaveText('ვერ ჩაიტვირთა: pitch გამომცემლებს. განაახლე გვერდი.');
    await expect(item(page, `publishers:${PUB}`)).toBeVisible();
  });

  test('მოდერატორი ამ ტიპებს ვერ ხედავს და ბაზას არ ეკითხება', async ({ page }) => {
    const calls = await mockSupabase(page, { signedIn: true, db: db(1) });
    await page.goto('/admin/#queue/pitches');
    await expect(page.locator('[data-queue-kind]')).toHaveText(['ყველა0', 'შეტყობინებები0', '„მაქვს ეს თამაში“0', 'ტესტის ანგარიშები0']);
    await expect(page.locator('[data-waiting-row="publishers"]')).toHaveCount(0);
    await expect(page.getByRole('navigation', { name: 'გუნდის მენიუ' }).getByRole('link', { name: 'გამომცემლები' })).toBeHidden();
    for (const name of ['staff_publishers', 'staff_pitches']) expect(rpc(calls, name)).toHaveLength(0);
  });

  test('გამომცემლების სია: სტატუსი, შეჩერება მიზეზით, აღდგენა', async ({ page }) => {
    const calls = await mockSupabase(page, { signedIn: true, db: liveDb(2) });
    await page.goto('/admin/');
    await page.getByRole('navigation', { name: 'გუნდის მენიუ' }).getByRole('link', { name: 'გამომცემლები' }).click();
    await expect(page).toHaveURL(/\/admin\/#publishers$/);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('გამომცემლები');
    await expect(page.locator('[data-pub]')).toHaveCount(3);
    expect(await page.locator('[data-pub]').evaluateAll((els) => els.map((e) => e.dataset.pubStatus))).toEqual(['pending', 'approved', 'paused']);
    await expect(page.locator('[data-pub-sum]')).toHaveText('სულ 3 · განსახილველი 1 · დამტკიცებული 1 · შეჩერებული 1 · უარყოფილი (30 დღე) 0');
    await expect(page.locator(`[data-pub="${PUB}"]`).getByRole('link', { name: 'რიგში განხილვა' })).toHaveAttribute('href', '#queue/publishers');
    const ok = page.locator(`[data-pub="${PUB2}"]`);
    await expect(ok.locator('[data-pub-state]')).toHaveText('დამტკიცებულია');
    await expect(ok).toContainText('იღებს pitch-ებს');
    await expect(ok).toContainText('ანგარიშით: @qf · მიუვიდა: 3');
    await expect(page.locator(`[data-pub="${PUB3}"]`)).toContainText('მიზეზი: დემო ჩანაწერი');

    await ok.getByRole('button', { name: 'შეჩერება' }).click();
    const why = ok.getByLabel(/შეჩერების მიზეზი/);
    await expect(why).toBeFocused();
    await why.fill('ა');
    await why.press('Enter');
    await expect(ok.locator('.msg.err')).toContainText('3 სიმბოლოდან');
    await why.fill('მეილი აღარ მუშაობს');
    await why.press('Enter');
    await expect.poll(() => rpc(calls, 'decide_publisher')).toEqual([{ p_id: PUB2, p_verdict: 'paused', p_reason: 'მეილი აღარ მუშაობს' }]);
    await expect(page.locator(`[data-pub="${PUB2}"] [data-pub-state]`)).toHaveText('შეჩერებულია გუნდის მიერ');

    await page.locator(`[data-pub="${PUB3}"]`).getByRole('button', { name: 'აღდგენა' }).click();
    await expect.poll(() => rpc(calls, 'decide_publisher')[1]).toEqual({ p_id: PUB3, p_verdict: 'approved', p_reason: '' });
    await expect(page.locator(`[data-pub="${PUB3}"] [data-pub-state]`)).toHaveText('დამტკიცებულია');
    await noOverflow(page);
  });

  test('ჟურნალი: გამომცემლის და pitch-ის მოქმედებები სახელით', async ({ page }) => {
    await mockSupabase(page, { signedIn: true, db: db(2) });
    await page.goto('/admin/#log');
    await expect(page.locator('[data-log-row]')).toHaveText([
      /ტესტერი — დაამტკიცა pitch: გეიმერი — hellven, გაეგზავნა 2$/,
      /ტესტერი — შეაჩერა გამომცემელი: Demo Old — Demo Old — მიზეზი: დემო ჩანაწერი$/,
      /ტესტერი — დაამტკიცა გამომცემელი: Quietfox Publishing — Quietfox Publishing$/,
    ]);
  });

  test('375px: ბარათები ეკრანში ეტევა', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 800 });
    await mockSupabase(page, { signedIn: true, db: db(2) });
    await page.goto('/admin/#queue');
    await expect(page.locator('[data-queue-item]')).toHaveCount(2);
    await noOverflow(page);
    const x = item(page, `pitches:${X1}`).locator(`[data-q-exclude="${M1}"]`);
    const box = await x.boundingBox();
    expect(box.width).toBeGreaterThanOrEqual(44);
    expect(box.height).toBeGreaterThanOrEqual(44);
    await item(page, `pitches:${X1}`).getByRole('button', { name: 'დაბრუნება შენიშვნით' }).click();
    await noOverflow(page);
    await page.goto('/admin/#publishers');
    await expect(page.locator('[data-pub]')).toHaveCount(3);
    await noOverflow(page);
  });
});

test.describe('გუნდის გვერდი: პირადი ბმულები', () => {
  const inv = (over) => ({ id: 'bbbbbbbb-0000-4000-8000-0000000000f1', name: 'Realfox', email: 'pitch@realfox.example', country: 'PL', lang: 'en', state: 'open', by: 'tester',
    created_at: ago(H), expires_at: new Date(Date.now() + 30 * D).toISOString(), used_at: null, publisher: null, status: null, ...over });
  const TOKEN = 'cd'.repeat(32);

  test('შექმნა: შემოწმება, ბმული ჩანს, სია ახლდება; გაუქმება; ავტომატურის გამორთვა', async ({ page }) => {
    const d = db(2);
    const state = d['rpc/staff_publisher_invites'];
    const calls = await mockSupabase(page, { signedIn: true, db: { ...d,
      'rpc/create_publisher_invite': () => { state.invites = [inv(), inv({ id: 'bbbbbbbb-0000-4000-8000-0000000000f2', name: XSS, state: 'used', used_at: ago(D), publisher: 'Other' })]; return { token: TOKEN, expires_at: inv().expires_at, replaced: true }; },
      'rpc/cancel_publisher_invite': () => { state.invites[0].state = 'cancelled'; return null; },
      'rpc/set_invite_auto_approve': (b) => { state.auto = b.p_on; return null; } } });
    await page.goto('/admin/#publishers');
    const form = page.locator('[data-inv-form]');
    await form.getByRole('button', { name: 'შექმენი ბმული' }).click();
    await expect(page.locator('[data-inv-msg]')).toHaveText('ჩაწერე გამომცემლის სახელი.');
    await expect(form.getByLabel('გამომცემლის სახელი')).toBeFocused();
    await form.getByLabel('გამომცემლის სახელი').fill('Realfox');
    await form.getByLabel('მეილი, თუ იცი').fill('Pitch@Realfox.example');
    await form.getByLabel('ქვეყანა, თუ იცი').selectOption('PL');
    await form.getByRole('button', { name: 'შექმენი ბმული' }).click();
    await expect(page.locator('[data-inv-link]')).toHaveValue(new RegExp(`/en/publishers/join/\\?t=${TOKEN}$`));
    await expect(page.locator('[data-inv-msg]')).toContainText('ძველი ბმული გაუქმდა');
    expect(rpc(calls, 'create_publisher_invite')).toEqual([{ p: { name: 'Realfox', email: 'pitch@realfox.example', country: 'PL', lang: 'en', days: 30 } }]);
    await expect(page.locator('[data-inv-auto]')).toBeChecked();
    await expect(page.locator('[data-inv]')).toHaveCount(2);
    await expect(page.locator('[data-inv-state="used"]')).toContainText('დარეგისტრირდა როგორც Other');
    expect(await page.evaluate(() => window.__xss)).toBeUndefined();
    await noOverflow(page);
    await page.locator('[data-inv-cancel]').click();
    await expect(page.locator('[data-inv-state="cancelled"]')).toBeVisible();
    await expect(page.locator('[data-inv-cancel]')).toHaveCount(0);
    await page.locator('[data-inv-auto]').uncheck();
    await expect(page.locator('[data-inv-msg]')).toContainText('ჯერ შენს რიგში');
    expect(rpc(calls, 'set_invite_auto_approve')).toEqual([{ p_on: false }]);
  });

  test('დაკავებული მეილი: გასაგები შეცდომა, ბმული არ ჩანს', async ({ page }) => {
    await mockSupabase(page, { signedIn: true, db: db(2), fail: { 'rpc/create_publisher_invite': { status: 400, code: 'P0001', message: 'email in use' } } });
    await page.goto('/admin/#publishers');
    await page.locator('[data-inv-form]').getByLabel('გამომცემლის სახელი').fill('Realfox');
    await page.locator('[data-inv-make]').click();
    await expect(page.locator('[data-inv-msg]')).toHaveText('ეს მეილი სხვა გამომცემელს აქვს.');
    await expect(page.locator('[data-inv-new]')).toBeHidden();
  });
});
