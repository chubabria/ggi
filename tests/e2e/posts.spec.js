// პოსტები: ლენტა, პოსტის გვერდი (კომენტარი, მოწონება, შეტყობინება, დამალვა), დაწერის ფორმა,
// ბლოკები პროფილზე და თამაშის გვერდზე, რიგი გუნდის გვერდზე.
import { test, expect } from '@playwright/test';
import { mockSupabase, profile, XSS } from './mock.js';

const P1 = 'aaaaaaaa-0000-4000-8000-0000000000a1';
const P2 = 'bbbbbbbb-0000-4000-8000-0000000000b2';
const P3 = 'cccccccc-0000-4000-8000-0000000000c3';
const C1 = 'dddddddd-0000-4000-8000-0000000000d1';
const C2 = 'eeeeeeee-0000-4000-8000-0000000000e2';
const BODY = 'ბოლო ორი თვე მეორე სამყაროზე ვმუშაობდით.\n\nდემო: https://example.itch.io/hellven-demo, გვითხარით რას ფიქრობთ!';
const TITLE = 'Hellven: მეორე სამყაროს დემო მზადაა';

// post_feed-ის სტრიქონი
const row = (over = {}) => ({
  id: P1, kind: 'devlog', title: TITLE, excerpt: 'ბოლო ორი თვე მეორე სამყაროზე ვმუშაობდით.', game_slug: 'hellven', username: 'gamer_one', display_name: 'გეიმერი',
  created_at: '2026-10-01T10:00:00Z', edited: false, comments: 4, likes: 12, liked: false, ...over,
});
// post_get-ის სტრიქონი
const full = (over = {}) => ({
  id: P1, kind: 'devlog', title: TITLE, body: BODY, game_slug: 'hellven', username: 'gamer_one', display_name: 'გეიმერი',
  created_at: '2026-10-01T10:00:00Z', edited_at: null, status: 'published', hidden_reason: null, comments: 1, likes: 12, liked: false, mine: false, flagged: false, ...over,
});
// comment_list-ის სტრიქონი
const note = (over = {}) => ({
  id: C1, body: 'მაგარია! განათება ძალიან მომეწონა.', username: 'dev_nika', display_name: '', created_at: '2026-10-02T10:00:00Z',
  status: 'published', hidden_reason: null, mine: false, flagged: false, ...over,
});
const viewDb = (over = {}) => ({ 'rpc/post_get': [full()], 'rpc/comment_list': [note()], 'rpc/my_rank': 0, profile_stats: [profile()], ...over });
const rpc = (calls, name) => calls.filter((c) => c.table === `rpc/${name}`).map((c) => c.body);
const writes = (calls) => calls.filter((c) => /^rpc\/(create_post|edit_post|delete_post|add_comment|delete_comment|like_post|flag_content|moderate_post|moderate_comment|dismiss_flags)$/.test(c.table));
const noOverflow = async (page) => expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), 'ჰორიზონტალური გადახვევა').toBeLessThanOrEqual(0);
const noXss = async (page) => expect(await page.evaluate(() => window.__xss)).toBeUndefined();
const view = (page) => page.locator('[data-post] [data-view]');
const acts = (page) => page.locator('[data-post] [data-acts]');

test.describe('ლენტა', () => {
  test('სტუმარი ხედავს პოსტებს: კატეგორია, თამაში, ავტორი, რიცხვები', async ({ page }) => {
    const calls = await mockSupabase(page, { db: { 'rpc/post_feed': [
      row(),
      row({ id: P2, kind: 'question', title: `Godot თუ Unity? ${XSS}`, excerpt: `ვერ ვირჩევ ძრავას ${XSS}`, game_slug: 'no-such-game', username: 'tester', display_name: '', comments: 0, likes: 1 }),
      row({ id: P3, kind: 'future', title: 'უცნობი კატეგორიის პოსტი', game_slug: null }),
      row({ id: 'not-a-uuid', title: 'გატეხილი ნომერი' }),
    ] } });
    await page.goto('/posts/');
    const cards = page.locator('.post-card');
    await expect(cards).toHaveCount(3);
    const first = cards.first();
    await expect(first.locator('.post-title a')).toHaveText(TITLE);
    await expect(first.locator('.post-title a')).toHaveAttribute('href', new RegExp(`/posts/view/\\?id=${P1}$`));
    await expect(first.locator('[data-kind]')).toHaveText('დევლოგი');
    await expect(first.locator('[data-kind]')).toHaveAttribute('href', /\/posts\/\?kind=devlog$/);
    await expect(first.locator('[data-game]')).toHaveText('Hellven');
    await expect(first.locator('[data-game]')).toHaveAttribute('href', /\/games\/hellven\/$/);
    await expect(first.locator('.post-meta a')).toHaveText('გეიმერი');
    await expect(first.locator('.post-meta a')).toHaveAttribute('href', /\/profile\/\?u=gamer_one$/);
    await expect(first.locator('[data-comments]')).toHaveText('კომენტარი: 4');
    await expect(first.locator('[data-likes]')).toHaveText('მომწონს: 12');
    // უცნობი თამაში არ ჩანს; სახელის გარეშე ავტორი მომხმარებლის სახელით ჩანს; ტექსტი ტექსტად რჩება
    const second = cards.nth(1);
    await expect(second.locator('[data-game]')).toHaveCount(0);
    await expect(second.locator('.post-meta a')).toHaveText('tester');
    await expect(second.locator('.post-title')).toContainText('<img src=x');
    await expect(second.locator('.post-excerpt')).toContainText('<script>');
    await expect(cards.nth(2).locator('.tag')).toHaveText('პოსტი');
    await expect(page.locator('[data-state]')).toBeHidden();
    await expect(page.locator('[data-more]')).toBeHidden();
    await expect(page.getByRole('link', { name: 'დაწერე პოსტი' })).toHaveAttribute('href', /\/posts\/new\/$/);
    await expect(page.locator('[data-kinds] [aria-current]')).toHaveText('ყველა');
    expect(rpc(calls, 'post_feed')).toEqual([{ p_kind: null, p_game: null, p_author: null, p_before: null, p_limit: 20 }]);
    await noXss(page);
    await noOverflow(page);
  });

  test('ცარიელი ლენტა და შეცდომა გასაგებად ჩანს', async ({ page }) => {
    await mockSupabase(page, { db: { 'rpc/post_feed': [] } });
    await page.goto('/posts/');
    await expect(page.locator('[data-state]')).toContainText('პოსტი ჯერ არ არის. იყავი პირველი');
    await page.unrouteAll();
    await mockSupabase(page, { fail: { 'rpc/post_feed': { status: 500, message: 'boom' } } });
    await page.goto('/posts/');
    await expect(page.locator('[data-state]')).toHaveText('პოსტები ვერ ჩაიტვირთა. სცადე გვერდის განახლება.');
    await expect(page.locator('[data-state]')).toHaveClass(/err/);
  });

  test('ფილტრი მისამართიდან: ბაზას სწორი არგუმენტები მიდის, ღილაკები ფილტრს ინარჩუნებს', async ({ page }) => {
    const calls = await mockSupabase(page, { db: { 'rpc/post_feed': [] } });
    await page.goto('/posts/?kind=devlog&game=hellven&u=gamer_one');
    await expect(page.locator('[data-state]')).toHaveText('ამ ფილტრით პოსტი ჯერ არ არის.');
    expect(rpc(calls, 'post_feed')).toEqual([{ p_kind: 'devlog', p_game: 'hellven', p_author: 'gamer_one', p_before: null, p_limit: 20 }]);
    const filter = page.locator('[data-filter]');
    await expect(filter).toContainText('თამაში: Hellven');
    await expect(filter).toContainText('ავტორი: @gamer_one');
    await expect(filter.getByRole('link', { name: 'ყველა პოსტის ჩვენება' })).toHaveAttribute('href', /\/posts\/\?kind=devlog$/);
    await expect(page.locator('[data-kinds] [aria-current]')).toHaveText('დევლოგი');
    await expect(page.locator('[data-kinds] [data-kind="team"]')).toHaveAttribute('href', /\/posts\/\?kind=team&game=hellven&u=gamer_one$/);
    await expect(page.locator('[data-kinds] [data-kind=""]')).toHaveAttribute('href', /\/posts\/\?game=hellven&u=gamer_one$/);
    await expect(page.getByRole('link', { name: 'დაწერე პოსტი' })).toHaveAttribute('href', /\/posts\/new\/\?kind=devlog&game=hellven$/);
  });

  test('არასწორი ფილტრი იგნორირდება და გვერდზე არ ჩანს', async ({ page }) => {
    const calls = await mockSupabase(page, { db: { 'rpc/post_feed': [] } });
    await page.goto(`/posts/?kind=news&game=${encodeURIComponent('<b>x</b>')}&u=${encodeURIComponent(XSS)}`);
    await expect(page.locator('[data-state]')).toContainText('პოსტი ჯერ არ არის');
    expect(rpc(calls, 'post_feed')).toEqual([{ p_kind: null, p_game: null, p_author: null, p_before: null, p_limit: 20 }]);
    await expect(page.locator('[data-filter]')).toBeHidden();
    await noXss(page);
  });

  test('„მეტის ჩვენება“ შემდეგ გვერდს ბოლო პოსტის დროიდან ითხოვს', async ({ page }) => {
    const id = (n) => `aaaaaaaa-0000-4000-8000-${String(n).padStart(12, '0')}`;
    const at = (n) => new Date(Date.UTC(2026, 9, 1, 12, 0, 0) - n * 60000).toISOString();
    const pageOne = Array.from({ length: 20 }, (_, i) => row({ id: id(i), title: `პოსტი ნომერი ${i}`, created_at: at(i) }));
    const pageTwo = [row({ id: id(20), title: 'ბოლო პოსტი სიაში', created_at: at(20) })];
    const calls = await mockSupabase(page, { db: { 'rpc/post_feed': (body) => (body.p_before ? pageTwo : pageOne) } });
    await page.goto('/posts/');
    await expect(page.locator('.post-card')).toHaveCount(20);
    const more = page.getByRole('button', { name: 'მეტის ჩვენება' });
    await more.click();
    await expect(page.locator('.post-card')).toHaveCount(21);
    await expect(page.locator('.post-card').last()).toContainText('ბოლო პოსტი სიაში');
    await expect(more).toBeHidden();
    expect(rpc(calls, 'post_feed').map((b) => b.p_before)).toEqual([null, at(19)]);
    await noOverflow(page);
  });

  test('მთავარ მენიუში არის „პოსტები“', async ({ page }) => {
    await mockSupabase(page, { db: { 'rpc/post_feed': [] } });
    await page.goto('/posts/');
    const link = page.getByRole('navigation', { name: 'მთავარი მენიუ' }).getByRole('link', { name: 'პოსტები' });
    await expect(link).toHaveAttribute('href', /\/posts\/$/);
    await expect(link).toHaveAttribute('aria-current', 'page');
  });
});

test.describe('პოსტის გვერდი: სტუმარი', () => {
  test('ხედავს პოსტს და კომენტარებს; ბმული უსაფრთხოდ იხსნება; წერა არ შეუძლია', async ({ page }) => {
    const calls = await mockSupabase(page, { db: viewDb({
      'rpc/post_get': [full({ title: `${TITLE} ${XSS}`, body: `${BODY}\njavascript:alert(1) ${XSS}`, edited_at: '2026-10-03T10:00:00Z' })],
      'rpc/comment_list': [note({ body: `ნახე https://example.com/bug. ${XSS}` }), note({ id: C2, username: 'tester', display_name: 'ტესტერი', body: 'მეორე კომენტარი' })],
    }) });
    await page.goto(`/posts/view/?id=${P1}`);
    const v = view(page);
    await expect(v.locator('[data-title]')).toContainText(TITLE);
    await expect(v.locator('[data-title]')).toContainText('<img src=x');
    await expect(page).toHaveTitle(new RegExp(`^${TITLE.slice(0, 10)}`));
    await expect(v.locator('[data-tags] [data-kind]')).toHaveText('დევლოგი');
    await expect(v.locator('[data-tags] [data-game]')).toHaveText('Hellven');
    await expect(v.locator('[data-meta] a')).toHaveAttribute('href', /\/profile\/\?u=gamer_one$/);
    await expect(v.locator('[data-edited]')).toHaveText('შესწორებულია');
    await expect(v.locator('[data-hidden-note]')).toBeHidden();
    const body = v.locator('[data-body]');
    await expect(body).toContainText('ბოლო ორი თვე მეორე სამყაროზე ვმუშაობდით.');
    await expect(body).toContainText('javascript:alert(1) <img src=x');
    const links = body.locator('a');
    await expect(links).toHaveCount(1);
    await expect(links).toHaveText('https://example.itch.io/hellven-demo');
    await expect(links).toHaveAttribute('href', 'https://example.itch.io/hellven-demo');
    await expect(links).toHaveAttribute('rel', 'nofollow ugc noopener noreferrer');
    await expect(links).toHaveAttribute('target', '_blank');
    // სტუმარი: მოწონება გამორთულია, სხვა ღილაკი არ არის
    const like = acts(page).locator('[data-like]');
    await expect(like).toHaveText('მომწონს · 12');
    await expect(like).toBeDisabled();
    await expect(like).toHaveAttribute('title', 'მოსაწონებლად შედი ანგარიშში');
    await expect(acts(page).locator('button, a')).toHaveCount(1);
    // კომენტარები
    const list = page.locator('[data-comment-list] .comment');
    await expect(list).toHaveCount(2);
    await expect(page.locator('[data-comments] [data-count]')).toHaveText('2');
    await expect(list.first().locator('.comment-head a')).toHaveText('dev_nika');
    await expect(list.first().locator('.comment-body a')).toHaveAttribute('href', 'https://example.com/bug');
    await expect(list.first().locator('.comment-body')).toContainText('<script>');
    await expect(list.first().locator('button')).toHaveCount(0);
    await expect(page.locator('[data-guest]')).toContainText('კომენტარის დასაწერად');
    await expect(page.locator('[data-guest] a')).toHaveAttribute('href', /\/login\/$/);
    await expect(page.locator('[data-comment-form]')).toBeHidden();
    expect(rpc(calls, 'post_get')).toEqual([{ pid: P1 }]);
    expect(rpc(calls, 'comment_list')).toEqual([{ pid: P1 }]);
    expect(rpc(calls, 'my_rank')).toEqual([]);
    expect(writes(calls)).toEqual([]);
    await noXss(page);
    await noOverflow(page);
  });

  test('არასწორი ნომერი ბაზამდე არ მიდის; არარსებული პოსტი გასაგებად ჩანს', async ({ page }) => {
    const calls = await mockSupabase(page, { db: { 'rpc/post_get': [] } });
    for (const bad of ['', '?id=abc', `?id=${P1}x`, `?id=${encodeURIComponent(XSS)}`]) {
      await page.goto(`/posts/view/${bad}`);
      await expect(page.locator('[data-post] [data-state]')).toHaveText('პოსტი ვერ მოიძებნა.');
    }
    expect(rpc(calls, 'post_get')).toEqual([]);
    await page.goto(`/posts/view/?id=${P1}`);
    await expect(page.locator('[data-post] [data-state]')).toHaveText('პოსტი ვერ მოიძებნა: შეიძლება წაიშალა ან დაიმალა.');
    await expect(view(page)).toBeHidden();
    await expect(page.locator('[data-comments]')).toBeHidden();
    await expect(page.getByRole('link', { name: '← პოსტები' })).toHaveAttribute('href', /\/posts\/$/);
    await noXss(page);
  });
});

test.describe('პოსტის გვერდი: წევრი', () => {
  test('იწონებს და ხსნის მოწონებას', async ({ page }) => {
    let n = 12;
    const calls = await mockSupabase(page, { signedIn: true, db: viewDb({ 'rpc/like_post': (body) => (n += body.p_on ? 1 : -1) }) });
    await page.goto(`/posts/view/?id=${P1}`);
    const like = acts(page).locator('[data-like]');
    await expect(like).toBeEnabled();
    await expect(like).toHaveAttribute('aria-pressed', 'false');
    await like.click();
    await expect(like).toHaveText('მომწონს · 13');
    await expect(like).toHaveAttribute('aria-pressed', 'true');
    await like.click();
    await expect(like).toHaveText('მომწონს · 12');
    await expect(like).toHaveAttribute('aria-pressed', 'false');
    expect(rpc(calls, 'like_post')).toEqual([{ pid: P1, p_on: true }, { pid: P1, p_on: false }]);
  });

  test('მოწონების შეცდომა ჩანს და რიცხვი არ იცვლება', async ({ page }) => {
    await mockSupabase(page, { signedIn: true, db: viewDb(), fail: { 'rpc/like_post': { status: 400, message: 'not found' } } });
    await page.goto(`/posts/view/?id=${P1}`);
    const like = acts(page).locator('[data-like]');
    await like.click();
    await expect(view(page).locator('[data-msg]')).toContainText('ვერ მოიძებნა');
    await expect(like).toHaveText('მომწონს · 12');
    await expect(like).toHaveAttribute('aria-pressed', 'false');
  });

  test('წერს კომენტარს: მოკლე არ იგზავნება, სწორი იგზავნება და სია ახლდება', async ({ page }) => {
    const list = [note()];
    const calls = await mockSupabase(page, { signedIn: true, db: viewDb({
      'rpc/comment_list': () => list,
      'rpc/add_comment': (body) => { list.push(note({ id: C2, body: body.p_body, username: 'tester', display_name: 'ტესტერი', mine: true })); return C2; },
    }) });
    await page.goto(`/posts/view/?id=${P1}`);
    const form = page.locator('[data-comment-form]');
    await expect(form).toBeVisible();
    await expect(page.locator('[data-guest]')).toBeHidden();
    await expect(page.locator('[data-comment-box]')).toHaveClass(/ph-no-capture/);
    await form.locator('textarea').fill(' ა ');
    await form.getByRole('button', { name: 'დაწერა' }).click();
    await expect(form.locator('[data-comment-msg]')).toHaveText('კომენტარი ცარიელია.');
    expect(rpc(calls, 'add_comment')).toEqual([]);
    await form.locator('textarea').fill('  კარგი ნამუშევარია, წარმატებები!  ');
    await form.getByRole('button', { name: 'დაწერა' }).click();
    await expect(page.locator('[data-comment-list] .comment')).toHaveCount(2);
    await expect(page.locator('[data-comment-list] .comment').last()).toContainText('კარგი ნამუშევარია, წარმატებები!');
    await expect(form.locator('textarea')).toHaveValue('');
    await expect(page.locator('[data-comments] [data-count]')).toHaveText('2');
    expect(rpc(calls, 'add_comment')).toEqual([{ pid: P1, p_body: 'კარგი ნამუშევარია, წარმატებები!' }]);
    await noOverflow(page);
  });

  test('ბაზის უარი კომენტარზე გასაგებად ჩანს და ტექსტი არ იკარგება', async ({ page }) => {
    await mockSupabase(page, { signedIn: true, db: viewDb(), fail: { 'rpc/add_comment': { status: 400, message: 'too many comments' } } });
    await page.goto(`/posts/view/?id=${P1}`);
    const form = page.locator('[data-comment-form]');
    await form.locator('textarea').fill('კიდევ ერთი კომენტარი');
    await form.getByRole('button', { name: 'დაწერა' }).click();
    await expect(form.locator('[data-comment-msg]')).toContainText('დღეში მაქსიმუმ 50 კომენტარი');
    await expect(form.locator('textarea')).toHaveValue('კიდევ ერთი კომენტარი');
  });

  test('საკუთარ კომენტარს შლის ორი დაჭერით; სხვისაზე წაშლა არ აქვს', async ({ page }) => {
    let list = [note(), note({ id: C2, username: 'tester', display_name: 'ტესტერი', body: 'ჩემი კომენტარი', mine: true })];
    const calls = await mockSupabase(page, { signedIn: true, db: viewDb({
      'rpc/comment_list': () => list,
      'rpc/delete_comment': (body) => { list = list.filter((c) => c.id !== body.cid); return true; },
    }) });
    await page.goto(`/posts/view/?id=${P1}`);
    const other = page.locator(`[data-comment="${C1}"]`);
    const mine = page.locator(`[data-comment="${C2}"]`);
    await expect(other.locator('[data-delete]')).toHaveCount(0);
    await expect(other.locator('[data-flag]')).toBeVisible();
    await expect(mine.locator('[data-flag]')).toHaveCount(0);
    const del = mine.locator('[data-delete]');
    await del.click();
    await expect(del).toHaveText('ნამდვილად წაიშალოს?');
    expect(rpc(calls, 'delete_comment')).toEqual([]);
    await del.click();
    await expect(page.locator('[data-comment-list] .comment')).toHaveCount(1);
    expect(rpc(calls, 'delete_comment')).toEqual([{ cid: C2 }]);
  });

  test('ატყობინებს პოსტზე და კომენტარზე: მიზეზი სავალდებულოა', async ({ page }) => {
    const calls = await mockSupabase(page, { signedIn: true, db: viewDb({ 'rpc/flag_content': 'ok' }) });
    await page.goto(`/posts/view/?id=${P1}`);
    const flag = acts(page).locator('[data-flag]');
    await expect(flag).toHaveText('შეატყობინე');
    await flag.click();
    const form = view(page).locator('[data-reason-form]');
    await expect(form).toHaveClass(/ph-no-capture/);
    await form.locator('input').fill('ა');
    await form.getByRole('button', { name: 'გაგზავნა' }).click();
    await expect(form.locator('.msg')).toContainText('დაწერე მიზეზი');
    expect(rpc(calls, 'flag_content')).toEqual([]);
    // გაუქმება ფორმას ხურავს
    await form.getByRole('button', { name: 'გაუქმება' }).click();
    await expect(form).toHaveCount(0);
    await flag.click();
    await form.locator('input').fill('  რეკლამაა  ');
    await form.getByRole('button', { name: 'გაგზავნა' }).click();
    await expect(view(page).locator('[data-msg]')).toHaveText('გმადლობთ. გუნდი ნახავს.');
    await expect(flag).toBeDisabled();
    await expect(flag).toHaveText('შეტყობინებულია');
    await expect(form).toHaveCount(0);
    // კომენტარი
    const c = page.locator(`[data-comment="${C1}"]`);
    await c.locator('[data-flag]').click();
    await c.locator('[data-reason-form] input').fill('შეურაცხყოფაა');
    await c.getByRole('button', { name: 'გაგზავნა' }).click();
    await expect(c.locator('[data-flag]')).toBeDisabled();
    await expect(c.locator('.msg')).toHaveText('გმადლობთ. გუნდი ნახავს.');
    expect(rpc(calls, 'flag_content')).toEqual([
      { p_post: P1, p_comment: null, p_reason: 'რეკლამაა' },
      { p_post: null, p_comment: C1, p_reason: 'შეურაცხყოფაა' },
    ]);
    await noOverflow(page);
  });

  test('უკვე შეტყობინებულზე ღილაკი გამორთულია; წევრს დამალვის ღილაკი არ აქვს', async ({ page }) => {
    await mockSupabase(page, { signedIn: true, db: viewDb({ 'rpc/post_get': [full({ flagged: true, liked: true })], 'rpc/comment_list': [note({ flagged: true })] }) });
    await page.goto(`/posts/view/?id=${P1}`);
    await expect(acts(page).locator('[data-flag]')).toBeDisabled();
    await expect(acts(page).locator('[data-flag]')).toHaveText('შეტყობინებულია');
    await expect(acts(page).locator('[data-like]')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator(`[data-comment="${C1}"] [data-flag]`)).toBeDisabled();
    await expect(page.locator('[data-post] [data-hide], [data-post] [data-restore]')).toHaveCount(0);
    await expect(acts(page).locator('[data-edit], [data-delete]')).toHaveCount(0);
  });
});

test.describe('პოსტის გვერდი: ავტორი', () => {
  test('საკუთარ პოსტზე: შესწორება და წაშლა ორი დაჭერით; მოწონება და შეტყობინება არა', async ({ page }) => {
    const calls = await mockSupabase(page, { signedIn: true, db: viewDb({ 'rpc/post_get': [full({ mine: true, username: 'tester' })], 'rpc/delete_post': true, 'rpc/post_feed': [] }) });
    await page.goto(`/posts/view/?id=${P1}`);
    await expect(acts(page).locator('[data-like]')).toBeDisabled();
    await expect(acts(page).locator('[data-like]')).toHaveAttribute('title', 'საკუთარ პოსტს ვერ მოიწონებ');
    await expect(acts(page).locator('[data-flag]')).toHaveCount(0);
    await expect(acts(page).getByRole('link', { name: 'შესწორება' })).toHaveAttribute('href', new RegExp(`/posts/new/\\?edit=${P1}$`));
    const del = acts(page).locator('[data-delete]');
    await del.click();
    await expect(del).toHaveText('ნამდვილად წაიშალოს?');
    expect(rpc(calls, 'delete_post')).toEqual([]);
    await del.click();
    await page.waitForURL(/\/posts\/$/);
    expect(rpc(calls, 'delete_post')).toEqual([{ pid: P1 }]);
  });

  test('დამალულ პოსტზე ხედავს მიზეზს; კომენტარი და მოწონება გამორთულია', async ({ page }) => {
    await mockSupabase(page, { signedIn: true, db: viewDb({
      'rpc/post_get': [full({ mine: true, status: 'hidden', hidden_reason: `რეკლამა ${XSS}` })],
      'rpc/comment_list': [note({ status: 'hidden', hidden_reason: 'შეურაცხყოფა', mine: true, username: 'tester' })],
    }) });
    await page.goto(`/posts/view/?id=${P1}`);
    const hiddenNote = view(page).locator('[data-hidden-note]');
    await expect(hiddenNote).toContainText('ეს პოსტი დამალულია და სხვებს არ უჩანს. მიზეზი: რეკლამა <img');
    await expect(acts(page).locator('[data-like]')).toBeDisabled();
    await expect(page.locator('[data-comment-box]')).toBeHidden();
    const c = page.locator(`[data-comment="${C1}"]`);
    await expect(c).toHaveClass(/is-hidden/);
    await expect(c.locator('[data-hidden]')).toHaveText('დამალულია: შეურაცხყოფა');
    await expect(page.locator('[data-comments] [data-count]')).toHaveText('');
    await expect(acts(page).locator('[data-edit]')).toBeVisible();
    await noXss(page);
  });
});

test.describe('პოსტის გვერდი: გუნდი', () => {
  test('მოდერატორი მალავს პოსტს მიზეზით', async ({ page }) => {
    let post = full();
    const calls = await mockSupabase(page, { signedIn: true, db: viewDb({
      'rpc/my_rank': 1, 'rpc/post_get': () => [post],
      'rpc/moderate_post': (body) => { post = full({ status: 'hidden', hidden_reason: body.reason }); return null; },
    }) });
    await page.goto(`/posts/view/?id=${P1}`);
    await acts(page).locator('[data-hide]').click();
    const form = view(page).locator('[data-reason-form]');
    await form.getByRole('button', { name: 'დამალვა' }).click();
    // ცარიელ ველს ბრაუზერი თვითონ აჩერებს; მოკლე მიზეზს გვერდი
    await form.locator('input').fill('ა');
    await form.getByRole('button', { name: 'დამალვა' }).click();
    await expect(form.locator('.msg')).toContainText('დამალვას მიზეზი სჭირდება');
    expect(rpc(calls, 'moderate_post')).toEqual([]);
    await form.locator('input').fill('რეკლამა, წესების დარღვევა');
    await form.getByRole('button', { name: 'დამალვა' }).click();
    await expect(view(page).locator('[data-hidden-note]')).toContainText('მიზეზი: რეკლამა, წესების დარღვევა');
    await expect(acts(page).locator('[data-restore]')).toBeVisible();
    await expect(acts(page).locator('[data-hide]')).toHaveCount(0);
    expect(rpc(calls, 'moderate_post')).toEqual([{ pid: P1, hide: true, reason: 'რეკლამა, წესების დარღვევა' }]);
    await noOverflow(page);
  });

  test('აბრუნებს დამალულ კომენტარს და მალავს გამოქვეყნებულს; საკუთარ დამალულს ვერ აბრუნებს', async ({ page }) => {
    let list = [note({ status: 'hidden', hidden_reason: 'შეცდომით' }), note({ id: C2, body: 'სპამი სპამი', username: 'spam_er' })];
    const calls = await mockSupabase(page, { signedIn: true, db: viewDb({
      'rpc/my_rank': 2, 'rpc/comment_list': () => list,
      'rpc/moderate_comment': (body) => { list = list.map((c) => (c.id === body.cid ? { ...c, status: body.hide ? 'hidden' : 'published', hidden_reason: body.hide ? body.reason : null } : c)); return null; },
    }) });
    await page.goto(`/posts/view/?id=${P1}`);
    const first = page.locator(`[data-comment="${C1}"]`);
    await first.locator('[data-restore]').click();
    await expect(first).not.toHaveClass(/is-hidden/);
    const second = page.locator(`[data-comment="${C2}"]`);
    await second.locator('[data-hide]').click();
    await second.locator('[data-reason-form] input').fill('სპამი');
    await second.locator('[data-reason-form]').getByRole('button', { name: 'დამალვა' }).click();
    await expect(second.locator('[data-hidden]')).toHaveText('დამალულია: სპამი');
    expect(rpc(calls, 'moderate_comment')).toEqual([{ cid: C1, hide: false, reason: null }, { cid: C2, hide: true, reason: 'სპამი' }]);
    // საკუთარი დამალული: დაბრუნების ღილაკი არ ჩანს
    list = [note({ status: 'hidden', hidden_reason: 'სპამი', mine: true, username: 'tester' })];
    await page.reload();
    await expect(page.locator(`[data-comment="${C1}"] [data-hidden]`)).toBeVisible();
    await expect(page.locator(`[data-comment="${C1}"] [data-restore]`)).toHaveCount(0);
  });

  test('ბაზის უარი დამალვაზე ფორმაშივე ჩანს', async ({ page }) => {
    await mockSupabase(page, { signedIn: true, db: viewDb({ 'rpc/my_rank': 1 }), fail: { 'rpc/moderate_post': { status: 400, message: 'forbidden' } } });
    await page.goto(`/posts/view/?id=${P1}`);
    await acts(page).locator('[data-hide]').click();
    const form = view(page).locator('[data-reason-form]');
    await form.locator('input').fill('სპამი');
    await form.getByRole('button', { name: 'დამალვა' }).click();
    await expect(form.locator('.msg')).toHaveText('ამის უფლება არ გაქვს.');
    await expect(view(page).locator('[data-hidden-note]')).toBeHidden();
  });
});

test.describe('დაწერის ფორმა', () => {
  const form = (page) => page.locator('[data-write] [data-form]');
  const fill = async (page, { title = 'Godot თუ Unity დამწყებისთვის?', body = 'ვიწყებ პირველ თამაშს და ვერ ვირჩევ ძრავას. რას მირჩევთ?' } = {}) => {
    await form(page).locator('#post-title').fill(title);
    await form(page).locator('#post-body').fill(body);
  };

  test('სტუმარს ფორმა არ უჩანს: შესვლის ბმული', async ({ page }) => {
    const calls = await mockSupabase(page);
    await page.goto('/posts/new/');
    await expect(page.locator('[data-write] [data-guest]')).toContainText('პოსტის დასაწერად');
    await expect(page.locator('[data-write] [data-guest] a')).toHaveAttribute('href', /\/login\/$/);
    await expect(form(page)).toBeHidden();
    expect(writes(calls)).toEqual([]);
  });

  test('გვერდი პირადია ანალიტიკისთვის და საძიებო რუკაში არ არის', async ({ page }) => {
    await mockSupabase(page, { signedIn: true, db: { profile_stats: [profile()] } });
    await page.goto('/posts/new/');
    await expect(page.locator('main')).toHaveClass(/ph-no-capture/);
  });

  test('ლენტიდან მოსულს კატეგორია და თამაში არჩეული ხვდება; არასწორი იგნორირდება', async ({ page }) => {
    await mockSupabase(page, { signedIn: true, db: { profile_stats: [profile()] } });
    await page.goto('/posts/new/?kind=devlog&game=hellven');
    await expect(form(page)).toBeVisible();
    await expect(form(page).locator('input[name="kind"][value="devlog"]')).toBeChecked();
    await expect(form(page).locator('#post-game')).toHaveValue('hellven');
    await page.goto('/posts/new/?kind=news&game=no-such-game');
    await expect(form(page).locator('input[name="kind"][value="talk"]')).toBeChecked();
    await expect(form(page).locator('#post-game')).toHaveValue('');
    await expect(form(page).locator('[data-count]')).toHaveText('0 / 8000');
    await noOverflow(page);
  });

  test('მოკლე ტექსტი ბაზამდე არ მიდის; სწორი პოსტი ქვეყნდება და პოსტის გვერდი იხსნება', async ({ page }) => {
    const calls = await mockSupabase(page, { signedIn: true, db: viewDb({ 'rpc/create_post': P2 }) });
    await page.goto('/posts/new/');
    await form(page).getByText('კითხვა', { exact: true }).click();
    await fill(page, { body: 'მოკლე ტექსტი' });
    await expect(form(page).locator('[data-count]')).toHaveText('12 / 8000');
    await form(page).getByRole('button', { name: 'გამოქვეყნება' }).click();
    await expect(form(page).locator('[data-msg]')).toContainText('ტექსტი ძალიან მოკლეა');
    expect(rpc(calls, 'create_post')).toEqual([]);
    await fill(page, { title: '  Godot თუ Unity დამწყებისთვის?  ', body: '\nვიწყებ პირველ თამაშს და ვერ ვირჩევ ძრავას.\n\nრას მირჩევთ?\n' });
    await form(page).locator('#post-game').selectOption('hellven');
    await form(page).getByRole('button', { name: 'გამოქვეყნება' }).click();
    await page.waitForURL(new RegExp(`/posts/view/\\?id=${P2}$`));
    expect(rpc(calls, 'create_post')).toEqual([{ p_kind: 'question', p_title: 'Godot თუ Unity დამწყებისთვის?', p_body: 'ვიწყებ პირველ თამაშს და ვერ ვირჩევ ძრავას.\n\nრას მირჩევთ?', p_game: 'hellven' }]);
  });

  test('ბაზის უარი გასაგებად ჩანს, ტექსტი რჩება და ღილაკი ისევ მუშაობს', async ({ page }) => {
    const calls = await mockSupabase(page, { signedIn: true, db: { profile_stats: [profile()] }, fail: { 'rpc/create_post': { status: 400, message: 'too many posts' } } });
    await page.goto('/posts/new/');
    await fill(page);
    const submit = form(page).getByRole('button', { name: 'გამოქვეყნება' });
    await submit.click();
    await expect(form(page).locator('[data-msg]')).toContainText('დღეში მაქსიმუმ 5 პოსტი');
    await expect(form(page).locator('[data-msg]')).toHaveClass(/err/);
    await expect(submit).toBeEnabled();
    await expect(form(page).locator('#post-title')).toHaveValue('Godot თუ Unity დამწყებისთვის?');
    expect(page.url()).toMatch(/\/posts\/new\/$/);
    expect(rpc(calls, 'create_post')).toHaveLength(1);
    expect(rpc(calls, 'create_post')[0].p_game).toBeNull();
  });

  test('შესწორება: ფორმა ივსება, ინახება edit_post-ით და პოსტის გვერდი იხსნება', async ({ page }) => {
    const calls = await mockSupabase(page, { signedIn: true, db: viewDb({ 'rpc/post_get': [full({ mine: true, kind: 'team', title: `ვეძებ არტისტს ${XSS}`, game_slug: 'hellven' })], 'rpc/edit_post': null }) });
    await page.goto(`/posts/new/?edit=${P1}`);
    await expect(page.locator('[data-write] [data-heading]')).toHaveText('პოსტის შესწორება');
    await expect(form(page).locator('input[name="kind"][value="team"]')).toBeChecked();
    await expect(form(page).locator('#post-title')).toHaveValue(`ვეძებ არტისტს ${XSS}`);
    await expect(form(page).locator('#post-body')).toHaveValue(BODY);
    await expect(form(page).locator('#post-game')).toHaveValue('hellven');
    await expect(form(page).locator('[data-cancel]')).toHaveAttribute('href', new RegExp(`/posts/view/\\?id=${P1}$`));
    await form(page).locator('#post-title').fill('ვეძებ 2D არტისტს');
    await form(page).getByRole('button', { name: 'შენახვა' }).click();
    await page.waitForURL(new RegExp(`/posts/view/\\?id=${P1}$`));
    expect(rpc(calls, 'edit_post')).toEqual([{ pid: P1, p_kind: 'team', p_title: 'ვეძებ 2D არტისტს', p_body: BODY, p_game: 'hellven' }]);
    expect(rpc(calls, 'create_post')).toEqual([]);
    await noXss(page);
  });

  test('სხვის ან არარსებულ პოსტს ვერ ასწორებს; დამალულზე ხედავს გაფრთხილებას', async ({ page }) => {
    const calls = await mockSupabase(page, { signedIn: true, db: viewDb() });
    await page.goto(`/posts/new/?edit=${P1}`);
    await expect(page.locator('[data-write] [data-state]')).toHaveText('ეს პოსტი ვერ მოიძებნა ან შენი არ არის.');
    await expect(form(page)).toBeHidden();
    await page.goto('/posts/new/?edit=abc');
    await expect(page.locator('[data-write] [data-state]')).toHaveText('ეს პოსტი ვერ მოიძებნა ან შენი არ არის.');
    expect(rpc(calls, 'post_get')).toEqual([{ pid: P1 }]);
    await page.unrouteAll();
    await mockSupabase(page, { signedIn: true, db: viewDb({ 'rpc/post_get': [full({ mine: true, status: 'hidden', hidden_reason: 'რეკლამა' })] }) });
    await page.goto(`/posts/new/?edit=${P1}`);
    await expect(page.locator('[data-write] [data-state]')).toContainText('ეს პოსტი დამალულია (რეკლამა). შესწორება მას არ აბრუნებს');
    await expect(form(page)).toBeVisible();
  });
});

test.describe('პროფილი და თამაშის გვერდი', () => {
  test('პროფილზე ჩანს წევრის ბოლო პოსტები და ბმული ყველაზე', async ({ page }) => {
    const calls = await mockSupabase(page, { db: { profile_stats: [profile({ username: 'gamer_one' })], 'rpc/post_feed': [row(), row({ id: P2, title: `მეორე პოსტი ${XSS}`, game_slug: null })] } });
    await page.goto('/profile/?u=gamer_one');
    const box = page.locator('[data-posts-box]');
    await expect(box.locator('.post-card')).toHaveCount(2);
    await expect(box.locator('.post-card h3 a').first()).toHaveAttribute('href', new RegExp(`/posts/view/\\?id=${P1}$`));
    await expect(box.getByRole('link', { name: 'ყველა პოსტი →' })).toHaveAttribute('href', /\/posts\/\?u=gamer_one$/);
    expect(rpc(calls, 'post_feed')).toEqual([{ p_kind: null, p_game: null, p_author: 'gamer_one', p_before: null, p_limit: 5 }]);
    await noXss(page);
    await noOverflow(page);
  });

  test('პროფილზე პოსტების ბლოკი არ ჩანს, თუ პოსტი არ არის', async ({ page }) => {
    await mockSupabase(page, { db: { profile_stats: [profile({ username: 'gamer_one' })], 'rpc/post_feed': [] } });
    await page.goto('/profile/?u=gamer_one');
    await expect(page.locator('[data-profile] [data-name]')).toBeVisible();
    await page.waitForLoadState('networkidle');
    await expect(page.locator('[data-posts-box]')).toBeHidden();
  });

  test('თამაშის გვერდზე ჩანს ბოლო სამი პოსტი, ბმული ყველაზე და ახლის დაწერაზე', async ({ page }) => {
    const calls = await mockSupabase(page, { db: { 'rpc/post_feed': [row(), row({ id: P2, title: 'მეორე პოსტი აქ' }), row({ id: P3, title: 'მესამე პოსტი აქ' }), row({ id: C1, title: 'მეოთხე პოსტი აქ' })] } });
    await page.goto('/games/hellven/');
    const box = page.locator('[data-game-posts]');
    await expect(box.getByRole('heading', { name: 'პოსტები ამ თამაშზე' })).toBeVisible();
    await expect(box.locator('.post-card')).toHaveCount(3);
    await expect(box.locator('.post-card').last()).toContainText('მესამე პოსტი აქ');
    await expect(box.locator('[data-empty]')).toBeHidden();
    await expect(box.getByRole('link', { name: 'ყველა პოსტი →' })).toHaveAttribute('href', /\/posts\/\?game=hellven$/);
    await expect(box.getByRole('link', { name: 'დაწერე პოსტი ამ თამაშზე' })).toHaveAttribute('href', /\/posts\/new\/\?game=hellven$/);
    expect(rpc(calls, 'post_feed')).toEqual([{ p_kind: null, p_game: 'hellven', p_author: null, p_before: null, p_limit: 4 }]);
    await noOverflow(page);
  });

  test('თამაშის გვერდი პოსტების გარეშე: მოწვევა დასაწერად; ბაზის შეცდომაზე ბლოკი არ ჩანს', async ({ page }) => {
    await mockSupabase(page, { db: { 'rpc/post_feed': [] } });
    await page.goto('/games/hellven/');
    const box = page.locator('[data-game-posts]');
    await expect(box.locator('[data-empty]')).toContainText('ამ თამაშზე პოსტი ჯერ არ არის');
    await expect(box.locator('[data-all]')).toBeHidden();
    await expect(box.getByRole('link', { name: 'დაწერე პოსტი ამ თამაშზე' })).toBeVisible();
    await page.unrouteAll();
    await mockSupabase(page, { fail: { 'rpc/post_feed': { status: 500, message: 'boom' } } });
    await page.goto('/games/hellven/');
    await expect(page.getByRole('heading', { name: 'რევიუები', exact: true })).toBeVisible();
    await page.waitForLoadState('networkidle');
    await expect(page.locator('[data-game-posts]')).toBeHidden();
  });
});

test.describe('გუნდის გვერდი', () => {
  const item = (over = {}) => ({
    kind: 'post', post_id: P1, comment_id: null, title: TITLE, excerpt: BODY, username: 'gamer_one', display_name: 'გეიმერი',
    status: 'published', hidden_reason: null, flags: 2, reasons: ['რეკლამაა', `სპამია ${XSS}`], at: '2026-10-05T10:00:00Z', ...over,
  });
  const hiddenComment = item({ kind: 'comment', comment_id: C1, excerpt: 'იყიდეთ იაფი გასაღებები', username: 'spam_er', display_name: '', status: 'hidden', hidden_reason: 'რეკლამა', flags: 0, reasons: null });
  const adminDb = (rank, over = {}) => ({
    'rpc/my_rank': rank, profile_stats: [profile()], reviews: [], game_claims: [], mod_log: [], 'rpc/staff_users': [], 'rpc/staff_playtests': [], 'rpc/staff_rewards': [],
    'rpc/staff_content': [item(), hiddenComment], ...over,
  });
  const box = (page) => page.locator('#posts');

  test('მოდერატორი ხედავს რიგს: ჯერ შეტყობინებული, მერე დამალული', async ({ page }) => {
    await mockSupabase(page, { signedIn: true, db: adminDb(1) });
    await page.goto('/admin/');
    const items = box(page).locator('[data-content-item]');
    await expect(items).toHaveCount(2);
    const first = items.first();
    await expect(first).toHaveAttribute('data-kind', 'post');
    await expect(first.locator('.who')).toHaveText('გეიმერი');
    await expect(first.locator('.who')).toHaveAttribute('href', /\/profile\/\?u=gamer_one$/);
    await expect(first.getByRole('link', { name: TITLE })).toHaveAttribute('href', new RegExp(`/posts/view/\\?id=${P1}$`));
    await expect(first.locator('[data-flags]')).toContainText('შეტყობინება: 2');
    await expect(first.locator('[data-flags] li')).toHaveText(['რეკლამაა', `სპამია ${XSS}`]);
    await expect(first.locator('[data-hide]')).toBeVisible();
    await expect(first.locator('[data-keep]')).toBeVisible();
    const second = items.nth(1);
    await expect(second).toHaveAttribute('data-kind', 'comment');
    await expect(second).toContainText('დამალვის მიზეზი: რეკლამა');
    await expect(second.locator('[data-restore]')).toBeVisible();
    await expect(second.locator('[data-flags]')).toHaveCount(0);
    await noXss(page);
    await noOverflow(page);
  });

  test('ცარიელი რიგი და შეცდომა', async ({ page }) => {
    await mockSupabase(page, { signedIn: true, db: adminDb(1, { 'rpc/staff_content': [] }) });
    await page.goto('/admin/');
    await expect(box(page)).toContainText('შეტყობინება და დამალული ნაწერი არ არის.');
    await page.unrouteAll();
    await mockSupabase(page, { signedIn: true, db: adminDb(1), fail: { 'rpc/staff_content': { status: 500, message: 'boom' } } });
    await page.goto('/admin/');
    await expect(box(page).locator('.msg.err')).toBeVisible();
  });

  test('დამალვას მიზეზი სჭირდება; „რჩება“ შეტყობინებებს ხურავს; დაბრუნება მუშაობს', async ({ page }) => {
    let rows = [item(), hiddenComment];
    const calls = await mockSupabase(page, { signedIn: true, db: adminDb(2, {
      'rpc/staff_content': () => rows,
      'rpc/moderate_post': (body) => { rows = rows.map((r) => (r.post_id === body.pid && r.kind === 'post' ? { ...r, status: 'hidden', hidden_reason: body.reason, flags: 0, reasons: null } : r)); return null; },
      'rpc/moderate_comment': (body) => { rows = rows.filter((r) => r.comment_id !== body.cid); return null; },
      'rpc/dismiss_flags': () => { rows = rows.filter((r) => r.kind !== 'post'); return 2; },
    }) });
    await page.goto('/admin/');
    const post = box(page).locator(`[data-content-item="${P1}"]`);
    await post.locator('[data-hide]').click();
    await expect(post.locator('.msg')).toContainText('დამალვას მიზეზი სჭირდება');
    expect(rpc(calls, 'moderate_post')).toEqual([]);
    await post.locator('input').fill('  რეკლამა  ');
    await post.locator('[data-hide]').click();
    await expect(post.locator('[data-restore]')).toBeVisible();
    await expect(post).toContainText('დამალვის მიზეზი: რეკლამა');
    expect(rpc(calls, 'moderate_post')).toEqual([{ pid: P1, hide: true, reason: 'რეკლამა' }]);
    // კომენტარის დაბრუნება
    await box(page).locator(`[data-content-item="${C1}"] [data-restore]`).click();
    await expect(box(page).locator('[data-content-item]')).toHaveCount(1);
    expect(rpc(calls, 'moderate_comment')).toEqual([{ cid: C1, hide: false, reason: null }]);
    // „რჩება“
    rows = [item()];
    await page.reload();
    await box(page).locator('[data-keep]').click();
    await expect(box(page)).toContainText('შეტყობინება და დამალული ნაწერი არ არის.');
    expect(rpc(calls, 'dismiss_flags')).toEqual([{ p_post: P1, p_comment: null }]);
  });

  test('ჟურნალში პოსტების მოქმედებები იკითხება', async ({ page }) => {
    const entry = (id, action, detail, target = null) => ({ id, actor_id: profile().id, action, target_user: target, target_review: null, detail, created_at: '2026-10-05T10:00:00Z' });
    await mockSupabase(page, { signedIn: true, db: adminDb(1, { 'rpc/staff_content': [], mod_log: [
      entry(3, 'flags_dismiss', { post: P1, count: 2 }),
      entry(2, 'comment_hide', { post: P1, comment: C1, reason: 'შეურაცხყოფა' }),
      entry(1, 'post_hide', { post: P1, title: TITLE, reason: 'რეკლამა' }),
    ] }) });
    await page.goto('/admin/');
    const log = page.locator('[data-log]');
    await expect(log).toContainText('დახურა შეტყობინებები: პოსტზე — 2 შეტყობინება, ნაწერი რჩება');
    await expect(log).toContainText('დამალა კომენტარი');
    await expect(log).toContainText('— მიზეზი: შეურაცხყოფა');
    await expect(log).toContainText(`დამალა პოსტი`);
    await expect(log).toContainText(`„${TITLE}“ — მიზეზი: რეკლამა`);
  });
});
