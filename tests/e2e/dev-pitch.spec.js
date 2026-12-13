// „გამომცემელს ვეძებ“ (/dev/pitch/): pitch-ის ფორმა, „ვის მიუვა“, PDF-ის ატვირთვა, შესწორება და ჩაკეტილი მდგომარეობები.
import { test, expect } from '@playwright/test';
import { mockSupabase, USER, XSS } from './mock.js';

const P1 = 'aaaaaaaa-5555-4000-8000-00000000000a';
const DECK = `${USER.id}/bbbbbbbb-5555-4000-8000-00000000000b.pdf`;
const TRAILER = 'https://www.youtube.com/watch?v=abc123';
const PDF = { name: 'hellven-deck.pdf', mimeType: 'application/pdf', buffer: Buffer.concat([Buffer.from('%PDF-1.4\n'), Buffer.alloc(2 * 1024 * 1024)]) };

const pg = (over = {}) => ({ game_slug: 'hellven', studio_slug: 'anti-gaming-studio', genres: ['Platformer'], platforms: ['pc'], pitch_id: null, pitch_status: null, ...over });
const pitch = (over = {}) => ({
  id: P1, game_slug: 'hellven', studio_slug: 'anti-gaming-studio', stage: 'demo', needs: ['funding', 'marketing'], deck_path: DECK, trailer_url: TRAILER, build_url: '',
  note: 'მოკლე თავსატეხი.', status: 'returned', staff_note: 'ტრეილერი ძველია: ატვირთე ახალი.', created_at: '2026-12-01T10:00:00Z', updated_at: '2026-12-02T10:00:00Z',
  reviewed_at: '2026-12-02T10:00:00Z', mine: true, sent: 0, seen: 0, interested: 0, more_info: 0, declined: 0, ...over,
});
const match = (over = {}) => ({ publisher_id: 'p-1', slug: 'pub-one', name: 'Mtsvane Kva Games', country: 'GE', is_demo: false, delivery: 'account',
  genre_hits: ['Platformer'], platform_hits: ['pc'], offer_hits: ['marketing'], already_sent: false, will_receive: true, ...over });
const MATCHES = [
  match(),
  match({ publisher_id: 'p-2', name: `Sent Publisher ${XSS}`, already_sent: true, will_receive: false, offer_hits: [] }),
  match({ publisher_id: 'p-3', name: 'Demo Quietfox Publishing', is_demo: true, will_receive: false }),
];
const rpc = (calls, name) => calls.filter((c) => c.table === `rpc/${name}`).map((c) => c.body);
const noOverflow = async (page) => expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), 'ჰორიზონტალური გადახვევა').toBeLessThanOrEqual(0);
const noXss = async (page) => expect(await page.evaluate(() => window.__xss)).toBeUndefined();

test.describe('pitch: წვდომა', () => {
  test('სტუმარი ხედავს შესვლის ბმულს; ფორმა და ბაზის გამოძახება არ არის', async ({ page }) => {
    const calls = await mockSupabase(page);
    await page.goto('/dev/pitch/');
    await expect(page.getByRole('heading', { name: 'გამომცემელს ვეძებ', level: 1 })).toBeVisible();
    await expect(page.locator('[data-pitch] [data-state]')).toHaveText('pitch-ის გასაგზავნად შედი ანგარიშში.');
    await expect(page.locator('[data-guest] a')).toHaveAttribute('href', '/login/?next=%2Fdev%2Fpitch%2F');
    await expect(page.locator('[data-form]')).toBeHidden();
    expect(rpc(calls, 'my_pitchable_games')).toEqual([]);
    await expect(page.locator('.crumbs a')).toHaveAttribute('href', /\/dev\/$/);
  });

  test('თამაში არ აქვს: ახსნა და სტუდიის დადასტურების ბმული', async ({ page }) => {
    await mockSupabase(page, { signedIn: true, db: { 'rpc/my_pitchable_games': [], 'rpc/my_pitches': [] } });
    await page.goto('/dev/pitch/');
    const box = page.locator('[data-no-games]');
    await expect(box).toBeVisible();
    await expect(box).toContainText('თამაშის დადასტურებული დეველოპერი');
    await expect(box.locator('[data-claim-link]')).toHaveAttribute('href', /\/dev\/#claim$/);
    await expect(page.locator('[data-form]')).toBeHidden();
    await expect(page.locator('[data-aside]')).toBeHidden();
  });

  test('სია ვერ ჩაიტვირთა: შეცდომა, ფორმა დამალულია', async ({ page }) => {
    await mockSupabase(page, { signedIn: true, db: { 'rpc/my_pitchable_games': [pg()] }, fail: { 'rpc/my_pitches': { status: 500, message: 'boom' } } });
    await page.goto('/dev/pitch/');
    await expect(page.locator('[data-pitch] [data-state]')).toHaveText('გვერდი ვერ ჩაიტვირთა. სცადე გვერდის განახლება.');
    await expect(page.locator('[data-form]')).toBeHidden();
  });

  test('ცოცხალი pitch: ფორმა ჩაკეტილია, ბმული პასუხებზე', async ({ page }) => {
    await mockSupabase(page, { signedIn: true, db: {
      'rpc/my_pitchable_games': [pg({ pitch_id: P1, pitch_status: 'live' })], 'rpc/my_pitches': [pitch({ status: 'live' })],
    } });
    await page.goto('/dev/pitch/');
    const locked = page.locator('[data-locked]');
    await expect(locked).toBeVisible();
    await expect(locked).toContainText('„Hellven“-ზე pitch უკვე არსებობს (იგზავნება)');
    await expect(locked.locator('a')).toHaveAttribute('href', /\/dev\/replies\/\?game=hellven$/);
    await expect(page.locator('[data-fields]')).toBeHidden();
    await expect(page.locator('[data-match-text]')).toHaveText('ამ თამაშზე pitch უკვე იგზავნება.');
  });

  test('ჟანრის გარეშე თამაში: ახსნა, გაგზავნა არ ჩანს', async ({ page }) => {
    await mockSupabase(page, { signedIn: true, db: { 'rpc/my_pitchable_games': [pg({ genres: [] })], 'rpc/my_pitches': [] } });
    await page.goto('/dev/pitch/');
    await expect(page.locator('[data-meta]')).toBeVisible();
    await expect(page.locator('[data-submit]')).toBeHidden();
  });
});

test.describe('pitch: ფორმა', () => {
  test('ახალი pitch: „ვის მიუვა“, PDF, შეცდომები ველთან, გაგზავნა', async ({ page }) => {
    let pitches = [];
    let games = [pg(), pg({ game_slug: 'sunrise', genres: ['Stealth'] })];
    const calls = await mockSupabase(page, { signedIn: true, db: {
      'rpc/my_pitchable_games': () => games,
      'rpc/my_pitches': () => pitches,
      'rpc/pitch_matches': () => MATCHES,
      'rpc/submit_pitch': (b) => {
        pitches = [pitch({ status: 'pending', staff_note: '', stage: b.p_stage, needs: b.p_needs, deck_path: b.p_deck, trailer_url: b.p_trailer, note: b.p_note })];
        games = games.map((g) => (g.game_slug === b.p_game ? { ...g, pitch_id: P1, pitch_status: 'pending' } : g));
        return P1;
      },
    } });
    await page.goto('/dev/pitch/');
    const form = page.locator('[data-form]');
    await expect(form).toBeVisible();
    await expect(form.locator('#pg')).toHaveValue('hellven');
    await expect(form.locator('#pg option').first()).toHaveText('Hellven · Platformer');
    await expect(page.locator('[data-match-text]')).toHaveText('აირჩიე სტადია, რომ ნახო, ვის მიუვა.');
    // ჯგუფები fieldset/legend-ით, „ვის მიუვა“ ხმოვანი რეგიონი
    await expect(page.getByRole('group', { name: 'სტადია' })).toBeVisible();
    await expect(page.getByRole('group', { name: 'რა გჭირდება გამომცემლისგან' })).toBeVisible();
    await expect(page.locator('[data-match-live]')).toHaveAttribute('aria-live', 'polite');

    await form.getByLabel('დემო', { exact: true }).check();
    await form.getByLabel('მარკეტინგი').check();
    await form.getByLabel('დაფინანსება').check();
    await expect(page.locator('[data-match-text]')).toHaveText('ახლა „Hellven“ ემთხვევა 3 გამომცემელს: მიიღებს 1 (დემო და უკვე გაგზავნილი არ ითვლება).');
    const rows = page.locator('[data-matches] li');
    await expect(rows).toHaveCount(3);
    await expect(rows.nth(0)).toContainText('Mtsvane Kva Games');
    await expect(rows.nth(0)).toContainText('Platformer · PC · დემო');
    await expect(rows.nth(0)).toContainText('გთავაზობს: მარკეტინგი');
    await expect(rows.nth(0).locator('.ini')).toHaveText('MK');
    await expect(rows.nth(1).locator('[data-sent-tag]')).toHaveText('უკვე გაეგზავნა');
    await expect(rows.nth(2).locator('[data-demo-tag]')).toHaveText('დემო · არ მიიღებს');
    await noXss(page);
    // დებაუნსი: სამმა სწრაფმა მონიშვნამ ერთი-ორი გამოძახება გამოიწვია, არა სამი
    const asked = rpc(calls, 'pitch_matches');
    expect(asked.length).toBeLessThanOrEqual(2);
    expect(asked.at(-1)).toEqual({ p_game: 'hellven', p_stage: 'demo', p_needs: ['funding', 'marketing'] });

    // ცუდი ფაილი: შეცდომა ველთან, ფაილი არ ირჩევა
    const input = page.locator('[data-deck-input]');
    await input.setInputFiles({ name: 'cover.png', mimeType: 'image/png', buffer: Buffer.from('png') });
    await expect(page.locator('#deck-err')).toHaveText('pitch deck უნდა იყოს PDF.');
    await expect(input).toHaveAttribute('aria-describedby', 'deck-hint deck-err');
    await expect(page.locator('[data-deck-file]')).toBeHidden();
    await input.setInputFiles({ name: 'big.pdf', mimeType: 'application/pdf', buffer: Buffer.alloc(10485761) });
    await expect(page.locator('#deck-err')).toContainText('10 MB');
    await input.setInputFiles(PDF);
    await expect(page.locator('#deck-err')).toBeEmpty();
    await expect(page.locator('[data-deck-name]')).toHaveText('hellven-deck.pdf');
    await expect(page.locator('[data-deck-size]')).toHaveText('2.0 MB');
    await page.locator('[data-deck-remove]').click();
    await expect(page.locator('[data-deck-file]')).toBeHidden();
    await expect(page.locator('[data-deck-pick]')).toBeVisible();
    await input.setInputFiles(PDF);

    // ტრეილერი სავალდებულოა და https: შეცდომა ველთან, ფოკუსი ველზე, ბაზამდე არაფერი
    await form.locator('#tr').fill('http://youtube.com/watch?v=1');
    await page.locator('[data-submit]').click();
    await expect(page.locator('#tr-err')).toContainText('ტრეილერი სავალდებულოა');
    await expect(form.locator('#tr')).toHaveAttribute('aria-invalid', 'true');
    await expect(form.locator('#tr')).toHaveAttribute('aria-describedby', 'tr-hint tr-err');
    await expect(form.locator('#tr')).toBeFocused();
    expect(rpc(calls, 'submit_pitch')).toEqual([]);
    expect(calls.filter((c) => c.storage)).toEqual([]);

    await form.locator('#tr').fill(TRAILER);
    await form.locator('#note').fill('მოკლე თავსატეხი მშვიდი რიტმით.');
    await expect(page.locator('[data-count]')).toHaveText('30 / 600');
    await page.locator('[data-submit]').click();
    await expect(page.locator('[data-msg]')).toContainText('გაიგზავნა განსახილველად');
    await expect(page.locator('[data-msg] a')).toHaveAttribute('href', /\/dev\/replies\/\?game=hellven$/);
    await expect(form.locator('#tr')).not.toHaveAttribute('aria-invalid', 'true');

    const up = calls.filter((c) => c.storage === 'upload');
    expect(up).toHaveLength(1);
    expect(up[0].path).toMatch(new RegExp(`^pitch-decks/${USER.id}/[0-9a-f-]{36}[.]pdf$`));
    const sent = rpc(calls, 'submit_pitch');
    expect(sent).toHaveLength(1);
    expect(sent[0]).toEqual({ p_game: 'hellven', p_stage: 'demo', p_needs: ['funding', 'marketing'], p_deck: up[0].path.replace('pitch-decks/', ''),
      p_trailer: TRAILER, p_build: '', p_note: 'მოკლე თავსატეხი მშვიდი რიტმით.' });
    // ახლა იგივე თამაში შესწორების რეჟიმშია
    await expect(page.locator('[data-editing]')).toBeVisible();
    await expect(page.locator('[data-submit]')).toHaveText('შესწორების გაგზავნა');
    await expect(page.locator('[data-deck-name]')).toHaveText('ატვირთული pitch deck');
  });

  test('deck და ბილდი ორივე აკლია: შეცდომა deck-ის ველთან', async ({ page }) => {
    const calls = await mockSupabase(page, { signedIn: true, db: { 'rpc/my_pitchable_games': [pg()], 'rpc/my_pitches': [], 'rpc/pitch_matches': [] } });
    await page.goto('/dev/pitch/');
    const form = page.locator('[data-form]');
    await form.getByLabel('პროტოტიპი').check();
    await expect(page.locator('[data-match-text]')).toContainText('ჯერ არავის კრიტერიუმებს არ ემთხვევა');
    await form.getByLabel('QA').check();
    await form.locator('#tr').fill(TRAILER);
    await page.locator('[data-submit]').click();
    await expect(page.locator('#deck-err')).toHaveText('დაამატე pitch deck ან ბილდის ბმული: ერთი მაინც უნდა იყოს.');
    expect(rpc(calls, 'submit_pitch')).toEqual([]);
    // ბილდის ბმულით გადის, ფაილის გარეშე
    await form.locator('#bl').fill('https://studio.itch.io/hellven');
    await page.locator('[data-submit]').click();
    await expect(page.locator('[data-msg]')).toContainText('გაიგზავნა განსახილველად');
    expect(rpc(calls, 'submit_pitch')[0]).toMatchObject({ p_stage: 'prototype', p_needs: ['qa'], p_deck: null, p_build: 'https://studio.itch.io/hellven' });
  });

  test('ბაზის უარი: გასაგები ტექსტი, ატვირთული ფაილი იშლება', async ({ page }) => {
    const calls = await mockSupabase(page, { signedIn: true, db: { 'rpc/my_pitchable_games': [pg()], 'rpc/my_pitches': [], 'rpc/pitch_matches': [] },
      fail: { 'rpc/submit_pitch': { status: 400, message: 'game meta unknown' } } });
    await page.goto('/dev/pitch/');
    const form = page.locator('[data-form]');
    await form.getByLabel('დემო', { exact: true }).check();
    await form.getByLabel('მარკეტინგი').check();
    await page.locator('[data-deck-input]').setInputFiles(PDF);
    await form.locator('#tr').fill(TRAILER);
    await page.locator('[data-submit]').click();
    await expect(page.locator('[data-msg]')).toHaveText('თამაშის ჟანრი ან პლატფორმა ბაზაში ჯერ არ ჩანს. სცადე მოგვიანებით ან მოგვწერე.');
    await expect(page.locator('[data-submit]')).toBeEnabled();
    const up = calls.find((c) => c.storage === 'upload');
    const rm = calls.find((c) => c.storage === 'remove');
    expect(rm.body.prefixes).toEqual([up.path.replace('pitch-decks/', '')]);
  });

  test('დაბრუნებული pitch: ველები ივსება, ჩანს გუნდის შენიშვნა, ძველი deck რჩება', async ({ page }) => {
    const calls = await mockSupabase(page, { signedIn: true, db: {
      'rpc/my_pitchable_games': [pg({ pitch_id: P1, pitch_status: 'returned' }), pg({ game_slug: 'sunrise', genres: ['Stealth'] })],
      'rpc/my_pitches': [pitch({ staff_note: `ტრეილერი ძველია ${XSS}` })],
      'rpc/pitch_matches': [match()], 'rpc/submit_pitch': P1,
    } });
    await page.goto('/dev/pitch/?game=hellven');
    const form = page.locator('[data-form]');
    await expect(page.locator('[data-returned]')).toBeVisible();
    await expect(page.locator('[data-staff-note]')).toHaveText(`ტრეილერი ძველია ${XSS}`);
    await noXss(page);
    await expect(form.getByLabel('დემო', { exact: true })).toBeChecked();
    await expect(form.getByLabel('დაფინანსება')).toBeChecked();
    await expect(form.getByLabel('მარკეტინგი')).toBeChecked();
    await expect(form.getByLabel('QA')).not.toBeChecked();
    await expect(form.locator('#tr')).toHaveValue(TRAILER);
    await expect(page.locator('[data-count]')).toHaveText('16 / 600');
    await expect(page.locator('[data-deck-name]')).toHaveText('ატვირთული pitch deck');
    await expect(page.locator('[data-cancel]')).toHaveAttribute('href', /\/dev\/replies\/\?game=hellven$/);
    await expect(page.locator('[data-match-text]')).toHaveText('ახლა „Hellven“ ემთხვევა 1 გამომცემელს:');

    // სხვა თამაშზე გადასვლა ველებს წმენდს
    await form.locator('#pg').selectOption('sunrise');
    await expect(page.locator('[data-returned]')).toBeHidden();
    await expect(form.locator('#tr')).toHaveValue('');
    await form.locator('#pg').selectOption('hellven');

    await form.locator('#tr').fill('https://www.youtube.com/watch?v=new');
    await page.locator('[data-submit]').click();
    await expect(page.locator('[data-msg]')).toContainText('გაიგზავნა განსახილველად');
    expect(calls.filter((c) => c.storage)).toEqual([]);
    expect(rpc(calls, 'submit_pitch')[0]).toMatchObject({ p_game: 'hellven', p_deck: DECK, p_trailer: 'https://www.youtube.com/watch?v=new' });
  });

  test('375px: ჰორიზონტალური გადახვევა არ არის', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 800 });
    await mockSupabase(page, { signedIn: true, db: { 'rpc/my_pitchable_games': [pg()], 'rpc/my_pitches': [], 'rpc/pitch_matches': MATCHES } });
    await page.goto('/dev/pitch/');
    await page.locator('[data-form]').getByLabel('დემო', { exact: true }).check();
    await expect(page.locator('[data-matches] li')).toHaveCount(3);
    await page.locator('[data-deck-input]').setInputFiles({ ...PDF, name: `${'very-long-file-name-'.repeat(6)}.pdf` });
    await expect(page.locator('[data-deck-file]')).toBeVisible();
    await noOverflow(page);
  });
});
