// ვიზიტების ანალიტიკა: თანხმობამდე არაფერი იტვირთება და არაფერი იგზავნება; თანხმობის შემდეგ იგზავნება მხოლოდ
// PostHog-ის მისამართზე, ანონიმურად და გაწმენდილი მისამართებით. PostHog ყალბია: მოთხოვნებს ტესტი იჭერს.
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { mockSupabase, profile, USER } from './mock.js';
import { FAKE_POSTHOG } from '../../playwright.config.js';

// ამ ფაილში ვიზიტორი ახალია: ბანერზე პასუხი ჯერ არ აქვს (სხვა ტესტებში ნაგულისხმევად „არა“-ა).
test.use({ storageState: { cookies: [], origins: [] } });

const T = { timeout: 10000 };
const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
const banner = (page) => page.locator('[data-consent]');
const names = (ph) => ph.events.map((e) => e.event);
const sent = (ph) => JSON.stringify(ph.events);

// PostHog-ის კოდი ცალკე ფაილშია და მხოლოდ თანხმობის შემდეგ უნდა ჩაიტვირთოს.
const posthogChunks = () => {
  const dir = path.resolve('dist-e2e', '_astro');
  return fs.readdirSync(dir).filter((f) => f.endsWith('.js') && fs.readFileSync(path.join(dir, f), 'utf8').includes('opt_out_useragent_filter'));
};
const loadedChunks = (page) => page.evaluate((files) => performance.getEntriesByType('resource').map((r) => r.name).filter((n) => files.some((f) => n.endsWith(f))), posthogChunks());

const storage = (page) => page.evaluate(() => {
  const mine = (k) => /^(ph_|__ph_|posthog)/i.test(k);
  let choice = null;
  try { choice = JSON.parse(localStorage.getItem('ggi-consent'))?.v ?? null; } catch { choice = 'broken'; }
  return {
    choice,
    posthog: [...Object.keys(localStorage).filter(mine), ...Object.keys(sessionStorage).filter(mine), ...document.cookie.split(';').map((c) => c.split('=')[0].trim()).filter(mine)],
  };
});

// ვიზიტორის წინასწარი პასუხი (მაგ. გუშინ დაგვთანხმდა). ერთხელ იწერება, რომ ტესტში შეცვლილი პასუხი გადატვირთვამ არ გადაფაროს.
const answered = (page, value, t = Date.now()) => page.addInitScript(([v, at]) => {
  if (sessionStorage.getItem('__consent_seeded')) return;
  sessionStorage.setItem('__consent_seeded', '1');
  localStorage.setItem('ggi-consent', typeof v === 'string' && v.startsWith('raw:') ? v.slice(4) : JSON.stringify({ v, t: at }));
}, [value, t]);

// ყალბი PostHog. აბრუნებს: events (ყველა მიღებული მოვლენა), hits (მოთხოვნები), foreign (სხვა მისამართზე წასული სკრიპტები).
async function watch(page, { down = false } = {}) {
  const ph = { events: [], hits: [], foreign: [], errors: [] };
  // PostHog ავტომატურ ბრაუზერს ბოტად ცნობს და მის მოვლენებს აგდებს. ტესტში ბრაუზერი ჩვეულებრივ ვიზიტორს ჰგავს.
  await page.addInitScript(() => {
    Object.defineProperty(Navigator.prototype, 'webdriver', { get: () => false });
    Object.defineProperty(Navigator.prototype, 'userAgentData', { get: () => undefined });
  });
  page.on('pageerror', (e) => ph.errors.push(String(e)));
  page.on('request', (r) => {
    const u = new URL(r.url());
    if (/posthog/i.test(u.hostname)) ph.foreign.push(r.url());
    if (r.resourceType() === 'script' && u.origin !== 'http://localhost:4399' && u.hostname !== 'challenges.cloudflare.com' && !/youtube/.test(u.hostname)) ph.foreign.push(r.url());
  });
  await page.route(`${FAKE_POSTHOG}/**`, async (route) => {
    const req = route.request();
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS });
    const u = new URL(req.url());
    ph.hits.push({ method: req.method(), path: u.pathname, url: req.url() });
    if (down) return route.abort();
    const buf = req.postDataBuffer();
    if (buf) {
      try {
        const data = JSON.parse((buf[0] === 0x1f && buf[1] === 0x8b ? zlib.gunzipSync(buf) : buf).toString('utf8'));
        for (const e of Array.isArray(data) ? data : data.batch || [data]) ph.events.push({ ...e, api_key: data.api_key ?? e.api_key });
      } catch { ph.events.push({ event: '__unreadable', properties: {} }); }
    }
    return route.fulfill({ status: 200, headers: { ...CORS, 'content-type': 'application/json' }, body: '{"status":1}' });
  });
  return ph;
}

test.describe('ბანერი: ახალი ვიზიტორი', () => {
  test('ჩანს, აქვს ორი ღილაკი და ბმული; პასუხამდე PostHog არც იტვირთება და არაფერი ეგზავნება', async ({ page }) => {
    const ph = await watch(page);
    await mockSupabase(page);
    await page.goto('/games/?genre=RPG');
    const box = page.getByRole('region', { name: 'ვიზიტების ანალიტიკა' });
    await expect(box).toBeVisible();
    await expect(box.getByRole('button', { name: 'თანახმა ვარ' })).toBeVisible();
    await expect(box.getByRole('button', { name: 'არა', exact: true })).toBeVisible();
    await expect(box.getByRole('link', { name: 'დაწვრილებით' })).toHaveAttribute('href', '/privacy/#analytics');
    await page.locator('button.tile[data-key="price"]').click(); // საიტი ბანერის პასუხის გარეშეც მუშაობს
    await page.goto('/news/');
    await expect(banner(page)).toBeVisible(); // სანამ არ უპასუხებს, ყველა გვერდზე ჩანს
    await page.waitForTimeout(1200);
    expect(ph.hits).toEqual([]);
    expect(ph.foreign).toEqual([]);
    expect(await loadedChunks(page)).toEqual([]);
    expect(await storage(page)).toEqual({ choice: null, posthog: [] });
  });

  test('ტელეფონზეც ეტევა: გვერდი განზე არ იწელება და ბანერი ეკრანის ნახევარზე ნაკლებს იკავებს', async ({ page }) => {
    await mockSupabase(page);
    await page.goto('/');
    await expect(banner(page)).toBeVisible();
    const m = await page.evaluate(() => {
      const r = document.querySelector('[data-consent]').getBoundingClientRect();
      return { overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth, left: r.left, right: r.right, height: r.height, bottom: r.bottom, vw: innerWidth, vh: innerHeight };
    });
    expect(m.overflow).toBeLessThanOrEqual(0);
    expect(m.left).toBeGreaterThanOrEqual(0);
    expect(m.right).toBeLessThanOrEqual(m.vw);
    expect(m.bottom).toBeLessThanOrEqual(m.vh);
    expect(m.height).toBeLessThan(m.vh / 2);
    for (const name of ['თანახმა ვარ', 'არა']) await expect(banner(page).getByRole('button', { name, exact: true })).toBeInViewport();
    // უარი ისეთივე თვალსაჩინოა, როგორც თანხმობა: ერთნაირი სტილი და სიმაღლე
    const look = await banner(page).locator('button').evaluateAll((els) => els.map((el) => { const c = getComputedStyle(el); return [c.backgroundColor, c.color, c.fontSize, c.borderTopColor, Math.round(el.getBoundingClientRect().height)].join('|'); }));
    expect(look).toHaveLength(2);
    expect(look[0]).toBe(look[1]);
  });

  test('კლავიატურით: ორივე ღილაკზე მიდის Tab-ით და Enter პასუხობს', async ({ page }) => {
    const ph = await watch(page);
    await mockSupabase(page);
    await page.goto('/how-we-work/');
    await banner(page).getByRole('button', { name: 'არა', exact: true }).focus();
    await page.keyboard.press('Enter');
    await expect(banner(page)).toBeHidden();
    expect((await storage(page)).choice).toBe('no');
    expect(ph.hits).toEqual([]);
  });
});

test.describe('უარი', () => {
  test('„არა“: ბანერი ქრება, პასუხი მახსოვრდება, PostHog არ იტვირთება და არაფერი იგზავნება', async ({ page }) => {
    const ph = await watch(page);
    await mockSupabase(page);
    await page.goto('/games/');
    await banner(page).getByRole('button', { name: 'არა', exact: true }).click();
    await expect(banner(page)).toBeHidden();
    await page.locator('button.tile[data-key="price"]').click();
    await page.reload();
    await expect(page.locator('button.tile[data-key="price"]')).toBeVisible();
    await expect(banner(page)).toBeHidden();
    await page.goto('/news/');
    await expect(banner(page)).toBeHidden();
    await page.waitForTimeout(1200);
    expect(ph.hits).toEqual([]);
    expect(ph.foreign).toEqual([]);
    expect(await loadedChunks(page)).toEqual([]);
    expect(await storage(page)).toEqual({ choice: 'no', posthog: [] });
  });

  test('ბრაუზერის სიგნალი „არ მითვალთვალო“ (Global Privacy Control): ბანერი არ ჩანს და არაფერი იგზავნება', async ({ page }) => {
    const ph = await watch(page);
    await mockSupabase(page);
    await page.addInitScript(() => Object.defineProperty(Navigator.prototype, 'globalPrivacyControl', { get: () => true }));
    await page.goto('/privacy/');
    await expect(banner(page)).toBeHidden();
    await expect(page.locator('[data-analytics-status]')).toHaveText('ანალიტიკა გამორთულია: შენი ბრაუზერი ითხოვს, არ გითვალთვალონ.');
    await page.goto('/games/');
    await page.locator('button.tile[data-key="price"]').click();
    await page.waitForTimeout(1200);
    expect(ph.hits).toEqual([]);
    expect(await loadedChunks(page)).toEqual([]);
    expect(await storage(page)).toEqual({ choice: null, posthog: [] });
  });

  for (const [label, raw] of [['გაფუჭებული', 'raw:{oops'], ['უცნობი მნიშვნელობით', 'raw:{"v":"maybe","t":1}'], ['თარიღის გარეშე', 'raw:{"v":"yes"}'], ['ძველი ფორმატის', 'raw:yes']]) {
    test(`${label} ჩანაწერი თანხმობად არ ითვლება: ბანერი ისევ ჩანს`, async ({ page }) => {
      const ph = await watch(page);
      await mockSupabase(page);
      await answered(page, raw);
      await page.goto('/');
      await expect(banner(page)).toBeVisible();
      await page.waitForTimeout(800);
      expect(ph.hits).toEqual([]);
      expect(await loadedChunks(page)).toEqual([]);
    });
  }

  test('ერთ წელზე ძველი თანხმობა აღარ მოქმედებს: ვკითხავთ თავიდან', async ({ page }) => {
    const ph = await watch(page);
    await mockSupabase(page);
    await answered(page, 'yes', Date.now() - 366 * 864e5);
    await page.goto('/');
    await expect(banner(page)).toBeVisible();
    await page.waitForTimeout(800);
    expect(ph.hits).toEqual([]);
    expect((await storage(page)).choice).toBeNull();
  });

  test('თუ თანხმობის გარეშე ბრაუზერში PostHog-ის ძველი ჩანაწერი დარჩა, იშლება', async ({ page }) => {
    await mockSupabase(page);
    await answered(page, 'no');
    await page.addInitScript(() => {
      localStorage.setItem('ph_phc_test_key_posthog', '{"distinct_id":"old"}');
      sessionStorage.setItem('ph_phc_test_key_window_id', 'old');
      document.cookie = 'ph_phc_test_key_posthog=old; path=/';
      localStorage.setItem('ggi-ref', JSON.stringify({ c: '0a1b2c3d4e', t: Date.now() }));
    });
    await page.goto('/');
    await expect(page.locator('[data-auth]')).toBeVisible();
    expect(await storage(page)).toEqual({ choice: 'no', posthog: [] });
    expect(await page.evaluate(() => localStorage.getItem('ggi-ref'))).not.toBeNull(); // საიტის საკუთარი ჩანაწერები ადგილზეა
  });
});

test.describe('თანხმობა', () => {
  test('„თანახმა ვარ“: PostHog იტვირთება და გვერდის ნახვა იგზავნება, მხოლოდ PostHog-ის მისამართზე და ანონიმურად', async ({ page }) => {
    const ph = await watch(page);
    await mockSupabase(page);
    await page.goto('/games/');
    await banner(page).getByRole('button', { name: 'თანახმა ვარ' }).click();
    await expect(banner(page)).toBeHidden();
    await expect.poll(() => names(ph), T).toContain('$pageview');
    expect((await storage(page)).choice).toBe('yes');
    expect(await loadedChunks(page)).toHaveLength(1);

    expect(ph.hits.filter((h) => h.method !== 'POST' || !/^\/(e|i\/v0\/e|batch)\/?$/.test(h.path))).toEqual([]); // მხოლოდ მოვლენების მისამართი
    expect(ph.foreign).toEqual([]); // PostHog-ის დამატებითი სკრიპტები არ იტვირთება
    expect(names(ph)).not.toContain('__unreadable');
    for (const e of ph.events) {
      expect(e.api_key, e.event).toBe('phc_test_key');
      expect(e.properties.$process_person_profile, e.event).toBe(false); // პიროვნების პროფილი არ იქმნება
      expect(e.properties.member, e.event).toBe(false);
      expect(e.properties.$current_url, e.event).toBe('http://localhost:4399/games/');
    }
    for (const never of ['$identify', '$set', '$create_alias', '$groupidentify', '$snapshot', '$exception', '$web_vitals', '$feature_flag_called', 'survey shown']) expect(names(ph)).not.toContain(never);
    expect(ph.errors).toEqual([]);
  });

  test('პასუხი მახსოვრდება: შემდეგ გვერდზე ბანერი აღარ ჩანს და ნახვა თავისით იგზავნება', async ({ page }) => {
    const ph = await watch(page);
    await mockSupabase(page);
    await answered(page, 'yes');
    await page.goto('/news/');
    await expect(banner(page)).toBeHidden();
    await expect.poll(() => ph.events.filter((e) => e.event === '$pageview').map((e) => e.properties.$pathname), T).toEqual(['/news/']);
    await page.goto('/studios/');
    await expect(banner(page)).toBeHidden();
    await expect.poll(() => ph.events.filter((e) => e.event === '$pageview').map((e) => e.properties.$pathname), T).toEqual(['/news/', '/studios/']);
    expect(names(ph)).not.toContain('$opt_in'); // თანხმობა ერთხელ ითქვა, თავიდან არ იგზავნება
    const ids = new Set(ph.events.map((e) => e.properties.distinct_id));
    expect(ids.size).toBe(1); // ერთი და იგივე ანონიმური ვიზიტორი, ახალი ყოველ გვერდზე არა
  });

  test('მისამართიდან საიდუმლო ნაწილები გაგზავნამდე იშლება; რეკლამის ნიშნულები რჩება', async ({ page }) => {
    const ph = await watch(page);
    await mockSupabase(page);
    await answered(page, 'yes');
    await page.goto('/news/?t=SECRETKEY&email=SECRETMAIL%40example.test&token=SECRETTOKEN&utm_source=facebook#SECRETHASH');
    await expect.poll(() => names(ph), T).toContain('$pageview');
    await page.locator('main a[href*="/news/"]').first().click(); // შემდეგი გვერდის „საიდან მოვიდა“-შიც არ უნდა გაიპაროს
    await expect.poll(() => ph.events.filter((e) => e.event === '$pageview').length, T).toBe(2);
    expect(sent(ph)).not.toMatch(/SECRET/);
    expect(ph.hits.map((h) => h.url).join(' ')).not.toMatch(/SECRET/);
    const first = ph.events.find((e) => e.event === '$pageview');
    expect(first.properties.$current_url).toBe('http://localhost:4399/news/?utm_source=facebook');
    expect(first.properties.utm_source).toBe('facebook');
  });

  test('მოწვევის კოდი PostHog-ში არ ხვდება', async ({ page }) => {
    const ph = await watch(page);
    await mockSupabase(page);
    await answered(page, 'yes');
    await page.goto('/?ref=0a1b2c3d4e');
    await expect.poll(() => names(ph), T).toContain('$pageview');
    expect(sent(ph)).not.toContain('0a1b2c3d4e');
    expect(await page.evaluate(() => JSON.parse(localStorage.getItem('ggi-ref')).c)).toBe('0a1b2c3d4e'); // მოწვევა თვითონ მუშაობს
  });

  test('PostHog-ის სერვერი თუ არ პასუხობს, საიტი ჩვეულებრივ მუშაობს', async ({ page }) => {
    const ph = await watch(page, { down: true });
    await mockSupabase(page);
    await page.goto('/games/');
    await banner(page).getByRole('button', { name: 'თანახმა ვარ' }).click();
    await expect(banner(page)).toBeHidden();
    const chip = page.locator('button.tile[data-key="price"]');
    await chip.click();
    await expect(chip).toHaveAttribute('aria-pressed', 'true');
    await expect.poll(() => ph.hits.length, T).toBeGreaterThan(0);
    expect(ph.errors).toEqual([]);
  });
});

test.describe('რას ვხედავთ: მოვლენები', () => {
  test('ფილტრი: რომელი ჩაირთო და გამოირთო; დაჭერილი ელემენტიდან მხოლოდ ნებადართული ატრიბუტები მიდის', async ({ page }) => {
    const ph = await watch(page);
    await mockSupabase(page);
    await answered(page, 'yes');
    await page.goto('/games/');
    await expect.poll(() => names(ph), T).toContain('$pageview'); // დაჭერებს PostHog ჩატვირთვის შემდეგ იწერს
    const chip = page.locator('button.tile[data-key="price"][data-value="free"]');
    await chip.click();
    await chip.click();
    const filters = () => ph.events.filter((e) => e.event === 'filter').map((e) => ({ key: e.properties.key, value: e.properties.value, on: e.properties.on }));
    await expect.poll(filters, T).toEqual([{ key: 'price', value: 'free', on: true }, { key: 'price', value: 'free', on: false }]);
    await expect.poll(() => names(ph), T).toContain('$autocapture');
    const click = ph.events.find((e) => e.event === '$autocapture');
    const attrs = new Set((click.properties.$elements || []).flatMap((el) => Object.keys(el).filter((k) => k.startsWith('attr__'))));
    expect([...attrs].sort()).toEqual(expect.arrayContaining(['attr__class', 'attr__data-key', 'attr__data-value']));
    for (const a of attrs) expect(['attr__class', 'attr__id', 'attr__href', 'attr__type', 'attr__name', 'attr__role', 'attr__aria-label', 'attr__aria-pressed', 'attr__aria-current', 'attr__data-key', 'attr__data-value', 'attr__data-store-link']).toContain(a);
    expect(JSON.stringify(click)).not.toMatch(/data-options|data-facets|data-name|data-astro|data-target/);
  });

  test('მაღაზიაზე გადასვლა: თამაში და მაღაზია', async ({ page, context }) => {
    const ph = await watch(page);
    await mockSupabase(page);
    await answered(page, 'yes');
    await context.route(/itch\.io/, (r) => r.fulfill({ status: 200, contentType: 'text/html', body: '<p>store</p>' }));
    await page.goto('/games/hellven/');
    await expect.poll(() => names(ph), T).toContain('$pageview');
    const link = page.locator('[data-store-link]');
    const host = new URL(await link.getAttribute('href')).hostname;
    await link.click();
    await expect.poll(() => ph.events.filter((e) => e.event === 'store_click').map((e) => ({ game: e.properties.game, store: e.properties.store })), T).toEqual([{ game: 'hellven', store: host }]);
  });

  test('დემოზე გადასვლა: თამაში და საიდან (თამაშის გვერდი, ტესტირების გვერდი)', async ({ page, context }) => {
    const stats = JSON.parse(fs.readFileSync(path.resolve('src/data/game-stats.json'), 'utf8'));
    const slug = Object.keys(stats).find((s) => stats[s].store === 'steam' && stats[s].demo);
    test.skip(!slug, 'კატალოგში დღეს დემო არ არის');
    const ph = await watch(page);
    await mockSupabase(page, { db: { 'rpc/playtest_list': [] } });
    await answered(page, 'yes');
    await context.route(/store\.steampowered\.com/, (r) => r.fulfill({ status: 200, contentType: 'text/html', body: '<p>steam</p>' }));
    const clicks = () => ph.events.filter((e) => e.event === 'demo_click').map((e) => ({ game: e.properties.game, from: e.properties.from }));

    await page.goto(`/games/${slug}/`);
    await expect.poll(() => names(ph), T).toContain('$pageview');
    await page.locator('[data-demo-link]').click();
    await expect.poll(clicks, T).toEqual([{ game: slug, from: 'game' }]);
    expect(names(ph)).not.toContain('store_click'); // დემო მაღაზიაზე გადასვლად არ ითვლება

    await page.goto('/playtests/');
    await page.locator(`[data-demo="${slug}"] [data-demo-link]`).click();
    await expect.poll(clicks, T).toEqual([{ game: slug, from: 'game' }, { game: slug, from: 'playtests' }]);
  });

  test('Steam Playtest-ზე გადასვლა: თამაში და საიდან; მაღაზიაზე გადასვლად არ ითვლება', async ({ page, context }) => {
    const stats = JSON.parse(fs.readFileSync(path.resolve('src/data/game-stats.json'), 'utf8'));
    const slug = Object.keys(stats).find((s) => stats[s].store === 'steam' && stats[s].playtest);
    test.skip(!slug, 'Steam-ზე დღეს ღია ტესტი არ არის');
    const ph = await watch(page);
    await mockSupabase(page, { db: { 'rpc/playtest_list': [] } });
    await answered(page, 'yes');
    await context.route(/store\.steampowered\.com/, (r) => r.fulfill({ status: 200, contentType: 'text/html', body: '<p>steam</p>' }));
    const clicks = () => ph.events.filter((e) => e.event === 'steam_playtest_click').map((e) => ({ game: e.properties.game, from: e.properties.from }));

    await page.goto(`/games/${slug}/`);
    await expect.poll(() => names(ph), T).toContain('$pageview');
    await page.locator('[data-steam-playtest-link]').click();
    await expect.poll(clicks, T).toEqual([{ game: slug, from: 'game' }]);
    expect(names(ph)).not.toContain('store_click');

    await page.goto('/playtests/');
    await page.locator(`[data-steam-playtest="${slug}"] [data-steam-playtest-link]`).click();
    await expect.poll(clicks, T).toEqual([{ game: slug, from: 'game' }, { game: slug, from: 'playtests' }]);
  });

  test('ტესტირება: ვერსიის გახსნა და ანგარიშის გაგზავნა ითვლება, ტექსტი და ბმული არ მიდის', async ({ page, context }) => {
    const BUILD = 'https://antigaming.itch.io/hellven-secret-build';
    const TEXT = 'პირველ დონეზე კარი არ იღება, თუ გასაღებს ზურგიდან მიუახლოვდები.';
    const ph = await watch(page);
    await mockSupabase(page, { signedIn: true, db: {
      'rpc/playtest_list': [{ id: 'aaaaaaaa-0000-4000-8000-00000000000a', game_slug: 'hellven', focus: 'შეამოწმე პირველი დონე და მართვა.', platforms: 'Windows', status: 'open',
        closes_at: null, created_at: '2026-12-01T10:00:00Z', closed_at: null, reports: 0, build_url: BUILD, mine: null }],
      'rpc/my_reports': [], 'rpc/submit_report': 'ok',
    } });
    await answered(page, 'yes');
    await context.route(/itch\.io/, (r) => r.fulfill({ status: 200, contentType: 'text/html', body: '<p>build</p>' }));
    await page.goto('/games/hellven/');
    await expect.poll(() => names(ph), T).toContain('$pageview');
    const box = page.locator('[data-playtest]');
    await expect(box).toHaveClass(/ph-no-capture/);
    await box.locator('[data-pt-build]').click();
    await box.locator('#pt-device').fill('Windows 11, GTX 1060');
    await box.locator('#pt-problems').fill(TEXT);
    await box.locator('[data-pt-focus]').click(); // ბლოკში დაჭერები არ იწერება
    await box.getByRole('button', { name: 'ანგარიშის გაგზავნა' }).click();
    const mine = () => ph.events.filter((e) => e.event.startsWith('playtest_')).map((e) => ({ event: e.event, game: e.properties.game, kind: e.properties.kind }));
    await expect.poll(mine, T).toEqual([{ event: 'playtest_build', game: 'hellven', kind: undefined }, { event: 'playtest_report', game: 'hellven', kind: 'ok' }]);
    await page.waitForTimeout(3500); // PostHog მოვლენებს ჯგუფად აგზავნის
    expect(names(ph)).not.toContain('$autocapture');
    const all = sent(ph);
    for (const secret of [BUILD, 'secret-build', TEXT, 'GTX 1060', 'კარი არ იღება', USER.id]) expect(all).not.toContain(secret);
  });

  test('დეველოპერის კაბინეტი: მოთხოვნა და ტესტის გახსნა ითვლება, ახსნა, ბმული და აღწერა არ მიდის', async ({ page }) => {
    const NOTE = 'საიდუმლო ახსნა: დამფუძნებელი ვარ, მოგწერთ სტუდიის მეილიდან.';
    const BUILD = 'https://antigaming.itch.io/sunrise-secret-build';
    const FOCUS = 'საიდუმლო აღწერა: შეამოწმე პირველი ორი დონე.';
    const ph = await watch(page);
    let mine = [];
    await mockSupabase(page, { signedIn: true, db: {
      'rpc/my_studios': () => mine, 'rpc/dev_playtests': [],
      'rpc/claim_studio': () => { mine = [{ id: 'aaaaaaaa-1111-4000-8000-00000000000a', studio_slug: 'anti-gaming-studio', status: 'approved', reason: '', created_at: '2026-12-01T10:00:00Z', decided_at: null, games: ['sunrise'] }]; return 'ok'; },
      'rpc/open_playtest': 'bbbbbbbb-0000-4000-8000-00000000000b',
    } });
    await answered(page, 'yes');
    await page.goto('/dev/');
    await expect.poll(() => names(ph), T).toContain('$pageview');
    await expect(page.locator('main')).toHaveClass(/ph-no-capture/);
    const form = page.locator('[data-claim-form]');
    await form.locator('select').selectOption('anti-gaming-studio');
    await form.locator('textarea').fill(NOTE);
    await form.getByRole('button', { name: 'მოთხოვნის გაგზავნა' }).click();
    const game = page.locator('[data-game="sunrise"]');
    await game.locator('[data-start]').click();
    await game.locator('[name="url"]').fill(BUILD);
    await game.locator('[name="focus"]').fill(FOCUS);
    await game.locator('[data-open-form]').getByRole('button', { name: 'ტესტის გახსნა' }).click();
    const own = () => ph.events.filter((e) => ['studio_claim', 'dev_playtest'].includes(e.event)).map((e) => ({ event: e.event, studio: e.properties.studio, game: e.properties.game, action: e.properties.action }));
    await expect.poll(own, T).toEqual([
      { event: 'studio_claim', studio: 'anti-gaming-studio', game: undefined, action: undefined },
      { event: 'dev_playtest', studio: undefined, game: 'sunrise', action: 'open' },
    ]);
    await page.waitForTimeout(3500); // PostHog მოვლენებს ჯგუფად აგზავნის
    expect(names(ph)).not.toContain('$autocapture');
    const all = sent(ph);
    for (const secret of [NOTE, 'საიდუმლო', BUILD, 'secret-build', USER.id]) expect(all).not.toContain(secret);
  });

  test('პოსტები: მოწონება, კომენტარი და შეტყობინება ითვლება, ტექსტი არ მიდის', async ({ page }) => {
    const PID = 'aaaaaaaa-0000-4000-8000-0000000000a1';
    const COMMENT = 'საიდუმლო კომენტარის ტექსტი აქ';
    const REASON = 'საიდუმლო მიზეზი';
    const ph = await watch(page);
    await mockSupabase(page, { signedIn: true, db: {
      'rpc/post_get': [{ id: PID, kind: 'devlog', title: 'დემო მზადაა', body: 'პოსტის ტექსტი, რომელიც საჯაროა და ყველას უჩანს.', game_slug: 'hellven', username: 'gamer_one', display_name: 'გეიმერი',
        created_at: '2026-10-01T10:00:00Z', edited_at: null, status: 'published', hidden_reason: null, comments: 0, likes: 3, liked: false, mine: false, flagged: false }],
      'rpc/comment_list': [{ id: 'dddddddd-0000-4000-8000-0000000000d1', parent_id: null, body: 'სხვისი კომენტარი', username: 'dev_nika', display_name: '', created_at: '2026-10-02T10:00:00Z',
        edited_at: null, score: 0, my_vote: 0, status: 'published', hidden_reason: null, mine: false, flagged: false }],
      'rpc/my_rank': 0, 'rpc/like_post': 4, 'rpc/add_comment': PID, 'rpc/vote_comment': 1, 'rpc/flag_content': 'ok', profile_stats: [profile()],
    } });
    await answered(page, 'yes');
    await page.goto(`/posts/view/?id=${PID}`);
    await expect.poll(() => names(ph), T).toContain('$pageview');
    await page.locator('[data-like]').click();
    await page.locator('#comment-body').fill(COMMENT);
    await page.getByRole('button', { name: 'დაწერა' }).click();
    await page.locator('[data-acts] [data-flag]').click();
    await page.locator('[data-reason-form] input').fill(REASON);
    await page.getByRole('button', { name: 'გაგზავნა' }).click();
    const mine = () => ph.events.filter((e) => ['post_like', 'comment_add', 'content_flag'].includes(e.event)).map((e) => ({ event: e.event, kind: e.properties.kind, target: e.properties.target }));
    await expect.poll(mine, T).toEqual([
      { event: 'post_like', kind: 'devlog', target: undefined },
      { event: 'comment_add', kind: 'devlog', target: undefined },
      { event: 'content_flag', kind: undefined, target: 'post' },
    ]);
    // პასუხი და ხმა კომენტარზე: ითვლება მხოლოდ ის, რომ მოხდა
    await page.locator('[data-comment-list] [data-up]').click();
    await page.locator('[data-comment-list] [data-reply]').click();
    await page.locator('[data-reply-form] textarea').fill(COMMENT);
    await page.locator('[data-reply-form] button[type="submit"]').click();
    const thread = () => ph.events.filter((e) => ['comment_vote', 'comment_add'].includes(e.event)).map((e) => [e.event, e.properties.kind, e.properties.value, e.properties.reply]);
    await expect.poll(thread, T).toEqual([['comment_add', 'devlog', undefined, undefined], ['comment_vote', 'devlog', 'up', undefined], ['comment_add', 'devlog', undefined, true]]);
    await page.waitForTimeout(3500); // PostHog მოვლენებს ჯგუფად აგზავნის
    const all = sent(ph);
    for (const secret of [COMMENT, 'საიდუმლო', REASON, USER.id]) expect(all).not.toContain(secret);
  });

  test('პოსტის გამოქვეყნება ითვლება კატეგორიით; სათაური და ტექსტი არ მიდის', async ({ page }) => {
    const PID = 'bbbbbbbb-0000-4000-8000-0000000000b2';
    const ph = await watch(page);
    await mockSupabase(page, { signedIn: true, db: { 'rpc/create_post': PID, 'rpc/post_get': [], profile_stats: [profile()] } });
    await answered(page, 'yes');
    await page.goto('/posts/new/?kind=question&game=hellven');
    await expect.poll(() => names(ph), T).toContain('$pageview');
    await page.locator('#post-title').fill('საიდუმლო სათაური პოსტისთვის');
    await page.locator('#post-body').fill('საიდუმლო ტექსტი, რომელიც ანალიტიკაში არ უნდა მოხვდეს.');
    await page.getByRole('button', { name: 'გამოქვეყნება' }).click();
    await page.waitForURL(/\/posts\/view\//);
    const mine = () => ph.events.filter((e) => e.event === 'post_create').map((e) => ({ kind: e.properties.kind, game: e.properties.game }));
    await expect.poll(mine, T).toEqual([{ kind: 'question', game: 'hellven' }]);
    await page.waitForTimeout(3500);
    expect(names(ph)).not.toContain('$autocapture'); // ფორმის გვერდზე დაჭერები არ იწერება
    expect(sent(ph)).not.toContain('საიდუმლო');
  });

  test('ივენთის დამატება და ანგარიშის გამოქვეყნება ითვლება; სათაური, თანხები და შენიშვნა არ მიდის', async ({ page }) => {
    const EID = 'aaaaaaaa-0000-4000-8000-00000000e001';
    const past = new Date(Date.now() - 20 * 864e5).toISOString().slice(0, 10);
    const event = { id: EID, kind: 'meetup', title: 'საიდუმლო მითაფი', organizer: 'საიდუმლო გუნდი', starts_on: past, ends_on: null, place: 'საიდუმლო ადგილი',
      about: 'საიდუმლო აღწერა, რომელიც ანალიტიკაში არ უნდა მოხვდეს.', link: null, open_books: true, status: 'published', status_reason: null, report_at: null, report_note: null,
      report_edited_at: null, created_at: '2026-10-01T10:00:00Z', edited_at: null, username: 'tester', display_name: 'ტესტერი', mine: true, comments: 0 };
    const ph = await watch(page);
    await mockSupabase(page, { signedIn: true, db: { 'rpc/submit_event': EID, 'rpc/event_get': [event], 'rpc/event_doc_list': [], 'rpc/event_comment_list': [], 'rpc/my_rank': 0,
      'rpc/event_report': [{ id: 1, type: 'income', amount: 7777.77, currency: 'GEL', party: 'საიდუმლო სპონსორი', purpose: 'საიდუმლო შენატანი', on_date: past, voided_at: null, void_reason: null, created_at: '2026-11-20T10:00:00Z', late: false }],
      'rpc/publish_event_report': 'ok', profile_stats: [profile()] } });
    await answered(page, 'yes');
    await page.goto('/events/new/');
    await expect.poll(() => names(ph), T).toContain('$pageview');
    await page.locator('#event-kind').selectOption('meetup');
    await page.locator('#event-title').fill(event.title);
    await page.locator('#event-organizer').fill(event.organizer);
    await page.locator('#event-starts').fill(past);
    await page.locator('#event-place').fill(event.place);
    await page.locator('#event-about').fill(event.about);
    await page.locator('input[name="openBooks"]').check();
    await page.locator('[data-submit]').click();
    await page.waitForURL(/\/events\/view\//);
    const added = () => ph.events.filter((e) => e.event === 'event_submit').map((e) => ({ kind: e.properties.kind, open_books: e.properties.open_books }));
    await expect.poll(added, T).toEqual([{ kind: 'meetup', open_books: true }]);

    await page.goto(`/events/manage/?id=${EID}`);
    await page.locator('#report-note').fill('საიდუმლო შენიშვნა');
    const pub = page.locator('[data-publish]');
    await pub.click();
    await pub.click();
    await expect(page.locator('[data-publish-msg]')).toHaveText('ანგარიში გამოქვეყნდა.');
    await expect.poll(() => names(ph).filter((n) => n === 'event_report'), T).toHaveLength(1);
    await page.waitForTimeout(3500);
    const all = sent(ph);
    for (const secret of ['საიდუმლო', USER.id]) expect(all).not.toContain(secret);
    // თანხა (7777.77) ნებისმიერი ჩაწერით; მხოლოდ „7777“ PostHog-ის შემთხვევით uuid-შიც გვხვდება და ტესტს ტყუილად აგდებდა.
    expect(all).not.toMatch(/7[\s,]?777[.,]7/);
  });

  test('სიახლის წაკითხვა ითვლება სტუმარზეც, ერთხელ', async ({ page }) => {
    const ph = await watch(page);
    await mockSupabase(page);
    await answered(page, 'yes');
    await page.addInitScript(() => { window.GGI_READ_MS = 600; });
    await page.setViewportSize({ width: 800, height: 300 });
    await page.goto('/news/');
    const href = await page.locator('main a[href*="/news/"]').first().getAttribute('href');
    await page.goto(href);
    await page.waitForTimeout(1300);
    expect(names(ph)).not.toContain('news_read'); // ბოლომდე არ ჩაუსქროლავს
    await page.locator('[data-read] > :last-child').scrollIntoViewIfNeeded();
    await expect.poll(() => ph.events.filter((e) => e.event === 'news_read').map((e) => e.properties.news), T).toEqual([href.split('/').filter(Boolean).pop()]);
  });

  test('ვიდეო: ჩართვა და ბოლომდე ყურება', async ({ page }) => {
    const ph = await watch(page);
    await mockSupabase(page);
    await answered(page, 'yes');
    const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
    const FAKE_YT = `window.YT = { PlayerState: { PLAYING: 1 }, Player: function (el, o) { el.setAttribute('data-fake-player', o.videoId); this.getDuration = () => 3; setTimeout(() => o.events.onStateChange({ data: 1 }), 30); } }; window.onYouTubeIframeAPIReady && window.onYouTubeIframeAPIReady();`;
    await page.route('https://i.ytimg.com/**', (r) => r.fulfill({ status: 200, contentType: 'image/png', body: PNG }));
    await page.route('https://www.youtube.com/**', (r) => r.fulfill({ status: 200, contentType: 'text/javascript', body: FAKE_YT }));
    await page.goto('/videos/');
    await page.locator('[data-video="aaaaaaaaaaa"] [data-play]').click();
    await expect.poll(() => ph.events.filter((e) => e.event === 'video_play').map((e) => e.properties.video), T).toEqual(['aaaaaaaaaaa']);
    await expect.poll(() => ph.events.filter((e) => e.event === 'video_watched').map((e) => e.properties.video), T).toEqual(['aaaaaaaaaaa']);
  });

  test('თანხმობის გარეშე იგივე მოქმედებები არაფერს აგზავნის', async ({ page, context }) => {
    const ph = await watch(page);
    await mockSupabase(page);
    await answered(page, 'no');
    await context.route(/itch\.io/, (r) => r.fulfill({ status: 200, contentType: 'text/html', body: '<p>store</p>' }));
    await page.goto('/games/');
    await page.locator('button.tile[data-key="price"]').click();
    await page.goto('/games/hellven/');
    await page.locator('[data-store-link]').click();
    await page.waitForTimeout(1200);
    expect(ph.hits).toEqual([]);
    expect(await loadedChunks(page)).toEqual([]);
  });
});

test.describe('შესული წევრი', () => {
  const db = { profile_stats: [profile()], 'rpc/my_rank': 0, 'rpc/log_activity': 0 };

  test('იგზავნება მხოლოდ „წევრია“; სახელი, ელფოსტა და იდენტიფიკატორი არა', async ({ page }) => {
    const ph = await watch(page);
    await mockSupabase(page, { signedIn: true, db });
    await answered(page, 'yes');
    await page.goto('/games/');
    await expect(page.locator('[data-auth] .me-name')).toHaveText('ტესტერი');
    await expect.poll(() => names(ph), T).toContain('$pageview');
    await page.locator('button.tile[data-key="price"]').click();
    await expect.poll(() => names(ph), T).toContain('filter');
    for (const e of ph.events) {
      expect(e.properties.member, e.event).toBe(true);
      expect(e.properties.$process_person_profile, e.event).toBe(false);
    }
    const all = sent(ph);
    for (const secret of [USER.id, USER.email, 'ტესტერი', 'tester@', 'sb-localhost-auth-token', 'refresh']) expect(all).not.toContain(secret);
    expect(names(ph)).not.toContain('$identify');
  });

  test('პირად გვერდზე (პროფილი) ითვლება მხოლოდ ნახვა: დაჭერები არ იწერება', async ({ page }) => {
    const ph = await watch(page);
    await mockSupabase(page, { signedIn: true, db });
    await answered(page, 'yes');
    await page.goto('/profile/');
    await expect.poll(() => ph.events.filter((e) => e.event === '$pageview').map((e) => e.properties.$pathname), T).toEqual(['/profile/']);
    await expect(page.locator('main.ph-no-capture')).toBeVisible();
    await expect(page.locator('main #display_name, main input[name="display_name"]').first()).toBeVisible();
    await page.locator('main input:visible').first().click(); // ველზე და წარწერაზე დაჭერას PostHog ჩვეულებრივ იწერს
    await page.locator('main label:visible').first().click();
    await page.locator('main h1').click();
    await page.waitForTimeout(3500); // PostHog მოვლენებს ჯგუფად აგზავნის, ~3 წამში ერთხელ
    expect(names(ph)).not.toContain('$autocapture');
    expect(ph.events.filter((e) => e.event === '$pageview')).toHaveLength(1);
    expect(sent(ph)).not.toContain('"title"');
    const all = sent(ph);
    for (const secret of [USER.id, USER.email, 'ტესტერი', 'ვთამაშობ ქართულ თამაშებს']) expect(all).not.toContain(secret);
  });

  test('ზედა ზოლში სახელზე დაჭერა არ იწერება (იქ წევრის სახელი წერია)', async ({ page }) => {
    const ph = await watch(page);
    await mockSupabase(page, { signedIn: true, db });
    await answered(page, 'yes');
    await page.goto('/games/');
    await expect(page.locator('[data-auth] .me-name')).toHaveText('ტესტერი');
    await expect.poll(() => names(ph), T).toContain('$pageview');
    await page.locator('[data-auth] a.me').click();
    await expect(page).toHaveURL(/\/profile\/$/);
    await expect.poll(() => ph.events.filter((e) => e.event === '$pageview').length, T).toBe(2);
    await page.waitForTimeout(500);
    expect(sent(ph)).not.toContain('ტესტერი');
  });
});

test.describe('პასუხის შეცვლა კონფიდენციალურობის გვერდზე', () => {
  const status = (page) => page.locator('[data-analytics-status]');
  const toggle = (page) => page.locator('[data-analytics-toggle]');

  test('ჯერ არ უპასუხია: ჩართვა იქიდანაც შეიძლება და ბანერი ქრება', async ({ page }) => {
    const ph = await watch(page);
    await mockSupabase(page);
    await page.goto('/privacy/');
    await expect(page.locator('#analytics')).toHaveText('ვიზიტების ანალიტიკა');
    await expect(status(page)).toHaveText('ანალიტიკა გამორთულია: ჯერ არ გიპასუხია.');
    await expect(banner(page)).toBeVisible();
    await toggle(page).click();
    await expect(status(page)).toHaveText('ანალიტიკა ჩართულია: დაგვთანხმდი.');
    await expect(toggle(page)).toHaveText('გამორთვა');
    await expect(banner(page)).toBeHidden();
    await expect.poll(() => names(ph), T).toContain('$pageview');
    expect((await storage(page)).choice).toBe('yes');
  });

  test('გამორთვა: აღარაფერი იგზავნება (იმავე გვერდიდანაც) და PostHog-ის ჩანაწერები ბრაუზერიდან იშლება', async ({ page }) => {
    const ph = await watch(page);
    await mockSupabase(page);
    await answered(page, 'yes');
    await page.goto('/privacy/');
    await expect(status(page)).toHaveText('ანალიტიკა ჩართულია: დაგვთანხმდი.');
    await expect.poll(() => names(ph), T).toContain('$pageview');
    expect((await storage(page)).posthog.length).toBeGreaterThan(0);

    await toggle(page).click();
    await expect(status(page)).toHaveText('ანალიტიკა გამორთულია: უარი თქვი.');
    await expect(toggle(page)).toHaveText('ჩართვა');
    expect(await storage(page)).toEqual({ choice: 'no', posthog: [] });
    await page.waitForTimeout(3500); // რაც გამორთვამდე დაგროვდა, გაიგზავნა ან გადაიყარა
    const before = ph.events.length;
    await page.locator('footer a[href$="/how-we-work/"]').first().hover();
    await page.locator('main h2').first().click();
    await page.locator('main a[href="#analytics"]').click();
    await page.waitForTimeout(3500);
    expect(ph.events.slice(before).map((e) => e.event)).toEqual([]);
    expect(await storage(page)).toEqual({ choice: 'no', posthog: [] }); // PostHog-მა თავიდან არაფერი ჩაწერა

    await page.goto('/games/');
    await page.locator('button.tile[data-key="price"]').click();
    await page.waitForTimeout(1200);
    expect(ph.events.slice(before).map((e) => e.event)).toEqual([]);
    expect(await loadedChunks(page)).toEqual([]);
    await expect(banner(page)).toBeHidden(); // უარი პასუხია: თავიდან აღარ ვეკითხებით
  });

  test('გამორთვის შემდეგ ისევ ჩართვა მუშაობს', async ({ page }) => {
    const ph = await watch(page);
    await mockSupabase(page);
    await answered(page, 'yes');
    await page.goto('/privacy/');
    await expect.poll(() => names(ph), T).toContain('$pageview');
    await toggle(page).click();
    await expect(status(page)).toHaveText('ანალიტიკა გამორთულია: უარი თქვი.');
    await toggle(page).click();
    await expect(status(page)).toHaveText('ანალიტიკა ჩართულია: დაგვთანხმდი.');
    await expect.poll(() => names(ph), T).toContain('$opt_in');
    await page.goto('/news/');
    await expect.poll(() => ph.events.filter((e) => e.event === '$pageview').map((e) => e.properties.$pathname), T).toContain('/news/');
    expect((await storage(page)).choice).toBe('yes');
  });

  test('ბრაუზერის სიგნალის მიუხედავად, ვიზიტორს თვითონ შეუძლია ჩართოს', async ({ page }) => {
    const ph = await watch(page);
    await mockSupabase(page);
    await page.addInitScript(() => Object.defineProperty(Navigator.prototype, 'globalPrivacyControl', { get: () => true }));
    await page.goto('/privacy/');
    await expect(status(page)).toHaveText('ანალიტიკა გამორთულია: შენი ბრაუზერი ითხოვს, არ გითვალთვალონ.');
    await toggle(page).click();
    await expect(status(page)).toHaveText('ანალიტიკა ჩართულია: დაგვთანხმდი.');
    await expect.poll(() => names(ph), T).toContain('$pageview');
  });
});
