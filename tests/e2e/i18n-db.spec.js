// ეტაპი 5B: ბაზის კოდები ინგლისურ გვერდზე ინგლისურ ტექსტად ჩანს (შეტყობინების ტიპები, გამომცემლის პასუხი და უარის
// მიზეზი, ბაზის მიცემული ბეჯები) და lang="ka" მათზე არ არის; ინგლისური წევრის შემთხვევითი სახელი ინგლისურია (🎲).
import { test, expect } from '@playwright/test';
import { mockSupabase, profile } from './mock.js';

// ქართული ასო ხილულ ტექსტში, მონიშნული შიგთავსის (data-content) გარდა; lang="ka" ელემენტები main-ში.
const leftovers = (page) => page.evaluate(() => {
  // lang="ka" ხილულ ელემენტზე (ქართულ ვერსიაზე მიმავალი ბმული, hreflang="ka", განზრახაა და არ ითვლება).
  const kaMarked = [...document.querySelectorAll('main [lang="ka"]')].filter((el) => el.checkVisibility() && !el.closest('[hreflang="ka"]'))
    .map((el) => el.outerHTML.slice(0, 200));
  const main = document.querySelector('main').cloneNode(true);
  for (const el of main.querySelectorAll('[data-content], script, style, [hidden]')) el.remove();
  const found = [];
  const walker = document.createTreeWalker(main, NodeFilter.SHOW_TEXT);
  while (walker.nextNode()) if (/[Ⴀ-ჿ]/.test(walker.currentNode.textContent)) found.push(walker.currentNode.textContent.trim());
  return { found, kaMarked };
});

test.describe('ეტაპი 5B: ბაზის ტექსტი ინგლისურად', () => {
  test('შეტყობინებები: ბაზის ყველა ტიპი და უარის ყველა მიზეზი ინგლისურად, lang="ka"-ს გარეშე', async ({ page }) => {
    const n = (id, kind, data) => ({ id, kind, data, created_at: '2026-12-01T10:00:00Z', read_at: null });
    const reasons = ['genre', 'too_early', 'budget', 'other'];
    await mockSupabase(page, { signedIn: true, db: {
      'rpc/my_notifications': [
        n(1, 'pitch_answer', { game: 'hellven', publisher: 'Quietfox', answer: 'interested' }),
        n(2, 'pitch_answer', { game: 'hellven', publisher: 'Quietfox', answer: 'more_info' }),
        ...reasons.map((reason, i) => n(3 + i, 'pitch_answer', { game: 'hellven', publisher: 'Quietfox', answer: 'declined', reason })),
        n(7, 'pitch_approved', { game: 'hellven', count: 0 }),
        n(8, 'pitch_sent', { game: 'hellven', count: 2 }),
        n(9, 'pitch_returned', { game: 'hellven' }),
        n(10, 'review_hidden', { game: 'hellven' }),
        n(11, 'review_restored', { game: 'hellven' }),
      ],
      'rpc/mark_notifications_read': 11, 'rpc/unread_notifications': 0,
    } });
    await page.goto('/en/notifications/');
    await expect(page.locator('[data-items] li')).toHaveCount(11);
    await expect(page.locator('[data-notice="3"] .nt-text')).toHaveText('“Hellven”: Genre not a fit');
    await expect(page.locator('[data-notice="4"] .nt-text')).toHaveText('“Hellven”: Too early');
    await expect(page.locator('[data-notice="7"] .nt-text')).toContainText('does not match any publisher');
    await expect(page.locator('[data-notice="10"] .nt-text')).toHaveText('Others can no longer see the review.');
    await expect(page.locator('[data-items] .nt-title').filter({ hasText: /^Notification/ })).toHaveCount(0);
    expect(await leftovers(page)).toEqual({ found: [], kaMarked: [] });
  });

  test('პროფილი: ინგლისური შემთხვევითი სახელი, 🎲 ინგლისურ სახელს სვამს, ბაზის ბეჯები ინგლისურად', async ({ page }) => {
    const calls = await mockSupabase(page, { signedIn: true, db: {
      profile_stats: [profile({ display_name: 'Brave Gamer' })], user_badges: [{ badge: 'first_review' }, { badge: 'tester' }],
      review_feed: [], 'rpc/post_feed': [], 'rpc/my_invites': [], point_awards: [], activity: [], game_claims: [], 'rpc/my_reports': [], 'rpc/my_publisher': [],
      'rpc/roll_name': 'Quiet Builder',
    } });
    await page.goto('/en/profile/');
    await expect(page.locator('[data-name]')).toHaveText('Brave Gamer');
    await expect(page.locator('[data-badges]')).toContainText('First review');
    await expect(page.locator('[data-badges]')).toContainText('Tester');
    await expect(page.locator('#display_name')).toHaveValue('Brave Gamer');
    await page.getByRole('button', { name: 'Random name' }).click();
    await expect(page.locator('#display_name')).toHaveValue('Quiet Builder');
    expect(calls.filter((c) => c.table === 'rpc/roll_name')).toHaveLength(1);
    expect(await leftovers(page)).toEqual({ found: [], kaMarked: [] });
  });
});
