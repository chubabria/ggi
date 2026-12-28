// ფოტოები პოსტში: არჩევა, შეკუმშვა ნამდვილ ბრაუზერში, ატვირთვა, შესწორება, ჩვენება, წაშლა და გუნდის მიერ მოხსნა.
import { test, expect } from '@playwright/test';
import { mockSupabase, profile, PNG, GIF } from './mock.js';
import { FAKE_SUPABASE } from '../../playwright.config.js';

const P1 = 'aaaaaaaa-0000-4000-8000-0000000000a1';
const F1 = 'ffffffff-0000-4000-8000-0000000000f1.webp';
const F2 = 'ffffffff-0000-4000-8000-0000000000f2.jpg';
const BODY = 'ბოლო ორი თვე მეორე სამყაროზე ვმუშაობდით და დემო მზადაა.';
const src = (f) => `${FAKE_SUPABASE}/storage/v1/object/public/post-media/${f}`;
const NAME = /^post-media\/[0-9a-f-]{36}[.]webp$/;
const row = (over = {}) => ({ id: P1, kind: 'devlog', title: 'მეორე სამყაროს დემო', excerpt: BODY, game_slug: null, username: 'gamer_one', display_name: 'გეიმერი',
  created_at: '2026-10-01T10:00:00Z', edited: false, comments: 0, likes: 0, liked: false, cover: null, ...over });
const full = (over = {}) => ({ id: P1, kind: 'devlog', title: 'მეორე სამყაროს დემო', body: BODY, game_slug: null, username: 'gamer_one', display_name: 'გეიმერი',
  created_at: '2026-10-01T10:00:00Z', edited_at: null, status: 'published', hidden_reason: null, comments: 0, likes: 0, liked: false, mine: false, flagged: false,
  media: [], media_removed: null, ...over });
const db = (over = {}) => ({ 'rpc/post_get': [full()], 'rpc/comment_list': [], 'rpc/post_feed': [], 'rpc/my_rank': 0, 'rpc/create_post': P1, 'rpc/edit_post': null, profile_stats: [profile()], ...over });
const rpc = (calls, name) => calls.filter((c) => c.table === `rpc/${name}`).map((c) => c.body);
const stored = (calls, op) => calls.filter((c) => c.storage === op);
const png = (name = 'IMG_2041.png') => ({ name, mimeType: 'image/png', buffer: PNG });
const form = (page) => page.locator('[data-write] [data-form]');
const input = (page) => page.locator('[data-photo-input]');
const thumbs = (page) => page.locator('[data-photo]');
const fill = async (page) => { await page.locator('#post-title').fill('დევლოგი ფოტოებით'); await page.locator('#post-body').fill(BODY); };
const publish = (page) => page.getByRole('button', { name: 'გამოქვეყნება' }).click();
const noOverflow = async (page) => expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);

test('დიდი ფოტო იკუმშება 1280 წერტილამდე და 300 KB-მდე, მერე იტვირთება და პოსტს ებმება', async ({ page }) => {
  const calls = await mockSupabase(page, { signedIn: true, db: db() });
  await page.goto('/posts/new/');
  await fill(page);
  // ხმაურიანი 4000×3000 JPG: ყველაზე ცუდი შემთხვევა შეკუმშვისთვის. ფოტო გვერდში იქმნება და ველში ჯდება.
  const before = await page.evaluate(async () => {
    const small = Object.assign(document.createElement('canvas'), { width: 1000, height: 750 });
    const g = small.getContext('2d');
    const px = g.createImageData(1000, 750);
    for (let i = 0; i < px.data.length; i++) px.data[i] = i % 4 === 3 ? 255 : (i / 3000) % 160 + Math.random() * 60;
    g.putImageData(px, 0, 0);
    const c = Object.assign(document.createElement('canvas'), { width: 4000, height: 3000 });
    c.getContext('2d').drawImage(small, 0, 0, 4000, 3000);
    const blob = await new Promise((done) => { c.toBlob(done, 'image/jpeg', 0.95); });
    const dt = new DataTransfer();
    dt.items.add(new File([blob], 'big.jpg', { type: 'image/jpeg' }));
    const el = document.querySelector('[data-photo-input]');
    el.files = dt.files;
    el.dispatchEvent(new Event('change', { bubbles: true }));
    return blob.size;
  });
  expect(before).toBeGreaterThan(1048576);
  await expect(thumbs(page)).toHaveCount(1);
  const out = await thumbs(page).locator('img').evaluate(async (img) => { await img.decode(); const b = await (await fetch(img.src)).blob(); return { w: img.naturalWidth, h: img.naturalHeight, size: b.size, type: b.type }; });
  expect(out.type).toBe('image/webp');
  expect(Math.max(out.w, out.h)).toBeLessThanOrEqual(1280);
  expect(out.w / out.h).toBeCloseTo(4 / 3, 1);
  expect(out.size).toBeLessThanOrEqual(307200);
  await expect(page.locator('[data-preview] .post-cover img')).toHaveAttribute('src', /^blob:/);
  expect(stored(calls, 'upload')).toHaveLength(0);
  await noOverflow(page);
  await publish(page);
  await page.waitForURL(/\/posts\/view\//);
  const ups = stored(calls, 'upload');
  expect(ups).toHaveLength(1);
  expect(ups[0].path).toMatch(NAME);
  expect(rpc(calls, 'create_post')[0].p_media).toEqual([ups[0].path.replace('post-media/', '')]);
});

test('ოთხზე მეტი და გიფი არ მიიღება; მოხსნილი ფოტო არ იტვირთება', async ({ page }) => {
  const calls = await mockSupabase(page, { signedIn: true, db: db() });
  await page.goto('/posts/new/');
  await fill(page);
  await input(page).setInputFiles({ name: 'a.gif', mimeType: 'image/gif', buffer: GIF });
  await expect(page.locator('[data-photo-msg]')).toHaveText('აირჩიე ფოტო: JPG, PNG ან WebP.');
  await expect(thumbs(page)).toHaveCount(0);
  await input(page).setInputFiles([1, 2, 3, 4, 5].map((n) => png(`${n}.png`)));
  await expect(page.locator('[data-photo-msg]')).toHaveText('ერთ პოსტზე მაქსიმუმ 4 ფოტო შეიძლება.');
  await expect(thumbs(page)).toHaveCount(4);
  await expect(page.locator('[data-photo-pick]')).toBeDisabled();
  await page.getByRole('button', { name: 'მოხსენი ფოტო 2' }).click();
  await expect(thumbs(page)).toHaveCount(3);
  await expect(page.locator('[data-photo-pick]')).toBeEnabled();
  await noOverflow(page);
  await publish(page);
  await page.waitForURL(/\/posts\/view\//);
  expect(stored(calls, 'upload')).toHaveLength(3);
  expect(rpc(calls, 'create_post')[0].p_media).toHaveLength(3);
});

test('პოსტი ვერ შეინახა: ატვირთული ფაილი იშლება და ფოტო ფორმაში რჩება', async ({ page }) => {
  const calls = await mockSupabase(page, { signedIn: true, db: db(), fail: { 'rpc/create_post': { status: 400, message: 'too many posts' } } });
  await page.goto('/posts/new/');
  await fill(page);
  await input(page).setInputFiles(png());
  await expect(thumbs(page)).toHaveCount(1);
  await publish(page);
  await expect(form(page).locator('[data-msg]')).toContainText('დღეში მაქსიმუმ 5 პოსტი');
  const [up] = stored(calls, 'upload');
  expect(stored(calls, 'remove').map((c) => c.body.prefixes)).toEqual([[up.path.replace('post-media/', '')]]);
  await expect(thumbs(page)).toHaveCount(1);
  await expect(form(page).locator('[data-submit]')).toBeEnabled();
});

test('ატვირთვის უარი: პოსტი არ იწერება და მიზეზი ჩანს', async ({ page }) => {
  const calls = await mockSupabase(page, { signedIn: true, db: db(), fail: { 'storage/upload': { status: 403, message: 'new row violates row-level security policy' } } });
  await page.goto('/posts/new/');
  await fill(page);
  await input(page).setInputFiles(png());
  await expect(thumbs(page)).toHaveCount(1);
  await publish(page);
  await expect(form(page).locator('[data-msg]')).toContainText('დღეში მაქსიმუმ 30 ფოტო');
  expect(rpc(calls, 'create_post')).toEqual([]);
});

test('ფილტრი: დაბლოკილი ფოტო იხსნება, სუფთა რჩება და მეორე ცდაზე ქვეყნდება', async ({ page }) => {
  let n = 0;
  const calls = await mockSupabase(page, { signedIn: true, db: db({ 'fn/check-media': () => ({ result: (n += 1) === 1 ? 'blocked' : 'ok' }) }) });
  await page.goto('/posts/new/');
  await fill(page);
  await input(page).setInputFiles([png('1.png'), png('2.png')]);
  await expect(thumbs(page)).toHaveCount(2);
  await publish(page);
  await expect(form(page).locator('[data-msg]')).toContainText('ავტომატურმა ფილტრმა დაბლოკა');
  await expect(thumbs(page)).toHaveCount(1);
  expect(rpc(calls, 'create_post')).toEqual([]);
  expect(calls.filter((c) => c.fn === 'check-media').every((c) => c.body.bucket === 'post-media' && /[.]webp$/.test(c.body.name))).toBe(true);
  expect(stored(calls, 'remove')).toHaveLength(1);
  await publish(page);
  await page.waitForURL(/\/posts\/view\//);
  expect(rpc(calls, 'create_post')[0].p_media).toHaveLength(1);
});

test('ფილტრი: შეუმოწმებელ ფოტოს ბაზა არ იღებს და მიზეზი გასაგებია', async ({ page }) => {
  await mockSupabase(page, { signedIn: true, db: db(), fail: { 'fn/check-media': { status: 503, error: 'not configured' }, 'rpc/create_post': { status: 400, message: 'not checked' } } });
  await page.goto('/posts/new/');
  await fill(page);
  await input(page).setInputFiles(png());
  await expect(thumbs(page)).toHaveCount(1);
  await publish(page);
  await expect(form(page).locator('[data-msg]')).toHaveText('სურათის შემოწმება ვერ მოხერხდა. სცადე ცოტა ხანში.');
});

test('ფილტრი კომენტარზე: დაბლოკილი სურათი იხსნება, ტექსტი რჩება', async ({ page }) => {
  const calls = await mockSupabase(page, { signedIn: true, db: db({ 'fn/check-media': { result: 'blocked' } }) });
  await page.goto(`/posts/view/?id=${P1}`);
  const box = page.locator('[data-comment-box]');
  await box.locator('textarea').fill('ნახე ეს სურათი');
  await box.locator('[data-media-input]').setInputFiles(png());
  await page.getByRole('button', { name: 'დაწერა' }).click();
  await expect(page.locator('[data-comment-msg]')).toContainText('ავტომატურმა ფილტრმა დაბლოკა');
  await expect(box.locator('[data-media-preview]')).toBeHidden();
  await expect(box.locator('textarea')).toHaveValue('ნახე ეს სურათი');
  expect(rpc(calls, 'add_comment')).toEqual([]);
});

test('შესწორება: ძველი ფოტო ჩანს; მოხსნილი შენახვის მერე იშლება კალათიდან', async ({ page }) => {
  const calls = await mockSupabase(page, { signedIn: true, db: db({ 'rpc/post_get': [full({ mine: true, media: [F1, F2] })] }) });
  await page.goto(`/posts/new/?edit=${P1}`);
  await expect(thumbs(page).locator('img').first()).toHaveAttribute('src', src(F1));
  await page.getByRole('button', { name: 'მოხსენი ფოტო 1' }).click();
  await page.getByRole('button', { name: 'შენახვა' }).click();
  await page.waitForURL(/\/posts\/view\//);
  expect(rpc(calls, 'edit_post')[0].p_media).toEqual([F2]);
  expect(stored(calls, 'remove').map((c) => c.body.prefixes)).toEqual([[F1]]);
});

test('ლენტაში პირველი ფოტო ჩანს, პოსტში ყველა; უცხო მისამართი არ იხატება', async ({ page }) => {
  await mockSupabase(page, { db: db({ 'rpc/post_feed': [row({ cover: F1 }), row({ id: P1.replace('a1', 'a2'), cover: 'https://evil.example/x.webp' })], 'rpc/post_get': [full({ media: [F1, F2, 'https://evil.example/x.webp'] })] }) });
  await page.goto('/posts/');
  await expect(page.locator('.post-card')).toHaveCount(2);
  await expect(page.locator('.post-cover img')).toHaveCount(1);
  await expect(page.locator('.post-cover img')).toHaveAttribute('src', src(F1));
  await noOverflow(page);
  await page.goto(`/posts/view/?id=${P1}`);
  await expect(page.locator('[data-post-photos] img')).toHaveCount(2);
  await expect(page.locator('[data-post-photos] a').first()).toHaveAttribute('href', src(F1));
  await expect(page.locator('[data-photos-remove]')).toHaveCount(0);
  await noOverflow(page);
});

test('პოსტის წაშლა ფოტოებსაც შლის', async ({ page }) => {
  const calls = await mockSupabase(page, { signedIn: true, db: db({ 'rpc/post_get': [full({ mine: true, media: [F1, F2] })], 'rpc/delete_post': true }) });
  await page.goto(`/posts/view/?id=${P1}`);
  await page.locator('[data-delete]').click();
  await page.locator('[data-delete]').click();
  await page.waitForURL(/\/posts\/$/);
  expect(stored(calls, 'remove').map((c) => c.body.prefixes)).toEqual([[F1, F2]]);
});

test('გუნდი ხსნის ფოტოებს მიზეზით და მიზეზი ჩანს', async ({ page }) => {
  let post = full({ media: [F1] });
  const calls = await mockSupabase(page, { signedIn: true, db: db({ 'rpc/my_rank': 1, 'rpc/post_get': () => [post], 'rpc/remove_post_media': () => { post = full({ media_removed: 'სხვისი ფოტო' }); return null; } }) });
  await page.goto(`/posts/view/?id=${P1}`);
  await page.locator('[data-photos-remove]').click();
  await page.locator('[data-reason-form] input').fill('სხვისი ფოტო');
  await page.locator('[data-reason-form] button[type="submit"]').click();
  await expect(page.locator('[data-photos-gone]')).toHaveText('ფოტოები მოხსნა გუნდმა: სხვისი ფოტო');
  await expect(page.locator('[data-post-photos]')).toBeHidden();
  expect(stored(calls, 'remove').map((c) => c.body.prefixes)).toEqual([[F1]]);
  expect(rpc(calls, 'remove_post_media')).toEqual([{ pid: P1, reason: 'სხვისი ფოტო' }]);
});
