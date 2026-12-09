// ჩვეულებრივი სქროლბარი (Windows): ის ადგილს იკავებს, 100vw კი მას ითვლის, ამიტომ მთელ სიგანეზე გაშლილი ბლოკი
// გვერდს გვერდზე გადაახვევდა. სხვა ტესტებში ბრაუზერი სქროლბარს მალავს (--hide-scrollbars) და ამას ვერ დაიჭერდა;
// აქ ის ჩართულია. ტელეფონის ემულაციაში სქროლბარი შიგთავსის ზემოთაა და ადგილს არ იკავებს: იქ ტესტი გამოტოვებულია.
import { test, expect } from '@playwright/test';
import { mockSupabase } from './mock.js';

test.use({ launchOptions: { ignoreDefaultArgs: ['--hide-scrollbars'] } });

for (const path of ['/', '/studios/', '/games/', '/games/hellven/', '/posts/', '/support/']) {
  test(`${path}: სქროლბარით გვერდი გვერდზე არ გადაიხვევა`, async ({ page }) => {
    await mockSupabase(page, { db: { 'rpc/post_feed': [] } });
    await page.goto(path);
    await page.waitForLoadState('networkidle');
    const bar = await page.evaluate(() => window.innerWidth - document.documentElement.clientWidth);
    test.skip(bar === 0, 'ამ ბრაუზერში სქროლბარი ადგილს არ იკავებს');
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
    expect(await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--sbw').trim())).toBe(`${bar}px`);
  });
}
