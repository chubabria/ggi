// ზედა ზოლი: შესულ წევრს „შესვლა“ არ უნდა გაუკრთეს, სანამ ბაზა უპასუხებს (src/lib/me.js, ჩაშენებული სკრიპტი Base.astro-ში).
import { test, expect } from '@playwright/test';
import { mockSupabase, profile, USER, OTHER, XSS } from './mock.js';

const auth = (page) => page.locator('[data-auth]');
const login = (page) => auth(page).getByRole('link', { name: 'შესვლა' });
const cached = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('ggi:me')));
const seed = (page, me) => page.addInitScript((v) => localStorage.setItem('ggi:me', typeof v === 'string' ? v : JSON.stringify(v)), me);

// ბაზის პასუხს აჩერებს, სანამ release() არ გამოიძახება: ასე ჩანს, რა ხატია ეკრანზე მოლოდინის დროს.
async function hold(page) {
  let release;
  const gate = new Promise((r) => { release = r; });
  let asked = 0;
  await page.route(/\/rest\/v1\/(profile_stats|rpc\/my_rank)/, async (route) => {
    if (route.request().method() === 'OPTIONS') return route.fallback();
    asked += 1;
    await gate;
    return route.fallback();
  });
  return { release, asked: () => asked };
}

test.describe('ზედა ზოლი: შესული წევრი', () => {
  test('პირველი ნახვის შემდეგ სახელი და ქულა ინახება და შემდეგ გვერდზე მაშინვე ჩანს, ბაზის პასუხამდე', async ({ page }) => {
    const me = profile({ points: 30 });
    await mockSupabase(page, { signedIn: true, db: { profile_stats: [me], 'rpc/my_rank': 1 } });
    await page.goto('/');
    await expect(auth(page).locator('.me-name')).toHaveText('ტესტერი');
    await expect.poll(() => cached(page)).toEqual({ id: USER.id, name: 'ტესტერი', points: 30, team: true });

    me.points = 45; // ბაზაში ქულა შეიცვალა
    const db = await hold(page);
    await page.goto('/games/', { waitUntil: 'domcontentloaded' });
    await expect.poll(db.asked).toBeGreaterThan(0); // ბაზას ვკითხეთ, პასუხი ჯერ არ არის
    await expect(auth(page).locator('.me-name')).toHaveText('ტესტერი');
    await expect(auth(page).locator('.me-points')).toHaveText('30 ქულა');
    await expect(auth(page).locator('[data-admin-link]')).toHaveAttribute('href', /\/admin\/$/);
    await expect(auth(page).locator('.me')).toHaveAttribute('href', /\/profile\/$/);
    await expect(login(page)).toBeHidden();
    await expect(auth(page)).not.toHaveAttribute('data-pending', '');

    db.release();
    await expect(auth(page).locator('.me-points')).toHaveText('45 ქულა'); // ნამდვილი მონაცემი ძველს ცვლის
    await expect(auth(page).locator('.me')).toHaveCount(1);
    await expect(auth(page).locator('[data-admin-link]')).toHaveCount(1);
    await expect(auth(page).locator('[data-cached]')).toHaveCount(0);
    await expect.poll(async () => (await cached(page)).points).toBe(45);
  });

  test('სესია არის, შენახული სახელი არა: „შესვლა“ არ ჩანს, სანამ ბაზა უპასუხებს', async ({ page }) => {
    await mockSupabase(page, { signedIn: true, db: { profile_stats: [profile()] } });
    const db = await hold(page);
    await page.goto('/', { waitUntil: 'domcontentloaded' });
    await expect.poll(db.asked).toBeGreaterThan(0);
    await expect(auth(page)).toHaveAttribute('data-pending', '');
    await expect(login(page)).toBeHidden();
    db.release();
    await expect(auth(page).locator('.me-name')).toBeVisible();
    await expect(auth(page)).not.toHaveAttribute('data-pending', '');
    await expect(auth(page).locator('[data-admin-link]')).toHaveCount(0);
  });

  test('სხვა წევრის შენახული სახელი არ ჩანს', async ({ page }) => {
    await mockSupabase(page, { signedIn: true, db: { profile_stats: [profile()] } });
    await seed(page, { id: OTHER.id, name: 'სხვა ვინმე', points: 900, team: true });
    const db = await hold(page);
    await page.goto('/', { waitUntil: 'domcontentloaded' });
    await expect.poll(db.asked).toBeGreaterThan(0);
    await expect(auth(page)).not.toContainText('სხვა ვინმე');
    await expect(auth(page).locator('[data-admin-link]')).toHaveCount(0);
    await expect(auth(page)).toHaveAttribute('data-pending', '');
    db.release();
    await expect(auth(page).locator('.me-name')).toHaveText('ტესტერი');
    await expect.poll(async () => (await cached(page)).id).toBe(USER.id);
  });

  test('შენახული სახელი ტექსტად იწერება და კოდად არ სრულდება', async ({ page }) => {
    await mockSupabase(page, { signedIn: true, db: { profile_stats: [profile({ display_name: XSS })] } });
    await seed(page, { id: USER.id, name: XSS, points: 1, team: false });
    const db = await hold(page);
    await page.goto('/', { waitUntil: 'domcontentloaded' });
    await expect.poll(db.asked).toBeGreaterThan(0);
    await expect(auth(page).locator('.me-name')).toHaveText(XSS);
    await expect(auth(page).locator('img, script')).toHaveCount(0);
    db.release();
    await expect(auth(page).locator('[data-cached]')).toHaveCount(0);
    expect(await page.evaluate(() => window.__xss)).toBeUndefined();
  });

  test('გაფუჭებული ჩანაწერი გვერდს არ აფუჭებს', async ({ page }) => {
    await mockSupabase(page, { signedIn: true, db: { profile_stats: [profile()] } });
    await seed(page, '{oops');
    await page.goto('/');
    await expect(auth(page).locator('.me-name')).toHaveText('ტესტერი');
    await expect.poll(() => cached(page)).toMatchObject({ id: USER.id, name: 'ტესტერი' });
  });

  test('ბაზამ პროფილი ვერ დააბრუნა: ბოლოს ნანახი სახელი რჩება', async ({ page }) => {
    await mockSupabase(page, { signedIn: true, db: {}, fail: { profile_stats: { status: 500, message: 'boom' } } });
    await seed(page, { id: USER.id, name: 'ტესტერი', points: 30, team: false });
    await page.goto('/');
    await expect(auth(page).locator('[data-cached]')).toHaveCount(0); // ქვედა სკრიპტმა უკვე იმუშავა
    await expect(auth(page).locator('.me-name')).toHaveText('ტესტერი');
    await expect(auth(page).locator('.me-points')).toHaveText('30 ქულა');
    expect((await cached(page)).points).toBe(30);
  });
});

test.describe('ზედა ზოლი: სტუმარი', () => {
  test('„შესვლა“ ჩანს; ძველი შენახული სახელი იშლება', async ({ page }) => {
    await mockSupabase(page);
    await page.addInitScript(() => { if (!sessionStorage.getItem('__seeded')) { sessionStorage.setItem('__seeded', '1'); localStorage.setItem('ggi:me', JSON.stringify({ id: 'x', name: 'ძველი', points: 5, team: true })); } });
    await page.goto('/');
    await expect(login(page)).toBeVisible();
    await expect(auth(page)).not.toContainText('ძველი');
    await expect(auth(page).locator('[data-admin-link], .me')).toHaveCount(0);
    expect(await cached(page)).toBeNull();
  });

  test('სესიის ნარჩენი ბრაუზერშია, სესია კი აღარ მოქმედებს: სახელი ქრება და „შესვლა“ ბრუნდება', async ({ page }) => {
    await mockSupabase(page);
    await page.addInitScript(([id]) => {
      localStorage.setItem('sb-localhost-auth-token', JSON.stringify({ user: { id } })); // არასრული სესია: ბიბლიოთეკა არ იღებს
      localStorage.setItem('ggi:me', JSON.stringify({ id, name: 'ტესტერი', points: 30, team: true }));
    }, [USER.id]);
    await page.goto('/');
    await expect(login(page)).toBeVisible();
    await expect(auth(page).locator('[data-admin-link], .me')).toHaveCount(0);
    await expect(auth(page)).not.toHaveAttribute('data-pending', '');
    expect(await cached(page)).toBeNull();
  });
});
