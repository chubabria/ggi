// ფინანსებისა და მხარდაჭერის გვერდები: /finances/ და /support/. გამოთვლები: src/lib/finance-core.js (unit ტესტებით).
import { test, expect } from '@playwright/test';
import { mockSupabase } from './mock.js';

test.beforeEach(async ({ page }) => { await mockSupabase(page); });

const phone = (page) => page.viewportSize().width <= 640;
const noOverflow = async (page) => expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
const tall = async (loc, min = 44) => expect((await loc.boundingBox()).height).toBeGreaterThanOrEqual(min);

test.describe('საჯარო ფინანსები', () => {
  test('თავი, ჯამების ფილები და მიზნები', async ({ page }) => {
    await page.goto('/finances/');
    await expect(page.getByRole('heading', { level: 1, name: 'საჯარო ფინანსები' })).toBeVisible();
    await expect(page.locator('.gkicker')).toHaveText('/// გამჭვირვალობა');
    await expect(page.locator('h1')).toHaveCSS('font-size', phone(page) ? '32px' : '48px');
    await expect(page.locator('.gintro a')).toHaveAttribute('href', /\/how-we-work\/#money$/);

    // ფილები ჟურნალს მიჰყვება: ცარიელზე ერთი „ნაშთი“, სხვაგვარად ნაშთი ყოველ ვალუტაზე და ორი მთვლელი.
    const sums = page.locator('[data-sums] [data-sum]');
    const rows = await page.locator('[data-journal] tbody tr').count();
    if (!rows) {
      await expect(sums).toHaveCount(1);
      await expect(sums).toHaveText(/ნაშთი\s*0 ₾\s*ჩანაწერი ჯერ არ არის/);
    } else {
      await expect(page.locator('[data-sum="donations"] .sum-label')).toHaveText('შემოწირულობა');
      await expect(page.locator('[data-sum="docs"] .sum-value')).toHaveText(new RegExp(`^\\d+ / ${rows}$`));
      expect(await sums.count()).toBeGreaterThanOrEqual(3);
    }
    for (const s of await sums.all()) {
      await expect(s.locator('.sum-value')).toBeVisible();
      await expect(s.locator('.sum-sub')).toBeVisible();
    }

    const goals = page.locator('.goals [data-goal]');
    expect(await goals.count()).toBeGreaterThan(0);
    await expect(goals.first().getByRole('progressbar')).toHaveAttribute('aria-valuenow', /^\d+$/);
    await expect(goals.first().locator('.spend')).toHaveCount(0); // მოკლე ბარათი: ხარჯების ჩამონათვალი მხარდაჭერის გვერდზეა
    await tall(goals.first().locator('a.go'));
    await noOverflow(page);
    await page.locator('.phead > a', { hasText: 'მხარი დაუჭირე' }).click();
    await expect(page).toHaveURL(/\/support\/$/);
  });

  test('ჟურნალი: ცხრილი ან ცარიელი მდგომარეობა; ივენთების ანგარიშები', async ({ page }) => {
    await page.goto('/finances/');
    const journal = page.locator('[data-journal]');
    const n = await journal.locator('tbody tr').count();
    await expect(page.locator('[data-journal-n]')).toHaveText(n ? `${n} ჩანაწერი, ჯერ ახალი` : '0 ჩანაწერი');
    if (n) {
      await expect(journal.locator('thead th')).toHaveText(['თარიღი', 'ვისგან / ვისთვის', 'დანიშნულება', 'მიზანი', 'თანხა', 'დოკუმენტი']);
      // თანხას ნიშანი აქვს; შემოსავალი მწვანეა.
      for (const cell of await journal.locator('td.amount').all()) await expect(cell).toHaveText(/^[+−]/);
      const dates = await journal.locator('time').evaluateAll((els) => els.map((e) => e.dateTime));
      expect(dates).toEqual([...dates].sort().reverse());
      // ცხრილი თავის ჩარჩოში ცურდება, გვერდი არა; კლავიატურით მისაწვდომია.
      await expect(journal).toHaveAttribute('tabindex', '0');
      await expect(page.locator('[data-journal-empty]')).toHaveCount(0);
    } else {
      await expect(journal).toHaveCount(0);
      await expect(page.locator('[data-journal-empty]')).toContainText('ჯერ არც ერთი თანხა არ შემოსულა და არ დახარჯულა');
      await expect(page.locator('[data-journal-empty]')).toContainText('პირველი ჩანაწერი აქ გამოჩნდება.');
    }
    await noOverflow(page);

    const reports = page.locator('.reports');
    await expect(reports.getByRole('heading', { level: 2, name: 'ივენთების ანგარიშები' })).toBeVisible();
    const link = reports.getByRole('link', { name: 'ივენთები და ანგარიშები' });
    await tall(link, 48);
    await link.click();
    await expect(page).toHaveURL(/\/events\/$/);
  });
});

test.describe('მხარდაჭერა და რეკლამა', () => {
  test('მიზნის ვრცელი ბარათი: თანხა, რაზე იხარჯება, რა ხდება თუ ვერ შეივსო', async ({ page }) => {
    await page.goto('/support/');
    await expect(page.getByRole('heading', { level: 1, name: 'მხარი დაუჭირე GGI-ს' })).toBeVisible();
    await expect(page.locator('.gkicker')).toHaveText('/// მხარდაჭერა');
    await expect(page.locator('.gintro a')).toHaveAttribute('href', /\/finances\/$/);
    await expect(page.locator('.gintro')).toContainText('ჩნდება საჯარო ჟურნალში'); // სიტყვებს შორის ჰარი არ იკარგება

    const cards = page.locator('.goals [data-goal]');
    expect(await cards.count()).toBeGreaterThan(0);
    for (const card of await cards.all()) {
      await expect(card.locator('h3')).toHaveCSS('font-size', '20px');
      await expect(card.getByRole('progressbar')).toBeVisible();
      await expect(card.locator('.spend h4')).toHaveText('რაზე იხარჯება');
      expect(await card.locator('.spend li').count()).toBeGreaterThan(0);
      await expect(card.locator('dt')).toHaveText(['თუ მიზანი ვერ შეივსო', 'ზედმეტი თანხა']);
      for (const dd of await card.locator('dd').all()) await expect(dd).not.toBeEmpty();
      // გადახდის ბმული ან არის, ან ღილაკი გამორთულია და ამას ტექსტი ხსნის: მკვდარი ბმული არ ჩანს.
      const give = card.locator('[data-give]');
      await expect(give).toHaveText('მხარი დაუჭირე');
      await tall(give, 48);
      if ((await give.evaluate((el) => el.tagName)) === 'A') {
        await expect(give).toHaveAttribute('href', /^https:\/\//);
        await expect(card.locator('.soon')).toHaveCount(0);
      } else {
        await expect(give).toBeDisabled();
        await expect(card.locator('.soon')).toHaveText('ონლაინ გადახდა მალე ჩაირთვება.');
      }
    }
    await noOverflow(page);
  });

  test('როგორ მუშაობს, სარეკლამო ადგილები, წესები და კონტაქტი', async ({ page }) => {
    await page.goto('/support/');
    const steps = page.getByRole('region', { name: 'როგორ მუშაობს' }).locator('li');
    await expect(steps.locator('b')).toHaveText(['ირჩევ მიზანს', 'თანხა ჩნდება ჟურნალში', 'ხარჯი ქვეყნდება დოკუმენტით']);

    await expect(page.locator('#ads').getByRole('heading', { level: 2, name: 'რეკლამა' })).toBeVisible();
    const slots = page.locator('[data-slots] [data-slot]');
    await expect(slots.locator('h3')).toHaveText(['ზედა ბანერი', 'გვერდითი ბლოკი', 'ბლოკი ლენტაში']);
    for (const slot of await slots.all()) {
      await expect(slot.locator('.wire .ad')).toHaveCount(1); // ნახაზზე ერთი წითელი ადგილია
      await expect(slot.locator('.wire')).toHaveAttribute('aria-hidden', 'true');
      await expect(slot.locator('.price')).toHaveText(/ფასი\s*მოთხოვნით/);
    }
    const rules = page.getByRole('region', { name: 'წესები, რომლებიც არ იცვლება' }).locator('li');
    await expect(rules).toHaveCount(4);
    await expect(rules.first()).toHaveText('რეკლამა ყოველთვის მონიშნულია წარწერით „რეკლამა“.');

    const contact = page.locator('[data-contact]');
    await expect(contact.getByRole('heading', { name: 'გინდა რეკლამის განთავსება?' })).toBeVisible();
    const cta = contact.locator('.cta');
    await expect(cta).toHaveText('დაგვიკავშირდი');
    await tall(cta, 48);
    if ((await cta.evaluate((el) => el.tagName)) === 'A') await expect(cta).toHaveAttribute('href', /^mailto:.+@.+/);
    else {
      await expect(cta).toBeDisabled();
      await expect(contact.locator('.fine')).toHaveText('საკონტაქტო მისამართი მალე დაემატება.');
    }
    await noOverflow(page);
  });

  test('ბმული #ads რეკლამის სექციაზე ჩადის და სათაური ქუდის ქვეშ არ იმალება', async ({ page }) => {
    await page.goto('/support/#ads');
    const head = page.locator('#ads h2');
    await expect(head).toBeInViewport();
    const [h, bar] = [await head.boundingBox(), await page.locator('header.top').boundingBox()];
    expect(h.y).toBeGreaterThanOrEqual(bar.y + bar.height - 1);
  });
});
