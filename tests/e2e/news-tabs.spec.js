import { test, expect } from '@playwright/test';
import { mockSupabase } from './mock.js';

test.beforeEach(async ({ page }) => { await mockSupabase(page); });

// მოსალოდნელი რიცხვები გვერდიდან ითვლება (data-topic), რომ ტესტი ახალ ამბებზე არ გატყდეს.
const LIMIT = 7;
const rows = (page) => page.locator('[data-news-list] [data-row]');
const visible = (page) => page.locator('[data-news-list] [data-row]:visible');
const tab = (page, key) => page.locator(`[data-tab="${key}"]`);
const read = (page) => rows(page).evaluateAll((els) => els.map((e) => ({ topic: e.dataset.topic, lead: e.hasAttribute('data-lead-row'), day: e.closest('[data-day]').dataset.day })));
// „ყველა“ ჩანართის სია: დიდი ბარათის ამბის გარეშე (ის ზემოთაა).
const allPool = (list) => list.filter((r) => !r.lead);
// გამოსვლების ამბები აღარ იწერება (კალენდარშია), ამიტომ ასეთი ჩანართიც არ არის.
const TOPIC_TABS = ['georgia', 'world', 'piracy'];
const noOverflow = async (page) => expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);

test.describe('სიახლეების ჩანართები', () => {
  test('ჩანართზე რიცხვი ემთხვევა; გამოსვლების ჩანართი აღარ არის', async ({ page }) => {
    await page.goto('/news/');
    const list = await read(page);
    await expect(tab(page, 'all')).toHaveAttribute('aria-pressed', 'true');
    await expect(tab(page, 'all').locator('.chip-n')).toHaveText(String(list.length));
    for (const key of TOPIC_TABS) {
      await expect(tab(page, key).locator('.chip-n')).toHaveText(String(list.filter((r) => r.topic === key).length));
    }
    expect(list.filter((r) => r.topic === 'release')).toHaveLength(0);
    await expect(tab(page, 'release')).toHaveCount(0);
    await expect(visible(page)).toHaveCount(Math.min(LIMIT, allPool(list).length));
    await expect(page.locator('[data-lead-row]')).toBeHidden();
    await noOverflow(page);
  });

  test('დიდი ბარათი ყველაზე ახალი ამბავია და თავის გვერდზე მიდის', async ({ page }) => {
    await page.goto('/news/');
    const lead = page.locator('[data-lead]');
    await expect(lead).toBeVisible();
    const title = (await lead.locator('.ttl').textContent()).trim();
    expect(title).toBe((await page.locator('[data-lead-row] .ttl').textContent()).trim());
    expect((await read(page))[0].lead).toBe(true);
    await lead.click();
    await expect(page.locator('h1')).toHaveText(title);
  });

  test('ჩანართი მხოლოდ თავის თემას აჩვენებს და მისამართში იწერება', async ({ page }) => {
    await page.goto('/news/');
    const list = await read(page);
    for (const key of TOPIC_TABS) {
      await tab(page, key).click();
      const n = list.filter((r) => r.topic === key).length;
      await expect(visible(page)).toHaveCount(Math.min(LIMIT, n));
      for (const t of await visible(page).evaluateAll((els) => els.map((e) => e.dataset.topic))) expect(t).toBe(key);
      await expect(tab(page, key)).toHaveAttribute('aria-pressed', 'true');
      await expect(tab(page, 'all')).toHaveAttribute('aria-pressed', 'false');
      await expect(page).toHaveURL(new RegExp(`#${key}$`));
      await expect(page.locator('[data-tab-empty]')).toBeVisible({ visible: n === 0 });
      // დიდი ბარათი და გვერდითი ბლოკები მხოლოდ „ყველაშია“.
      await expect(page.locator('[data-lead]')).toBeHidden();
      for (const side of await page.locator('[data-side]').all()) await expect(side).toBeHidden();
    }
    await tab(page, 'all').click();
    await expect(visible(page)).toHaveCount(Math.min(LIMIT, allPool(list).length));
    await expect(page.locator('[data-lead]')).toBeVisible();
    await expect(page).not.toHaveURL(/#/);
  });

  test('„მეტის ჩვენება“ დანარჩენს აჩენს და რიცხვს სწორად წერს', async ({ page }) => {
    await page.goto('/news/');
    const list = await read(page);
    const key = ['world', 'georgia', 'piracy'].find((k) => list.filter((r) => r.topic === k).length > LIMIT);
    test.skip(!key, 'არც ერთ თემაში შვიდზე მეტი ამბავი არ არის');
    const n = list.filter((r) => r.topic === key).length;
    await tab(page, key).click();
    const more = page.locator('[data-more]');
    await expect(more).toHaveText(`მეტის ჩვენება (${n - LIMIT})`);
    await more.click();
    await expect(visible(page)).toHaveCount(n);
    await expect(more).toBeHidden();
    // სხვა ჩანართზე გადასვლა სიას ისევ კეცავს.
    await tab(page, 'all').click();
    await expect(visible(page)).toHaveCount(Math.min(LIMIT, allPool(list).length));
  });

  test('დღის სათაურთან ხილული ამბების რიცხვია; ცარიელი დღე არ ჩანს', async ({ page }) => {
    await page.goto('/news/');
    for (const key of ['all', 'world', 'piracy']) {
      await tab(page, key).click();
      const days = await page.locator('[data-day]').evaluateAll((els) => els.map((d) => ({
        hidden: d.hidden, n: d.querySelectorAll('[data-row]:not([hidden])').length, text: d.querySelector('[data-day-count]').textContent,
      })));
      for (const d of days) {
        expect(d.hidden, key).toBe(d.n === 0);
        if (!d.hidden) expect(d.text, key).toBe(`${d.n} ამბავი`);
      }
    }
  });

  test('გვერდითი ბლოკი: ახალი გამოსვლები Steam-ზე მიდის, „კალენდარი“ კალენდარს ხსნის', async ({ page }) => {
    await page.goto('/news/');
    const side = page.locator('[data-side="release"]');
    await expect(side).toBeVisible();
    const items = side.locator('[data-release]');
    const n = await items.count();
    expect(n).toBeGreaterThan(0);
    expect(n).toBeLessThanOrEqual(6);
    const bad = await items.evaluateAll((els) => els.filter((e) => !/^https:\/\/store\.steampowered\.com\/app\/\d+\/$/.test(e.getAttribute('href')) || e.target !== '_blank' || !e.rel.includes('noopener')).length);
    expect(bad).toBe(0);
    for (const sub of await items.locator('.nrel-body span').allTextContents()) expect(sub).toMatch(/^\d{1,2} [ა-ჰ]+( · .+)?$/);
    // ბლოკი მხოლოდ „ყველაშია“.
    await tab(page, 'world').click();
    await expect(side).toBeHidden();
    await tab(page, 'all').click();
    await side.locator('[data-calendar-link]').click();
    await expect(page).toHaveURL(/\/calendar\/$/);
    await expect(page.locator('h1')).toHaveText('თამაშების გამოსვლები');
  });

  test('პირატობის ჩანართი ბმულით იხსნება და წესს აჩვენებს', async ({ page }) => {
    await page.goto('/news/#piracy');
    await expect(tab(page, 'piracy')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('[data-tab-note="piracy"]')).toBeVisible();
    await expect(page.locator('[data-tab-note="piracy"]')).toContainText('ჩამოსატვირთ ბმულებს');
    for (const t of await visible(page).evaluateAll((els) => els.map((e) => e.dataset.topic))) expect(t).toBe('piracy');
    await tab(page, 'world').click();
    await expect(page.locator('[data-tab-note="piracy"]')).toBeHidden();
    await noOverflow(page);
  });
});

test.describe('სიახლის გვერდი', () => {
  const open = async (page, topic = 'world') => {
    await page.goto(`/news/#${topic}`);
    const row = visible(page).first();
    const title = (await row.locator('.ttl').textContent()).trim();
    await row.click();
    await expect(page.locator('h1')).toHaveText(title);
  };

  test('თამაშის ბმული Steam-ზე: ჩანს იქ, სადაც ამბავს თამაში აქვს მიბმული', async ({ page }) => {
    await page.goto('/news/');
    const hrefs = await rows(page).evaluateAll((els) => els.map((e) => e.getAttribute('href')));
    let seen = 0;
    for (const href of hrefs.slice(0, 12)) {
      await page.goto(href);
      const link = page.locator('[data-game-link]');
      if (!(await link.count())) continue;
      seen++;
      await expect(link).toHaveAttribute('href', /^https:\/\/store\.steampowered\.com\/app\/\d+/);
      await expect(link).toHaveAttribute('target', '_blank');
      await expect(link).toContainText('Steam-ზე');
      await noOverflow(page);
      break;
    }
    test.skip(!seen, 'ბოლო ამბებში თამაშზე მიბმული არ არის');
  });

  test('AI ამბავს შენიშვნა და წყაროს ორი ბმული აქვს', async ({ page }) => {
    await open(page);
    const note = page.locator('[data-ai-note]');
    await expect(note).toContainText('კოდმა და ცალკე AI გადამმოწმებელმა შეამოწმა; ადამიანი ყველა ტექსტს არ კითხულობს.');
    const src = await note.locator('[data-source]').getAttribute('href');
    expect(src).toMatch(/^https:\/\//);
    await expect(page.locator('[data-source-cta]')).toHaveAttribute('href', src);
    await expect(page.locator('[data-source-cta]')).toHaveAttribute('target', '_blank');
    await expect(page.locator('[data-read-time]')).toHaveText(/^\d+ წუთის საკითხავი$/);
    await noOverflow(page);
  });

  test('ბილიკი თემის ჩანართზე აბრუნებს', async ({ page }) => {
    await open(page, 'piracy');
    await page.locator('.crumbs a').nth(1).click();
    await expect(page).toHaveURL(/\/news\/#piracy$/);
    await expect(tab(page, 'piracy')).toHaveAttribute('aria-pressed', 'true');
  });

  // ნამდვილი ბუფერი პარალელურ ტესტებში არასანდოა (ფოკუსის გარეშე ჩანართს ბრაუზერი უარს ეუბნება), ამიტომ
  // ბრაუზერის ფუნქციას ვცვლით და ვამოწმებთ, რა ტექსტი მიეწოდა.
  const fakeClipboard = (page, mode) => page.addInitScript((m) => {
    window.__copied = [];
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: {
      writeText: (t) => (m === 'ok' ? (window.__copied.push(t), Promise.resolve()) : Promise.reject(new Error('denied'))),
    } });
    document.execCommand = (cmd) => { if (cmd !== 'copy' || m === 'none') return false; window.__copied.push(document.activeElement.value); return true; };
  }, mode);

  test('„ბმულის კოპირება“ გვერდის მისამართს აკოპირებს და ამას ამბობს', async ({ page }) => {
    await fakeClipboard(page, 'ok');
    await open(page);
    const share = page.locator('[data-share]');
    await expect(share).toHaveAttribute('data-ready', ''); // სკრიპტი ჩაიტვირთა და ღილაკი მუშაობს
    await share.locator('[data-copy]').click();
    await expect(share.locator('[data-copied]')).toBeVisible();
    await expect(share.locator('[data-copy]')).toBeHidden();
    const copied = (await page.evaluate(() => window.__copied))[0];
    expect(copied).toBe(await share.getAttribute('data-url'));
    expect(copied).toContain(new URL(page.url()).pathname.replace(/^\/[^/]+(?=\/news\/)/, ''));
    const fb = await share.locator('[data-share-fb]').getAttribute('href');
    expect(fb).toBe(`https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(copied)}`);
  });

  test('ბრაუზერი ახალ გზას არ უშვებს: ძველი გზით მაინც კოპირდება; ორივე უარზე წარმატებას არ ვაჩვენებთ', async ({ page }) => {
    await fakeClipboard(page, 'old');
    await open(page);
    const share = page.locator('[data-share]');
    await expect(share).toHaveAttribute('data-ready', ''); // სკრიპტი ჩაიტვირთა და ღილაკი მუშაობს
    await share.locator('[data-copy]').click();
    await expect(share.locator('[data-copied]')).toBeVisible();
    expect(await page.evaluate(() => window.__copied)).toEqual([await share.getAttribute('data-url')]);
    expect(await page.locator('textarea[readonly]').count()).toBe(0); // დამხმარე ველი გვერდზე არ რჩება

    await fakeClipboard(page, 'none');
    await page.reload();
    await expect(share).toHaveAttribute('data-ready', '');
    await share.locator('[data-copy]').click();
    await page.waitForTimeout(300);
    await expect(share.locator('[data-copied]')).toBeHidden();
    await expect(share.locator('[data-copy]')).toBeVisible();
  });

  test('„უფრო ახალი“ და „უფრო ძველი“ მეზობელ ამბებზე მიდის', async ({ page }) => {
    await open(page);
    const older = page.locator('[data-older]');
    await expect(older).toBeVisible();
    const title = (await older.locator('.ttl').textContent()).trim();
    await older.click();
    await expect(page.locator('h1')).toHaveText(title);
    await expect(page.locator('[data-newer]')).toBeVisible();
  });

  test('გვერდით ბოლო ამბებია: ეს ამბავი და გამოსვლები იქ არ არის', async ({ page }) => {
    await open(page);
    const here = (await page.locator('h1').textContent()).trim();
    const titles = await page.locator('[data-latest] .ttl').allTextContents();
    expect(titles.length).toBeGreaterThan(0);
    expect(titles.length).toBeLessThanOrEqual(5);
    for (const t of titles) { expect(t.trim()).not.toBe(here); expect(t).not.toMatch(/^Steam-ზე (ადრეული წვდომით )?გამოვიდა/); }
  });
});
