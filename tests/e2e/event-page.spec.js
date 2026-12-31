// ივენთის გვერდი: ყდა, ფოტოები, ბილეთი (ბმული გამყიდველის საიტზე), ბმულები და კალენდარი; ფორმაში იგივეს შევსება და
// სურათების ატვირთვა; გუნდის მიერ სურათის მოხსნა. ბაზის წესები ცალკე მოწმდება (tests/db/event-page.test.js).
import { test, expect } from '@playwright/test';
import zlib from 'node:zlib';
import { mockSupabase, profile, XSS, PNG } from './mock.js';
import { FAKE_SUPABASE } from '../../playwright.config.js';

const E1 = 'aaaaaaaa-0000-4000-8000-00000000e001';
const E2 = 'bbbbbbbb-0000-4000-8000-00000000e002';
const media = (n, ext = 'webp', eid = E1) => `${eid}/aaaaaaaa-0000-4000-8000-0000000000${n}.${ext}`;
const COVER = media('c1');
const PHOTOS = ['f1', 'f2', 'f3'].map((n) => ({ id: `aaaaaaaa-0000-4000-8000-0000000000${n}`, path: media(n, 'jpg') }));
const TICKET = 'https://tkt.ge/event/12345';
const LINKS = [{ label: 'Facebook-ის ივენთი', url: 'https://www.facebook.com/events/123456' }, { label: `Discord ${XSS}`, url: 'https://discord.gg/abcdefg' }];
const TITLE = 'GGI Winter Jam';
const ABOUT = '48 საათი, ერთი თემა, გუნდები ადგილზე ყალიბდება. მოდი მარტო ან გუნდით.';
const REASON = 'სხვისი სურათია';
const src = (path) => `${FAKE_SUPABASE}/storage/v1/object/public/event-media/${path}`;

const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Tbilisi' }).format(new Date());
const day = (n) => new Date(Date.parse(`${today()}T00:00:00Z`) + n * 864e5).toISOString().slice(0, 10);
const compact = (d) => d.replaceAll('-', '');

// event_get-ის სტრიქონი ახალი ველებით
const full = (over = {}) => ({
  id: E1, kind: 'jam', title: TITLE, organizer: 'GGI', starts_on: day(10), ends_on: day(11), place: 'თბილისი, Terminal', open_books: false, report_at: null,
  about: ABOUT, link: 'https://example.com/jam', status: 'published', status_reason: null, report_note: null, report_edited_at: null,
  created_at: '2026-10-01T10:00:00Z', edited_at: null, username: 'gamer_one', display_name: 'გეიმერი', mine: false, comments: 0,
  cover: COVER, ticket_url: TICKET, ticket_price: '25 ₾-დან', links: LINKS, photos: PHOTOS, ...over,
});
const viewDb = (event = full(), over = {}) => ({
  'rpc/event_get': [event], 'rpc/event_report': [], 'rpc/event_doc_list': [], 'rpc/event_comment_list': [], 'rpc/my_rank': 0, profile_stats: [profile()], ...over,
});
const rpc = (calls, name) => calls.filter((c) => c.table === `rpc/${name}`).map((c) => c.body);
const stored = (calls, op) => calls.filter((c) => c.storage === op);
const WRITES = /^rpc\/(submit_event|edit_event|set_event_extras|set_event_cover|add_event_photo|drop_event_photo|remove_event_media)$/;
const writes = (calls) => calls.filter((c) => WRITES.test(c.table || '') || c.storage).map((c) => c.storage || c.table.replace('rpc/', ''));
const noOverflow = async (page) => expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), 'ჰორიზონტალური გადახვევა').toBeLessThanOrEqual(0);
const noXss = async (page) => expect(await page.evaluate(() => window.__xss)).toBeUndefined();

// ნამდვილი PNG სასურველი ზომით: ფორმა სურათს ხსნის და პატარას არ იღებს.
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
const file = (name = 'cover.png', buffer = picture(), mimeType = 'image/png') => ({ name, mimeType, buffer });

test.describe('ივენთის გვერდი: ყდა, ფოტოები, ბილეთი, ბმულები', () => {
  const view = (page) => page.locator('[data-event] [data-view]');

  test('სტუმარი ხედავს ყდას, ფაქტებს, ბილეთს გამყიდველის ბმულით, ბმულებს და ფოტოებს', async ({ page }) => {
    const calls = await mockSupabase(page, { db: viewDb() });
    await page.goto(`/events/view/?id=${E1}`);
    await expect(view(page).locator('[data-title]')).toHaveText(TITLE);
    await expect(view(page).locator('[data-cover] img')).toHaveAttribute('src', src(COVER));
    await expect(view(page).locator('[data-facts] li')).toHaveCount(3);
    await expect(view(page).locator('[data-facts] li span')).toHaveText(['როდის', 'სად', 'ვინ ატარებს']);
    await expect(view(page).locator('[data-place]')).toHaveText('თბილისი, Terminal');
    await expect(view(page).locator('[data-by]').getByRole('link', { name: 'გეიმერი' })).toHaveAttribute('href', /\/profile\/\?u=gamer_one$/);

    // ბილეთი: ფასი, ღილაკი გამყიდველის საიტზე ახალ ჩანართში, და წარწერა, რომ GGI ფულს არ იღებს
    const ticket = view(page).locator('[data-ticket]');
    await expect(ticket.locator('[data-price]')).toHaveText('25 ₾-დან');
    const buy = ticket.locator('[data-ticket-link]');
    await expect(buy).toHaveText('ბილეთის ყიდვა ↗');
    await expect(buy).toHaveAttribute('href', TICKET);
    await expect(buy).toHaveAttribute('target', '_blank');
    await expect(buy).toHaveAttribute('rel', /nofollow.*noopener/);
    await expect(ticket.locator('[data-ticket-note]')).toHaveText('გაყიდვა ხდება tkt.ge-ზე. GGI ფულს არ იღებს.');

    // ბმულები: ივენთის მთავარი ბმული და დამატებითი, ყველა გარე ბმულის წესით
    const links = view(page).locator('[data-links] a');
    await expect(links).toHaveText(['ივენთის გვერდი ↗', 'Facebook-ის ივენთი ↗', `Discord ${XSS} ↗`]);
    await expect(links.nth(0)).toHaveAttribute('href', 'https://example.com/jam');
    await expect(links.nth(2)).toHaveAttribute('href', 'https://discord.gg/abcdefg');
    for (const i of [0, 1, 2]) await expect(links.nth(i)).toHaveAttribute('rel', /nofollow.*noopener/);

    // ფოტოები
    const photos = view(page).locator('[data-photos] li');
    await expect(photos).toHaveCount(3);
    await expect(photos.nth(1).locator('img')).toHaveAttribute('src', src(PHOTOS[1].path));
    // სტუმარს მოხსნის ღილაკი არ აქვს და არაფერი იწერება
    await expect(view(page).locator('[data-media-remove]')).toHaveCount(0);
    expect(writes(calls)).toEqual([]);
    await noXss(page);
    await noOverflow(page);
  });

  test('ფოტო იხსნება დიდ ხედში: ისრებით გადადის და იხურება', async ({ page }) => {
    await mockSupabase(page, { db: viewDb() });
    await page.goto(`/events/view/?id=${E1}`);
    const box = page.locator('[data-box]');
    await expect(box).toBeHidden();
    await view(page).locator('[data-photos] .photo').nth(1).click();
    await expect(box).toBeVisible();
    await expect(box.locator('[data-box-img]')).toHaveAttribute('src', src(PHOTOS[1].path));
    await expect(box.locator('[data-box-count]')).toHaveText('2 / 3');
    await box.locator('[data-box-next]').click();
    await expect(box.locator('[data-box-count]')).toHaveText('3 / 3');
    await box.locator('[data-box-next]').click(); // ბოლოდან პირველზე
    await expect(box.locator('[data-box-img]')).toHaveAttribute('src', src(PHOTOS[0].path));
    await page.keyboard.press('ArrowLeft');
    await expect(box.locator('[data-box-count]')).toHaveText('3 / 3');
    await box.locator('[data-box-close]').click();
    await expect(box).toBeHidden();
    // Escape-იც ხურავს
    await view(page).locator('[data-photos] .photo').first().click();
    await expect(box).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(box).toBeHidden();
  });

  test('მთავარი ფოტოც იხსნება დიდ ხედში და მერე დანარჩენზე გადადის', async ({ page }) => {
    await mockSupabase(page, { db: viewDb() });
    await page.goto(`/events/view/?id=${E1}`);
    const box = page.locator('[data-box]');
    await view(page).locator('[data-cover-zoom]').click();
    await expect(box).toBeVisible();
    await expect(box.locator('[data-box-img]')).toHaveAttribute('src', src(COVER));
    await expect(box.locator('[data-box-count]')).toHaveText('1 / 4');
    await box.locator('[data-box-next]').click();
    await expect(box.locator('[data-box-img]')).toHaveAttribute('src', src(PHOTOS[0].path));
    await box.locator('[data-box-close]').click();
    // ქვედა ფოტოდან გახსნილ რიგში ყდა არ ერევა
    await view(page).locator('[data-photos] .photo').first().click();
    await expect(box.locator('[data-box-count]')).toHaveText('1 / 3');
    await expect(box.locator('[data-box-img]')).toHaveAttribute('src', src(PHOTOS[0].path));
  });

  test('„დაამატე კალენდარში“ იძლევა მთელი დღის ივენთის ფაილს', async ({ page }) => {
    await mockSupabase(page, { db: viewDb(full({ title: 'ჯემი, ზამთარი' })) });
    await page.goto(`/events/view/?id=${E1}`);
    const link = view(page).locator('[data-ics]');
    await expect(link).toHaveAttribute('download', 'event.ics');
    await expect(link).toHaveAttribute('href', /^blob:/);
    const ics = await page.evaluate(async () => (await fetch(document.querySelector('[data-ics]').href)).text());
    expect(ics).toContain(`DTSTART;VALUE=DATE:${compact(day(10))}\r\nDTEND;VALUE=DATE:${compact(day(12))}`);
    expect(ics).toContain('SUMMARY:ჯემი\\, ზამთარი');
    expect(ics).toContain('LOCATION:თბილისი\\, Terminal');
    expect(ics).toContain(`URL:${page.url()}`);
    expect(ics.startsWith('BEGIN:VCALENDAR\r\n')).toBe(true);
  });

  test('დასრულებულ ივენთზე ბილეთის ღილაკი და კალენდარი აღარ ჩანს; ფასი რჩება', async ({ page }) => {
    await mockSupabase(page, { db: viewDb(full({ starts_on: day(-5), ends_on: day(-4) })) });
    await page.goto(`/events/view/?id=${E1}`);
    await expect(view(page).locator('[data-price]')).toHaveText('25 ₾-დან');
    await expect(view(page).locator('[data-ticket-over]')).toHaveText('ივენთი დასრულდა.');
    await expect(view(page).locator('[data-ticket-link]')).toHaveCount(0);
    await expect(view(page).locator('[data-cal]')).toBeHidden();
    await expect(view(page).locator('[data-links] a')).toHaveCount(3);
  });

  test('ივენთი დამატებების გარეშე: ყდა, ფოტოები და გვერდითი ბლოკი არ ჩანს (თუ დასრულებულია)', async ({ page }) => {
    await mockSupabase(page, { db: viewDb(full({ cover: null, photos: [], links: [], link: null, ticket_url: null, ticket_price: null, starts_on: day(-5), ends_on: null })) });
    await page.goto(`/events/view/?id=${E1}`);
    await expect(view(page).locator('[data-title]')).toHaveText(TITLE);
    for (const sel of ['[data-cover]', '[data-photos-wrap]', '[data-side]']) await expect(view(page).locator(sel), sel).toBeHidden();
    await expect(view(page).locator('.ev-grid')).toHaveClass(/no-side/);
    await noOverflow(page);
  });

  test('უფასო ივენთი: ფასი ჩანს, ღილაკი არა; კალენდარი ჩანს', async ({ page }) => {
    await mockSupabase(page, { db: viewDb(full({ ticket_url: null, ticket_price: 'უფასო', links: [], link: null })) });
    await page.goto(`/events/view/?id=${E1}`);
    await expect(view(page).locator('[data-price]')).toHaveText('უფასო');
    await expect(view(page).locator('[data-ticket] a')).toHaveCount(0);
    await expect(view(page).locator('[data-links-wrap]')).toBeHidden();
    await expect(view(page).locator('[data-cal]')).toBeVisible();
  });

  test('ბაზიდან მოსული საეჭვო მისამართი ბმულად ან სურათად არ იქცევა', async ({ page }) => {
    await mockSupabase(page, { db: viewDb(full({
      cover: 'https://evil.example/x.png', ticket_url: 'javascript:alert(1)', ticket_price: XSS,
      links: [{ label: 'ცუდი', url: 'javascript:alert(1)' }, { label: 'http', url: 'http://example.com/abc' }, LINKS[0], 'https://example.com/x', null],
      photos: [{ id: PHOTOS[0].id, path: '../../secret.png' }, PHOTOS[1], { id: 'x', path: 'https://evil.example/y.png' }],
    })) });
    await page.goto(`/events/view/?id=${E1}`);
    await expect(view(page).locator('[data-cover]')).toBeHidden();
    await expect(view(page).locator('[data-price]')).toHaveText(XSS);
    await expect(view(page).locator('[data-ticket] a')).toHaveCount(0);
    await expect(view(page).locator('[data-links] a')).toHaveText(['ივენთის გვერდი ↗', 'Facebook-ის ივენთი ↗']);
    await expect(view(page).locator('[data-photos] img')).toHaveCount(1);
    await expect(view(page).locator('[data-photos] img')).toHaveAttribute('src', src(PHOTOS[1].path));
    expect(await page.locator('[data-event] a[href^="javascript:"]').count()).toBe(0);
    await noXss(page);
  });

  test('მოდერატორი ხსნის ფოტოს მიზეზით: ჯერ ჩანაწერი, მერე ფაილი', async ({ page }) => {
    const calls = await mockSupabase(page, { signedIn: true, db: viewDb(full(), { 'rpc/my_rank': 1, 'rpc/remove_event_media': null }) });
    await page.goto(`/events/view/?id=${E1}`);
    await expect(view(page).locator('[data-media-remove]')).toHaveCount(4); // ყდა და სამი ფოტო
    await view(page).locator('[data-photos] li').nth(1).locator('[data-media-remove]').click();
    const form = view(page).locator('[data-reason-form]');
    await form.locator('input').fill('აა');
    await form.getByRole('button', { name: 'მოხსნა' }).click();
    await expect(form.locator('.msg')).toContainText('დაწერე მიზეზი');
    expect(rpc(calls, 'remove_event_media')).toHaveLength(0);
    await form.locator('input').fill(`  ${REASON}  `);
    await form.getByRole('button', { name: 'მოხსნა' }).click();
    await expect.poll(() => rpc(calls, 'remove_event_media')).toEqual([{ eid: E1, p_path: PHOTOS[1].path, reason: REASON }]);
    await expect.poll(() => writes(calls)).toEqual(['remove_event_media', 'remove']);
    expect(stored(calls, 'remove')[0]).toMatchObject({ method: 'DELETE', path: 'event-media', body: { prefixes: [PHOTOS[1].path] } });
  });

  test('ყდის მოხსნა: ბაზის უარი ჩანს და ფაილი არ იშლება; ჩვეულებრივ წევრს ღილაკი არ აქვს', async ({ page }) => {
    const calls = await mockSupabase(page, { signedIn: true, db: viewDb(full(), { 'rpc/my_rank': 2 }), fail: { 'rpc/remove_event_media': { status: 400, message: 'not found' } } });
    await page.goto(`/events/view/?id=${E1}`);
    await view(page).locator('[data-cover] [data-media-remove]').click();
    const form = view(page).locator('[data-reason-form]');
    await form.locator('input').fill(REASON);
    await form.getByRole('button', { name: 'მოხსნა' }).click();
    await expect(form.locator('.msg')).toContainText('ვერ მოიძებნა');
    expect(stored(calls, 'remove')).toHaveLength(0);
    expect(rpc(calls, 'remove_event_media')).toEqual([{ eid: E1, p_path: COVER, reason: REASON }]);
  });

  test('ჩვეულებრივ წევრს და ორგანიზატორს გვერდზე მოხსნის ღილაკი არ აქვს', async ({ page }) => {
    await mockSupabase(page, { signedIn: true, db: viewDb(full({ mine: true })) });
    await page.goto(`/events/view/?id=${E1}`);
    await expect(view(page).locator('[data-photos] li')).toHaveCount(3);
    await expect(view(page).locator('[data-media-remove]')).toHaveCount(0);
    await expect(view(page).locator('[data-acts] [data-edit]')).toBeVisible();
  });
});

test.describe('ივენთების სია: ყდა და ბილეთი', () => {
  test('ბარათზე ჩანს ყდა და ბილეთის ფასი; უცხო მისამართი სურათად არ იტვირთება', async ({ page }) => {
    const row = (over = {}) => ({ id: E1, kind: 'jam', title: TITLE, organizer: 'GGI', starts_on: day(10), ends_on: day(11), place: 'თბილისი', open_books: false, report_at: null, cover: COVER, ticket_url: TICKET, ticket_price: '25 ₾-დან', ...over });
    await mockSupabase(page, { db: { 'rpc/event_list': [row(), row({ id: E2, title: 'მითაფი', cover: 'https://evil.example/x.png', ticket_price: null, ticket_url: null, starts_on: day(20), ends_on: null })] } });
    await page.goto('/events/');
    const cards = page.locator('[data-upcoming-list] .event-card');
    await expect(cards).toHaveCount(2);
    await expect(cards.nth(0).locator('.event-cover img')).toHaveAttribute('src', src(COVER));
    await expect(cards.nth(0).locator('.event-cover')).toHaveAttribute('href', new RegExp(`/events/view/\\?id=${E1}$`));
    await expect(cards.nth(0).locator('[data-ticket]')).toHaveText('ბილეთი: 25 ₾-დან');
    await expect(cards.nth(1).locator('.event-cover')).toHaveCount(0);
    await expect(cards.nth(1).locator('[data-ticket]')).toHaveCount(0);
    await noOverflow(page);
  });
});

test.describe('ივენთის ფორმა: ყდა, ფოტოები, ბილეთი, ბმულები', () => {
  const form = (page) => page.locator('[data-event-form] [data-form]');
  const msg = (page) => form(page).locator('[data-msg]');
  const fillAll = async (page) => {
    await page.locator('#event-kind').selectOption('jam');
    await page.locator('#event-title').fill(TITLE);
    await page.locator('#event-organizer').fill('GGI');
    await page.locator('#event-starts').fill(day(10));
    await page.locator('#event-ends').fill(day(11));
    await page.locator('#event-place').fill('თბილისი, Terminal');
    await page.locator('#event-about').fill(ABOUT);
  };
  const addLink = async (page, label, url) => {
    await form(page).locator('[data-link-add]').click();
    const row = form(page).locator('[data-link-row]').last();
    await row.locator('[data-link-label]').fill(label);
    await row.locator('[data-link-url]').fill(url);
  };
  const newDb = (over = {}) => ({ 'rpc/submit_event': E2, 'rpc/event_get': [full({ id: E2, status: 'pending', mine: true, cover: null, photos: [], links: [], ticket_url: null, ticket_price: null })],
    'rpc/event_report': [], 'rpc/event_doc_list': [], 'rpc/my_rank': 0, profile_stats: [profile()], ...over });

  test('ახალი ივენთი: ჯერ ივენთი ინახება, მერე ბილეთი და ბმულები, მერე იტვირთება ყდა და ფოტოები', async ({ page }) => {
    const calls = await mockSupabase(page, { signedIn: true, db: newDb({ 'rpc/set_event_cover': null, 'rpc/add_event_photo': PHOTOS[0].id }) });
    await page.goto('/events/new/');
    await fillAll(page);
    await page.locator('#event-price').fill(' 25 ₾-დან ');
    await page.locator('#event-ticket').fill(TICKET);
    await addLink(page, 'Discord', 'https://discord.gg/abcdefg');
    await addLink(page, '', ''); // ცარიელი სტრიქონი არ იგზავნება
    await page.locator('#event-cover').setInputFiles(file('cover.png', picture(1920, 720)));
    await page.locator('#event-photos').setInputFiles([file('one.png'), file('two.png')]);
    await page.locator('[data-submit]').click();
    await page.waitForURL(new RegExp(`/events/view/\\?id=${E2}$`));

    expect(writes(calls)).toEqual(['submit_event', 'set_event_extras', 'upload', 'set_event_cover', 'upload', 'add_event_photo', 'upload', 'add_event_photo']);
    expect(rpc(calls, 'set_event_extras')).toEqual([{ eid: E2, p_ticket_url: TICKET, p_ticket_price: '25 ₾-დან', p_links: [{ label: 'Discord', url: 'https://discord.gg/abcdefg' }] }]);
    const ups = stored(calls, 'upload');
    const PATH = new RegExp(`^event-media/${E2}/[0-9a-f-]{36}[.](webp|jpg)$`);
    for (const u of ups) expect(u.path).toMatch(PATH);
    expect(new Set(ups.map((u) => u.path)).size).toBe(3);
    // ბაზას ზუსტად ის ფაილი ებმება, რაც აიტვირთა
    expect(rpc(calls, 'set_event_cover')).toEqual([{ eid: E2, p_path: ups[0].path.replace('event-media/', '') }]);
    expect(rpc(calls, 'add_event_photo').map((b) => b.p_path)).toEqual([ups[1].path, ups[2].path].map((p) => p.replace('event-media/', '')));
  });

  test('ივენთი დამატებების გარეშე: ცალკე არაფერი იგზავნება', async ({ page }) => {
    const calls = await mockSupabase(page, { signedIn: true, db: newDb() });
    await page.goto('/events/new/');
    await fillAll(page);
    await page.locator('[data-submit]').click();
    await page.waitForURL(new RegExp(`/events/view/\\?id=${E2}$`));
    expect(writes(calls)).toEqual(['submit_event']);
  });

  test('არასწორი ბილეთი, ბმული ან სურათი ჩანს გაგზავნამდე; ივენთი არ იქმნება', async ({ page }) => {
    const calls = await mockSupabase(page, { signedIn: true, db: newDb() });
    await page.goto('/events/new/');
    await fillAll(page);
    await page.locator('#event-ticket').fill('http://tkt.ge/event/12345');
    await page.locator('[data-submit]').click();
    await expect(msg(page)).toHaveText('ბილეთის ბმული უნდა იწყებოდეს https://-ით.');
    await page.locator('#event-ticket').fill(TICKET);
    await addLink(page, 'Discord', 'http://discord.gg/abcdefg');
    await page.locator('[data-submit]').click();
    await expect(msg(page)).toHaveText('ბმული „Discord“ უნდა იწყებოდეს https://-ით.');
    await form(page).locator('[data-link-drop]').click();
    await expect(form(page).locator('[data-link-row]')).toHaveCount(0);
    // ძალიან პატარა სურათი და არასურათი
    await page.locator('#event-cover').setInputFiles(file('dot.png', PNG));
    await page.locator('[data-submit]').click();
    await expect(msg(page)).toHaveText('ყდა ძალიან პატარაა: მინიმუმ 320×180 პიქსელი.');
    await page.locator('#event-cover').setInputFiles([]);
    await page.locator('#event-photos').setInputFiles([file('ok.png'), file('anim.gif', Buffer.from('GIF89a'), 'image/gif')]);
    await page.locator('[data-submit]').click();
    await expect(msg(page)).toHaveText('anim.gif: ფოტო უნდა იყოს სურათი: JPG, PNG ან WebP.');
    await expect(msg(page)).toHaveClass(/err/);
    await expect(page.locator('[data-submit]')).toBeEnabled();
    expect(writes(calls)).toEqual([]);
  });

  test('ბმულების ზღვარი: მეექვსის შემდეგ დამატების ღილაკი ქრება', async ({ page }) => {
    await mockSupabase(page, { signedIn: true, db: newDb() });
    await page.goto('/events/new/');
    for (let i = 0; i < 6; i++) await addLink(page, `ბმული ${i}`, `https://example.com/page/${i}`);
    await expect(form(page).locator('[data-link-row]')).toHaveCount(6);
    await expect(form(page).locator('[data-link-add]')).toBeHidden();
    await form(page).locator('[data-link-drop]').first().click();
    await expect(form(page).locator('[data-link-add]')).toBeVisible();
  });

  test('ატვირთვა ვერ მოხერხდა: ივენთი შენახულია, ფორმა შესწორების რეჟიმში გადადის და მეორე ცდა ივენთს არ აორმაგებს', async ({ page }) => {
    const calls = await mockSupabase(page, { signedIn: true, db: newDb({ 'rpc/edit_event': null }), fail: { 'storage/upload': { status: 403, message: 'new row violates row-level security policy' } } });
    await page.goto('/events/new/');
    await fillAll(page);
    await page.locator('#event-cover').setInputFiles(file());
    await page.locator('[data-submit]').click();
    await expect(msg(page)).toContainText('ივენთი შეინახა, მაგრამ არა ყველაფერი');
    await expect(msg(page)).toContainText('დღეში მაქსიმუმ 60 სურათია');
    await expect(page).toHaveURL(new RegExp(`/events/new/\\?edit=${E2}$`));
    await expect(page.locator('[data-heading]')).toHaveText('ივენთის შესწორება');
    await expect(page.locator('[data-submit]')).toHaveText('შენახვა');
    await expect(page.locator('#event-title')).toHaveValue(TITLE);
    expect(rpc(calls, 'set_event_cover')).toHaveLength(0);
    // მეორე ცდა: უკვე შესწორებაა
    await page.locator('[data-submit]').click();
    await page.waitForURL(new RegExp(`/events/view/\\?id=${E2}$`));
    expect(rpc(calls, 'submit_event')).toHaveLength(1);
    expect(rpc(calls, 'edit_event')).toHaveLength(1);
    expect(rpc(calls, 'edit_event')[0].eid).toBe(E2);
  });

  test('ბაზამ ფაილი არ მიიღო: ატვირთული ფაილი იშლება და შეცდომა ჩანს', async ({ page }) => {
    const calls = await mockSupabase(page, { signedIn: true, db: newDb(), fail: { 'rpc/add_event_photo': { status: 400, message: 'too many photos' } } });
    await page.goto('/events/new/');
    await fillAll(page);
    await page.locator('#event-photos').setInputFiles(file('one.png'));
    await page.locator('[data-submit]').click();
    await expect(msg(page)).toContainText('ერთ ივენთზე მაქსიმუმ 12 ფოტოა');
    expect(writes(calls)).toEqual(['submit_event', 'upload', 'add_event_photo', 'remove']);
    expect(stored(calls, 'remove')[0].body.prefixes).toEqual([stored(calls, 'upload')[0].path.replace('event-media/', '')]);
  });

  test('შესწორება: ფორმა ივსება; ცარიელი ბილეთი და ბმულები ბაზაში სუფთავდება; ახალი ყდა ძველს ცვლის და ძველი ფაილი იშლება', async ({ page }) => {
    const mine = full({ mine: true });
    const calls = await mockSupabase(page, { signedIn: true, db: viewDb(mine, { 'rpc/edit_event': null, 'rpc/set_event_extras': null, 'rpc/set_event_cover': COVER }) });
    await page.goto(`/events/new/?edit=${E1}`);
    await expect(page.locator('#event-price')).toHaveValue('25 ₾-დან');
    await expect(page.locator('#event-ticket')).toHaveValue(TICKET);
    await expect(form(page).locator('[data-link-row]')).toHaveCount(2);
    await expect(form(page).locator('[data-link-label]').nth(1)).toHaveValue(`Discord ${XSS}`);
    await expect(form(page).locator('[data-cover-now] img')).toHaveAttribute('src', src(COVER));
    await expect(form(page).locator('[data-photo-list] li')).toHaveCount(3);
    await noXss(page);

    await page.locator('#event-price').fill('');
    await page.locator('#event-ticket').fill('');
    await form(page).locator('[data-link-drop]').first().click();
    await form(page).locator('[data-link-drop]').first().click();
    await page.locator('#event-cover').setInputFiles(file());
    await page.locator('[data-submit]').click();
    await page.waitForURL(new RegExp(`/events/view/\\?id=${E1}$`));
    expect(writes(calls)).toEqual(['edit_event', 'set_event_extras', 'upload', 'set_event_cover', 'remove']);
    expect(rpc(calls, 'set_event_extras')).toEqual([{ eid: E1, p_ticket_url: null, p_ticket_price: null, p_links: [] }]);
    expect(stored(calls, 'remove')[0]).toMatchObject({ path: 'event-media', body: { prefixes: [COVER] } });
  });

  test('შესწორება: ფოტოსა და ყდის მოხსნა მაშინვე ხდება და ფორმის ტექსტს არ ეხება', async ({ page }) => {
    let event = full({ mine: true });
    const calls = await mockSupabase(page, { signedIn: true, db: {
      'rpc/event_get': () => [event], profile_stats: [profile()],
      'rpc/drop_event_photo': (b) => { const gone = event.photos.find((p) => p.id === b.pid); event = { ...event, photos: event.photos.filter((p) => p.id !== b.pid) }; return gone.path; },
      'rpc/set_event_cover': () => { const old = event.cover; event = { ...event, cover: null }; return old; },
    } });
    await page.goto(`/events/new/?edit=${E1}`);
    await page.locator('#event-title').fill('შეცვლილი, ჯერ შეუნახავი სათაური');
    await form(page).locator('[data-photo-list] li').nth(1).locator('[data-photo-drop]').click();
    await expect(form(page).locator('[data-photo-list] li')).toHaveCount(2);
    expect(rpc(calls, 'drop_event_photo')).toEqual([{ pid: PHOTOS[1].id }]);
    expect(stored(calls, 'remove')[0].body.prefixes).toEqual([PHOTOS[1].path]);
    await form(page).locator('[data-cover-drop]').click();
    await expect(form(page).locator('[data-cover-now]')).toBeHidden();
    expect(rpc(calls, 'set_event_cover')).toEqual([{ eid: E1, p_path: null }]);
    expect(stored(calls, 'remove')[1].body.prefixes).toEqual([COVER]);
    await expect(page.locator('#event-title')).toHaveValue('შეცვლილი, ჯერ შეუნახავი სათაური');
    expect(rpc(calls, 'edit_event')).toHaveLength(0);
  });

  test('ფოტოების ზღვარი: უკვე დადებულთან ერთად 12-ზე მეტი არ იგზავნება', async ({ page }) => {
    const many = Array.from({ length: 11 }, (_, i) => ({ id: `aaaaaaaa-0000-4000-8000-0000000001${String(i).padStart(2, '0')}`, path: media(`a${i.toString(16)}`) }));
    const calls = await mockSupabase(page, { signedIn: true, db: viewDb(full({ mine: true, photos: many, links: [] })) });
    await page.goto(`/events/new/?edit=${E1}`);
    await expect(form(page).locator('[data-photo-list] li')).toHaveCount(11);
    await page.locator('#event-photos').setInputFiles([file('one.png'), file('two.png')]);
    await page.locator('[data-submit]').click();
    await expect(msg(page)).toHaveText('ერთ ივენთზე მაქსიმუმ 12 ფოტოა (უკვე დევს 11).');
    expect(writes(calls)).toEqual([]);
    await noOverflow(page);
  });
});
