// გუნდის გვერდი → რიგი: ყველაფერი, რაც გადაწყვეტილებას ელოდება, ერთ სიაში (src/lib/team.js, src/pages/admin.astro).
import { test, expect } from '@playwright/test';
import { mockSupabase, USER, OTHER, XSS } from './mock.js';

const P1 = 'aaaaaaaa-0000-4000-8000-0000000000a1'; // პოსტი
const C1 = 'aaaaaaaa-0000-4000-8000-0000000000c1'; // კომენტარი
const E1 = 'aaaaaaaa-0000-4000-8000-0000000000e1'; // ივენთი
const S1 = 'aaaaaaaa-0000-4000-8000-0000000000d1'; // სტუდიის მოთხოვნა
const K1 = 'aaaaaaaa-0000-4000-8000-0000000000b1'; // თამაშის ბარათი
const T1 = 'aaaaaaaa-0000-4000-8000-0000000000f1'; // ტესტი
const R1 = 'aaaaaaaa-0000-4000-8000-0000000000f2'; // ანგარიში
const R2 = 'aaaaaaaa-0000-4000-8000-0000000000f3'; // ჩემი ანგარიში

const ago = (ms) => new Date(Date.now() - ms).toISOString();
const H = 36e5;
const D = 24 * H;

const flaggedPost = (over = {}) => ({ kind: 'post', post_id: P1, comment_id: null, event_id: null, username: 'gamer_one', display_name: 'გეიმერი', title: 'სადავო პოსტი',
  excerpt: 'იყიდეთ იაფი გასაღებები', status: 'published', hidden_reason: null, flags: 2, reasons: ['სპამი', 'რეკლამაა'], at: ago(3 * D), ...over });
const flaggedComment = (over = {}) => flaggedPost({ kind: 'comment', comment_id: C1, title: 'სადავო პოსტი', excerpt: 'უხეში კომენტარი', flags: 1, reasons: ['შეურაცხყოფა'], at: ago(9 * H), ...over });
const hiddenPost = { kind: 'post', post_id: 'aaaaaaaa-0000-4000-8000-0000000000a9', comment_id: null, event_id: null, username: 'gamer_one', display_name: 'გეიმერი', title: 'ძველი',
  excerpt: 'x', status: 'hidden', hidden_reason: 'სპამი', flags: 0, reasons: null, at: ago(9 * D) };
const claim = (over = {}) => ({ user_id: OTHER.id, game_slug: 'hellven', note: 'steamcommunity.com/id/gamer', status: 'pending', created_at: ago(1 * D), ...over });
const event = (over = {}) => ({ id: E1, kind: 'jam', title: 'GGI Jam', organizer: 'GGI', place: 'თბილისი', starts_at: '2031-03-01T10:00:00Z', ends_at: null, about: 'ორდღიანი ჯემი',
  link: 'https://example.test/jam', open_books: true, status: 'pending', status_reason: null, username: 'gamer_one', display_name: 'გეიმერი', created_at: ago(5 * H), ...over });
const studioClaim = (over = {}) => ({ id: S1, user_id: OTHER.id, username: 'gamer_one', display_name: 'გეიმერი', studio_slug: 'anti-gaming-studio', note: 'ვარ სტუდიის დამფუძნებელი, ოფიციალური მეილით დავადასტურებ',
  status: 'pending', reason: null, created_at: ago(4 * D), decided_at: null, ...over });
const card = (over = {}) => ({ id: K1, user_id: OTHER.id, username: 'gamer_one', display_name: 'გეიმერი', studio_slug: 'anti-gaming-studio', game_slug: 'hellven', kind: 'edit',
  card: { name: 'Hellven', description: 'ახალი აღწერა ქართულად, საკმარისად გრძელი ტექსტი შემოწმებისთვის.', storeUrl: 'https://store.steampowered.com/app/1/' },
  cover: null, status: 'pending', reason: null, created_at: ago(6 * H), updated_at: ago(6 * H), decided_at: null, ...over });
const staffTest = (over = {}) => ({ id: T1, game_slug: 'hellven', build_url: 'https://example.itch.io/hellven-demo', focus: 'შეამოწმე პირველი დონე', platforms: 'Windows', status: 'open',
  closes_at: '2031-03-10T19:59:59Z', created_at: '2026-12-01T10:00:00Z', closed_at: null, fresh: 1, useful: 1, rejected: 0, ...over });
const report = (over = {}) => ({ id: R1, user_id: OTHER.id, username: 'gamer_one', display_name: 'გეიმერი', device: 'Windows 11, GTX 1650', minutes: 45, liked: 'ვიზუალი',
  problems: 'მეორე დონეზე კარი არ იღება', ideas: 'რუკა დაამატეთ', status: 'new', created_at: ago(2 * D), updated_at: ago(2 * D), ...over });

const db = (rank, over = {}) => ({
  'rpc/my_rank': rank, reviews: [], 'rpc/staff_users': [],
  profiles: [{ id: OTHER.id, username: 'gamer_one', display_name: 'გეიმერი' }, { id: USER.id, username: 'tester', display_name: 'ტესტერი' }],
  mod_log: [
    { id: 1, actor_id: USER.id, action: 'points', target_user: OTHER.id, detail: { points: 40, reason: 'ტურნირი' }, created_at: '2026-12-02T10:00:00Z' },
  ],
  'rpc/staff_content': [flaggedPost(), flaggedComment(), hiddenPost],
  game_claims: [claim()],
  'rpc/staff_events': [event()],
  'rpc/staff_studio_claims': [studioClaim()],
  'rpc/staff_cards': [card()],
  'rpc/staff_publishers': [], 'rpc/staff_pitches': [], // გამომცემლების ტიპები: tests/e2e/admin-publishers.spec.js
  'rpc/staff_playtests': [staffTest()],
  'rpc/staff_reports': [report(), report({ id: 'aaaaaaaa-0000-4000-8000-0000000000f9', status: 'useful', problems: 'უკვე შეფასებული' })],
  ...over,
});
// ბაზა, რომელიც გადაწყვეტილებას იმახსოვრებს: გადაწყვეტილი ჩანაწერი სიიდან ქრება, როგორც ნამდვილ ბაზაში.
// (უცვლელ ნიმუშზე სია თავიდან წაკითხვისას ჩანაწერს ისევ დააბრუნებდა და ბარათიც დაბრუნდებოდა: ეს სწორი ქცევაა.)
function liveDb(rank, over = {}) {
  const d = db(rank, over);
  const drop = (key, gone) => { const list = d[key]; for (let i = list.length - 1; i >= 0; i -= 1) if (gone(list[i])) list.splice(i, 1); return null; };
  return {
    ...d,
    'rpc/dismiss_flags': (b) => drop('rpc/staff_content', (r) => (b.p_post ? r.kind === 'post' && r.post_id === b.p_post : r.comment_id === b.p_comment)),
    'rpc/moderate_post': (b) => drop('rpc/staff_content', (r) => r.kind === 'post' && r.post_id === b.pid),
    'rpc/moderate_comment': (b) => drop('rpc/staff_content', (r) => r.comment_id === b.cid),
    'rpc/decide_claim': (b) => drop('game_claims', (r) => r.user_id === b.target && r.game_slug === b.slug),
    'rpc/decide_event': (b) => drop('rpc/staff_events', (r) => r.id === b.eid),
    'rpc/decide_studio_claim': (b) => drop('rpc/staff_studio_claims', (r) => r.id === b.cid),
    'rpc/decide_card': (b) => drop('rpc/staff_cards', (r) => r.id === b.sid),
    'rpc/decide_report': (b) => drop('rpc/staff_reports', (r) => r.id === b.rid),
  };
}
const rpc = (calls, name) => calls.filter((c) => c.table === `rpc/${name}`).map((c) => c.body);
const item = (page, key) => page.locator(`[data-queue-item="${key}"]`);
const kinds = (page) => page.locator('[data-queue-list] > [data-kind]').evaluateAll((els) => els.map((e) => e.dataset.kind));
const chip = (page, id) => page.locator(`[data-queue-kind="${id}"]`);
const noOverflow = async (page) => expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);

test.describe('გუნდის გვერდი: რიგი', () => {
  test('ადმინი: ექვსივე ტიპი ერთ სიაშია, ჯერ ყველაზე ძველი; ფილტრი რიცხვებით', async ({ page }) => {
    await mockSupabase(page, { signedIn: true, db: db(2) });
    await page.goto('/admin/#queue');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('რიგი');
    await expect(page.locator('[data-view-kicker]')).toHaveText('/// მოდერაცია');
    await expect(page.locator('[data-queue-left]')).toHaveText('7');
    // 4 დღე, 3 დღე, 2 დღე, 1 დღე, 9 სთ, 6 სთ, 5 სთ
    expect(await kinds(page)).toEqual(['developers', 'posts', 'playtests', 'claims', 'posts', 'cards', 'events']);
    await expect(page.locator('[data-queue-kind]')).toHaveText(['ყველა7', 'შეტყობინებები2', '„მაქვს ეს თამაში“1', 'ივენთები1', 'დეველოპერები1', 'თამაშის ბარათები1', 'ტესტის ანგარიშები1', 'გამომცემლის განაცხადი0', 'pitch გამომცემლებს0']);
    await expect(chip(page, 'all')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByRole('navigation', { name: 'გუნდის მენიუ' }).locator('[data-badge="all"]')).toHaveText('7');
    await expect(page.locator('[data-queue-hidden]')).toHaveText('დამალული ნაწერები (1)');

    // ძველი მოლოდინი გამოკვეთილია.
    await expect(item(page, `developers:${S1}`).locator('[data-q-age]')).toHaveText('ელოდება 4 დღე');
    await expect(item(page, `developers:${S1}`).locator('[data-q-age]')).toHaveClass(/old/);
    await expect(item(page, `events:${E1}`).locator('[data-q-age]')).toHaveText('ელოდება 5 სთ');
    await expect(item(page, `events:${E1}`).locator('[data-q-age]')).not.toHaveClass(/old/);

    await chip(page, 'posts').click();
    await expect(page).toHaveURL(/\/admin\/#queue\/posts$/);
    await expect(chip(page, 'posts')).toHaveAttribute('aria-pressed', 'true');
    await expect(chip(page, 'posts')).toBeFocused();
    expect(await kinds(page)).toEqual(['posts', 'posts']);
    await expect(page.locator('[data-queue-left]')).toHaveText('7'); // ჯამი ფილტრზე არ არის დამოკიდებული
    await chip(page, 'all').click();
    await expect(page).toHaveURL(/\/admin\/#queue$/);
    await expect(page.locator('[data-queue-item]')).toHaveCount(7);
    await noOverflow(page);
  });

  test('ბარათზე ჩანს ვინ, სად და რა; ტექსტი კოდად არ სრულდება', async ({ page }) => {
    await mockSupabase(page, { signedIn: true, db: db(2, {
      'rpc/staff_content': [flaggedPost({ title: XSS, excerpt: XSS, reasons: [XSS, 'რეკლამაა'] })],
      game_claims: [claim({ note: XSS }), claim({ game_slug: 'sunrise', note: '', created_at: ago(2 * H) })],
    }) });
    await page.goto('/admin/#queue');
    const post = item(page, `posts:${P1}`);
    await expect(post.locator('.q-kind')).toHaveText('პოსტი');
    await expect(post.locator('[data-q-who]')).toHaveText('გეიმერი');
    await expect(post.locator('[data-q-who]')).toHaveAttribute('href', /\/profile\/\?u=gamer_one$/);
    await expect(post.locator('[data-q-where]')).toHaveText(XSS);
    await expect(post.locator('[data-q-where]')).toHaveAttribute('href', new RegExp(`/posts/view/\\?id=${P1}$`));
    await expect(post.locator('[data-q-body]')).toHaveText(XSS);
    await expect(post.locator('[data-q-flags] strong')).toHaveText('შეტყობინება: 2');
    await expect(post.locator('[data-q-flags] li')).toHaveText([XSS, 'რეკლამაა']);

    const own = item(page, `claims:${OTHER.id}:hellven`);
    await expect(own.locator('.q-kind')).toHaveText('„მაქვს ეს თამაში“');
    await expect(own.locator('[data-q-where]')).toHaveAttribute('href', /\/games\/hellven\/$/);
    await expect(own.locator('[data-q-body]')).toHaveText(XSS);
    await expect(item(page, `claims:${OTHER.id}:sunrise`).locator('[data-q-body]')).toHaveText('მტკიცებულება არ არის მითითებული.');

    const ev = item(page, `events:${E1}`);
    await expect(ev.locator('.q-tag')).toHaveText([/.+/, 'ანგარიშს დაჰპირდა']);
    await expect(ev.locator('[data-q-where]')).toHaveAttribute('href', new RegExp(`/events/view/\\?id=${E1}$`));
    await expect(ev.locator('.q-meta')).toContainText('GGI · ');
    await expect(ev.locator('.q-meta')).toContainText('თბილისი');
    await expect(ev.locator('.q-note')).toHaveText('https://example.test/jam'); // ბმული ტექსტად: გადასვლამდე ჯერ ნახე
    await expect(ev.locator('.q-note a')).toHaveCount(0);

    const dev = item(page, `developers:${S1}`);
    await expect(dev.locator('.q-kind')).toHaveText('დეველოპერის მოთხოვნა');
    await expect(dev.locator('[data-q-where]')).toHaveAttribute('href', /\/studios\/anti-gaming-studio\/$/);
    await expect(dev.locator('.q-meta')).toContainText('თამაშები (');

    const game = item(page, `cards:${K1}`);
    await expect(game.locator('.q-tag')).toHaveText(['შესწორება']);
    await expect(game.locator('.q-meta')).toContainText('/games/hellven/');
    await expect(game.locator('[data-q-body]')).toContainText('ყდა არ იცვლება.');
    await expect(game.locator('[data-q-diff] li').first()).toContainText('→');
    await expect(game.locator('[data-q-link]')).toHaveAttribute('href', 'https://store.steampowered.com/app/1/');
    await expect(game.locator('[data-q-link]')).toHaveAttribute('rel', /noopener/);
    await expect(game.locator('.q-note')).toContainText('ღილაკზე დაიწერება: Steam');

    const rep = item(page, `playtests:${R1}`);
    await expect(rep.locator('.q-kind')).toHaveText('ტესტის ანგარიში');
    await expect(rep.locator('[data-q-where]')).toHaveAttribute('href', /\/games\/hellven\/#playtest$/);
    await expect(rep.locator('.q-meta')).toContainText('Windows 11, GTX 1650 · ');
    await expect(rep.locator('[data-q-body] dt')).toHaveText(['რა გაფუჭდა ან გაუგებარი იყო', 'რა მოეწონა', 'რას შეცვლიდა']);
    await expect(rep.locator('[data-q-body] dd').first()).toHaveText('მეორე დონეზე კარი არ იღება');
    await expect(page.locator('[data-queue-list]')).not.toContainText('უკვე შეფასებული'); // შეფასებული ანგარიში რიგში არ არის

    expect(await page.evaluate(() => window.__xss)).toBeUndefined();
    await expect(page.locator('[data-queue-list] img, [data-queue-list] script')).toHaveCount(0);
    await noOverflow(page);
  });

  test('„რჩება“ შეტყობინებებს ხურავს; ბარათის ადგილას შედეგი ჩნდება და რიცხვები მცირდება', async ({ page }) => {
    const calls = await mockSupabase(page, { signedIn: true, db: liveDb(2, { 'rpc/staff_content': [flaggedPost(), flaggedComment()] }) });
    await page.goto('/admin/#queue/posts');
    await expect(page.locator('[data-queue-item]')).toHaveCount(2);
    await item(page, `posts:${P1}`).getByRole('button', { name: 'რჩება' }).click();
    await expect.poll(() => rpc(calls, 'dismiss_flags')).toEqual([{ p_post: P1, p_comment: null }]);
    const done = page.locator(`[data-queue-done="posts:${P1}"]`);
    await expect(done).toHaveText('რჩება, შეტყობინებები დაიხურა · პოსტი: სადავო პოსტიჩაიწერა ჟურნალში');
    await expect(item(page, `posts:${P1}`)).toHaveCount(0);
    await expect(page.locator('[data-queue-left]')).toHaveText('6');
    await expect(chip(page, 'posts')).toHaveText('შეტყობინებები1');
    await expect(page.getByRole('navigation', { name: 'გუნდის მენიუ' }).locator('[data-badge="all"]')).toHaveText('6');
    // შედეგი თავის ადგილას რჩება (ძველი ზემოთ), სიის თავიდან წაკითხვის შემდეგაც.
    expect(await page.locator('[data-queue-list] > *').evaluateAll((els) => els.map((e) => (e.dataset.queueDone ? 'done' : e.dataset.queueItem)))).toEqual(['done', `posts:${C1}`]);

    await item(page, `posts:${C1}`).getByRole('button', { name: 'რჩება' }).click();
    await expect.poll(() => rpc(calls, 'dismiss_flags')[1]).toEqual({ p_post: null, p_comment: C1 });
    await expect(page.locator(`[data-queue-done="posts:${C1}"]`)).toContainText('რჩება, შეტყობინება დაიხურა · კომენტარი');
    await expect(chip(page, 'posts')).toHaveText('შეტყობინებები0');
  });

  test('„დამალვა“ ჯერ მიზეზს კითხულობს: მოკლე მიზეზი არ იგზავნება, „გაუქმება“ ღილაკებს აბრუნებს', async ({ page }) => {
    const calls = await mockSupabase(page, { signedIn: true, db: liveDb(2) });
    await page.goto('/admin/#queue');
    const post = item(page, `posts:${P1}`);
    await post.getByRole('button', { name: 'დამალვა' }).click();
    const why = post.getByLabel('დამალვის მიზეზი (ავტორი დაინახავს)');
    await expect(why).toBeFocused();
    await expect(why).toHaveAttribute('maxlength', '300');
    await expect(post.getByRole('button', { name: 'რჩება' })).toHaveCount(0);
    await why.fill('ა');
    await why.press('Enter');
    await expect(post.locator('.msg.err')).toContainText('მიზეზი სჭირდება');
    expect(rpc(calls, 'moderate_post')).toEqual([]);

    await post.getByRole('button', { name: 'გაუქმება' }).click();
    await expect(post.getByRole('button', { name: 'დამალვა' })).toBeFocused();
    await expect(post.locator('.msg')).toHaveText('');
    await expect(post.getByRole('button', { name: 'რჩება' })).toBeVisible();

    await post.getByRole('button', { name: 'დამალვა' }).click();
    await post.getByLabel('დამალვის მიზეზი (ავტორი დაინახავს)').fill('  სპამი და რეკლამა  ');
    await post.getByRole('button', { name: 'დამალვა' }).click();
    await expect.poll(() => rpc(calls, 'moderate_post')).toEqual([{ pid: P1, hide: true, reason: 'სპამი და რეკლამა' }]);
    await expect(page.locator(`[data-queue-done="posts:${P1}"]`)).toContainText('დაიმალა · პოსტი: სადავო პოსტი');

    const com = item(page, `posts:${C1}`);
    await com.getByRole('button', { name: 'დამალვა' }).click();
    await com.getByLabel('დამალვის მიზეზი (ავტორი დაინახავს)').fill('შეურაცხყოფა');
    await com.getByLabel('დამალვის მიზეზი (ავტორი დაინახავს)').press('Enter');
    await expect.poll(() => rpc(calls, 'moderate_comment')).toEqual([{ cid: C1, hide: true, reason: 'შეურაცხყოფა' }]);
  });

  test('დაწყებული მიზეზი არ იკარგება, როცა სხვა ბარათზე გადაწყვეტილებას იღებ', async ({ page }) => {
    await mockSupabase(page, { signedIn: true, db: liveDb(2) });
    await page.goto('/admin/#queue');
    const post = item(page, `posts:${P1}`);
    await post.getByRole('button', { name: 'დამალვა' }).click();
    await post.getByLabel('დამალვის მიზეზი (ავტორი დაინახავს)').fill('ნახევრად დაწერილი');
    await item(page, `claims:${OTHER.id}:hellven`).getByRole('button', { name: 'დადასტურება' }).click();
    await expect(page.locator(`[data-queue-done="claims:${OTHER.id}:hellven"]`)).toBeVisible();
    await expect(post.getByLabel('დამალვის მიზეზი (ავტორი დაინახავს)')).toHaveValue('ნახევრად დაწერილი');
  });

  test('„მაქვს ეს თამაში“: დადასტურება და უარყოფა ერთი დაჭერით; საკუთარს ვერ ეხება', async ({ page }) => {
    const calls = await mockSupabase(page, { signedIn: true, db: liveDb(1, {
      game_claims: [claim(), claim({ game_slug: 'sunrise', created_at: ago(3 * H) }), claim({ user_id: USER.id, game_slug: 'they', note: 'ჩემი', created_at: ago(2 * H) })],
    }) });
    await page.goto('/admin/#queue/claims');
    await expect(page.locator('[data-queue-item]')).toHaveCount(3);
    const mine = item(page, `claims:${USER.id}:they`);
    await expect(mine.locator('[data-q-self]')).toHaveText('საკუთარ განაცხადს სხვა მოდერატორი განიხილავს.');
    await expect(mine.getByRole('button')).toHaveCount(0);
    await item(page, `claims:${OTHER.id}:hellven`).getByRole('button', { name: 'დადასტურება' }).click();
    await expect.poll(() => rpc(calls, 'decide_claim')).toEqual([{ target: OTHER.id, slug: 'hellven', ok: true }]);
    await expect(page.locator(`[data-queue-done="claims:${OTHER.id}:hellven"]`)).toContainText('დადასტურდა · „მაქვს ეს თამაში“: ');
    await item(page, `claims:${OTHER.id}:sunrise`).getByRole('button', { name: 'უარყოფა' }).click();
    await expect.poll(() => rpc(calls, 'decide_claim')[1]).toEqual({ target: OTHER.id, slug: 'sunrise', ok: false });
    await expect(page.locator(`[data-queue-done="claims:${OTHER.id}:sunrise"]`)).toContainText('უარყოფილია');
  });

  test('ივენთი, დეველოპერი და ბარათი: დამტკიცება; უარს მიზეზი სჭირდება', async ({ page }) => {
    const calls = await mockSupabase(page, { signedIn: true, db: liveDb(2, { 'rpc/staff_cards': [card(), card({ id: 'aaaaaaaa-0000-4000-8000-0000000000b2', game_slug: 'new-game', kind: 'new', card: { name: 'New Game' }, created_at: ago(1 * H) })] }) });
    await page.goto('/admin/#queue');
    await item(page, `events:${E1}`).getByRole('button', { name: 'გამოქვეყნება' }).click();
    await expect.poll(() => rpc(calls, 'decide_event')).toEqual([{ eid: E1, p_status: 'published', reason: null }]);
    await expect(page.locator(`[data-queue-done="events:${E1}"]`)).toContainText('გამოქვეყნდა · ივენთი: GGI Jam');

    const dev = item(page, `developers:${S1}`);
    await dev.getByRole('button', { name: 'უარყოფა' }).click();
    await dev.getByLabel('უარის მიზეზი (წევრი დაინახავს)').fill('ა');
    await dev.getByRole('button', { name: 'უარყოფა' }).click();
    await expect(dev.locator('.msg.err')).toContainText('ჩაწერე მიზეზი');
    expect(rpc(calls, 'decide_studio_claim')).toEqual([]);
    await dev.getByLabel('უარის მიზეზი (წევრი დაინახავს)').fill('მტკიცებულება არ არის საკმარისი');
    await dev.getByRole('button', { name: 'უარყოფა' }).click();
    await expect.poll(() => rpc(calls, 'decide_studio_claim')).toEqual([{ cid: S1, verdict: 'rejected', p_reason: 'მტკიცებულება არ არის საკმარისი' }]);

    const before = rpc(calls, 'sync_catalog').length;
    await item(page, `cards:${K1}`).getByRole('button', { name: 'დამტკიცება' }).click();
    await expect.poll(() => rpc(calls, 'decide_card')).toEqual([{ sid: K1, verdict: 'approved', p_reason: '' }]);
    expect(rpc(calls, 'sync_catalog').length).toBeGreaterThan(before); // დამტკიცებამდე თამაშების სია ბაზას ეგზავნება
    await expect(page.locator(`[data-queue-done="cards:${K1}"]`)).toContainText('დამტკიცდა · თამაშის ბარათი: Hellven');

    const fresh = item(page, 'cards:aaaaaaaa-0000-4000-8000-0000000000b2');
    await expect(fresh.locator('.q-tag')).toHaveText(['ახალი თამაში']);
    await expect(fresh.locator('a[data-q-where]')).toHaveCount(0); // ახალ თამაშს გვერდი ჯერ არ აქვს
    await fresh.getByRole('button', { name: 'უარყოფა' }).click();
    await fresh.getByLabel('უარის მიზეზი (დეველოპერი დაინახავს)').fill('აღწერა არასრულია');
    await fresh.getByLabel('უარის მიზეზი (დეველოპერი დაინახავს)').press('Enter');
    await expect.poll(() => rpc(calls, 'decide_card')[1]).toEqual({ sid: 'aaaaaaaa-0000-4000-8000-0000000000b2', verdict: 'rejected', p_reason: 'აღწერა არასრულია' });
  });

  test('ტესტის ანგარიში: სასარგებლოა ან არ ითვლება; საკუთარს სხვა აფასებს', async ({ page }) => {
    const calls = await mockSupabase(page, { signedIn: true, db: liveDb(1, {
      'rpc/staff_playtests': [staffTest({ fresh: 2 }), staffTest({ id: 'aaaaaaaa-0000-4000-8000-0000000000f8', game_slug: 'sunrise', fresh: 0 })],
      'rpc/staff_reports': [report(), report({ id: R2, user_id: USER.id, username: 'tester', display_name: 'ტესტერი', created_at: ago(1 * H) })],
    }) });
    await page.goto('/admin/#queue/playtests');
    await expect(page.locator('[data-queue-item]')).toHaveCount(2);
    expect(rpc(calls, 'staff_reports').every((b) => b.pid === T1)).toBe(true); // ახალი ანგარიშის გარეშე ტესტს არ ვკითხულობთ
    await expect(item(page, `playtests:${R2}`).locator('[data-q-self]')).toHaveText('საკუთარ ანგარიშს გუნდის სხვა წევრი აფასებს.');
    await expect(item(page, `playtests:${R2}`).getByRole('button')).toHaveCount(0);
    const rep = item(page, `playtests:${R1}`);
    await expect(rep.getByRole('button')).toHaveText(['სასარგებლოა (+15 ქულა)', 'არ ითვლება']);
    await rep.getByRole('button', { name: 'სასარგებლოა (+15 ქულა)' }).click();
    await expect.poll(() => rpc(calls, 'decide_report')).toEqual([{ rid: R1, verdict: 'useful' }]);
    await expect(page.locator(`[data-queue-done="playtests:${R1}"]`)).toContainText('ჩაითვალა სასარგებლოდ · ტესტის ანგარიში: ');
  });

  test('თუ ბაზაში ჩანაწერი ისევ განსახილველია, ბარათი ბრუნდება (შედეგი ბაზიდან იკითხება და არა ღილაკიდან)', async ({ page }) => {
    const calls = await mockSupabase(page, { signedIn: true, db: db(1) }); // უცვლელი ნიმუში: გადაწყვეტილება არ ინახება
    await page.goto('/admin/#queue/claims');
    await item(page, `claims:${OTHER.id}:hellven`).evaluate((el) => { el.dataset.old = '1'; });
    await item(page, `claims:${OTHER.id}:hellven`).getByRole('button', { name: 'დადასტურება' }).click();
    await expect.poll(() => rpc(calls, 'decide_claim')).toHaveLength(1);
    await expect(page.locator('[data-old]')).toHaveCount(0); // ძველი ბარათი შედეგმა შეცვალა, მერე სია თავიდან წაიკითხა
    await expect(item(page, `claims:${OTHER.id}:hellven`)).toBeVisible();
    await expect(page.locator('[data-queue-done]')).toHaveCount(0);
    await expect(page.locator('[data-queue-left]')).toHaveText('4');
  });

  test('ბაზის უარი ბარათზე ჩანს და ბარათი რიგში რჩება', async ({ page }) => {
    await mockSupabase(page, { signedIn: true, db: db(2), fail: { 'rpc/decide_claim': { status: 400, code: 'P0001', message: 'forbidden' }, 'rpc/decide_event': { status: 500, message: 'boom' } } });
    await page.goto('/admin/#queue');
    const one = item(page, `claims:${OTHER.id}:hellven`);
    await one.getByRole('button', { name: 'დადასტურება' }).click();
    await expect(one.locator('.msg.err')).not.toHaveText('');
    await expect(one.getByRole('button', { name: 'დადასტურება' })).toBeEnabled();
    const ev = item(page, `events:${E1}`);
    await ev.getByRole('button', { name: 'გამოქვეყნება' }).click();
    await expect(ev.locator('.msg.err')).toHaveText('ვერ მოხერხდა. სცადე ცოტა ხანში.');
    await expect(page.locator('[data-queue-done]')).toHaveCount(0);
    await expect(page.locator('[data-queue-left]')).toHaveText('7');
  });

  test('მოდერატორი: მხოლოდ თავისი სამი ტიპი; ადმინის ტიპის ბმული „ყველა“-ზე ბრუნდება', async ({ page }) => {
    const calls = await mockSupabase(page, { signedIn: true, db: db(1) });
    await page.goto('/admin/#queue/cards');
    await expect(page.locator('[data-queue-kind]')).toHaveText(['ყველა4', 'შეტყობინებები2', '„მაქვს ეს თამაში“1', 'ტესტის ანგარიშები1']);
    await expect(chip(page, 'all')).toHaveAttribute('aria-pressed', 'true');
    expect(await kinds(page)).toEqual(['posts', 'playtests', 'claims', 'posts']);
    await expect(page.locator('[data-queue-left]')).toHaveText('4');
    for (const name of ['staff_events', 'staff_studio_claims', 'staff_cards']) expect(rpc(calls, name)).toHaveLength(0);
  });

  test('ცარიელი რიგი და ცარიელი ტიპი', async ({ page }) => {
    await mockSupabase(page, { signedIn: true, db: liveDb(1, { 'rpc/staff_content': [], game_claims: [claim()], 'rpc/staff_playtests': [] }) });
    await page.goto('/admin/#queue/posts');
    await expect(page.locator('[data-queue-empty]')).toHaveText('ამ ტიპში განსახილველი არაფერიაახალი შემოსული გვერდის განახლების შემდეგ გამოჩნდება.');
    await chip(page, 'all').click();
    await item(page, `claims:${OTHER.id}:hellven`).getByRole('button', { name: 'უარყოფა' }).click();
    await expect(page.locator('[data-queue-left]')).toHaveText('0');
    await expect(page.locator('[data-queue-done]')).toHaveCount(1);
    await expect(page.locator('[data-queue-empty]')).toHaveCount(0); // შედეგის სტრიქონი ჯერ ჩანს
    await expect(page.locator('[data-waiting-none]')).toBeHidden(); // დეშბორდი ამ ხედში არ ჩანს
    await page.reload();
    await expect(page.locator('[data-queue-empty]')).toHaveText('განსახილველი არაფერიაახალი შემოსული გვერდის განახლების შემდეგ გამოჩნდება.');
    await expect(page.locator('[data-queue-done]')).toHaveCount(0);
  });

  test('ვერ ჩატვირთული სია ცარიელად არ ჩანს', async ({ page }) => {
    await mockSupabase(page, { signedIn: true, db: db(1, { game_claims: [] }), fail: { 'rpc/staff_content': { status: 500, message: 'boom' }, 'rpc/staff_reports': { status: 500, message: 'boom' } } });
    await page.goto('/admin/#queue');
    await expect(page.locator('[data-queue-failed]')).toHaveText('ვერ ჩაიტვირთა: შეტყობინებები, ტესტის ანგარიშები. განაახლე გვერდი.');
    await expect(page.locator('[data-queue-left]')).toHaveText('0');
    await expect(page.locator('[data-waiting-row="playtests"]')).toContainText('ვერ ჩაიტვირთა');
  });

  test('გვერდით ბოლო მოქმედებებია; ბმულები ჟურნალზე და დამალულ ნაწერებზე', async ({ page }) => {
    const log = Array.from({ length: 7 }, (_, n) => ({ id: n + 1, actor_id: USER.id, action: 'points', target_user: OTHER.id, detail: { points: n + 1, reason: `მიზეზი ${n + 1}` }, created_at: `2026-12-0${7 - n}T10:00:00Z` }));
    await mockSupabase(page, { signedIn: true, db: db(1, { mod_log: log }) });
    await page.goto('/admin/#queue');
    await expect(page.locator('[data-recent-row]')).toHaveCount(5);
    await expect(page.locator('[data-recent-row]').first()).toContainText('ტესტერი');
    await page.getByRole('link', { name: 'მთელი ჟურნალი' }).click();
    await expect(page).toHaveURL(/\/admin\/#log$/);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('ჟურნალი');
    await expect(page.locator('[data-log-row]')).toHaveCount(7);
    await page.goBack();
    await page.locator('[data-queue-hidden]').click();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('პოსტები და კომენტარები');
    await expect(page.locator('#posts [data-content-item]')).toHaveCount(3);
  });

  test('დეშბორდიდან: „რიგის გახსნა“ და ტიპის სტრიქონი რიგს იმ ტიპით ხსნის', async ({ page }) => {
    await mockSupabase(page, { signedIn: true, db: db(2) });
    await page.goto('/admin/');
    await expect(page.locator('[data-waiting-total]')).toHaveText('7');
    await page.locator('[data-waiting-row="posts"]').click();
    await expect(page).toHaveURL(/\/admin\/#queue\/posts$/);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('რიგი');
    await expect(chip(page, 'posts')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('[data-queue-item]')).toHaveCount(2);
    await page.goBack();
    await page.locator('[data-open-queue]').click();
    await expect(page).toHaveURL(/\/admin\/#queue$/);
    await expect(page.locator('[data-queue-item]')).toHaveCount(7);
  });

  test('ტელეფონი: ფილტრი და ბარათები ეტევა, ღილაკები 44px-ია', async ({ page }) => {
    test.skip(page.viewportSize().width > 960, 'მხოლოდ ვიწრო ეკრანზე');
    await mockSupabase(page, { signedIn: true, db: db(2) });
    await page.goto('/admin/#queue');
    await expect(page.locator('[data-queue-item]')).toHaveCount(7);
    await noOverflow(page);
    for (const b of await item(page, `posts:${P1}`).getByRole('button').all()) expect((await b.boundingBox()).height).toBeGreaterThanOrEqual(44);
    await item(page, `posts:${P1}`).getByRole('button', { name: 'დამალვა' }).click();
    await noOverflow(page);
    const side = await page.locator('.queue-side').boundingBox();
    const list = await page.locator('[data-queue-list]').boundingBox();
    expect(side.y).toBeGreaterThanOrEqual(list.y + list.height); // ბოლო მოქმედებები სიის ქვემოთ ჩამოდის
  });
});
