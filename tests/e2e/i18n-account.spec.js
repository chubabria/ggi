// ეტაპი 3A: ანგარიშის გვერდები ინგლისურად (შესვლა, პროფილი, ჯილდოები, შეტყობინებები, გამოწერის გაუქმება, ტესტები,
// პოსტები). ქართული მხოლოდ მონიშნულ შიგთავსშია (სახელები, სათაურები, ტექსტი, გუნდის შენიშვნა); ბმულები /en/-ზე რჩება.
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import YAML from 'yaml';
import { mockSupabase, profile, review, USER } from './mock.js';

const frontmatter = (dir) => fs.readdirSync(dir).filter((x) => x.endsWith('.md'))
  .map((f) => YAML.parse(fs.readFileSync(path.join(dir, f), 'utf8').replace(/\r\n/g, '\n').match(/^---\n([\s\S]*?)\n---/)[1]));
// საკუთარი სახელები ატრიბუტებში (alt, aria-label) ქართულად რჩება: მათ ენის ნიშანს ვერ დავსვამთ.
const NAMES = frontmatter('src/content/games').flatMap((g) => [g.name, g.developer, g.publisher])
  .filter((s) => typeof s === 'string' && /[Ⴀ-ჿ]/.test(s)).sort((a, b) => b.length - a.length);

// ქართული ასოები ხილულ ტექსტში და ატრიბუტებში, მონიშნული შიგთავსის (data-content, lang="ka") გარდა.
const georgianLeft = (page) => page.evaluate((names) => {
  const body = document.body.cloneNode(true);
  for (const el of body.querySelectorAll('[data-content], [lang="ka"], script, style, [hidden]')) el.remove();
  const found = [];
  const walker = document.createTreeWalker(body, NodeFilter.SHOW_TEXT);
  while (walker.nextNode()) if (/[Ⴀ-ჿ]/.test(walker.currentNode.textContent)) found.push(walker.currentNode.textContent.trim());
  for (const el of body.querySelectorAll('[aria-label], [title], [alt], [placeholder]')) {
    for (const a of ['aria-label', 'title', 'alt', 'placeholder']) {
      const v = el.getAttribute(a);
      const rest = names.reduce((s, n) => s.split(n).join(''), v || '');
      if (/[Ⴀ-ჿ]/.test(rest) && !(el.dataset.langLink === 'ka' && (a === 'aria-label' || a === 'title'))) found.push(`${a}=${v}`);
    }
  }
  return found;
}, NAMES);
const enOnly = async (page) => {
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  expect(await georgianLeft(page)).toEqual([]);
  // შიდა ბმულები /en/-ზე რჩება, ან განზრახ ქართულზე მიდის (hreflang="ka")
  const bad = await page.locator('main a[href^="/"]').evaluateAll((as) => as.filter((a) => !a.pathname.startsWith('/en/') && a.hreflang !== 'ka').map((a) => a.getAttribute('href')));
  expect(bad).toEqual([]);
};
const noOverflow = async (page) => expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);

const P1 = 'aaaaaaaa-0000-4000-8000-0000000000a1';
const P2 = 'bbbbbbbb-0000-4000-8000-0000000000b2';
const post = (over = {}) => ({
  id: P1, kind: 'devlog', title: 'Hellven: მეორე სამყაროს დემო', excerpt: 'ბოლო ორი თვე მეორე სამყაროზე ვმუშაობდით.', game_slug: 'hellven', username: 'gamer_one', display_name: 'გეიმერი',
  created_at: '2026-10-01T10:00:00Z', edited: false, comments: 4, likes: 12, liked: false, ...over,
});
const full = (over = {}) => ({
  ...post(), body: 'ბოლო ორი თვე მეორე სამყაროზე ვმუშაობდით.\n\nდემო: https://example.itch.io/demo', edited_at: '2026-10-02T10:00:00Z', status: 'published', hidden_reason: null,
  comments: 1, mine: false, flagged: false, ...over,
});
const comment = { id: 'dddddddd-0000-4000-8000-0000000000d1', body: 'მაგარია!', username: 'dev_nika', display_name: '', created_at: '2026-10-02T10:00:00Z',
  parent_id: null, edited_at: null, score: 0, my_vote: 0, status: 'published', hidden_reason: null, mine: false, flagged: false };

test.describe('ეტაპი 3A: ინგლისური ანგარიშის გვერდები', () => {
  test('შესვლა: ინგლისური ტექსტი, ბმული ინგლისურ გვერდზე ბრუნდება', async ({ page }) => {
    const calls = await mockSupabase(page);
    await page.goto('/en/login/?next=%2Fen%2Fgames%2Fhellven%2F');
    await expect(page.locator('h1')).toHaveText('Sign in or join');
    await enOnly(page);
    await page.locator('#email').fill('tester@example.test');
    await page.getByRole('button', { name: 'Email me a link' }).click();
    await expect(page.locator('[data-msg]')).toHaveClass(/ok/);
    await expect(page.locator('[data-msg]')).not.toHaveText(/[Ⴀ-ჿ]/);
    const otp = calls.find((c) => c.path?.endsWith('/otp'));
    const back = new URL(otp.query.redirect_to);
    expect(back.pathname + back.search).toBe('/en/login/?next=%2Fen%2Fgames%2Fhellven%2F');
    await noOverflow(page);
  });

  test('შესვლის ბმული ინგლისური გვერდიდან ინგლისურ შესვლაზე მიდის, next-ით', async ({ page }) => {
    await mockSupabase(page);
    await page.goto('/en/games/hellven/');
    const link = page.locator('[data-auth]').getByRole('link', { name: 'Sign in' });
    await expect(link).toHaveAttribute('href', '/en/login/?next=%2Fen%2Fgames%2Fhellven%2F');
    await link.click();
    await expect(page).toHaveURL(/\/en\/login\/\?next=%2Fen%2Fgames%2Fhellven%2F$/);
  });

  test('შესული წევრი შესვლის გვერდიდან ინგლისურ პროფილზე გადადის', async ({ page }) => {
    await mockSupabase(page, { signedIn: true, db: { profile_stats: [profile()] } });
    await page.goto('/en/login/');
    await expect(page).toHaveURL(/\/en\/profile\/$/);
  });

  test('პროფილი: დონე, ბეჯები, ქულების წყაროები, რედაქტირება ინგლისურად; სახელი და ბიო მონიშნულია', async ({ page }) => {
    await mockSupabase(page, { signedIn: true, db: {
      profile_stats: [profile()], user_badges: [{ badge: 'first_review' }], review_feed: [review({ user_id: USER.id, game_slug: 'hellven' })],
      'rpc/post_feed': [post()], 'rpc/my_invites': [{ code: 'abcdefgh', invited: 2, active: 1 }], point_awards: [], activity: [], game_claims: [], 'rpc/my_reports': [], 'rpc/my_publisher': [],
    } });
    await page.goto('/en/profile/');
    await expect(page.locator('[data-name]')).toHaveText('ტესტერი');
    await expect(page.locator('[data-level]')).toHaveText('Player');
    await expect(page.locator('[data-badges]')).toContainText('First review');
    await expect(page.locator('[data-sources]')).toContainText('Reviews');
    await expect(page.locator('[data-invite-stats]')).toBeVisible();
    await enOnly(page);
    await page.getByRole('button', { name: 'Posts' }).click();
    await expect(page.locator('[data-posts] a').first()).toHaveAttribute('href', /^\/en\//);
    await enOnly(page);
    await noOverflow(page);
  });

  test('პროფილი სტუმრისთვის ინგლისურ შესვლაზე გადადის', async ({ page }) => {
    await mockSupabase(page);
    await page.goto('/en/profile/');
    await expect(page).toHaveURL(/\/en\/login\/$/);
  });

  test('შეტყობინებები: ყველა ტიპი ინგლისურად, თამაში და გუნდის შენიშვნა მონიშნულია', async ({ page }) => {
    const n = (id, kind, data) => ({ id, kind, data, created_at: '2026-12-01T10:00:00Z', read_at: id > 5 ? '2026-12-02T10:00:00Z' : null });
    await mockSupabase(page, { signedIn: true, db: {
      'rpc/my_notifications': [
        n(1, 'pitch_answer', { game: 'hellven', publisher: 'Quietfox', answer: 'interested' }),
        n(2, 'pitch_answer', { game: 'hellven', publisher: 'Quietfox', answer: 'more_info' }),
        n(3, 'pitch_answer', { game: 'hellven', publisher: 'Quietfox', answer: 'declined', reason: 'too_early' }),
        n(4, 'pitch_approved', { game: 'hellven', count: 3 }),
        n(5, 'pitch_sent', { game: 'hellven', count: 1 }),
        n(6, 'pitch_returned', { game: 'hellven', note: 'დაამატე ტრეილერი' }),
        n(7, 'review_hidden', { game: 'hellven', reason: 'სპამი' }),
        n(8, 'review_restored', { game: 'hellven' }),
        n(9, 'brand_new_kind', {}),
      ],
      'rpc/mark_notifications_read': 5, 'rpc/unread_notifications': 0,
    } });
    await page.goto('/en/notifications/');
    await expect(page.locator('[data-items] li')).toHaveCount(9);
    await expect(page.locator('[data-notice="1"] .nt-title')).toHaveText('Quietfox is interested in “Hellven” New');
    await expect(page.locator('[data-notice="7"] .nt-text')).toHaveText('Reason: სპამი');
    await expect(page.locator('[data-notice="9"] .nt-title')).toHaveText('Notification');
    await expect(page.locator('[data-notice="1"] .nt-title')).toHaveAttribute('href', /\/dev\/replies\/$/); // დეველოპერის კაბინეტი: ეტაპი 3B
    await expect(page.locator('[data-notice="7"] .nt-title')).toHaveAttribute('href', '/en/games/hellven/#reviews');
    await enOnly(page);
    await noOverflow(page);
  });

  test('ჯილდოები: ბარათები, პირობები და შენი ხაზი ინგლისურად', async ({ page }) => {
    await mockSupabase(page, { signedIn: true, db: {
      profile_stats: [profile()], 'rpc/my_place': [{ place: 2, points: 12, members: 9 }], 'rpc/my_rank': 0, 'rpc/my_rewards': [],
      'rpc/reward_list': [
        { id: 'aaaaaaaa-0000-4000-8000-000000000001', title: 'Hellven-ის გასაღები', description: 'სრული თამაში.', sponsor: 'Studio X', kind: 'claim', quantity: 3, min_points: 0, min_month: 20,
          status: 'open', closes_at: null, created_at: '2026-12-01T10:00:00Z', ended_at: null, entrants: 0, taken: 1, winners: [{ username: 'gamer_one', display_name: 'გეიმერი' }], mine: null },
        { id: 'bbbbbbbb-0000-4000-8000-000000000002', title: 'გათამაშება', description: null, sponsor: null, kind: 'raffle', quantity: 1, min_points: 0, min_month: 0,
          status: 'closed', closes_at: null, created_at: '2026-11-01T10:00:00Z', ended_at: '2026-11-20T10:00:00Z', entrants: 12, taken: 1, winners: [{ username: 'nika', display_name: 'ნიკა' }], mine: null },
      ],
    } });
    await page.goto('/en/rewards/');
    await expect(page.locator('[data-me-line]')).toContainText('Player');
    await expect(page.locator('[data-open-list] [data-gate="month"]')).toBeVisible();
    await expect(page.locator('[data-past-list]')).toContainText('Winner');
    await enOnly(page);
    await noOverflow(page);
  });

  test('ტესტები: სია და Steam-ის ბლოკები ინგლისურად', async ({ page }) => {
    await mockSupabase(page, { db: { 'rpc/playtest_list': [
      { id: 'aaaaaaaa-0000-4000-8000-00000000000a', game_slug: 'hellven', focus: 'შეამოწმე პირველი დონე.', platforms: 'Windows', status: 'open',
        closes_at: '2031-03-10T19:59:59Z', created_at: '2026-12-01T10:00:00Z', closed_at: null, reports: 4, build_url: null, mine: 'useful' },
    ] } });
    await page.goto('/en/playtests/');
    await expect(page.locator('h1')).toHaveText('Playtest a game');
    await expect(page.locator('[data-open-list] [data-mine]')).toHaveText('Your report: Useful');
    await expect(page.locator('[data-open-list] a').first()).toHaveAttribute('href', '/en/games/hellven/#playtest');
    await enOnly(page);
    await noOverflow(page);
  });

  test('გამოწერის გაუქმება ინგლისურად', async ({ page }) => {
    await mockSupabase(page, { db: { 'rpc/unsubscribe': true } });
    await page.goto('/en/unsubscribe/?t=aaaaaaaa-0000-4000-8000-000000000001');
    await page.getByRole('button', { name: 'Unsubscribe' }).click();
    await expect(page.locator('[data-msg]')).not.toHaveText(/[Ⴀ-ჿ]/);
    await enOnly(page);
  });

  test('პოსტები: ლენტა, პოსტი კომენტარებით და წერის ფორმა ინგლისურად; სათაური და ტექსტი მონიშნულია', async ({ page }) => {
    await mockSupabase(page, { signedIn: true, db: {
      'rpc/post_feed': [post(), post({ id: P2, kind: 'question', game_slug: null, title: 'რომელი ძრავა?' })],
      'rpc/post_get': [full()], 'rpc/comment_list': [comment], 'rpc/my_rank': 0, profile_stats: [profile()],
    } });
    await page.goto('/en/posts/');
    await expect(page.locator('h1')).toHaveText('Posts');
    await expect(page.locator('[data-list] article')).toHaveCount(2);
    await expect(page.locator('[data-list] .post-title a').first()).toHaveAttribute('href', `/en/posts/view/?id=${P1}`);
    await enOnly(page);
    await noOverflow(page);

    await page.goto(`/en/posts/view/?id=${P1}`);
    await expect(page.locator('[data-title]')).toHaveText('Hellven: მეორე სამყაროს დემო');
    await expect(page.locator('[data-like]')).toHaveText('Like · 12');
    await expect(page.locator('[data-meta]')).toContainText('Edited');
    await expect(page.locator('[data-comments]')).toContainText('მაგარია!');
    await enOnly(page);

    await page.goto('/en/posts/new/');
    await expect(page.locator('h1')).toHaveText('Write a post');
    await page.locator('#post-title').fill('Hi');
    // ფორმის გვერდით: რა აკლია გამოქვეყნებას და ლენტის ბარათის წინასწარი ხედი
    await expect(page.locator('[data-check="title"] .note')).toHaveText('5 to 120 characters, now 2');
    await expect(page.locator('[data-check="kind"] .note')).toHaveText('Discussion');
    await expect(page.locator('[data-preview] .post-title')).toHaveText('Hi');
    await enOnly(page);
    await noOverflow(page);
  });

  test('ქართული გვერდები უცვლელია', async ({ page }) => {
    await mockSupabase(page, { db: { 'rpc/post_feed': [post()] } });
    await page.goto('/posts/');
    await expect(page.locator('h1')).toHaveText('პოსტები');
    await expect(page.locator('[data-list] .post-title a').first()).toHaveAttribute('href', `/posts/view/?id=${P1}`);
    await page.goto('/login/');
    await expect(page.locator('h1')).toHaveText('შესვლა და რეგისტრაცია');
  });
});
