// თამაშის ბარათი დეველოპერისგან: ახალი თამაშის დამატება, არსებულის შესწორება, ყდის ატვირთვა, „ჩემი ბარათები“
// და გუნდის გვერდის რიგი. ბაზა ყალბია (tests/e2e/mock.js); წესებს ნამდვილ ბაზაზე ამოწმებს tests/db/game-cards.test.js.
import { test, expect } from '@playwright/test';
import zlib from 'node:zlib';
import { mockSupabase, profile, USER, OTHER, XSS, PNG } from './mock.js';
import { FAKE_SUPABASE } from '../../playwright.config.js';

const C1 = 'aaaaaaaa-1111-4000-8000-00000000000a';
const S1 = 'aaaaaaaa-2222-4000-8000-00000000000a';
const S2 = 'bbbbbbbb-2222-4000-8000-00000000000b';
const S3 = 'cccccccc-2222-4000-8000-00000000000c';
const S4 = 'dddddddd-2222-4000-8000-00000000000d';
const S5 = 'eeeeeeee-2222-4000-8000-00000000000e';
const STUDIO = 'anti-gaming-studio';
const COVER = `${USER.id}/aaaaaaaa-3333-4000-8000-00000000000a.webp`;
const COVER2 = `${USER.id}/bbbbbbbb-3333-4000-8000-00000000000b.png`;
const COVER3 = `${OTHER.id}/cccccccc-3333-4000-8000-00000000000c.webp`;
const STORE = 'https://store.steampowered.com/app/123456/Night_Shift/';
const SUMMARY = 'ღამის ცვლაში მარტო რჩები საწყობში და უნდა გაარკვიო, რა ხდება.';
const coverSrc = (path) => `${FAKE_SUPABASE}/storage/v1/object/public/game-covers/${path}`;

const card = (over = {}) => ({
  name: 'Night Shift', genre: 'Puzzle', platforms: ['Windows', 'Linux'], status: 'in-development', storeUrl: STORE, summary: SUMMARY, summaryEn: '',
  free: false, priceUnknown: true, ai: '', aiNote: '', hideRevenue: false, ...over,
});
const claim = (over = {}) => ({ id: C1, studio_slug: STUDIO, status: 'approved', reason: '', created_at: '2026-12-01T10:00:00Z', decided_at: '2026-12-02T10:00:00Z', games: ['hellven', 'sunrise'], ...over });
const sub = (over = {}) => ({
  id: S1, studio_slug: STUDIO, kind: 'new', game_slug: 'night-shift', card: card(), cover: COVER, status: 'pending', reason: '',
  created_at: '2026-12-08T10:00:00Z', updated_at: '2026-12-08T10:00:00Z', decided_at: null, mine: true, ...over,
});
const rpc = (calls, name) => calls.filter((c) => c.table === `rpc/${name}`).map((c) => c.body);
const args = (calls, name) => rpc(calls, name).filter((b) => b && Object.keys(b).length);
const uploads = (calls) => calls.filter((c) => c.storage === 'upload');
const removes = (calls) => calls.filter((c) => c.storage === 'remove');
const game = (page, slug) => page.locator(`[data-game-list] [data-game="${slug}"]`);
const mine = (page, slug) => page.locator(`[data-card-list] [data-card="${slug}"]`);
const noOverflow = async (page) => expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), 'ჰორიზონტალური გადახვევა').toBeLessThanOrEqual(0);
const noXss = async (page) => expect(await page.evaluate(() => window.__xss)).toBeUndefined();
// კატალოგის ახლანდელი ბარათი, ისე როგორც გვერდი ხედავს.
const liveCard = async (page, slug) => {
  const all = await page.evaluate(async () => (await fetch(document.querySelector('[data-cards-url]').dataset.cardsUrl)).json());
  const { studio: _studio, image: _image, ...rest } = all[slug];
  return rest;
};

// ნამდვილი PNG სასურველი ზომით (ერთფეროვანი): ყდა ატვირთვამდე ბრაუზერში იხატება, ამიტომ ნამდვილი სურათი სჭირდება.
function picture(width = 640, height = 360) {
  const chunk = (type, data) => {
    const body = Buffer.concat([Buffer.from(type), data]);
    const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
    const crc = Buffer.alloc(4); crc.writeUInt32BE(zlib.crc32(body));
    return Buffer.concat([len, body, crc]);
  };
  const head = Buffer.alloc(13);
  head.writeUInt32BE(width, 0); head.writeUInt32BE(height, 4); head[8] = 8; head[9] = 2;
  const row = width * 3 + 1;
  const raw = Buffer.alloc(row * height, 0x66);
  for (let y = 0; y < height; y++) raw[y * row] = 0;
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', head), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}
const file = (buffer = picture(), name = 'cover.png', mimeType = 'image/png') => ({ name, mimeType, buffer });

async function fillNew(form, { platforms = ['Windows', 'Linux'] } = {}) {
  await form.locator('[name="name"]').fill('Night Shift');
  await form.locator('[name="genre"]').selectOption('Puzzle');
  await form.locator('[name="status"]').selectOption('in-development');
  await form.locator('[name="price"]').selectOption('unknown');
  for (const p of platforms) await form.locator(`[name="platforms"][value="${p}"]`).check();
  await form.locator('[name="storeUrl"]').fill(STORE);
  await form.locator('[name="summary"]').fill(SUMMARY);
}
const send = (form) => form.getByRole('button', { name: 'გაგზავნა განსახილველად' }).click();

test.describe('კაბინეტი: ახალი თამაში', () => {
  test('დადასტურებული დეველოპერი ამატებს თამაშს: მისამართი სახელიდან, ყდა იტვირთება, ბარათი მიდის განსახილველად', async ({ page }) => {
    let subs = [];
    const calls = await mockSupabase(page, { signedIn: true, db: { 'rpc/my_studios': [claim()], 'rpc/dev_playtests': [], 'rpc/my_cards': () => subs, 'rpc/submit_card': S1 } });
    await page.goto('/dev/');
    const form = page.locator('[data-new-form]');
    await expect(form).toBeVisible();
    await expect(page.locator('[data-my-cards]')).toBeHidden();
    await expect(form.locator('[name="studio"]')).toHaveValue(STUDIO);
    await expect(form.locator('[name="studio"] option')).toHaveCount(1);

    // მისამართი სახელიდან იქმნება, სანამ წევრი თვითონ არ ჩაწერს.
    await form.locator('[name="name"]').fill('ღამის ცვლა');
    await expect(form.locator('[name="slug"]')).toHaveValue('ghamis-tsvla');
    await form.locator('[name="slug"]').fill('night-shift');
    await fillNew(form, { platforms: [] });
    await expect(form.locator('[name="slug"]')).toHaveValue('night-shift');

    // AI-ის ახსნა მხოლოდ მაშინ ჩანს, როცა „გამოვიყენეთ“ არის არჩეული.
    await expect(form.locator('[data-ai-note]')).toBeHidden();
    await form.locator('[name="ai"]').selectOption('used');
    await form.locator('[name="aiNote"]').fill('კონცეპტ არტის ესკიზები');

    // პლატფორმა და ყდა სავალდებულოა; შეცდომაზე არც ფაილი იტვირთება, არც ბაზამდე მიდის.
    await send(form);
    await expect(form.locator('.msg')).toHaveText('აირჩიე მინიმუმ ერთი პლატფორმა სიიდან.');
    await form.locator('[name="platforms"][value="Linux"]').check();
    await form.locator('[name="platforms"][value="Windows"]').check();
    await send(form);
    await expect(form.locator('.msg')).toHaveText('ატვირთე თამაშის ყდა.');
    expect(uploads(calls)).toEqual([]);
    expect(args(calls, 'submit_card')).toEqual([]);

    await expect(form.locator('[data-cover-preview]')).toBeHidden();
    await form.locator('[name="cover"]').setInputFiles(file());
    await expect(form.locator('[data-cover-preview]')).toBeVisible();
    subs = [sub({ card: card({ ai: 'used', aiNote: 'კონცეპტ არტის ესკიზები' }) })];
    await send(form);
    await expect(form.locator('.msg')).toHaveText('ბარათი გაგზავნილია. ადმინი განიხილავს და პასუხი „ჩემს ბარათებში“ გამოჩნდება.');

    const up = uploads(calls);
    expect(up).toHaveLength(1);
    expect(up[0].path).toMatch(new RegExp(`^game-covers/${USER.id}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}[.](webp|jpg)$`));
    expect(args(calls, 'submit_card')).toEqual([{ p_studio: STUDIO, p_game: 'night-shift', p_new: true, p_cover: up[0].path.replace('game-covers/', ''),
      p_card: card({ ai: 'used', aiNote: 'კონცეპტ არტის ესკიზები' }) }]);
    expect(removes(calls)).toEqual([]);

    // ფორმა სუფთავდება და განაცხადი „ჩემს ბარათებში“ ჩანს.
    await expect(form.locator('[name="name"]')).toHaveValue('');
    await expect(form.locator('[data-cover-preview]')).toBeHidden();
    await expect(form.locator('[data-ai-note]')).toBeHidden();
    await expect(mine(page, 'night-shift').locator('[data-card-status]')).toHaveText('განიხილება');
    await noOverflow(page);
  });

  test('არასწორი ფაილი ყდად არ მიიღება; ძალიან პატარა სურათი არ იტვირთება', async ({ page }) => {
    const calls = await mockSupabase(page, { signedIn: true, db: { 'rpc/my_studios': [claim()], 'rpc/dev_playtests': [], 'rpc/my_cards': [] } });
    await page.goto('/dev/');
    const form = page.locator('[data-new-form]');
    await fillNew(form);
    await form.locator('[name="slug"]').fill('night-shift');
    await form.locator('[name="cover"]').setInputFiles(file(Buffer.from('GIF89a'), 'anim.gif', 'image/gif'));
    await expect(form.locator('.msg')).toHaveText('ყდა უნდა იყოს სურათი: JPG, PNG ან WebP.');
    await expect(form.locator('[data-cover-preview]')).toBeHidden();
    await form.locator('[name="cover"]').setInputFiles(file(PNG, 'dot.png'));
    await send(form);
    await expect(form.locator('.msg')).toHaveText('ყდა ძალიან პატარაა: მინიმუმ 320×180 პიქსელი.');
    await form.locator('[name="cover"]').setInputFiles(file(Buffer.from('not an image'), 'broken.png'));
    await send(form);
    await expect(form.locator('.msg')).toHaveText('სურათი ვერ წაიკითხა. სცადე სხვა ფაილი.');
    expect(uploads(calls)).toEqual([]);
    expect(args(calls, 'submit_card')).toEqual([]);
  });

  test('ბაზის უარი: მისამართი დაკავებულია, ატვირთული ყდა იშლება', async ({ page }) => {
    const calls = await mockSupabase(page, { signedIn: true, db: { 'rpc/my_studios': [claim()], 'rpc/dev_playtests': [], 'rpc/my_cards': [] },
      fail: { 'rpc/submit_card': { status: 400, code: 'P0001', message: 'slug taken' } } });
    await page.goto('/dev/');
    const form = page.locator('[data-new-form]');
    await fillNew(form);
    await form.locator('[name="cover"]').setInputFiles(file());
    await send(form);
    await expect(form.locator('.msg')).toHaveText('ეს მისამართი უკვე დაკავებულია. აირჩიე სხვა.');
    const up = uploads(calls);
    expect(up).toHaveLength(1);
    await expect.poll(() => removes(calls).length).toBe(1);
    expect(removes(calls)[0].body.prefixes).toEqual([up[0].path.replace('game-covers/', '')]);
    // ჩაწერილი რჩება: წევრი მისამართს ცვლის და თავიდან აგზავნის.
    await expect(form.locator('[name="name"]')).toHaveValue('Night Shift');
    await expect(form.locator('[name="slug"]')).toHaveValue('night-shift');
  });

  test('Storage-ის უარი: გასაგები შეტყობინება, ბარათი არ მიდის', async ({ page }) => {
    const calls = await mockSupabase(page, { signedIn: true, db: { 'rpc/my_studios': [claim()], 'rpc/dev_playtests': [], 'rpc/my_cards': [] },
      fail: { 'storage/upload': { status: 403, message: 'new row violates row-level security policy' } } });
    await page.goto('/dev/');
    const form = page.locator('[data-new-form]');
    await fillNew(form);
    await form.locator('[name="cover"]').setInputFiles(file());
    await send(form);
    await expect(form.locator('.msg')).toContainText('დღეში მაქსიმუმ 20 ფაილს');
    expect(args(calls, 'submit_card')).toEqual([]);
  });

  test('ორი სტუდიის დეველოპერი სტუდიას ირჩევს; დადასტურების გარეშე ფორმა არ ჩანს', async ({ page }) => {
    const calls = await mockSupabase(page, { signedIn: true, db: { 'rpc/my_studios': [claim(), claim({ id: S5, studio_slug: 'abelix-games', games: [] })], 'rpc/dev_playtests': [], 'rpc/my_cards': [] } });
    await page.goto('/dev/');
    const form = page.locator('[data-new-form]');
    await expect(form.locator('[name="studio"] option')).toHaveCount(3);
    await expect(form.locator('[name="studio"]')).toHaveValue('');
    await expect(page.locator('[data-claim="abelix-games"]')).toContainText('დაამატე ქვემოთ');
    expect(rpc(calls, 'my_cards').length).toBeGreaterThan(0);

    const other = await page.context().newPage();
    const calls2 = await mockSupabase(other, { signedIn: true, db: { 'rpc/my_studios': [claim({ status: 'pending', decided_at: null, games: [] })] } });
    await other.goto('/dev/');
    await expect(other.locator(`[data-claim="${STUDIO}"]`)).toBeVisible();
    await expect(other.locator('[data-new-card]')).toBeHidden();
    await expect(other.locator('[data-my-cards]')).toBeHidden();
    expect(rpc(calls2, 'my_cards')).toEqual([]);
  });
});

test.describe('კაბინეტი: ბარათის შესწორება', () => {
  test('ფორმა ივსება საიტის ბარათით; იცვლება მხოლოდ ტექსტი, ყდა რჩება', async ({ page }) => {
    let subs = [];
    const calls = await mockSupabase(page, { signedIn: true, db: { 'rpc/my_studios': [claim()], 'rpc/dev_playtests': [], 'rpc/my_cards': () => subs, 'rpc/submit_card': S2 } });
    await page.goto('/dev/');
    const g = game(page, 'hellven');
    await expect(g.locator('[data-card-state]')).toHaveCount(0);
    const form = g.locator('[data-card-form]');
    await expect(form).toBeHidden();
    await g.locator('[data-card-edit]').click();
    await expect(form).toBeVisible();
    const live = await liveCard(page, 'hellven');
    await expect(form.locator('[name="name"]')).toHaveValue('Hellven');
    await expect(form.locator('[name="genre"]')).toHaveValue(live.genre);
    await expect(form.locator('[name="status"]')).toHaveValue(live.status);
    await expect(form.locator('[name="storeUrl"]')).toHaveValue(live.storeUrl);
    await expect(form.locator('[name="summary"]')).toHaveValue(live.summary);
    await expect(form.locator('[name="price"]')).toHaveValue('paid');
    for (const p of live.platforms) await expect(form.locator(`[name="platforms"][value="${p}"]`)).toBeChecked();
    await expect(form.locator('[name="platforms"]:checked')).toHaveCount(live.platforms.length);
    await expect(form.locator('[data-cover-preview]')).toHaveAttribute('src', /hellven/);
    // სტუდია და მისამართი ფიქსირებულია.
    await expect(form.locator('[name="studio"], [name="slug"]')).toHaveCount(0);

    const text = 'ორი სამყარო, ერთი გმირი: გადაერთე სამოთხესა და ჯოჯოხეთს შორის და გაიარე შეუძლებელი.';
    await form.locator('[name="summary"]').fill(text);
    subs = [sub({ id: S2, kind: 'edit', game_slug: 'hellven', cover: null, card: { ...live, summary: text } })];
    await send(form);
    await expect(game(page, 'hellven').locator('[data-card-state="pending"]')).toContainText('ბარათის შესწორება განიხილება');
    expect(args(calls, 'submit_card')).toEqual([{ p_studio: STUDIO, p_game: 'hellven', p_new: false, p_cover: null, p_card: { ...live, summary: text } }]);
    expect(uploads(calls)).toEqual([]);

    // „ჩემს ბარათებში“ ჩანს, რა იცვლება.
    const item = mine(page, 'hellven');
    await expect(item.locator('[data-card-status]')).toHaveText('განიხილება');
    await expect(item).toContainText('შესწორება');
    await expect(item.locator('[data-diff] li')).toHaveCount(1);
    await expect(item.locator('[data-diff] li')).toContainText(`აღწერა: ${live.summary} → ${text}`);
    // ფორმა ახლა განსახილველი ვერსიით ივსება.
    await game(page, 'hellven').locator('[data-card-edit]').click();
    await expect(game(page, 'hellven').locator('[data-card-form] [name="summary"]')).toHaveValue(text);
    await noOverflow(page);
  });

  test('ახალი ყდით: ფაილი იტვირთება და მისამართი ბარათს მიჰყვება', async ({ page }) => {
    const calls = await mockSupabase(page, { signedIn: true, db: { 'rpc/my_studios': [claim()], 'rpc/dev_playtests': [], 'rpc/my_cards': [], 'rpc/submit_card': S2 } });
    await page.goto('/dev/');
    const g = game(page, 'hellven');
    await g.locator('[data-card-edit]').click();
    await g.locator('[data-card-form] [name="cover"]').setInputFiles(file(picture(1920, 1080)));
    await send(g.locator('[data-card-form]'));
    await expect.poll(() => args(calls, 'submit_card').length).toBe(1);
    const up = uploads(calls);
    expect(up).toHaveLength(1);
    expect(args(calls, 'submit_card')[0]).toMatchObject({ p_game: 'hellven', p_new: false, p_cover: up[0].path.replace('game-covers/', '') });
  });

  test('ტესტის მართვა ისევ მუშაობს; ბარათების ნაწილი რომ ვერ ჩაიტვირთოს, კაბინეტი მაინც იხსნება', async ({ page }) => {
    const calls = await mockSupabase(page, { signedIn: true, db: { 'rpc/my_studios': [claim()], 'rpc/dev_playtests': [] }, fail: { 'rpc/my_cards': { status: 404, code: 'PGRST202', message: 'function not found' } } });
    await page.goto('/dev/');
    await expect(game(page, 'hellven').locator('[data-start]')).toBeVisible();
    await expect(game(page, 'hellven').locator('[data-card-edit]')).toHaveCount(0);
    await expect(page.locator('[data-new-card]')).toBeHidden();
    await expect(page.locator('[data-my-cards]')).toBeHidden();
    expect(rpc(calls, 'dev_playtests').length).toBeGreaterThan(0);
  });
});

test.describe('კაბინეტი: ჩემი ბარათები', () => {
  test('ეტაპები: განიხილება, უარყოფილია მიზეზით, დამტკიცებულია (ჯერ არ ჩანს) და საიტზეა', async ({ page }) => {
    const db = { 'rpc/my_studios': [claim()], 'rpc/dev_playtests': [], 'rpc/my_cards': [] };
    await mockSupabase(page, { signedIn: true, db });
    await page.goto('/dev/');
    const hellven = await liveCard(page, 'hellven');
    const sunrise = await liveCard(page, 'sunrise');
    db['rpc/my_cards'] = [
      sub({ card: card({ name: `Night ${XSS}` }) }),
      sub({ id: S2, game_slug: 'old-game', status: 'rejected', reason: `ყდა ამ თამაშის არ არის ${XSS}`, cover: COVER2, decided_at: '2026-12-07T10:00:00Z' }),
      sub({ id: S3, kind: 'edit', game_slug: 'sunrise', cover: null, mine: false, card: { ...sunrise, platforms: ['Windows'], name: 'Sunrise 2' } }),
      sub({ id: S4, kind: 'edit', game_slug: 'hellven', cover: null, status: 'approved', decided_at: '2026-12-08T11:00:00Z', card: { ...hellven, name: 'Hellven: Reborn' } }),
      sub({ id: S5, kind: 'edit', game_slug: 'sunrise', cover: null, status: 'approved', decided_at: '2026-12-01T11:00:00Z', card: sunrise }),
    ];
    await page.reload();

    const fresh = mine(page, 'night-shift');
    await expect(fresh.locator('[data-card-status]')).toHaveAttribute('data-card-status', 'pending');
    await expect(fresh).toContainText('ახალი თამაში');
    await expect(fresh).toContainText('Night <img');
    await expect(fresh).toContainText('/games/night-shift/');
    await expect(fresh.locator('[data-card-withdraw]')).toBeVisible();
    await expect(fresh.locator('h3 a')).toHaveCount(0);

    const refused = mine(page, 'old-game');
    await expect(refused.locator('[data-card-status]')).toHaveText('უარყოფილია');
    await expect(refused).toContainText('მიზეზი: ყდა ამ თამაშის არ არის <img');
    await expect(refused.locator('[data-card-edit]')).toHaveText('შესწორება და თავიდან გაგზავნა');
    await expect(refused.locator('[data-card-withdraw]')).toHaveCount(0);

    const team = mine(page, 'sunrise').first();
    await expect(team).toContainText('გაგზავნა თანაგუნდელმა');
    await expect(team.locator('[data-card-withdraw]')).toHaveCount(0);
    await expect(team.locator('[data-card-edit]')).toHaveCount(0);
    await expect(team.locator('[data-diff]')).toContainText('სახელი: Sunrise → Sunrise 2');

    const queued = mine(page, 'hellven');
    await expect(queued.locator('[data-card-status]')).toHaveText('დამტკიცებულია: საიტზე გამოჩნდება რამდენიმე საათში');
    await expect(queued.locator('button')).toHaveCount(0);
    await expect(game(page, 'hellven').locator('[data-card-state="queued"]')).toBeVisible();
    // დამტკიცებული და ჯერ გამოუქვეყნებელი ვერსია ფორმაშიც ჩანს, რომ შემდეგმა შესწორებამ ის არ დაკარგოს.
    await game(page, 'hellven').locator('[data-card-edit]').click();
    await expect(game(page, 'hellven').locator('[data-card-form] [name="name"]')).toHaveValue('Hellven: Reborn');

    const live = mine(page, 'sunrise').nth(1);
    await expect(live.locator('[data-card-status]')).toHaveText('საიტზეა');
    await expect(live.locator('h3 a')).toHaveAttribute('href', /\/games\/sunrise\/$/);
    await noXss(page);
    await noOverflow(page);
  });

  test('განსახილველ ახალ თამაშს ასწორებს (ყდა რჩება) და აუქმებს ორი დაჭერით', async ({ page }) => {
    const calls = await mockSupabase(page, { signedIn: true, db: { 'rpc/my_studios': [claim()], 'rpc/dev_playtests': [], 'rpc/my_cards': [sub()], 'rpc/submit_card': S1, 'rpc/withdraw_card': true } });
    await page.goto('/dev/');
    const item = mine(page, 'night-shift');
    await item.locator('[data-card-edit]').click();
    const form = item.locator('[data-card-form]');
    await expect(form.locator('[name="name"]')).toHaveValue('Night Shift');
    await expect(form.locator('[name="platforms"]:checked')).toHaveCount(2);
    await expect(form.locator('[data-cover-preview]')).toHaveAttribute('src', coverSrc(COVER));
    await expect(form.locator('[name="studio"], [name="slug"]')).toHaveCount(0);
    await form.locator('[name="name"]').fill('Night Shift: Final');
    await send(form);
    await expect.poll(() => args(calls, 'submit_card').length).toBe(1);
    expect(args(calls, 'submit_card')[0]).toEqual({ p_studio: STUDIO, p_game: 'night-shift', p_new: true, p_cover: null, p_card: card({ name: 'Night Shift: Final' }) });
    expect(uploads(calls)).toEqual([]);

    const drop = mine(page, 'night-shift').locator('[data-card-withdraw]');
    await drop.click();
    await expect(mine(page, 'night-shift').locator('.msg').last()).toHaveText('განაცხადი წაიშლება. დააჭირე კიდევ ერთხელ.');
    expect(args(calls, 'withdraw_card')).toEqual([]);
    await drop.click();
    await expect.poll(() => args(calls, 'withdraw_card')).toEqual([{ sid: S1 }]);
  });

  test('უარყოფილ ახალ თამაშს ასწორებს და თავიდან აგზავნის იმავე ყდით', async ({ page }) => {
    const calls = await mockSupabase(page, { signedIn: true, db: { 'rpc/my_studios': [claim()], 'rpc/dev_playtests': [], 'rpc/submit_card': S3,
      'rpc/my_cards': [sub({ status: 'rejected', reason: 'აღწერა რეკლამაა', cover: COVER2, decided_at: '2026-12-07T10:00:00Z' })] } });
    await page.goto('/dev/');
    const item = mine(page, 'night-shift');
    await item.locator('[data-card-edit]').click();
    await item.locator('[data-card-form] [name="summary"]').fill('ღამის ცვლა საწყობში: თავსატეხები, სიბნელე და ერთი ფანარი.');
    await send(item.locator('[data-card-form]'));
    await expect.poll(() => args(calls, 'submit_card').length).toBe(1);
    expect(args(calls, 'submit_card')[0]).toMatchObject({ p_game: 'night-shift', p_new: true, p_cover: COVER2 });
    expect(uploads(calls)).toEqual([]);
  });

  test('დამტკიცებული ახალი თამაში საიტზე ჯერ არ არის: ჩანს „მალე გამოჩნდება“, ტესტი ჯერ არ იხსნება, ბარათი სწორდება', async ({ page }) => {
    const approvedNew = sub({ status: 'approved', decided_at: '2026-12-09T10:00:00Z' });
    const calls = await mockSupabase(page, { signedIn: true, db: { 'rpc/my_studios': [claim({ games: ['hellven', 'night-shift'] })], 'rpc/dev_playtests': [], 'rpc/my_cards': [approvedNew], 'rpc/submit_card': S2 } });
    await page.goto('/dev/');
    const g = game(page, 'night-shift');
    await expect(g.locator('h3')).toContainText('Night Shift');
    await expect(g.locator('[data-soon]')).toHaveText('მალე გამოჩნდება');
    await expect(g.locator('h3 a')).toHaveCount(0);
    await expect(g.locator('[data-start], [data-test-state]')).toHaveCount(0);
    await expect(g).toContainText('კატალოგში გამოჩნდება რამდენიმე საათში');
    await g.locator('[data-card-edit]').click();
    await expect(g.locator('[data-card-form] [name="name"]')).toHaveValue('Night Shift');
    await expect(g.locator('[data-card-form] [data-cover-preview]')).toHaveAttribute('src', coverSrc(COVER));
    await g.locator('[data-card-form] [name="status"]').selectOption('released');
    await send(g.locator('[data-card-form]'));
    await expect.poll(() => args(calls, 'submit_card').length).toBe(1);
    expect(args(calls, 'submit_card')[0]).toMatchObject({ p_game: 'night-shift', p_new: false, p_cover: null, p_card: { status: 'released' } });
    await expect(mine(page, 'night-shift').locator('[data-card-status]')).toHaveText('დამტკიცებულია: საიტზე გამოჩნდება რამდენიმე საათში');
    // არსებულ თამაშზე ტესტის ღილაკი ადგილზეა.
    await expect(game(page, 'hellven').locator('[data-start]')).toBeVisible();
  });
});

// ── გუნდის გვერდი ───────────────────────────────────────────────────────────
const staffCard = (over = {}) => ({
  id: S1, user_id: OTHER.id, username: 'gamer_one', display_name: 'გეიმერი', studio_slug: STUDIO, kind: 'new', game_slug: 'night-shift',
  card: card({ name: `Night Shift ${XSS}`, summary: `${SUMMARY} ${XSS}` }), cover: COVER3, status: 'pending', reason: '',
  created_at: '2026-12-08T10:00:00Z', updated_at: '2026-12-08T10:00:00Z', decided_at: null, ...over,
});
const adminDb = (rank, over = {}) => ({
  'rpc/my_rank': rank, reviews: [], game_claims: [], 'rpc/staff_users': [], 'rpc/staff_rewards': [], 'rpc/staff_playtests': [], 'rpc/staff_studio_claims': [],
  profiles: [{ id: USER.id, username: 'tester', display_name: 'ტესტერი' }, { id: OTHER.id, username: 'gamer_one', display_name: 'გეიმერი' }],
  mod_log: [
    { id: 2, actor_id: USER.id, action: 'card_reject', target_user: OTHER.id, detail: { game: 'hellven', studio: STUDIO, kind: 'edit', name: 'Hellven', reason: 'აღწერა რეკლამაა' }, created_at: '2026-12-05T10:00:00Z' },
    { id: 1, actor_id: USER.id, action: 'card_approve', target_user: OTHER.id, detail: { game: 'night-shift', studio: STUDIO, kind: 'new', name: 'Night Shift' }, created_at: '2026-12-04T10:00:00Z' },
  ],
  'rpc/staff_cards': [staffCard()],
  ...over,
});
const queue = (page, n) => page.locator('[data-card-queue] article').nth(n);

// QA 4.2: რა გადაიტანა და რა გამოტოვა გადამტანმა სკრიპტმა, საიტმა /dev/imported.json-იდან იცის.
const imported = (page, state) => page.route('**/dev/imported.json', (route) => route.fulfill({ json: { done: [], skipped: {}, ...state } }));

test.describe('კაბინეტი: გადატანის ჩანაწერი', () => {
  test('ჩანაცვლებული ძველი შესწორება „საიტზეა“ და არა სამუდამოდ რიგში', async ({ page }) => {
    const db = { 'rpc/my_studios': [claim()], 'rpc/dev_playtests': [], 'rpc/my_cards': [] };
    await mockSupabase(page, { signedIn: true, db });
    await imported(page, { done: [S2] });
    await page.goto('/dev/');
    const hellven = await liveCard(page, 'hellven');
    // ძველი შესწორება (სხვა სახელით) გადავიდა, მერე ახალმა ჩაანაცვლა: საიტის ტექსტს აღარ ემთხვევა.
    db['rpc/my_cards'] = [sub({ id: S2, kind: 'edit', game_slug: 'hellven', cover: null, status: 'approved', decided_at: '2026-12-05T10:00:00Z', card: { ...hellven, name: 'Hellven (ძველი სახელი)' } })];
    await page.reload();
    const row = mine(page, 'hellven');
    await expect(row.locator('[data-card-status]')).toHaveText('საიტზეა');
    await expect(row.locator('h3 a')).toHaveAttribute('href', /\/games\/hellven\/$/);
    await expect(game(page, 'hellven').locator('[data-card-state]')).toHaveCount(0);
    // ფორმა საიტის ახლანდელი ბარათით ივსება და არა ძველი შესწორებით.
    await game(page, 'hellven').locator('[data-card-edit]').click();
    await expect(game(page, 'hellven').locator('[data-card-form] [name="name"]')).toHaveValue(hellven.name);
  });

  test('გამოტოვებული ახალი თამაში: „ვერ გადავიდა“ მიზეზით, „მალე გამოჩნდება“ აღარ წერია', async ({ page }) => {
    const approvedNew = sub({ status: 'approved', decided_at: '2026-12-09T10:00:00Z' });
    await mockSupabase(page, { signedIn: true, db: { 'rpc/my_studios': [claim({ games: ['hellven', 'night-shift'] })], 'rpc/dev_playtests': [], 'rpc/my_cards': [approvedNew] } });
    await imported(page, { skipped: { [S1]: 'ყდის ფაილი საცავში აღარ არის <img src=x onerror="window.__xss=1">' } });
    await page.goto('/dev/');
    const g = game(page, 'night-shift');
    await expect(g.locator('[data-stuck]')).toHaveText('ვერ გადავიდა');
    await expect(g.locator('[data-soon]')).toHaveCount(0);
    await expect(g.locator('[data-card-state="failed"]')).toContainText('საიტზე ვერ გადავიდა: ყდის ფაილი საცავში აღარ არის');
    await expect(g).not.toContainText('კატალოგში გამოჩნდება');
    const row = mine(page, 'night-shift');
    await expect(row.locator('[data-card-status]')).toHaveText('დამტკიცებულია, მაგრამ საიტზე ვერ გადავიდა');
    await expect(row.locator('[data-card-fail]')).toContainText('მიზეზი: ყდის ფაილი საცავში აღარ არის');
    await expect(row.locator('h3 a')).toHaveCount(0);
    await noXss(page);
    await noOverflow(page);
  });

  test('ჩანაწერი ვერ ჩაიტვირთა: კაბინეტი მუშაობს, ეტაპი შედარებით დგინდება', async ({ page }) => {
    const approvedNew = sub({ status: 'approved', decided_at: '2026-12-09T10:00:00Z' });
    await mockSupabase(page, { signedIn: true, db: { 'rpc/my_studios': [claim({ games: ['hellven', 'night-shift'] })], 'rpc/dev_playtests': [], 'rpc/my_cards': [approvedNew] } });
    await page.route('**/dev/imported.json', (route) => route.fulfill({ status: 500, body: 'x' }));
    await page.goto('/dev/');
    await expect(game(page, 'night-shift').locator('[data-soon]')).toHaveText('მალე გამოჩნდება');
    await expect(mine(page, 'night-shift').locator('[data-card-status]')).toHaveText('დამტკიცებულია: საიტზე გამოჩნდება რამდენიმე საათში');
  });
});

test.describe('გუნდის გვერდი: თამაშის ბარათები', () => {
  test('მოდერატორი განყოფილებას ვერ ხედავს', async ({ page }) => {
    const calls = await mockSupabase(page, { signedIn: true, db: adminDb(1) });
    await page.goto('/admin/#cards');
    await expect(page.locator('[data-my-role]')).toHaveText('მოდერატორი');
    await expect(page.locator('[data-cards-admin]')).toBeHidden();
    expect(rpc(calls, 'staff_cards')).toEqual([]);
    expect(rpc(calls, 'transfer_status')).toEqual([]);
  });

  // QA 4.1: ბაზა დამტკიცებისთანავე უშვებს გადატანას; ხაზი აჩვენებს, ჩართულია თუ არა და როდის გაეშვა ბოლოს. ხელით გაშვების ბმული რჩება.
  test('დამტკიცებისთანავე გადატანის ხაზი: ჩართული, გამორთული, ფუნქცია ჯერ არ არის', async ({ page }) => {
    const db = adminDb(2, { 'rpc/staff_cards': [], 'rpc/transfer_status': [{ enabled: true, last_dispatch_at: new Date(Date.now() - 5 * 60000).toISOString(), code: 204 }] });
    await mockSupabase(page, { signedIn: true, db });
    await page.goto('/admin/#cards');
    const line = page.locator('[data-transfer-status]');
    await expect(line).toHaveText('დამტკიცებისთანავე გაშვება ჩართულია. ბოლო ავტომატური გაშვება: 5 წუთის წინ (GitHub-მა მიიღო).');
    await expect(page.locator('[data-run-import]')).toHaveAttribute('href', /\/actions\/workflows\/cards\.yml$/);
    db['rpc/transfer_status'] = [{ enabled: false, last_dispatch_at: null, code: null }];
    await page.reload();
    await expect(line).toContainText('გამორთულია');
    delete db['rpc/transfer_status'];
    await page.reload();
    await expect(page.locator('[data-card-queue]')).toHaveText('განაცხადი ჯერ არ არის.');
    await expect(line).toBeHidden();
  });

  test('ადმინი ხედავს რიგს: ახალზე ყველა ველი და ყდა, შესწორებაზე მხოლოდ ცვლილება; საკუთარს ვერ წყვეტს', async ({ page }) => {
    const db = adminDb(2, { 'rpc/staff_cards': [] });
    await mockSupabase(page, { signedIn: true, db });
    await page.goto('/admin/#cards');
    await expect(page.locator('[data-card-queue]')).toHaveText('განაცხადი ჯერ არ არის.');
    const hellven = await liveCard(page, 'hellven');
    db['rpc/staff_cards'] = [
      staffCard(),
      staffCard({ id: S2, kind: 'edit', game_slug: 'hellven', cover: null, card: { ...hellven, name: 'Hellven 2' } }),
      staffCard({ id: S3, user_id: USER.id, username: 'tester', display_name: 'ტესტერი', game_slug: 'own-game', card: card({ name: 'ჩემი თამაში', storeUrl: 'javascript:alert(1)' }) }),
      staffCard({ id: S4, game_slug: 'old-game', status: 'rejected', reason: 'ყდა ამ თამაშის არ არის', decided_at: '2026-12-07T10:00:00Z', card: card({ name: 'ძველი' }) }),
    ];
    await page.reload();
    const box = page.locator('[data-cards-admin]');
    await expect(box).toBeVisible();
    await expect(box.locator('[data-card-group="pending"]')).toHaveText('განსახილველი (3)');
    await expect(box.locator('[data-card-group="decided"]')).toHaveText('განხილული (ბოლო 30 დღე) (1)');

    const a = queue(page, 0);
    await expect(a).toContainText('Night Shift <img');
    await expect(a).toContainText('ახალი თამაში');
    await expect(a).toContainText('გეიმერი @gamer_one');
    await expect(a.getByRole('link', { name: 'Anti-Gaming Studio' })).toHaveAttribute('href', new RegExp(`/studios/${STUDIO}/$`));
    await expect(a.locator('img.card-cover')).toHaveAttribute('src', coverSrc(COVER3));
    await expect(a.locator('[data-card-rows] li')).toHaveCount(9);
    await expect(a.locator('[data-field="ai"]')).toHaveText('AI: არ ვაცხადებ');
    await expect(a.locator('[data-field="platforms"]')).toHaveText('პლატფორმები: Windows, Linux');
    await expect(a.locator('[data-field="price"]')).toHaveText('ფასი: ფასი ჯერ უცნობია');
    await expect(a.locator('[data-field="summary"]')).toContainText(`${SUMMARY} <img`);
    await expect(a.locator('[data-card-link]')).toHaveAttribute('href', STORE);
    await expect(a.locator('[data-card-link]')).toHaveAttribute('rel', /noopener/);
    await expect(a).toContainText('ღილაკზე დაიწერება: Steam');
    await expect(a.locator('[data-approve]')).toBeVisible();

    const b = queue(page, 1);
    await expect(b).toContainText('შესწორება');
    await expect(b.locator('img.card-cover')).toHaveCount(0);
    await expect(b).toContainText('ყდა არ იცვლება.');
    await expect(b.locator('[data-card-rows] li')).toHaveCount(1);
    await expect(b.locator('[data-field="name"]')).toHaveText('სახელი: Hellven → Hellven 2');
    await expect(b.getByRole('link', { name: '/games/hellven/' })).toHaveAttribute('href', /\/games\/hellven\/$/);

    const own = queue(page, 2);
    await expect(own).toContainText('საკუთარ განაცხადს სხვა ადმინი განიხილავს.');
    await expect(own.locator('button')).toHaveCount(0);
    await expect(own.locator('[data-card-link]')).toHaveCount(0); // https არ არის: ბმულად არ იქცევა

    const done = queue(page, 3);
    await expect(done.locator('[data-card-status]')).toHaveText('უარყოფილია');
    await expect(done).toContainText('მიზეზი: ყდა ამ თამაშის არ არის');
    await expect(done.locator('button')).toHaveCount(0);

    const log = page.locator('[data-log]');
    await expect(log.locator('[data-log-row="card_approve"]')).toContainText('დაუმტკიცა თამაშის ბარათი: გეიმერი — Night Shift (ახალი თამაში)');
    await expect(log.locator('[data-log-row="card_reject"]')).toContainText('უარყო თამაშის ბარათი: გეიმერი — Hellven (შესწორება) — მიზეზი: აღწერა რეკლამაა');
    await noXss(page);
    await noOverflow(page);
  });

  test('სუპერ ადმინი საკუთარ ბარათს თვითონ წყვეტს: ღილაკები ჩანს, გვერდით შენიშვნა', async ({ page }) => {
    const calls = await mockSupabase(page, { signedIn: true, db: adminDb(3, { 'rpc/staff_cards': [staffCard({ id: S3, user_id: USER.id, username: 'tester', display_name: 'ტესტერი', game_slug: 'own-game', card: card({ name: 'ჩემი თამაში' }) })] }) });
    await page.goto('/admin/#cards');
    const own = queue(page, 0);
    await expect(own.locator('[data-self-ok]')).toHaveText('საკუთარი განაცხადია. სუპერ ადმინი თვითონ წყვეტს; ჟურნალში ცალკე აღინიშნება.');
    await expect(own).not.toContainText('სხვა ადმინი');
    await own.locator('[data-approve]').click();
    await expect.poll(() => args(calls, 'decide_card')).toEqual([{ sid: S3, verdict: 'approved', p_reason: '' }]);
    await page.goto('/admin/#queue');
    await expect(page.locator(`[data-queue-item="cards:${S3}"] [data-q-self-ok]`)).toHaveText('საკუთარი განაცხადია. სუპერ ადმინი თვითონ წყვეტს; ჟურნალში ცალკე აღინიშნება.');
    await expect(page.locator(`[data-queue-item="cards:${S3}"] [data-q-self]`)).toHaveCount(0);
  });

  test('დამტკიცებულზე ჩანს, საიტზეა, რიგშია თუ ვერ გადავიდა; გადატანის ხელით გაშვების ბმული', async ({ page }) => {
    const db = adminDb(2, { 'rpc/staff_cards': [] });
    await mockSupabase(page, { signedIn: true, db });
    await imported(page, { done: [S2], skipped: { [S3]: 'სტუდია კატალოგში არ არის: ghost-studio' } });
    await page.goto('/admin/#cards');
    const hellven = await liveCard(page, 'hellven');
    db['rpc/staff_cards'] = [
      staffCard({ id: S1, status: 'approved', decided_at: '2026-12-09T12:00:00Z' }),
      staffCard({ id: S2, kind: 'edit', game_slug: 'hellven', cover: null, status: 'approved', decided_at: '2026-12-08T12:00:00Z', card: { ...hellven, name: 'Hellven (ძველი)' } }),
      staffCard({ id: S3, game_slug: 'ghost-game', status: 'approved', decided_at: '2026-12-07T12:00:00Z', card: card({ name: 'Ghost' }) }),
      staffCard({ id: S4, game_slug: 'old-game', status: 'rejected', reason: 'ყდა ამ თამაშის არ არის', decided_at: '2026-12-06T10:00:00Z', card: card({ name: 'ძველი' }) }),
    ];
    await page.reload();
    const box = page.locator('[data-cards-admin]');
    const row = (slug) => box.locator(`[data-card="${slug}"]`);
    await expect(row('night-shift').locator('[data-card-phase]')).toHaveText('საიტზე ჯერ არ არის');
    await expect(row('hellven').locator('[data-card-phase]')).toHaveText('საიტზეა');
    await expect(row('ghost-game').locator('[data-card-phase]')).toHaveText('ვერ გადავიდა');
    await expect(row('ghost-game').locator('[data-card-fail]')).toContainText('გადატანა ვერ მოხერხდა: სტუდია კატალოგში არ არის: ghost-studio');
    await expect(row('old-game').locator('[data-card-phase]')).toHaveCount(0);
    await expect(row('night-shift').locator('[data-card-fail]')).toHaveCount(0);
    const run = box.locator('[data-run-import]');
    await expect(run).toHaveAttribute('href', 'https://github.com/chubabria/ggi/actions/workflows/cards.yml');
    await expect(run).toHaveAttribute('rel', /noopener/);
    await expect(box).toContainText('რამდენიმე საათში');
    await noOverflow(page);
  });

  test('ამტკიცებს: ჯერ კატალოგი მიდის, მერე გადაწყვეტილება', async ({ page }) => {
    const calls = await mockSupabase(page, { signedIn: true, db: adminDb(2) });
    await page.goto('/admin/#cards');
    await queue(page, 0).locator('[data-approve]').click();
    await expect.poll(() => args(calls, 'decide_card')).toEqual([{ sid: S1, verdict: 'approved', p_reason: '' }]);
    const order = calls.filter((c) => c.table === 'rpc/sync_catalog' || c.table === 'rpc/decide_card').map((c) => c.table);
    expect(order.slice(-2)).toEqual(['rpc/sync_catalog', 'rpc/decide_card']);
    expect(order.filter((t) => t === 'rpc/sync_catalog')).toHaveLength(2);
  });

  test('უარს მიზეზი სჭირდება; ბაზის უარი გასაგებ ენაზე', async ({ page }) => {
    const db = adminDb(2);
    const fail = {};
    const calls = await mockSupabase(page, { signedIn: true, db, fail });
    await page.goto('/admin/#cards');
    const a = queue(page, 0);
    await a.locator('[data-reject]').click();
    await expect(a.locator('.msg')).toHaveText(/ჩაწერე მიზეზი/);
    expect(args(calls, 'decide_card')).toEqual([]);
    await a.locator('[name="reason"]').fill('ყდა ამ თამაშის არ არის');
    await a.locator('[data-reject]').click();
    await expect.poll(() => args(calls, 'decide_card')).toEqual([{ sid: S1, verdict: 'rejected', p_reason: 'ყდა ამ თამაშის არ არის' }]);

    fail['rpc/decide_card'] = { status: 400, code: 'P0001', message: 'slug taken' };
    await queue(page, 0).locator('[data-approve]').click();
    await expect(queue(page, 0).locator('.msg')).toContainText('ეს მისამართი კატალოგში უკვე სხვა სტუდიის თამაშს უკავია');
    fail['rpc/decide_card'] = { status: 400, code: 'P0001', message: 'stale card' };
    await queue(page, 0).locator('[data-approve]').click();
    await expect(queue(page, 0).locator('.msg')).toContainText('განაცხადი მოძველდა');
  });

  test('რიგი ვერ ჩაიტვირთა: შეტყობინება ჩანს, დანარჩენი გვერდი მუშაობს', async ({ page }) => {
    await mockSupabase(page, { signedIn: true, db: adminDb(2), fail: { 'rpc/staff_cards': { status: 500, message: 'boom' } } });
    await page.goto('/admin/#cards');
    await expect(page.locator('[data-card-queue] .msg.err')).toHaveText('ვერ მოხერხდა. სცადე ცოტა ხანში.');
    const nav = page.getByRole('navigation', { name: 'გუნდის მენიუ' });
    await nav.getByRole('link', { name: 'დეველოპერები' }).click();
    await expect(page.locator('[data-developers-admin]')).toBeVisible();
    await nav.getByRole('link', { name: 'ჟურნალი' }).click();
    await expect(page.locator('[data-log-row="card_approve"]')).toBeVisible();
  });
});

test.describe('ანგარიშის წაშლა: ატვირთული ყდები', () => {
  const steps = (calls) => calls.filter((c) => c.storage || /^rpc\/(my_comment_media|my_covers|delete_my_account)$/.test(c.table || '')).map((c) => c.storage ? `${c.storage} ${c.path}` : c.table);

  test('ჯერ კომენტარის სურათები და ყდები იშლება, მერე ანგარიში', async ({ page }) => {
    const calls = await mockSupabase(page, { signedIn: true, db: { profile_stats: [profile()], 'rpc/my_comment_media': ['ffffffff-0000-4000-8000-0000000000f1.gif'], 'rpc/my_covers': [COVER, COVER2] } });
    await page.goto('/profile/');
    page.once('dialog', (d) => d.accept());
    await page.evaluate(() => sessionStorage.setItem('__signed_out', '1'));
    await page.getByRole('button', { name: 'ანგარიშის წაშლა' }).click();
    await expect(page).toHaveURL(/\/login\/$/);
    expect(steps(calls)).toEqual(['rpc/my_comment_media', 'remove comment-media', 'rpc/my_covers', 'remove game-covers', 'rpc/delete_my_account']);
    expect(calls.find((c) => c.storage === 'remove' && c.path === 'game-covers').body).toEqual({ prefixes: [COVER, COVER2] });
  });

  test('ყდა არ აქვს ატვირთული (ან სია ვერ მოვიდა): ანგარიში მაინც იშლება', async ({ page }) => {
    const calls = await mockSupabase(page, { signedIn: true, db: { profile_stats: [profile()] }, fail: { 'rpc/my_covers': { status: 404, message: 'no function' } } });
    await page.goto('/profile/');
    page.once('dialog', (d) => d.accept());
    await page.evaluate(() => sessionStorage.setItem('__signed_out', '1'));
    await page.getByRole('button', { name: 'ანგარიშის წაშლა' }).click();
    await expect(page).toHaveURL(/\/login\/$/);
    expect(steps(calls)).toEqual(['rpc/my_comment_media', 'rpc/my_covers', 'rpc/delete_my_account']);
  });

  test('ყდები ვერ წაიშალა: ანგარიში არ იშლება', async ({ page }) => {
    const calls = await mockSupabase(page, { signedIn: true, db: { profile_stats: [profile()], 'rpc/my_covers': [COVER] }, fail: { 'storage/remove': { status: 500, message: 'boom' } } });
    await page.goto('/profile/');
    const said = [];
    page.on('dialog', (d) => { said.push(d.message()); d.accept(); });
    await page.getByRole('button', { name: 'ანგარიშის წაშლა' }).click();
    await expect.poll(() => said.length).toBe(2);
    expect(said[1]).toContain('ანგარიში არ წაშლილა');
    expect(calls.filter((c) => c.table === 'rpc/delete_my_account')).toHaveLength(0);
    await expect(page).toHaveURL(/\/profile\/$/);
  });
});
