// ვაკანსიების გვერდი (/jobs/): ფილები, ძებნა, სტუდიის სია, სტუდიებად დაჯგუფება. ლოგიკა: src/lib/job-board.js.
import { test, expect } from '@playwright/test';
import { mockSupabase } from './mock.js';

test.beforeEach(async ({ page }) => { await mockSupabase(page); });

// მოსალოდნელი რიცხვები გვერდის მონაცემებიდან ითვლება (data-facets), რომ ვაკანსიების ცვლილებამ ტესტი არ გატეხოს.
const open = async (page, path = '/jobs/') => {
  await page.goto(path);
  await expect(page.locator('[data-jobs]')).toHaveAttribute('data-ready', '');
};
const jobs = (page) => page.locator('#jobs [data-facets]').evaluateAll((els) => els.map((e) => {
  const f = JSON.parse(e.dataset.facets);
  return { title: e.dataset.title, studio: f.studio[0], origin: f.origin[0] };
}));
const visible = (page) => page.locator('#jobs [data-facets]:visible');
const tile = (page, origin) => page.locator(`.tile[data-value="${origin}"]`);
const chip = (page, key) => page.locator(`[data-chip="${key}"]`);
const groups = (page) => page.locator('[data-group]:visible').evaluateAll((els) => els.map((e) => ({ studio: e.dataset.group, n: Number(e.querySelector('[data-group-n]').textContent), rows: e.querySelectorAll('[data-facets]:not([hidden])').length })));
const expectFound = async (page, n) => {
  await expect(page.locator('[data-count]')).toHaveText(String(n));
  await expect(visible(page)).toHaveCount(n);
};
const count = (list, key) => new Set(list.map((j) => j[key])).size;
const noOverflow = async (page) => expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);

test.describe('ვაკანსიები', () => {
  test('თავიდან ყველა ვაკანსია ჩანს სტუდიებად; ფილებზე ნამდვილი რიცხვებია', async ({ page }) => {
    await open(page);
    const all = await jobs(page);
    test.skip(all.length === 0, 'დღეს ვაკანსია არ არის');
    await expectFound(page, all.length);
    for (const origin of ['all', 'georgian', 'foreign']) {
      const mine = all.filter((j) => origin === 'all' || j.origin === origin);
      await expect(tile(page, origin).locator('.tile-n')).toHaveText(String(mine.length));
      await expect(tile(page, origin).locator('.tile-sub')).toHaveText(`${count(mine, 'studio')} სტუდიაში`);
      await expect(tile(page, origin)).toHaveAttribute('aria-pressed', String(origin === 'all'));
    }
    // ჯგუფი = სტუდია; რიცხვი სათაურში ვაკანსიებს ემთხვევა; მეტი ვაკანსია ზემოთ.
    const g = await groups(page);
    expect(g).toHaveLength(count(all, 'studio'));
    for (const x of g) {
      expect(x.n).toBe(x.rows);
      expect(x.n).toBe(all.filter((j) => j.studio === x.studio).length);
    }
    expect(g.map((x) => x.n)).toEqual([...g.map((x) => x.n)].sort((a, b) => b - a));
    await expect(page.locator('[data-chip]')).toHaveCount(0);
    await expect(page.locator('.gclear')).toBeHidden();
    await noOverflow(page);
  });

  test('ვაკანსია სტუდიის საიტზე ახალ ჩანართში იხსნება; სტუდიის სახელი მის გვერდზე მიდის', async ({ page }) => {
    await open(page);
    const rows = page.locator('#jobs [data-facets]');
    test.skip((await rows.count()) === 0, 'დღეს ვაკანსია არ არის');
    const bad = await rows.evaluateAll((els) => els.filter((e) => !/^https?:\/\//.test(e.getAttribute('href')) || e.target !== '_blank' || !e.rel.includes('noopener')).length);
    expect(bad).toBe(0);
    await expect(rows.first().locator('time')).toHaveAttribute('datetime', /^\d{4}-\d{2}-\d{2}$/);
    await expect(rows.first().locator('.jrow-meta')).toContainText('ნანახია:');
    const first = page.locator('[data-group]').first();
    const slug = await first.getAttribute('data-group');
    await expect(first.locator('.jorigin')).toHaveText(/^(ქართული|უცხოური, საქართველოში)$/);
    await first.locator('h2 a').click();
    await expect(page).toHaveURL(new RegExp(`/studios/${slug}/$`));
  });

  test('ფილა, სტუდიის სია და ძებნა ერთად მუშაობს; ჩიპი თავის ფილტრს ხსნის', async ({ page }) => {
    await open(page);
    const all = await jobs(page);
    test.skip(all.length === 0, 'დღეს ვაკანსია არ არის');
    const origin = all.filter((j) => j.origin === 'georgian').length ? 'georgian' : 'foreign';
    const mine = all.filter((j) => j.origin === origin);

    await tile(page, origin).click();
    await expectFound(page, mine.length);
    await expect(tile(page, origin)).toHaveAttribute('aria-pressed', 'true');
    await expect(tile(page, 'all')).toHaveAttribute('aria-pressed', 'false');
    await expect(page).toHaveURL(new RegExp(`\\?origin=${origin}$`));
    await expect(chip(page, 'origin')).toHaveText(origin === 'georgian' ? 'ქართული' : 'უცხოური, საქართველოში');
    expect((await groups(page)).map((g) => g.studio).sort()).toEqual([...new Set(mine.map((j) => j.studio))].sort());

    const studio = mine[0].studio;
    const select = page.getByRole('combobox', { name: 'სტუდია' });
    await select.selectOption(studio);
    const inStudio = mine.filter((j) => j.studio === studio);
    await expectFound(page, inStudio.length);
    expect(await groups(page)).toEqual([{ studio, n: inStudio.length, rows: inStudio.length }]);
    await expect(chip(page, 'studio')).toHaveText(await select.locator('option:checked').textContent());

    // ძებნა პოზიციის სახელში, რეგისტრის გარეშე.
    const word = inStudio[0].title.split(/\s+/)[0];
    const input = page.getByRole('searchbox', { name: 'მოძებნე პოზიცია' });
    await input.fill(word.toUpperCase());
    await expectFound(page, inStudio.filter((j) => j.title.toLowerCase().includes(word.toLowerCase())).length);
    await expect(chip(page, 'q')).toHaveText(`„${word.toUpperCase()}“`);
    await expect(page.locator('[data-chip]')).toHaveCount(3);

    await chip(page, 'studio').click();
    await expect(select).toHaveValue('');
    await expectFound(page, mine.filter((j) => j.title.toLowerCase().includes(word.toLowerCase())).length);
    await page.locator('.gclear').click();
    await expectFound(page, all.length);
    await expect(input).toHaveValue('');
    await expect(tile(page, 'all')).toHaveAttribute('aria-pressed', 'true');
    await expect(page).toHaveURL(/\/jobs\/$/);
  });

  test('ცარიელი შედეგი და ფილტრების მოხსნა', async ({ page }) => {
    await open(page);
    const all = await jobs(page);
    test.skip(all.length === 0, 'დღეს ვაკანსია არ არის');
    await page.locator('[data-q]').fill('zzzzqqq');
    await expectFound(page, 0);
    await expect(page.locator('[data-group]:visible')).toHaveCount(0);
    await expect(page.getByText('ამ ფილტრებით ვერაფერი მოიძებნა')).toBeVisible();
    await page.getByRole('button', { name: 'ფილტრების მოხსნა' }).click();
    await expectFound(page, all.length);
    await expect(page.getByText('ამ ფილტრებით ვერაფერი მოიძებნა')).toBeHidden();
  });

  test('ბმულით გაზიარებული ფილტრი იხსნება ჩართული; უცნობი მნიშვნელობა არაფერს ტეხს', async ({ page }) => {
    await open(page);
    const all = await jobs(page);
    test.skip(all.length === 0, 'დღეს ვაკანსია არ არის');
    const j = all[0];
    await open(page, `/jobs/?origin=${j.origin}&studio=${j.studio}`);
    await expectFound(page, all.filter((x) => x.studio === j.studio).length);
    await expect(tile(page, j.origin)).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByRole('combobox', { name: 'სტუდია' })).toHaveValue(j.studio);

    await open(page, '/jobs/?origin=%3Cscript%3E&studio=nobody&location=x&foo=bar');
    await expectFound(page, all.length);
    await expect(page.locator('[data-chip]')).toHaveCount(0);
    await open(page, `/jobs/?q=${encodeURIComponent('<img src=x onerror=alert(1)>')}`);
    await expectFound(page, 0);
    await expect(chip(page, 'q')).toHaveText('„<img src=x onerror=alert(1)>“'); // ტექსტად ჩანს, HTML-ად არ სრულდება
    await expect(chip(page, 'q').locator('img')).toHaveCount(0);
  });

  test('გვერდითი ბლოკები: როგორ გროვდება და სტუდიის დამატება', async ({ page }) => {
    await open(page);
    const side = page.locator('.jside');
    await expect(side.getByRole('heading', { name: 'როგორ გროვდება' })).toBeVisible();
    await expect(side.locator('li')).toHaveCount(3);
    await expect(side.getByRole('link', { name: 'როგორ მუშაობს →' })).toHaveAttribute('href', /\/how-we-work\/#studios$/);
    await expect(side.getByRole('link', { name: 'დაამატე სტუდია' })).toHaveAttribute('href', /\/how-we-work\/#studios$/);
    for (const a of [side.getByRole('link', { name: 'როგორ მუშაობს →' }), side.getByRole('link', { name: 'დაამატე სტუდია' })]) expect((await a.boundingBox()).height).toBeGreaterThanOrEqual(44);
    // ტელეფონზე გვერდითი ბლოკები სიის ქვემოთაა.
    const [list, aside] = [await page.locator('#jobs').boundingBox(), await side.boundingBox()];
    if (page.viewportSize().width <= 640) expect(aside.y).toBeGreaterThanOrEqual(list.y + list.height);
    else expect(aside.x).toBeGreaterThan(list.x);
    await noOverflow(page);
  });

  test('ტელეფონი: ფილები ცურდება, ვაკანსიის ღილაკი ისრად მოკლდება', async ({ page }) => {
    await open(page);
    test.skip(page.viewportSize().width > 640, 'მხოლოდ ტელეფონზე');
    test.skip((await page.locator('#jobs [data-facets]').count()) === 0, 'დღეს ვაკანსია არ არის');
    await expect(tile(page, 'all').locator('.tile-sub')).toBeHidden();
    const go = page.locator('#jobs [data-facets]').first().locator('.jgo');
    await expect(go.locator('span')).toBeHidden();
    const box = await go.boundingBox();
    expect(Math.round(box.width)).toBe(44);
    expect(Math.round(box.height)).toBe(44);
    for (const el of [page.locator('[data-q]'), page.locator('[data-studio]')]) expect((await el.boundingBox()).height).toBeGreaterThanOrEqual(44);
    await noOverflow(page);
  });
});
