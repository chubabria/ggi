// სურათი, გიფი და ემოჯი კომენტარში: ჩვენება, ემოჯის არჩევა, ატვირთვა, წაშლა, გუნდის მიერ მოხსნა,
// ივენთის გვერდი და ანგარიშის წაშლა.
import { test, expect } from '@playwright/test';
import { mockSupabase, profile, XSS, PNG, GIF } from './mock.js';
import { FAKE_SUPABASE } from '../../playwright.config.js';

const P1 = 'aaaaaaaa-0000-4000-8000-0000000000a1';
const E1 = 'aaaaaaaa-0000-4000-8000-00000000e001';
const C1 = 'dddddddd-0000-4000-8000-0000000000d1';
const C2 = 'eeeeeeee-0000-4000-8000-0000000000e2';
const C3 = 'ffffffff-0000-4000-8000-0000000000f3';
const C4 = '11111111-0000-4000-8000-000000000014';
const NEW = '22222222-0000-4000-8000-000000000025';
const F1 = 'ffffffff-0000-4000-8000-0000000000f1.gif';
const F2 = 'ffffffff-0000-4000-8000-0000000000f2.webp';
const F3 = 'ffffffff-0000-4000-8000-0000000000f3.png';
const NAME = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}[.](webp|jpg|gif)$/;
const src = (file) => `${FAKE_SUPABASE}/storage/v1/object/public/comment-media/${file}`;

// post_get-ის სტრიქონი
const full = (over = {}) => ({
  id: P1, kind: 'devlog', title: 'Hellven: მეორე სამყაროს დემო მზადაა', body: 'ბოლო ორი თვე მეორე სამყაროზე ვმუშაობდით და დემო მზადაა.', game_slug: 'hellven',
  username: 'gamer_one', display_name: 'გეიმერი', created_at: '2026-10-01T10:00:00Z', edited_at: null, status: 'published', hidden_reason: null,
  comments: 1, likes: 12, liked: false, mine: false, flagged: false, ...over,
});
// comment_list-ის სტრიქონი
const note = (over = {}) => ({
  id: C1, body: 'მაგარია! განათება ძალიან მომეწონა.', username: 'dev_nika', display_name: '', created_at: '2026-10-02T10:00:00Z',
  parent_id: null, edited_at: null, score: 0, my_vote: 0, status: 'published', hidden_reason: null, mine: false, flagged: false,
  media: null, media_removed: null, ...over,
});
const me = { username: 'tester', display_name: 'ტესტერი', mine: true };
const viewDb = (over = {}) => ({ 'rpc/post_get': [full()], 'rpc/comment_list': [note()], 'rpc/my_rank': 0, 'rpc/add_comment': NEW, profile_stats: [profile()], ...over });
const rpc = (calls, name) => calls.filter((c) => c.table === `rpc/${name}`).map((c) => c.body);
const stored = (calls, op) => calls.filter((c) => c.storage === op);
const steps = (calls) => calls.filter((c) => c.storage || /^rpc\/(add_comment|add_event_comment|edit_comment|delete_comment|remove_comment_media|my_comment_media|delete_my_account)$/.test(c.table || '')).map((c) => c.storage || c.table);
const noOverflow = async (page) => expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), 'ჰორიზონტალური გადახვევა').toBeLessThanOrEqual(0);
const noXss = async (page) => expect(await page.evaluate(() => window.__xss)).toBeUndefined();
const cm = (page, id) => page.locator(`[data-comment="${id}"]`);
const pic = (c) => c.locator(':scope > .comment-media');
const text = (c) => c.locator(':scope > .comment-body');
const openMenu = async (c) => { await c.locator(':scope > .comment-head [data-menu]').click(); return c.locator(':scope > .comment-head .menu'); };
const box = (page) => page.locator('[data-comment-box]');
const photo = (name = 'ჩემი ფოტო IMG_2041.png') => ({ name, mimeType: 'image/png', buffer: PNG });
const gif = (name = 'funny.gif') => ({ name, mimeType: 'image/gif', buffer: GIF });
const send = (page) => page.getByRole('button', { name: 'დაწერა' });

test.describe('სურათი კომენტარში', () => {
  test('სტუმარი ხედავს სურათს და გიფს; უცნობი მისამართი არ იტვირთება', async ({ page }) => {
    const outside = [];
    page.on('request', (r) => { if (r.resourceType() === 'image' && /evil\.example/.test(r.url())) outside.push(r.url()); });
    await mockSupabase(page, { db: viewDb({ 'rpc/comment_list': [
      note({ media: F1 }),
      note({ id: C2, body: '', media: F2 }),
      note({ id: C3, body: 'ტექსტი დარჩა', media_removed: `წესებს არღვევს ${XSS}` }),
      note({ id: C4, body: 'უცხო მისამართი', media: 'https://evil.example/x.gif' }),
    ] }) });
    await page.goto(`/posts/view/?id=${P1}`);
    // გიფი ტექსტით
    const a = cm(page, C1);
    await expect(text(a)).toHaveText('მაგარია! განათება ძალიან მომეწონა.');
    await expect(pic(a)).toHaveAttribute('href', src(F1));
    await expect(pic(a)).toHaveAttribute('data-media', 'gif');
    await expect(pic(a)).toHaveAttribute('target', '_blank');
    await expect(pic(a).locator('img')).toHaveAttribute('src', src(F1));
    await expect(pic(a).locator('img')).toHaveAttribute('alt', 'კომენტარზე მიბმული გიფი');
    await expect(pic(a).locator('img')).toHaveAttribute('loading', 'lazy');
    // მხოლოდ სურათი: ტექსტის აბზაცი არ არის
    const b = cm(page, C2);
    await expect(pic(b)).toHaveAttribute('data-media', 'image');
    await expect(text(b)).toHaveCount(0);
    await expect(b.locator(':scope > .comment-acts [data-up]')).toBeVisible();
    // გუნდის მოხსნილი სურათი: მიზეზი ჩანს, ტექსტი რჩება
    const c = cm(page, C3);
    await expect(c.locator(':scope > [data-media-removed]')).toHaveText(`სურათი მოხსნა გუნდმა: წესებს არღვევს ${XSS}`);
    await expect(pic(c)).toHaveCount(0);
    await expect(text(c)).toHaveText('ტექსტი დარჩა');
    // ბაზიდან მოსული უცხო მისამართი სურათად არ იხატება
    await expect(pic(cm(page, C4))).toHaveCount(0);
    await expect(page.locator('img[src*="evil.example"]')).toHaveCount(0);
    expect(outside).toEqual([]);
    // სტუმარს ატვირთვის ღილაკი არ აქვს
    await expect(page.locator('[data-media-pick]')).toBeHidden();
    await expect(page.locator('[data-emoji-open]')).toBeHidden();
    await expect(page.locator('[data-comments]')).not.toContainText('null');
    await noXss(page);
    await noOverflow(page);
  });

  test('ფაილი აღარ არსებობს: ცარიელი ჩარჩო არ რჩება', async ({ page }) => {
    await mockSupabase(page, { db: viewDb({ 'rpc/comment_list': [note({ media: F1 }), note({ id: C2, body: 'მეორე', media: F2 })] }), fail: { 'storage/get': F1 } });
    await page.goto(`/posts/view/?id=${P1}`);
    await expect(pic(cm(page, C2)).locator('img')).toBeVisible();
    await expect(pic(cm(page, C1))).toHaveCount(0);
    await expect(text(cm(page, C1))).toBeVisible();
  });
});

test.describe('ემოჯი', () => {
  test('წევრი ირჩევს ემოჯის: ჩაისმება კურსორის ადგილას და კომენტარი ჩვეულებრივ იგზავნება', async ({ page }) => {
    const calls = await mockSupabase(page, { signedIn: true, db: viewDb() });
    await page.goto(`/posts/view/?id=${P1}`);
    const area = page.locator('#comment-body');
    const open = box(page).locator('[data-emoji-open]');
    const pop = box(page).locator('[data-emoji-pop]');
    await expect(pop).toBeHidden();
    await expect(open).toHaveAttribute('aria-expanded', 'false');
    await area.fill('კარგია!');
    await area.evaluate((el) => el.setSelectionRange(5, 5));
    await open.click();
    await expect(pop).toBeVisible();
    await expect(open).toHaveAttribute('aria-expanded', 'true');
    await expect(pop.locator('.emoji-group p')).toHaveText(['სახეები', 'ჟესტები', 'თამაშები']);
    expect(await pop.locator('[data-emoji]').count()).toBeGreaterThanOrEqual(60);
    await pop.locator('[data-emoji="🔥"]').click();
    await expect(area).toHaveValue('კარგი🔥ა!');
    // ფანჯარა ღია რჩება, რომ რამდენიმე აირჩიო; შემდეგი ემოჯი წინას გვერდით ჩაისმება
    await pop.locator('[data-emoji="👍"]').click();
    await expect(area).toHaveValue('კარგი🔥👍ა!');
    await page.keyboard.press('Escape');
    await expect(pop).toBeHidden();
    await expect(open).toBeFocused();
    await open.click();
    await page.locator('h1').first().click();
    await expect(pop).toBeHidden();

    // ღია ფანჯარა გაგზავნის ღილაკს არ ფარავს
    await open.click();
    await expect(pop).toBeVisible();
    await send(page).click();
    await expect.poll(() => rpc(calls, 'add_comment')).toEqual([{ pid: P1, p_body: 'კარგი🔥👍ა!', p_parent: null }]);
    expect(stored(calls, 'upload')).toHaveLength(0);
    await noOverflow(page);
  });

  test('ემოჯი პასუხის და შესწორების ფორმაშიც არის; შესწორებისას სურათის ღილაკი არ არის', async ({ page }) => {
    const calls = await mockSupabase(page, { signedIn: true, db: viewDb({ 'rpc/comment_list': [note(), note({ id: C2, body: 'ჩემი კომენტარი', ...me })], 'rpc/edit_comment': null }) });
    await page.goto(`/posts/view/?id=${P1}`);
    await cm(page, C1).locator(':scope > .comment-acts [data-reply]').click();
    const reply = cm(page, C1).locator('[data-reply-form]');
    await expect(reply.locator('[data-media-pick]')).toBeVisible();
    await reply.locator('[data-emoji-open]').click();
    await reply.locator('[data-emoji="🎮"]').click();
    await expect(reply.locator('textarea')).toHaveValue('🎮');

    const menu = await openMenu(cm(page, C2));
    await menu.locator('[data-edit]').click();
    const edit = cm(page, C2).locator('[data-edit-form]');
    await expect(edit.locator('[data-media-pick]')).toHaveCount(0);
    await edit.locator('[data-emoji-open]').click();
    // ერთდროულად ერთი ფანჯარაა ღია
    await expect(reply.locator('[data-emoji-pop]')).toBeHidden();
    await edit.locator('[data-emoji="✅"]').click();
    await expect(edit.locator('textarea')).toHaveValue('ჩემი კომენტარი✅');
    await edit.getByRole('button', { name: 'შენახვა' }).click();
    await expect.poll(() => rpc(calls, 'edit_comment')).toEqual([{ cid: C2, p_body: 'ჩემი კომენტარი✅' }]);
  });
});

test.describe('სურათის ატვირთვა', () => {
  test('ფოტო: მცირდება და ინახება ახალი სახელით; კომენტარი ტექსტის გარეშეც იგზავნება', async ({ page }) => {
    const calls = await mockSupabase(page, { signedIn: true, db: viewDb() });
    await page.goto(`/posts/view/?id=${P1}`);
    const preview = box(page).locator('[data-media-preview]');
    await expect(preview).toBeHidden();
    await expect(box(page).locator('[data-media-input]')).toHaveAttribute('accept', 'image/jpeg,image/png,image/webp,image/gif');
    await box(page).locator('[data-media-input]').setInputFiles(photo());
    await expect(preview.locator('img')).toBeVisible();
    await expect(preview.locator('[data-media-clear]')).toBeVisible();
    // არჩევისას ჯერ არაფერი იტვირთება
    expect(stored(calls, 'upload')).toHaveLength(0);

    await send(page).click();
    await expect.poll(() => rpc(calls, 'add_comment')).toHaveLength(1);
    const up = stored(calls, 'upload');
    expect(up).toHaveLength(1);
    const name = up[0].path.replace('comment-media/', '');
    // ორიგინალი სახელი და წევრის ნომერი არსად მიდის; ფოტო WebP-ად (ან JPEG-ად) ინახება, PNG-ად არა
    expect(name).toMatch(NAME);
    expect(name).not.toMatch(/gif$/);
    expect(JSON.stringify(calls)).not.toContain('IMG_2041');
    expect(rpc(calls, 'add_comment')).toEqual([{ pid: P1, p_body: '', p_parent: null, p_media: name }]);
    expect(steps(calls)).toEqual(['upload', 'rpc/add_comment']);
    // ფორმა სუფთავდება
    await expect(preview).toBeHidden();
    await expect(page.locator('#comment-body')).toHaveValue('');
    await expect(box(page).locator('[data-comment-msg]')).toBeEmpty();
    await noOverflow(page);
  });

  test('გიფი უცვლელად იტვირთება, ტექსტთან ერთად', async ({ page }) => {
    const calls = await mockSupabase(page, { signedIn: true, db: viewDb() });
    await page.goto(`/posts/view/?id=${P1}`);
    await page.locator('#comment-body').fill('  ზუსტად ასე  ');
    await box(page).locator('[data-media-input]').setInputFiles(gif());
    await send(page).click();
    await expect.poll(() => rpc(calls, 'add_comment')).toHaveLength(1);
    const name = stored(calls, 'upload')[0].path.replace('comment-media/', '');
    expect(name).toMatch(/[.]gif$/);
    expect(name).toMatch(NAME);
    expect(rpc(calls, 'add_comment')[0]).toEqual({ pid: P1, p_body: 'ზუსტად ასე', p_parent: null, p_media: name });
  });

  test('არასწორი ფაილი არ მიიღება; მოხსნილი სურათის შემდეგ ცარიელი კომენტარი არ იგზავნება', async ({ page }) => {
    const calls = await mockSupabase(page, { signedIn: true, db: viewDb() });
    await page.goto(`/posts/view/?id=${P1}`);
    const input = box(page).locator('[data-media-input]');
    await input.setInputFiles({ name: 'clip.mp4', mimeType: 'video/mp4', buffer: Buffer.from('x') });
    await expect(box(page).locator('[data-composer] .media-msg')).toHaveText('აირჩიე სურათი (JPG, PNG, WebP) ან გიფი.');
    await expect(box(page).locator('[data-media-preview]')).toBeHidden();
    // 5 MB-ზე დიდი გიფი
    await input.setInputFiles({ name: 'big.gif', mimeType: 'image/gif', buffer: Buffer.concat([GIF, Buffer.alloc(5242880)]) });
    await expect(box(page).locator('[data-composer] .media-msg')).toHaveText('გიფი ძალიან დიდია (მაქსიმუმ 5 MB).');
    // გატეხილი „სურათი“: არჩევა გადის, მომზადება ვერა
    await input.setInputFiles({ name: 'broken.png', mimeType: 'image/png', buffer: Buffer.from('not an image') });
    await send(page).click();
    await expect(box(page).locator('[data-comment-msg]')).toHaveText('სურათი ვერ წაიკითხა. სცადე სხვა ფაილი.');

    await input.setInputFiles(photo());
    await box(page).locator('[data-media-clear]').click();
    await expect(box(page).locator('[data-media-preview]')).toBeHidden();
    await send(page).click();
    await page.waitForTimeout(200);
    expect(steps(calls)).toEqual([]);
  });

  test('ერთი სიმბოლო სურათთან ერთად: ტექსტი ატვირთვამდე მოწმდება', async ({ page }) => {
    const calls = await mockSupabase(page, { signedIn: true, db: viewDb() });
    await page.goto(`/posts/view/?id=${P1}`);
    await page.locator('#comment-body').fill('ა');
    await box(page).locator('[data-media-input]').setInputFiles(photo());
    await send(page).click();
    await expect(box(page).locator('[data-comment-msg]')).toContainText('ტექსტი ძალიან მოკლეა');
    expect(steps(calls)).toEqual([]);
    // არჩეული სურათი რჩება
    await expect(box(page).locator('[data-media-preview] img')).toBeVisible();
  });

  test('ატვირთვის უარი ჩანს; თუ კომენტარი ვერ დაიწერა, ფაილი კალათიდან იშლება', async ({ page }) => {
    const calls = await mockSupabase(page, { signedIn: true, db: viewDb(), fail: { 'storage/upload': { status: 403, message: 'new row violates row-level security policy' } } });
    await page.goto(`/posts/view/?id=${P1}`);
    await box(page).locator('[data-media-input]').setInputFiles(photo());
    await send(page).click();
    await expect(box(page).locator('[data-comment-msg]')).toContainText('დღეში მაქსიმუმ 60 ფაილი');
    expect(rpc(calls, 'add_comment')).toHaveLength(0);
    await expect(box(page).locator('[data-media-preview] img')).toBeVisible();

    await page.unrouteAll();
    const again = await mockSupabase(page, { signedIn: true, db: viewDb(), fail: { 'rpc/add_comment': { status: 400, message: 'too many comments' } } });
    await page.goto(`/posts/view/?id=${P1}`);
    await box(page).locator('[data-media-input]').setInputFiles(gif());
    await send(page).click();
    await expect(box(page).locator('[data-comment-msg]')).toContainText('დღეში მაქსიმუმ 50 კომენტარი');
    expect(steps(again)).toEqual(['upload', 'rpc/add_comment', 'remove']);
    expect(stored(again, 'remove')[0]).toMatchObject({ path: 'comment-media', body: { prefixes: [stored(again, 'upload')[0].path.replace('comment-media/', '')] } });
  });

  test('პასუხი სურათით', async ({ page }) => {
    const calls = await mockSupabase(page, { signedIn: true, db: viewDb() });
    await page.goto(`/posts/view/?id=${P1}`);
    await cm(page, C1).locator(':scope > .comment-acts [data-reply]').click();
    const form = cm(page, C1).locator('[data-reply-form]');
    await form.locator('[data-media-input]').setInputFiles(gif());
    await expect(form.locator('[data-media-preview] img')).toBeVisible();
    await form.getByRole('button', { name: 'პასუხი' }).click();
    await expect.poll(() => rpc(calls, 'add_comment')).toHaveLength(1);
    const name = stored(calls, 'upload')[0].path.replace('comment-media/', '');
    expect(rpc(calls, 'add_comment')[0]).toEqual({ pid: P1, p_body: '', p_parent: C1, p_media: name });
    // მთავარი ფორმა ხელუხლებელია
    await expect(box(page).locator('[data-media-preview]')).toBeHidden();
  });
});

test.describe('სურათის წაშლა და მოხსნა', () => {
  test('ავტორი შლის კომენტარს: მისი სურათიც იშლება კალათიდან', async ({ page }) => {
    const calls = await mockSupabase(page, { signedIn: true, db: viewDb({ 'rpc/comment_list': [note({ ...me, body: '', media: F2 })], 'rpc/delete_comment': true }) });
    await page.goto(`/posts/view/?id=${P1}`);
    const menu = await openMenu(cm(page, C1));
    // საკუთარ სურათს ავტორი „მოხსნით“ არ შლის: ეს გუნდის ღილაკია
    await expect(menu.locator('[data-media-remove]')).toHaveCount(0);
    await menu.locator('[data-delete]').click();
    await menu.locator('[data-delete]').click();
    await expect.poll(() => stored(calls, 'remove')).toHaveLength(1);
    expect(steps(calls)).toEqual(['rpc/delete_comment', 'remove']);
    expect(stored(calls, 'remove')[0]).toMatchObject({ method: 'DELETE', path: 'comment-media', body: { prefixes: [F2] } });
  });

  test('ავტორი ასწორებს მხოლოდ სურათისგან შემდგარ კომენტარს: ტექსტი შეიძლება ცარიელი დარჩეს', async ({ page }) => {
    const calls = await mockSupabase(page, { signedIn: true, db: viewDb({ 'rpc/comment_list': [note({ ...me, body: '', media: F2 }), note({ id: C2, ...me, body: 'უსურათო' })], 'rpc/edit_comment': null }) });
    await page.goto(`/posts/view/?id=${P1}`);
    await (await openMenu(cm(page, C1))).locator('[data-edit]').click();
    const form = cm(page, C1).locator('[data-edit-form]');
    await form.getByRole('button', { name: 'შენახვა' }).click();
    await expect.poll(() => rpc(calls, 'edit_comment')).toEqual([{ cid: C1, p_body: '' }]);
    // უსურათო კომენტარი ცარიელი ვერ შეინახება (ველი სავალდებულოა)
    await (await openMenu(cm(page, C2))).locator('[data-edit]').click();
    const plain = cm(page, C2).locator('[data-edit-form]');
    await plain.locator('textarea').fill('');
    await plain.getByRole('button', { name: 'შენახვა' }).click();
    await page.waitForTimeout(200);
    expect(rpc(calls, 'edit_comment')).toHaveLength(1);
  });

  test('მოდერატორი ხსნის სურათს მიზეზით: ჯერ ფაილი იშლება, მერე კომენტარზე მიზეზი იწერება', async ({ page }) => {
    const calls = await mockSupabase(page, { signedIn: true, db: viewDb({ 'rpc/my_rank': 1, 'rpc/comment_list': [note({ media: F3 }), note({ id: C2, body: 'უსურათო' })] }) });
    await page.goto(`/posts/view/?id=${P1}`);
    await expect((await openMenu(cm(page, C2))).locator('[data-media-remove]')).toHaveCount(0);
    await (await openMenu(cm(page, C1))).locator('[data-media-remove]').click();
    const form = cm(page, C1).locator('[data-reason-form]');
    await form.locator('input').fill('აა');
    await form.getByRole('button', { name: 'სურათის მოხსნა' }).click();
    await expect(form.locator('.msg')).toContainText('დაწერე მიზეზი');
    expect(steps(calls)).toEqual([]);
    await form.locator('input').fill('  წესებს არღვევს  ');
    await form.getByRole('button', { name: 'სურათის მოხსნა' }).click();
    await expect.poll(() => rpc(calls, 'remove_comment_media')).toEqual([{ cid: C1, reason: 'წესებს არღვევს' }]);
    expect(steps(calls)).toEqual(['remove', 'rpc/remove_comment_media']);
    expect(stored(calls, 'remove')[0].body).toEqual({ prefixes: [F3] });
  });

  test('წევრს სურათის მოხსნა არ აქვს; თუ ფაილი ვერ წაიშალა, კომენტარი არ იცვლება', async ({ page }) => {
    await mockSupabase(page, { signedIn: true, db: viewDb({ 'rpc/comment_list': [note({ media: F3 })] }) });
    await page.goto(`/posts/view/?id=${P1}`);
    await expect((await openMenu(cm(page, C1))).locator('[data-media-remove]')).toHaveCount(0);

    await page.unrouteAll();
    const calls = await mockSupabase(page, { signedIn: true, db: viewDb({ 'rpc/my_rank': 2, 'rpc/comment_list': [note({ media: F3 })] }), fail: { 'storage/remove': { status: 403, message: 'denied' } } });
    await page.goto(`/posts/view/?id=${P1}`);
    await (await openMenu(cm(page, C1))).locator('[data-media-remove]').click();
    const form = cm(page, C1).locator('[data-reason-form]');
    await form.locator('input').fill('წესებს არღვევს');
    await form.getByRole('button', { name: 'სურათის მოხსნა' }).click();
    await expect(form.locator('.msg')).toHaveText('ჯერ ფაილი უნდა წაიშალოს. სცადე თავიდან.');
    expect(rpc(calls, 'remove_comment_media')).toHaveLength(0);
  });
});

test.describe('სურათი ივენთის კითხვებში და ანგარიშის წაშლა', () => {
  test('ივენთის ქვეშ სურათი ჩანს და ახალი იგზავნება add_event_comment-ით', async ({ page }) => {
    const event = { id: E1, kind: 'jam', title: 'GGI Jam 2026', organizer: 'GGI', starts_on: '2026-11-01', ends_on: null, place: 'თბილისი', open_books: false, report_at: null,
      about: 'სამდღიანი ჯემი თბილისში: თემა პირველ დღეს ცხადდება.', link: null, status: 'published', status_reason: null, report_note: null, report_edited_at: null,
      created_at: '2026-10-01T10:00:00Z', edited_at: null, username: 'gamer_one', display_name: 'გეიმერი', mine: false, comments: 1 };
    const calls = await mockSupabase(page, { signedIn: true, db: { 'rpc/event_get': [event], 'rpc/event_report': [], 'rpc/event_doc_list': [], 'rpc/event_comment_list': [note({ media: F1 })],
      'rpc/add_event_comment': NEW, 'rpc/my_rank': 0, profile_stats: [profile()] } });
    await page.goto(`/events/view/?id=${E1}`);
    await expect(pic(cm(page, C1)).locator('img')).toHaveAttribute('src', src(F1));
    await box(page).locator('[data-media-input]').setInputFiles(photo());
    await page.locator('#comment-body').fill('ჩეკის ფოტო');
    await send(page).click();
    await expect.poll(() => rpc(calls, 'add_event_comment')).toHaveLength(1);
    const name = stored(calls, 'upload')[0].path.replace('comment-media/', '');
    expect(rpc(calls, 'add_event_comment')[0]).toEqual({ eid: E1, p_body: 'ჩეკის ფოტო', p_parent: null, p_media: name });
    // ივენთის დოკუმენტების კალათაში არაფერი მიდის
    expect(calls.filter((c) => c.storage && c.path.startsWith('event-docs'))).toHaveLength(0);
  });

  test('ანგარიშის წაშლა: ჯერ წევრის სურათები იშლება, მერე ანგარიში', async ({ page }) => {
    const calls = await mockSupabase(page, { signedIn: true, db: { profile_stats: [profile()], 'rpc/my_comment_media': [F1, F2, F3] } });
    await page.goto('/profile/');
    page.once('dialog', (d) => d.accept());
    await page.evaluate(() => sessionStorage.setItem('__signed_out', '1'));
    await page.getByRole('button', { name: 'ანგარიშის წაშლა' }).click();
    await expect(page).toHaveURL(/\/login\/$/);
    expect(steps(calls)).toEqual(['rpc/my_comment_media', 'remove', 'rpc/delete_my_account']);
    expect(stored(calls, 'remove')[0]).toMatchObject({ path: 'comment-media', body: { prefixes: [F1, F2, F3] } });
  });

  test('თუ სურათები ვერ წაიშალა, ანგარიში არ იშლება', async ({ page }) => {
    const calls = await mockSupabase(page, { signedIn: true, db: { profile_stats: [profile()], 'rpc/my_comment_media': [F1] }, fail: { 'storage/remove': { status: 500, message: 'boom' } } });
    await page.goto('/profile/');
    const said = [];
    page.on('dialog', (d) => { said.push(d.message()); d.accept(); });
    await page.getByRole('button', { name: 'ანგარიშის წაშლა' }).click();
    await expect.poll(() => said.length).toBe(2);
    expect(said[1]).toContain('ანგარიში არ წაშლილა');
    expect(rpc(calls, 'delete_my_account')).toHaveLength(0);
    await expect(page).toHaveURL(/\/profile\/$/);
  });
});
