// ივენთები და ღია ანგარიშები: სია, ივენთის გვერდი (ანგარიში, დოკუმენტები, კითხვები, გუნდის ღილაკები),
// დამატების ფორმა, ორგანიზატორის გვერდი (სტრიქონები, ატვირთვა, გამოქვეყნება) და რიგი გუნდის გვერდზე.
import { test, expect } from '@playwright/test';
import { mockSupabase, profile, XSS } from './mock.js';
import { FAKE_SUPABASE } from '../../playwright.config.js';

const E1 = 'aaaaaaaa-0000-4000-8000-00000000e001';
const E2 = 'bbbbbbbb-0000-4000-8000-00000000e002';
const E3 = 'cccccccc-0000-4000-8000-00000000e003';
const E4 = 'dddddddd-0000-4000-8000-00000000e004';
const D1 = 'dddddddd-0000-4000-8000-00000000d001';
const D2 = 'dddddddd-0000-4000-8000-00000000d002';
const D3 = 'dddddddd-0000-4000-8000-00000000d003';
const C1 = 'cccccccc-0000-4000-8000-0000000000c1';
const TITLE = 'GGI Jam 2026';
const ABOUT = 'სამდღიანი ჯემი თბილისში: თემა პირველ დღეს ცხადდება.\n\nრეგისტრაცია: https://example.com/jam';
const REASON = 'პირადი ნომერი ჩანს';

// დღეები თბილისის დროით, დღევანდელიდან დათვლილი: ანგარიშის მდგომარეობა თარიღზეა დამოკიდებული.
const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Tbilisi' }).format(new Date());
const day = (n) => new Date(Date.parse(`${today()}T00:00:00Z`) + n * 864e5).toISOString().slice(0, 10);

// event_list-ის სტრიქონი
const listed = (over = {}) => ({
  id: E1, kind: 'jam', title: TITLE, organizer: 'GGI', starts_on: day(-20), ends_on: day(-18), place: 'თბილისი, Impact Hub',
  open_books: true, report_at: '2026-11-25T10:00:00Z', ...over,
});
// event_get-ის სტრიქონი
const full = (over = {}) => ({
  ...listed(), about: ABOUT, link: 'https://example.com/jam', status: 'published', status_reason: null,
  report_note: 'ნაშთი შემდეგი ჯემის ფონდში გადავიდა.', report_edited_at: null, created_at: '2026-10-01T10:00:00Z', edited_at: null,
  username: 'gamer_one', display_name: 'გეიმერი', mine: false, comments: 1, ...over,
});
// event_report-ის სტრიქონი
const line = (over = {}) => ({
  id: 1, type: 'income', amount: 1250.5, currency: 'GEL', party: 'სპონსორი შპს', purpose: 'სპონსორის შენატანი', on_date: day(-25),
  voided_at: null, void_reason: null, created_at: '2026-11-20T10:00:00Z', late: false, ...over,
});
const LINES = [
  line(),
  line({ id: 2, type: 'expense', amount: 800, party: 'Impact Hub', purpose: 'დარბაზის ქირა' }),
  line({ id: 3, amount: 100.25, party: null, purpose: 'შემოწირულობა' }),
  line({ id: 4, type: 'expense', amount: 999, party: null, purpose: 'შეცდომით შეყვანილი', voided_at: '2026-11-26T10:00:00Z', void_reason: 'ორჯერ ჩაიწერა' }),
  line({ id: 5, type: 'expense', amount: 50, currency: 'USD', party: 'itch.io', purpose: `პრიზი ${XSS}`, late: true, created_at: '2026-11-27T10:00:00Z' }),
];
// event_doc_list-ის სტრიქონი
const doc = (over = {}) => ({
  id: D1, line_id: 2, path: `${E1}/${D1}.pdf`, label: 'დარბაზის ინვოისი', status: 'published', removed_reason: null, created_at: '2026-11-20T10:00:00Z', ...over,
});
const DOCS = [
  doc(),
  doc({ id: D2, line_id: null, path: `${E1}/${D2}.jpg`, label: `ბანკის ამონაწერი ${XSS}` }),
  doc({ id: D3, line_id: 2, path: null, label: 'ჩეკი', status: 'removed', removed_reason: 'ბარათის ნომერი ჩანდა' }),
];
// event_comment_list-ის სტრიქონი
const note = (over = {}) => ({
  id: C1, body: 'დარბაზის ქირა რატომ არის ასე ძვირი?', username: 'dev_nika', display_name: '', created_at: '2026-11-26T10:00:00Z',
  parent_id: null, edited_at: null, score: 0, my_vote: 0, status: 'published', hidden_reason: null, mine: false, flagged: false, ...over,
});
const viewDb = (over = {}) => ({
  'rpc/event_get': [full()], 'rpc/event_report': LINES, 'rpc/event_doc_list': DOCS, 'rpc/event_comment_list': [note()], 'rpc/my_rank': 0,
  profile_stats: [profile()], ...over,
});
// ორგანიზატორის გვერდი: ჩემი გამოქვეყნებული ივენთი ანგარიშის მონახაზით
const draft = (over = {}) => full({ mine: true, report_at: null, report_note: null, ...over });
const manageDb = (over = {}) => ({ 'rpc/event_get': [draft()], 'rpc/event_report': [], 'rpc/event_doc_list': [], 'rpc/my_rank': 0, profile_stats: [profile()], ...over });

const rpc = (calls, name) => calls.filter((c) => c.table === `rpc/${name}`).map((c) => c.body);
const stored = (calls, op) => calls.filter((c) => c.storage === op);
const WRITES = /^rpc\/(submit_event|edit_event|delete_event|decide_event|add_event_line|drop_event_line|void_event_line|add_event_doc|drop_event_doc|remove_event_doc|publish_event_report|add_event_comment)$/;
const writes = (calls) => calls.filter((c) => WRITES.test(c.table || '') || c.storage);
const noOverflow = async (page) => expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), 'ჰორიზონტალური გადახვევა').toBeLessThanOrEqual(0);
const noXss = async (page) => expect(await page.evaluate(() => window.__xss)).toBeUndefined();
const pdf = (name = 'invoice.pdf') => ({ name, mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4 test') });
const twice = async (btn) => { await btn.click(); await btn.click(); };

test.describe('ივენთების სია', () => {
  test('სტუმარი ხედავს მომავალ და ჩატარებულ ივენთებს ანგარიშის ნიშნებით', async ({ page }) => {
    const calls = await mockSupabase(page, { db: { 'rpc/event_list': [
      listed(),
      listed({ id: E2, kind: 'meetup', title: `მითაფი ${XSS}`, organizer: `ორგანიზატორი ${XSS}`, place: `ბათუმი ${XSS}`, starts_on: day(10), ends_on: null, report_at: null }),
      listed({ id: E3, kind: 'tournament', title: 'ტურნირი ვადაგასული ანგარიშით', starts_on: day(-60), ends_on: null, report_at: null }),
      listed({ id: E4, kind: 'future', title: 'ივენთი ანგარიშის გარეშე', starts_on: day(3), ends_on: day(4), open_books: false, report_at: null }),
      listed({ id: 'not-a-uuid', title: 'გატეხილი ნომერი' }),
    ] } });
    await page.goto('/events/');
    const upcoming = page.locator('[data-upcoming-list] .event-card');
    const past = page.locator('[data-past-list] .event-card');
    // მომავალი: უახლოესი პირველი; ჩატარებული: ბოლო პირველი
    await expect(upcoming.locator('.post-title')).toHaveText(['ივენთი ანგარიშის გარეშე', `მითაფი ${XSS}`]);
    await expect(past.locator('.post-title')).toHaveText([TITLE, 'ტურნირი ვადაგასული ანგარიშით']);
    await expect(page.locator('[data-upcoming-count]')).toHaveText('2');
    await expect(page.locator('[data-past-count]')).toHaveText('2');
    await expect(page.locator('[data-state]')).toBeHidden();

    const jam = past.first();
    await expect(jam.locator('.post-title a')).toHaveAttribute('href', new RegExp(`/events/view/\\?id=${E1}$`));
    await expect(jam.locator('[data-kind]')).toHaveText('ჯემი');
    await expect(jam.locator('[data-report]')).toHaveText('ღია ანგარიში');
    await expect(jam.locator('[data-report]')).toHaveAttribute('data-report', 'open');
    await expect(jam.locator('[data-place]')).toHaveText('თბილისი, Impact Hub');
    await expect(jam.locator('[data-organizer]')).toHaveText('GGI');
    await expect(jam.locator('[data-when]')).not.toBeEmpty();
    await expect(past.nth(1).locator('[data-report]')).toHaveText('ანგარიში მოლოდინში');
    await expect(upcoming.nth(1).locator('[data-report]')).toHaveText('ანგარიშს დადებს');
    await expect(upcoming.first().locator('[data-report]')).toHaveCount(0);
    await expect(upcoming.first().locator('[data-kind]')).toHaveText('ივენთი');
    await expect(upcoming.nth(1).locator('[data-organizer]')).toHaveText(`ორგანიზატორი ${XSS}`);

    await expect(page.locator('[data-add]')).toHaveAttribute('href', /\/events\/new\/$/);
    await expect(page.locator('[data-mine]')).toBeHidden();
    expect(rpc(calls, 'my_events')).toHaveLength(0);
    await noXss(page);
    await noOverflow(page);
  });

  test('ცარიელი სია და შეცდომა', async ({ page }) => {
    await mockSupabase(page, { db: { 'rpc/event_list': [] } });
    await page.goto('/events/');
    await expect(page.locator('[data-state]')).toHaveText('ივენთი ჯერ არ არის. დაამატე პირველი.');
    await expect(page.locator('[data-upcoming]')).toBeHidden();
    await expect(page.locator('[data-past]')).toBeHidden();

    await page.unrouteAll();
    await mockSupabase(page, { fail: { 'rpc/event_list': { status: 500, message: 'boom' } } });
    await page.goto('/events/');
    await expect(page.locator('[data-state]')).toHaveText('ივენთები ვერ ჩაიტვირთა. სცადე გვერდის განახლება.');
  });

  test('ორგანიზატორი ხედავს თავის ივენთებს: სტატუსი, მიზეზი და რა შეუძლია', async ({ page }) => {
    const mine = (over = {}) => ({ id: E1, kind: 'jam', title: TITLE, starts_on: day(-20), ends_on: day(-18), status: 'published', status_reason: null, open_books: true, report_at: null, lines: 0, ...over });
    await mockSupabase(page, { signedIn: true, db: { 'rpc/event_list': [listed()], 'rpc/my_events': [
      mine({ lines: 3 }),
      mine({ id: E2, title: 'განხილვაში მყოფი', status: 'pending', starts_on: day(30), ends_on: null }),
      mine({ id: E3, title: 'უარყოფილი', status: 'rejected', status_reason: `გეიმინგ ივენთი არ არის ${XSS}` }),
      mine({ id: E4, title: 'დამალული', status: 'hidden', status_reason: 'რეკლამა' }),
    ], profile_stats: [profile()] } });
    await page.goto('/events/');
    const cards = page.locator('[data-mine] [data-my-event]');
    await expect(cards).toHaveCount(4);
    await expect(cards.locator('[data-status]')).toHaveText(['გამოქვეყნებულია', 'განხილვაშია', 'უარყოფილია', 'დამალულია']);
    // გამოქვეყნებული: ანგარიშის ბმული და მდგომარეობა
    await expect(cards.first().locator('[data-manage]')).toHaveText('ანგარიშის გაგრძელება');
    await expect(cards.first().locator('[data-manage]')).toHaveAttribute('href', new RegExp(`/events/manage/\\?id=${E1}$`));
    await expect(cards.first().locator('[data-report]')).toHaveText('ანგარიში მზადდება');
    await expect(cards.first().locator('[data-edit]')).toHaveAttribute('href', new RegExp(`/events/new/\\?edit=${E1}$`));
    // განხილვაში: ანგარიში ჯერ არ ივსება
    await expect(cards.nth(1).locator('[data-manage]')).toHaveCount(0);
    await expect(cards.nth(1)).toContainText('გუნდი ნახავს და გამოაქვეყნებს');
    await expect(cards.nth(2).locator('[data-reason]')).toHaveText(`მიზეზი: გეიმინგ ივენთი არ არის ${XSS}`);
    await expect(cards.nth(2).locator('[data-edit]')).toBeVisible();
    // დამალული: ვერც სწორდება
    await expect(cards.nth(3).locator('[data-edit]')).toHaveCount(0);
    await expect(cards.nth(3).locator('[data-manage]')).toHaveCount(0);
    await noXss(page);
    await noOverflow(page);
  });
});

test.describe('ივენთის გვერდი', () => {
  const view = (page) => page.locator('[data-event] [data-view]');
  const acts = (page) => page.locator('[data-event] [data-acts]');
  const books = (page) => page.locator('#report');

  test('სტუმარი ხედავს ივენთს და გამოქვეყნებულ ანგარიშს: ჯამი, სტრიქონები, დოკუმენტები', async ({ page }) => {
    const calls = await mockSupabase(page, { db: viewDb() });
    await page.goto(`/events/view/?id=${E1}`);
    await expect(view(page).locator('[data-title]')).toHaveText(TITLE);
    await expect(page).toHaveTitle(new RegExp(`^${TITLE} — `));
    await expect(view(page).locator('[data-kind]')).toHaveText('ჯემი');
    await expect(view(page).locator('[data-report]')).toHaveText('ღია ანგარიში');
    await expect(view(page).locator('[data-status-note]')).toBeHidden();
    await expect(view(page).locator('[data-place]')).toHaveText('თბილისი, Impact Hub');
    await expect(view(page).locator('[data-organizer]')).toHaveText('GGI');
    await expect(view(page).locator('[data-links] [data-link]')).toHaveAttribute('href', 'https://example.com/jam');
    await expect(view(page).locator('[data-links] [data-link]')).toHaveAttribute('rel', /nofollow/);
    await expect(view(page).locator('[data-by]').getByRole('link', { name: 'გეიმერი' })).toHaveAttribute('href', /\/profile\/\?u=gamer_one$/);
    await expect(view(page).locator('[data-about]')).toContainText('სამდღიანი ჯემი თბილისში');
    await expect(view(page).locator('[data-about] a')).toHaveAttribute('href', 'https://example.com/jam');
    await expect(acts(page).locator('a, button')).toHaveCount(0);

    // ანგარიში: GGI არ ამოწმებს; ჯამი ვალუტების მიხედვით, გაუქმებული სტრიქონი არ ითვლება
    const b = books(page);
    await expect(b).toContainText('GGI მას არ ამოწმებს');
    await expect(b.locator('[data-report-state]')).toBeHidden();
    await expect(b.locator('[data-report-when]')).toContainText('გამოქვეყნდა');
    const gel = b.locator('[data-total="GEL"]');
    await expect(gel.locator('[data-income]')).toHaveText(/^1.?350[.,]75\s₾$/);
    await expect(gel.locator('[data-expense]')).toHaveText(/^800\s₾$/);
    await expect(gel.locator('[data-balance]')).toHaveText(/^550[.,]75\s₾$/);
    await expect(b.locator('[data-total="USD"] [data-balance]')).toHaveText(/^-50\s\$$/);
    const rows = b.locator('[data-lines] tr');
    await expect(rows).toHaveCount(5);
    await expect(rows.nth(0)).toContainText('სპონსორი შპს');
    await expect(rows.nth(0).locator('.amount')).toHaveText(/^\+1.?250[.,]5\s₾$/);
    await expect(rows.nth(1).locator('.amount')).toHaveText(/^−800\s₾$/);
    // დონორი თანხმობის გარეშე: „ანონიმური“
    await expect(rows.nth(2)).toContainText('ანონიმური');
    await expect(rows.nth(3)).toHaveClass(/is-void/);
    await expect(rows.nth(3).locator('[data-void]')).toContainText('ორჯერ ჩაიწერა');
    await expect(rows.nth(4).locator('[data-late]')).toContainText('დაემატა გამოქვეყნების შემდეგ');
    await expect(rows.nth(4)).toContainText(`პრიზი ${XSS}`);
    // დოკუმენტები: სტრიქონთან და საერთო; მოხსნილზე ბმული აღარ არის, მიზეზი ჩანს
    const own = rows.nth(1).locator('[data-doc]');
    await expect(own).toHaveCount(2);
    await expect(own.first().getByRole('link', { name: 'დარბაზის ინვოისი' })).toHaveAttribute('href', `${FAKE_SUPABASE}/storage/v1/object/public/event-docs/${E1}/${D1}.pdf`);
    await expect(own.first()).toContainText('PDF');
    await expect(own.nth(1).locator('a')).toHaveCount(0);
    await expect(own.nth(1).locator('[data-removed]')).toHaveText('მოხსნა გუნდმა: ბარათის ნომერი ჩანდა');
    await expect(b.locator('[data-docs] [data-doc]')).toHaveCount(1);
    await expect(b.locator('[data-docs] a')).toHaveText(`ბანკის ამონაწერი ${XSS}`);
    await expect(b.locator('[data-docs] [data-doc]')).toContainText('ფოტო');
    await expect(b.locator('[data-note]')).toHaveText('ნაშთი შემდეგი ჯემის ფონდში გადავიდა.');
    await expect(b.locator('[data-doc-remove]')).toHaveCount(0);

    // კითხვები იგივე კომენტარების ხეა
    const comments = page.locator('[data-comments]');
    await expect(comments.locator('h2')).toHaveText('კითხვები და კომენტარები');
    await expect(comments.locator(`[data-comment="${C1}"] > .comment-body`)).toHaveText('დარბაზის ქირა რატომ არის ასე ძვირი?');
    await expect(comments.locator('[data-guest]')).toContainText('კითხვის დასასმელად');
    expect(rpc(calls, 'event_comment_list')).toEqual([{ eid: E1 }]);
    expect(writes(calls)).toHaveLength(0);
    await expect(page.locator('body')).not.toContainText('null');
    await noXss(page);
    await noOverflow(page);
  });

  for (const [name, over, state, said] of [
    ['დაჰპირდა, ივენთი წინაა', { starts_on: day(5), ends_on: null }, 'promised', 'დაჰპირდა'],
    ['ვადა ჯერ არ გასულა', { starts_on: day(-10), ends_on: null }, 'due', 'ანგარიში მზადდება'],
    ['ვადა გავიდა', { starts_on: day(-45), ends_on: day(-40) }, 'overdue', 'ანგარიში მოლოდინშია'],
    ['ანგარიშს არ დებს', { open_books: false }, 'none', 'ნებაყოფლობითია'],
  ]) {
    test(`ანგარიში ჯერ არ დევს: ${name}`, async ({ page }) => {
      await mockSupabase(page, { db: viewDb({ 'rpc/event_get': [full({ report_at: null, report_note: null, ...over })], 'rpc/event_report': [], 'rpc/event_doc_list': [] }) });
      await page.goto(`/events/view/?id=${E1}`);
      const st = books(page).locator('[data-report-state]');
      await expect(st).toHaveAttribute('data-report-state', state);
      await expect(st).toContainText(said);
      await expect(books(page).locator('[data-report-body]')).toBeHidden();
      if (state === 'none') await expect(view(page).locator('[data-report]')).toHaveCount(0);
      else await expect(view(page).locator('[data-report]')).toHaveAttribute('data-report', state);
    });
  }

  test('ვერ მოიძებნა: არასწორი ნომერი, არარსებული ივენთი და ჩატვირთვის შეცდომა', async ({ page }) => {
    const calls = await mockSupabase(page, { db: viewDb({ 'rpc/event_get': [] }) });
    await page.goto('/events/view/?id=not-a-uuid');
    await expect(page.locator('[data-event] [data-state]')).toHaveText('ივენთი ვერ მოიძებნა.');
    expect(rpc(calls, 'event_get')).toHaveLength(0);
    await page.goto(`/events/view/?id=${E1}`);
    await expect(page.locator('[data-event] [data-state]')).toContainText('ივენთი ვერ მოიძებნა: შეიძლება წაიშალა');
    await expect(view(page)).toBeHidden();
    await expect(books(page)).toBeHidden();
    await expect(page.locator('[data-comments]')).toBeHidden();

    await page.unrouteAll();
    await mockSupabase(page, { db: viewDb(), fail: { 'rpc/event_get': { status: 500, message: 'boom' } } });
    await page.goto(`/events/view/?id=${E1}`);
    await expect(page.locator('[data-event] [data-state]')).toHaveText('ივენთი ვერ ჩაიტვირთა. სცადე გვერდის განახლება.');
  });

  test('ორგანიზატორი განხილვაში მყოფ ივენთზე: შენიშვნა, შესწორება, წაშლა ორი დაჭერით; კითხვები დაკეტილია', async ({ page }) => {
    const calls = await mockSupabase(page, { signedIn: true, db: viewDb({
      'rpc/event_get': [full({ status: 'pending', mine: true, report_at: null, report_note: null, starts_on: day(20), ends_on: null })],
      'rpc/event_report': [], 'rpc/event_doc_list': [], 'rpc/delete_event': true, 'rpc/event_list': [],
    }) });
    await page.goto(`/events/view/?id=${E1}`);
    await expect(view(page).locator('[data-status-note]')).toContainText('ივენთი განხილვაშია');
    await expect(acts(page).locator('[data-manage]')).toHaveCount(0);
    await expect(acts(page).locator('[data-edit]')).toHaveAttribute('href', new RegExp(`/events/new/\\?edit=${E1}$`));
    await expect(page.locator('[data-comments]')).toBeHidden();
    expect(rpc(calls, 'event_comment_list')).toHaveLength(0);
    const del = acts(page).locator('[data-delete]');
    await del.click();
    await expect(del).toHaveText('ნამდვილად წაიშალოს?');
    expect(rpc(calls, 'delete_event')).toHaveLength(0);
    await del.click();
    await page.waitForURL(/\/events\/$/);
    expect(rpc(calls, 'delete_event')).toEqual([{ eid: E1 }]);
  });

  test('ორგანიზატორი გამოქვეყნებულ ივენთზე: ანგარიშის ბმული; უარყოფილზე და დამალულზე მიზეზი ჩანს', async ({ page }) => {
    await mockSupabase(page, { signedIn: true, db: viewDb({ 'rpc/event_get': [full({ mine: true })] }) });
    await page.goto(`/events/view/?id=${E1}`);
    await expect(acts(page).locator('[data-manage]')).toHaveText('ანგარიშის მართვა');
    await expect(acts(page).locator('[data-manage]')).toHaveAttribute('href', new RegExp(`/events/manage/\\?id=${E1}$`));
    await expect(acts(page).locator('[data-delete]')).toHaveCount(0);
    // ორგანიზატორი გუნდის ღილაკებს ვერ ხედავს
    await expect(acts(page).locator('[data-hide], [data-approve], [data-reject], [data-restore]')).toHaveCount(0);

    await page.unrouteAll();
    await mockSupabase(page, { signedIn: true, db: viewDb({ 'rpc/event_get': [full({ mine: true, status: 'hidden', status_reason: `რეკლამაა ${XSS}` })] }) });
    await page.goto(`/events/view/?id=${E1}`);
    await expect(view(page).locator('[data-status-note]')).toHaveText(`ივენთი დამალულია და სხვებს არ უჩანს. მიზეზი: რეკლამაა ${XSS}`);
    await expect(acts(page).locator('[data-edit], [data-manage], [data-delete]')).toHaveCount(0);
    await expect(page.locator('[data-comments]')).toBeHidden();
    await noXss(page);
  });

  test('ადმინი აქვეყნებს და უარყოფს განხილვაში მყოფ ივენთს', async ({ page }) => {
    const pending = full({ status: 'pending', report_at: null, report_note: null });
    const calls = await mockSupabase(page, { signedIn: true, db: viewDb({ 'rpc/my_rank': 2, 'rpc/event_get': [pending], 'rpc/event_report': [], 'rpc/event_doc_list': [] }) });
    await page.goto(`/events/view/?id=${E1}`);
    // უარყოფა მიზეზის გარეშე არ იგზავნება
    await acts(page).locator('[data-reject]').click();
    const form = view(page).locator('[data-reason-form]');
    await form.locator('input').fill('აა');
    await form.getByRole('button', { name: 'უარყოფა' }).click();
    await expect(form.locator('.msg')).toContainText('დაწერე მიზეზი');
    expect(rpc(calls, 'decide_event')).toHaveLength(0);
    await form.locator('input').fill('  გეიმინგ ივენთი არ არის  ');
    await form.getByRole('button', { name: 'უარყოფა' }).click();
    await expect.poll(() => rpc(calls, 'decide_event')).toEqual([{ eid: E1, p_status: 'rejected', reason: 'გეიმინგ ივენთი არ არის' }]);
    await acts(page).locator('[data-approve]').click();
    await expect.poll(() => rpc(calls, 'decide_event')).toHaveLength(2);
    expect(rpc(calls, 'decide_event')[1]).toEqual({ eid: E1, p_status: 'published', reason: null });
  });

  test('ადმინი მალავს გამოქვეყნებულს მიზეზით და აბრუნებს დამალულს; ბაზის უარი ჩანს', async ({ page }) => {
    const calls = await mockSupabase(page, { signedIn: true, db: viewDb({ 'rpc/my_rank': 2 }) });
    await page.goto(`/events/view/?id=${E1}`);
    await expect(acts(page).locator('[data-approve], [data-reject], [data-restore]')).toHaveCount(0);
    await acts(page).locator('[data-hide]').click();
    await view(page).locator('[data-reason-form] input').fill('რეკლამაა, ივენთი არ არის');
    await view(page).locator('[data-reason-form]').getByRole('button', { name: 'დამალვა' }).click();
    await expect.poll(() => rpc(calls, 'decide_event')).toEqual([{ eid: E1, p_status: 'hidden', reason: 'რეკლამაა, ივენთი არ არის' }]);

    await page.unrouteAll();
    const again = await mockSupabase(page, { signedIn: true, db: viewDb({ 'rpc/my_rank': 2, 'rpc/event_get': [full({ status: 'hidden', status_reason: 'რეკლამა' })] }),
      fail: { 'rpc/decide_event': { status: 400, message: 'bad decision' } } });
    await page.goto(`/events/view/?id=${E1}`);
    await acts(page).locator('[data-restore]').click();
    await expect(view(page).locator('[data-msg]')).toHaveText('ეს გადაწყვეტილება ამ ივენთზე არ მუშაობს. განაახლე გვერდი.');
    expect(rpc(again, 'decide_event')).toEqual([{ eid: E1, p_status: 'published', reason: null }]);
  });

  test('მოდერატორი ხსნის დოკუმენტს: ჯერ ფაილი იშლება, მერე ჩანაწერი ინიშნება მიზეზით', async ({ page }) => {
    const calls = await mockSupabase(page, { signedIn: true, db: viewDb({ 'rpc/my_rank': 1 }) });
    await page.goto(`/events/view/?id=${E1}`);
    // მოდერატორი ივენთს ვერ მალავს, დოკუმენტს კი ხსნის; მოხსნილზე ღილაკი აღარ არის
    await expect(acts(page).locator('[data-hide]')).toHaveCount(0);
    await expect(books(page).locator('[data-doc-remove]')).toHaveCount(2);
    await books(page).locator(`[data-doc="${D1}"] [data-doc-remove]`).click();
    const form = books(page).locator('[data-reason-form]');
    await form.locator('input').fill(REASON);
    await form.getByRole('button', { name: 'მოხსნა' }).click();
    await expect.poll(() => rpc(calls, 'remove_event_doc')).toEqual([{ did: D1, reason: REASON }]);
    const order = writes(calls).map((c) => c.storage || c.table);
    expect(order).toEqual(['remove', 'rpc/remove_event_doc']);
    expect(stored(calls, 'remove')[0]).toMatchObject({ method: 'DELETE', path: 'event-docs', body: { prefixes: [`${E1}/${D1}.pdf`] } });
  });

  test('ფაილი ვერ წაიშალა: ჩანაწერი არ იცვლება და შეცდომა ჩანს', async ({ page }) => {
    const calls = await mockSupabase(page, { signedIn: true, db: viewDb({ 'rpc/my_rank': 1 }), fail: { 'storage/remove': { status: 403, message: 'new row violates row-level security policy' } } });
    await page.goto(`/events/view/?id=${E1}`);
    await books(page).locator(`[data-doc="${D2}"] [data-doc-remove]`).click();
    const form = books(page).locator('[data-reason-form]');
    await form.locator('input').fill(REASON);
    await form.getByRole('button', { name: 'მოხსნა' }).click();
    await expect(form.locator('.msg')).toHaveText('ჯერ ფაილი უნდა წაიშალოს. სცადე თავიდან.');
    expect(rpc(calls, 'remove_event_doc')).toHaveLength(0);
  });

  test('წევრი სვამს კითხვას და პასუხობს: მიდის add_event_comment', async ({ page }) => {
    const calls = await mockSupabase(page, { signedIn: true, db: viewDb({ 'rpc/add_event_comment': 'dddddddd-0000-4000-8000-0000000000c9' }) });
    await page.goto(`/events/view/?id=${E1}`);
    await page.locator('#comment-body').fill('  ნაშთი სად წავიდა?  ');
    await page.getByRole('button', { name: 'დაწერა' }).click();
    await expect.poll(() => rpc(calls, 'add_event_comment')).toEqual([{ eid: E1, p_body: 'ნაშთი სად წავიდა?', p_parent: null }]);
    const c = page.locator(`[data-comment="${C1}"]`);
    await c.locator(':scope > .comment-acts [data-reply]').click();
    await c.locator('[data-reply-form] textarea').fill('ფასი ბაზრისაა');
    await c.locator('[data-reply-form]').getByRole('button', { name: 'პასუხი' }).click();
    await expect.poll(() => rpc(calls, 'add_event_comment')).toHaveLength(2);
    expect(rpc(calls, 'add_event_comment')[1]).toEqual({ eid: E1, p_body: 'ფასი ბაზრისაა', p_parent: C1 });
    expect(rpc(calls, 'add_comment')).toHaveLength(0);
  });

  test('მონახაზს ორგანიზატორი ხედავს გამოქვეყნებამდე, მონიშნულს „მონახაზად“', async ({ page }) => {
    await mockSupabase(page, { signedIn: true, db: viewDb({ 'rpc/event_get': [draft()], 'rpc/event_report': [line()], 'rpc/event_doc_list': [] }) });
    await page.goto(`/events/view/?id=${E1}`);
    await expect(books(page).locator('[data-report-state]')).toHaveAttribute('data-report-state', 'draft');
    await expect(books(page).locator('[data-report-state]')).toContainText('მონახაზი');
    await expect(books(page).locator('[data-lines] tr')).toHaveCount(1);
    await expect(acts(page).locator('[data-manage]')).toHaveText('ანგარიშის შევსება');
  });
});

test.describe('ივენთის დამატება', () => {
  const form = (page) => page.locator('[data-event-form] [data-form]');
  const fillAll = async (page, over = {}) => {
    const f = { kind: 'jam', title: TITLE, organizer: 'GGI', starts: day(20), ends: day(22), place: 'თბილისი, Impact Hub', about: ABOUT, link: 'https://example.com/jam', ...over };
    await page.locator('#event-kind').selectOption(f.kind);
    await page.locator('#event-title').fill(f.title);
    await page.locator('#event-organizer').fill(f.organizer);
    await page.locator('#event-starts').fill(f.starts);
    await page.locator('#event-ends').fill(f.ends);
    await page.locator('#event-place').fill(f.place);
    await page.locator('#event-about').fill(f.about);
    await page.locator('#event-link').fill(f.link);
  };

  test('სტუმარს ფორმა არ უჩანს', async ({ page }) => {
    const calls = await mockSupabase(page, {});
    await page.goto('/events/new/');
    await expect(page.locator('[data-event-form] [data-guest]')).toContainText('შედი ანგარიშში');
    await expect(form(page)).toBeHidden();
    expect(writes(calls)).toHaveLength(0);
  });

  test('წევრი ამატებს ივენთს: შეცდომა ჩანს გაგზავნამდე, სწორი ფორმა მიდის submit_event-ით', async ({ page }) => {
    const calls = await mockSupabase(page, { signedIn: true, db: { 'rpc/submit_event': E2, 'rpc/event_get': [full({ id: E2, status: 'pending', mine: true })], 'rpc/event_report': [], 'rpc/event_doc_list': [], 'rpc/my_rank': 0, profile_stats: [profile()] } });
    await page.goto('/events/new/');
    await expect(form(page)).toBeVisible();
    await expect(page.locator('#event-kind option')).toHaveText(['ჯემი', 'მითაფი', 'ტურნირი', 'კონფერენცია', 'სხვა']);
    // დასრულება დაწყებაზე ადრე: ბაზამდე არ მიდის
    await fillAll(page, { ends: day(10) });
    await page.locator('[data-submit]').click();
    await expect(form(page).locator('[data-msg]')).not.toBeEmpty();
    await expect(form(page).locator('[data-msg]')).toHaveClass(/err/);
    expect(rpc(calls, 'submit_event')).toHaveLength(0);

    await fillAll(page, { title: `  ${TITLE}  ` });
    await form(page).locator('input[name="openBooks"]').check();
    await page.locator('[data-submit]').click();
    await page.waitForURL(new RegExp(`/events/view/\\?id=${E2}$`));
    expect(rpc(calls, 'submit_event')).toEqual([{
      p_kind: 'jam', p_title: TITLE, p_organizer: 'GGI', p_starts: day(20), p_ends: day(22), p_place: 'თბილისი, Impact Hub',
      p_about: ABOUT, p_link: 'https://example.com/jam', p_open_books: true,
    }]);
    await noOverflow(page);
  });

  test('ბაზის უარი ჩანს და ფორმა რჩება', async ({ page }) => {
    const calls = await mockSupabase(page, { signedIn: true, db: { profile_stats: [profile()] }, fail: { 'rpc/submit_event': { status: 400, message: 'too many events' } } });
    await page.goto('/events/new/');
    await fillAll(page, { ends: '', link: '' });
    await page.locator('[data-submit]').click();
    await expect(form(page).locator('[data-msg]')).toContainText('განხილვაში უკვე 3 ივენთი გაქვს');
    await expect(page.locator('[data-submit]')).toBeEnabled();
    await expect(page.locator('#event-title')).toHaveValue(TITLE);
    expect(rpc(calls, 'submit_event')[0]).toMatchObject({ p_ends: null, p_link: null, p_open_books: false });
  });

  test('შესწორება: ფორმა ივსება ივენთით და მიდის edit_event; დაპირება გამოქვეყნებულზე უკან არ მიდის', async ({ page }) => {
    const calls = await mockSupabase(page, { signedIn: true, db: { 'rpc/event_get': [full({ mine: true, report_at: null, starts_on: day(20), ends_on: day(22) })], 'rpc/edit_event': null,
      'rpc/event_report': [], 'rpc/event_doc_list': [], 'rpc/event_comment_list': [], 'rpc/my_rank': 0, profile_stats: [profile()] } });
    await page.goto(`/events/new/?edit=${E1}`);
    await expect(page.locator('[data-heading]')).toHaveText('ივენთის შესწორება');
    await expect(page.locator('#event-title')).toHaveValue(TITLE);
    await expect(page.locator('#event-about')).toHaveValue(ABOUT);
    await expect(page.locator('#event-starts')).toHaveValue(day(20));
    await expect(form(page).locator('input[name="openBooks"]')).toBeChecked();
    await expect(form(page).locator('input[name="openBooks"]')).toBeDisabled();
    await expect(page.locator('[data-cancel]')).toHaveAttribute('href', new RegExp(`/events/view/\\?id=${E1}$`));
    await page.locator('#event-place').fill('ბათუმი, ტექნოპარკი');
    await page.locator('[data-submit]').click();
    await page.waitForURL(new RegExp(`/events/view/\\?id=${E1}$`));
    expect(rpc(calls, 'edit_event')).toEqual([{
      eid: E1, p_kind: 'jam', p_title: TITLE, p_organizer: 'GGI', p_starts: day(20), p_ends: day(22), p_place: 'ბათუმი, ტექნოპარკი',
      p_about: ABOUT, p_link: 'https://example.com/jam', p_open_books: true,
    }]);
    expect(rpc(calls, 'submit_event')).toHaveLength(0);
  });

  test('სხვისი და დამალული ივენთი არ სწორდება', async ({ page }) => {
    await mockSupabase(page, { signedIn: true, db: { 'rpc/event_get': [full({ mine: false })], profile_stats: [profile()] } });
    await page.goto(`/events/new/?edit=${E1}`);
    await expect(page.locator('[data-event-form] [data-state]')).toHaveText('ეს ივენთი ვერ მოიძებნა ან შენი არ არის.');
    await expect(form(page)).toBeHidden();

    await page.unrouteAll();
    await mockSupabase(page, { signedIn: true, db: { 'rpc/event_get': [full({ mine: true, status: 'hidden', status_reason: 'რეკლამა' })], profile_stats: [profile()] } });
    await page.goto(`/events/new/?edit=${E1}`);
    await expect(page.locator('[data-event-form] [data-state]')).toContainText('დამალულია (რეკლამა)');
    await expect(form(page)).toBeHidden();
  });
});

test.describe('ანგარიშის შევსება', () => {
  const body = (page) => page.locator('[data-manage] [data-body]');
  const state = (page) => page.locator('[data-manage] [data-state]');
  const lineForm = (page) => page.locator('[data-line-form]');
  const docForm = (page) => page.locator('[data-doc-form]');

  test('სტუმარი, სხვისი ივენთი და განხილვაში მყოფი ივენთი: ფორმა არ ჩანს', async ({ page }) => {
    await mockSupabase(page, { db: manageDb() });
    await page.goto(`/events/manage/?id=${E1}`);
    await expect(page.locator('[data-manage] [data-guest]')).toContainText('შედი ანგარიშში');
    await expect(body(page)).toBeHidden();

    await page.unrouteAll();
    await mockSupabase(page, { signedIn: true, db: manageDb({ 'rpc/event_get': [full({ mine: false })] }) });
    await page.goto(`/events/manage/?id=${E1}`);
    await expect(state(page)).toHaveText('ეს ივენთი ვერ მოიძებნა ან შენი არ არის.');
    await expect(body(page)).toBeHidden();

    await page.unrouteAll();
    await mockSupabase(page, { signedIn: true, db: manageDb({ 'rpc/event_get': [draft({ status: 'pending' })] }) });
    await page.goto(`/events/manage/?id=${E1}`);
    await expect(state(page)).toContainText('ივენთი ჯერ განხილვაშია');
    await expect(body(page)).toBeHidden();
  });

  test('მონახაზი: სტრიქონის დამატება; ცარიელი ანგარიში არ ქვეყნდება', async ({ page }) => {
    const calls = await mockSupabase(page, { signedIn: true, db: manageDb({ 'rpc/add_event_line': 7 }) });
    await page.goto(`/events/manage/?id=${E1}`);
    await expect(body(page).locator('[data-title]')).toHaveText(TITLE);
    await expect(body(page).locator('[data-title]')).toHaveAttribute('href', new RegExp(`/events/view/\\?id=${E1}$`));
    await expect(body(page).locator('[data-phase]')).toHaveAttribute('data-phase', 'draft');
    await expect(body(page).locator('[data-phase]')).toContainText('მონახაზი');
    await expect(body(page).locator('[data-no-lines]')).toBeVisible();
    await expect(body(page).locator('[data-publish]')).toBeDisabled();
    // თარიღად ივენთის ბოლო დღე დგას
    await expect(page.locator('#line-date')).toHaveValue(day(-18));

    // არასწორი თანხა ბაზამდე არ მიდის
    await page.locator('#line-amount').fill('12,345');
    await page.locator('#line-purpose').fill('დარბაზის ქირა');
    await lineForm(page).getByRole('button', { name: 'დამატება' }).click();
    await expect(lineForm(page).locator('[data-line-form-msg]')).toContainText('თანხა უნდა იყოს დადებითი რიცხვი');
    expect(rpc(calls, 'add_event_line')).toHaveLength(0);

    await page.locator('#line-type').selectOption('expense');
    await page.locator('#line-amount').fill('1 250,50');
    await page.locator('#line-currency').selectOption('USD');
    await page.locator('#line-party').fill('  Impact Hub ');
    await lineForm(page).getByRole('button', { name: 'დამატება' }).click();
    await expect(lineForm(page).locator('[data-line-form-msg]')).toHaveText('დაემატა.');
    expect(rpc(calls, 'add_event_line')).toEqual([{ eid: E1, p_type: 'expense', p_amount: 1250.5, p_currency: 'USD', p_party: 'Impact Hub', p_purpose: 'დარბაზის ქირა', p_date: day(-18) }]);
    // ტიპი, ვალუტა და თარიღი რჩება შემდეგი სტრიქონისთვის
    await expect(page.locator('#line-amount')).toHaveValue('');
    await expect(page.locator('#line-type')).toHaveValue('expense');
    await expect(page.locator('#line-currency')).toHaveValue('USD');
    await noOverflow(page);
  });

  test('მონახაზი: სტრიქონი იშლება ორი დაჭერით, ანგარიში ქვეყნდება ორი დაჭერით', async ({ page }) => {
    const calls = await mockSupabase(page, { signedIn: true, db: manageDb({
      'rpc/event_report': [line(), line({ id: 2, type: 'expense', amount: 800, purpose: 'დარბაზის ქირა' })], 'rpc/event_doc_list': [doc()],
      'rpc/drop_event_line': true, 'rpc/publish_event_report': 'ok',
    }) });
    await page.goto(`/events/manage/?id=${E1}`);
    const rows = body(page).locator('[data-lines] tr');
    await expect(rows).toHaveCount(2);
    await expect(body(page).locator('[data-total="GEL"] [data-balance]')).toHaveText(/^450[.,]5\s₾$/);
    await expect(rows.nth(1)).toContainText('დოკუმენტი: 1');
    await expect(rows.locator('[data-void]')).toHaveCount(0);
    const drop = rows.first().locator('[data-drop]');
    await drop.click();
    expect(rpc(calls, 'drop_event_line')).toHaveLength(0);
    await drop.click();
    await expect.poll(() => rpc(calls, 'drop_event_line')).toEqual([{ lid: 1 }]);

    await page.locator('#report-note').fill('  ნაშთი შემდეგ ჯემზე გადადის  ');
    const pub = body(page).locator('[data-publish]');
    await expect(pub).toHaveText('ანგარიშის გამოქვეყნება');
    await pub.click();
    await expect(pub).toHaveText('ნამდვილად გამოქვეყნდეს?');
    expect(rpc(calls, 'publish_event_report')).toHaveLength(0);
    await pub.click();
    await expect(body(page).locator('[data-publish-msg]')).toHaveText('ანგარიში გამოქვეყნდა.');
    expect(rpc(calls, 'publish_event_report')).toEqual([{ eid: E1, p_note: 'ნაშთი შემდეგ ჯემზე გადადის' }]);
  });

  test('ივენთის დაწყებამდე ანგარიში არ ქვეყნდება; ბაზის უარი სტრიქონის წაშლაზე ჩანს', async ({ page }) => {
    const calls = await mockSupabase(page, { signedIn: true, db: manageDb({ 'rpc/event_get': [draft({ starts_on: day(5), ends_on: null })], 'rpc/event_report': [line({ on_date: day(-1) })] }),
      fail: { 'rpc/drop_event_line': { status: 400, message: 'has docs' } } });
    await page.goto(`/events/manage/?id=${E1}`);
    await expect(body(page).locator('[data-publish]')).toBeDisabled();
    await expect(body(page).locator('[data-publish-hint]')).toContainText('ივენთის დაწყებამდე ვერ გამოქვეყნდება');
    await expect(page.locator('#line-date')).toHaveValue(today());
    await twice(body(page).locator('[data-lines] [data-drop]'));
    await expect(body(page).locator('[data-line-msg]')).toHaveText('ამ სტრიქონს დოკუმენტი აქვს მიბმული. ჯერ დოკუმენტი წაშალე.');
    expect(rpc(calls, 'publish_event_report')).toHaveLength(0);
  });

  test('დოკუმენტის ატვირთვა: ფაილი მიდის ყუთში შემთხვევითი სახელით, მერე რეგისტრირდება', async ({ page }) => {
    const calls = await mockSupabase(page, { signedIn: true, db: manageDb({ 'rpc/event_report': [line({ id: 2, type: 'expense', amount: 800, purpose: 'დარბაზის ქირა' })], 'rpc/add_event_doc': D1 }) });
    await page.goto(`/events/manage/?id=${E1}`);
    await expect(body(page)).toContainText('ატვირთვამდე დაფარე პირადი მონაცემები');
    await expect(page.locator('#doc-file')).toHaveAttribute('accept', 'image/jpeg,image/png,image/webp,application/pdf');
    await expect(page.locator('#doc-line option')).toHaveCount(2);
    // არასწორი ტიპი ყუთამდე არ მიდის
    await page.locator('#doc-file').setInputFiles({ name: 'report.docx', mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', buffer: Buffer.from('x') });
    await page.locator('#doc-label').fill('დარბაზის ინვოისი');
    await docForm(page).locator('input[name="redacted"]').check();
    await docForm(page).getByRole('button', { name: 'ატვირთვა' }).click();
    await expect(docForm(page).locator('[data-doc-form-msg]')).toHaveText('ატვირთე ფოტო (JPG, PNG, WebP) ან PDF.');
    expect(writes(calls)).toHaveLength(0);

    // დაუდასტურებლად („პირადი მონაცემები დაფარულია“) არ იგზავნება
    await page.locator('#doc-file').setInputFiles(pdf('ჩემი პირადი ამონაწერი.pdf'));
    await docForm(page).locator('input[name="redacted"]').uncheck();
    await docForm(page).getByRole('button', { name: 'ატვირთვა' }).click();
    expect(writes(calls)).toHaveLength(0);

    await docForm(page).locator('input[name="redacted"]').check();
    await page.locator('#doc-line').selectOption('2');
    await docForm(page).getByRole('button', { name: 'ატვირთვა' }).click();
    await expect(docForm(page).locator('[data-doc-form-msg]')).toHaveText('აიტვირთა.');
    const up = stored(calls, 'upload');
    expect(up).toHaveLength(1);
    // ორიგინალი სახელი არსად მიდის: ბილიკი = <ივენთი>/<შემთხვევითი ნომერი>.pdf
    expect(up[0].path).toMatch(new RegExp(`^event-docs/${E1}/[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\\.pdf$`));
    expect(rpc(calls, 'add_event_doc')).toEqual([{ eid: E1, p_line: 2, p_path: up[0].path.replace('event-docs/', ''), p_label: 'დარბაზის ინვოისი' }]);
    expect(writes(calls).map((c) => c.storage || c.table)).toEqual(['upload', 'rpc/add_event_doc']);
    // ფორმა სუფთავდება
    await expect(page.locator('#doc-label')).toHaveValue('');
    await expect(docForm(page).locator('input[name="redacted"]')).not.toBeChecked();
  });

  test('ატვირთვის უარი ჩანს; თუ რეგისტრაცია ვერ მოხერხდა, ფაილი ყუთიდან იშლება', async ({ page }) => {
    const calls = await mockSupabase(page, { signedIn: true, db: manageDb(), fail: { 'storage/upload': { status: 403, message: 'new row violates row-level security policy' } } });
    await page.goto(`/events/manage/?id=${E1}`);
    await page.locator('#doc-file').setInputFiles(pdf());
    await page.locator('#doc-label').fill('ბანკის ამონაწერი');
    await docForm(page).locator('input[name="redacted"]').check();
    await docForm(page).getByRole('button', { name: 'ატვირთვა' }).click();
    await expect(docForm(page).locator('[data-doc-form-msg]')).toContainText('ატვირთვა ვერ მოხერხდა');
    expect(rpc(calls, 'add_event_doc')).toHaveLength(0);

    await page.unrouteAll();
    const again = await mockSupabase(page, { signedIn: true, db: manageDb(), fail: { 'rpc/add_event_doc': { status: 400, message: 'too many docs' } } });
    await page.goto(`/events/manage/?id=${E1}`);
    await page.locator('#doc-file').setInputFiles(pdf());
    await page.locator('#doc-label').fill('ბანკის ამონაწერი');
    await docForm(page).locator('input[name="redacted"]').check();
    await docForm(page).getByRole('button', { name: 'ატვირთვა' }).click();
    await expect(docForm(page).locator('[data-doc-form-msg]')).toHaveText('ერთ ანგარიშში მაქსიმუმ 100 დოკუმენტია.');
    const up = stored(again, 'upload');
    expect(up).toHaveLength(1);
    expect(stored(again, 'remove')).toHaveLength(1);
    expect(stored(again, 'remove')[0].body).toEqual({ prefixes: [up[0].path.replace('event-docs/', '')] });
  });

  test('მონახაზის დოკუმენტი იშლება: ჯერ ჩანაწერი, მერე ფაილი', async ({ page }) => {
    const path = `${E1}/${D1}.pdf`;
    const calls = await mockSupabase(page, { signedIn: true, db: manageDb({ 'rpc/event_doc_list': [doc({ line_id: null }), doc({ id: D3, path: null, status: 'removed', removed_reason: 'ბარათის ნომერი ჩანდა', line_id: null })], 'rpc/drop_event_doc': path }) });
    await page.goto(`/events/manage/?id=${E1}`);
    const items = body(page).locator('[data-docs] [data-doc]');
    await expect(items).toHaveCount(2);
    await expect(items.first().locator('a')).toHaveAttribute('href', `${FAKE_SUPABASE}/storage/v1/object/public/event-docs/${path}`);
    await expect(items.first()).toContainText('მთელი ანგარიში');
    await expect(items.nth(1)).toContainText('მოხსნა გუნდმა: ბარათის ნომერი ჩანდა');
    await expect(items.nth(1).locator('[data-doc-drop]')).toHaveCount(0);
    await twice(items.first().locator('[data-doc-drop]'));
    await expect.poll(() => stored(calls, 'remove')).toHaveLength(1);
    expect(rpc(calls, 'drop_event_doc')).toEqual([{ did: D1 }]);
    expect(stored(calls, 'remove')[0].body).toEqual({ prefixes: [path] });
    expect(writes(calls).map((c) => c.storage || c.table)).toEqual(['rpc/drop_event_doc', 'remove']);
  });

  test('გამოქვეყნებული ანგარიში: სტრიქონი არ იშლება, უქმდება მიზეზით; შენიშვნა ინახება ერთი დაჭერით', async ({ page }) => {
    const calls = await mockSupabase(page, { signedIn: true, db: manageDb({
      'rpc/event_get': [full({ mine: true })], 'rpc/event_report': LINES, 'rpc/event_doc_list': DOCS, 'rpc/publish_event_report': 'updated',
    }) });
    await page.goto(`/events/manage/?id=${E1}`);
    await expect(body(page).locator('[data-phase]')).toHaveAttribute('data-phase', 'published');
    await expect(body(page).locator('[data-phase]')).toContainText('სტრიქონი აღარ იშლება');
    const rows = body(page).locator('[data-lines] tr');
    await expect(rows).toHaveCount(5);
    await expect(rows.locator('[data-drop]')).toHaveCount(0);
    await expect(body(page).locator('[data-doc-drop]')).toHaveCount(0);
    // გაუქმებულ სტრიქონზე ღილაკი აღარ არის და დოკუმენტის სიაშიც არ ჩანს
    await expect(rows.nth(3).locator('[data-void]')).toHaveCount(0);
    await expect(rows.nth(3).locator('[data-voided]')).toHaveText('გაუქმდა: ორჯერ ჩაიწერა');
    await expect(page.locator('#doc-line option')).toHaveCount(5);
    await expect(page.locator('#report-note')).toHaveValue('ნაშთი შემდეგი ჯემის ფონდში გადავიდა.');

    await rows.nth(1).locator('[data-void]').click();
    const form = body(page).locator('[data-reason-form]');
    await form.locator('input').fill('აა');
    await form.getByRole('button', { name: 'გააუქმე სტრიქონი' }).click();
    await expect(form.locator('.msg')).toContainText('დაწერე მიზეზი');
    await form.locator('input').fill('თანხა არასწორად ჩაიწერა');
    await form.getByRole('button', { name: 'გააუქმე სტრიქონი' }).click();
    await expect.poll(() => rpc(calls, 'void_event_line')).toEqual([{ lid: 2, reason: 'თანხა არასწორად ჩაიწერა' }]);

    const save = body(page).locator('[data-publish]');
    await expect(save).toHaveText('შენიშვნის შენახვა');
    await page.locator('#report-note').fill('ნაშთი დაბრუნდა სპონსორთან');
    await save.click();
    await expect(body(page).locator('[data-publish-msg]')).toHaveText('შენიშვნა შეინახა.');
    expect(rpc(calls, 'publish_event_report')).toEqual([{ eid: E1, p_note: 'ნაშთი დაბრუნდა სპონსორთან' }]);
    await noXss(page);
    await noOverflow(page);
  });
});

test.describe('ივენთები გუნდის გვერდზე', () => {
  // staff_events-ის სტრიქონი
  const queued = (over = {}) => ({
    id: E1, kind: 'jam', title: TITLE, organizer: 'GGI', starts_on: day(20), ends_on: day(22), place: 'თბილისი', about: ABOUT, link: 'https://example.com/jam',
    open_books: true, status: 'pending', status_reason: null, username: 'gamer_one', display_name: 'გეიმერი', created_at: '2026-10-01T10:00:00Z', ...over,
  });
  const adminDb = (rank, over = {}) => ({
    'rpc/my_rank': rank, profile_stats: [profile()], reviews: [], game_claims: [], mod_log: [], 'rpc/staff_users': [], 'rpc/staff_playtests': [], 'rpc/staff_rewards': [],
    'rpc/staff_content': [], 'rpc/staff_events': [queued(), queued({ id: E2, title: `დამალული ივენთი ${XSS}`, status: 'hidden', status_reason: 'რეკლამა', open_books: false })], ...over,
  });
  const box = (page) => page.locator('#events');

  test('ადმინი ხედავს რიგს და აქვეყნებს, უარყოფს მიზეზით, აბრუნებს დამალულს', async ({ page }) => {
    const calls = await mockSupabase(page, { signedIn: true, db: adminDb(2) });
    await page.goto('/admin/#events');
    const items = box(page).locator('[data-event-item]');
    await expect(items).toHaveCount(2);
    const first = items.first();
    await expect(first).toHaveAttribute('data-status', 'pending');
    await expect(first.getByRole('link', { name: TITLE })).toHaveAttribute('href', new RegExp(`/events/view/\\?id=${E1}$`));
    await expect(first.getByRole('link', { name: 'გეიმერი' })).toHaveAttribute('href', /\/profile\/\?u=gamer_one$/);
    await expect(first).toContainText('ანგარიშს დაჰპირდა');
    await expect(first).toContainText('სამდღიანი ჯემი თბილისში');
    await expect(items.nth(1)).toContainText('დამალვის მიზეზი: რეკლამა');

    // უარყოფა მიზეზის გარეშე არ იგზავნება
    await first.locator('[data-reject]').click();
    await expect(first.locator('.msg')).toContainText('მიზეზი');
    expect(rpc(calls, 'decide_event')).toHaveLength(0);
    await first.locator('input').fill('გეიმინგ ივენთი არ არის');
    await first.locator('[data-reject]').click();
    await expect.poll(() => rpc(calls, 'decide_event')).toEqual([{ eid: E1, p_status: 'rejected', reason: 'გეიმინგ ივენთი არ არის' }]);
    await box(page).locator('[data-event-item]').first().locator('[data-approve]').click();
    await expect.poll(() => rpc(calls, 'decide_event')).toHaveLength(2);
    expect(rpc(calls, 'decide_event')[1]).toEqual({ eid: E1, p_status: 'published', reason: null });
    await box(page).locator('[data-event-item]').nth(1).locator('[data-restore]').click();
    await expect.poll(() => rpc(calls, 'decide_event')).toHaveLength(3);
    expect(rpc(calls, 'decide_event')[2]).toEqual({ eid: E2, p_status: 'published', reason: null });
    await noXss(page);
    await noOverflow(page);
  });

  test('მოდერატორს ივენთების რიგი არ უჩანს; ცარიელი რიგი ადმინთან', async ({ page }) => {
    const calls = await mockSupabase(page, { signedIn: true, db: adminDb(1) });
    await page.goto('/admin/#events');
    await expect(page.locator('#dashboard')).toBeVisible(); // ადმინის ხედი მოდერატორს დეშბორდზე აბრუნებს
    await expect(box(page)).toBeHidden();
    await expect(page.getByRole('navigation', { name: 'გუნდის მენიუ' }).getByRole('link', { name: 'ივენთები' })).toHaveCount(0);
    expect(rpc(calls, 'staff_events')).toHaveLength(0);

    await page.unrouteAll();
    await mockSupabase(page, { signedIn: true, db: adminDb(2, { 'rpc/staff_events': [] }) });
    await page.reload(); // იგივე მისამართი # ნაწილით თავიდან არ იტვირთება
    await expect(box(page)).toContainText('გადასაწყვეტი და დამალული ივენთი არ არის.');
  });

  test('ივენთის კომენტარი რიგში ივენთის გვერდზე მიდის, ჟურნალში ივენთის სახელი ჩანს', async ({ page }) => {
    await mockSupabase(page, { signedIn: true, db: adminDb(2, {
      'rpc/staff_events': [],
      'rpc/staff_content': [{ kind: 'comment', post_id: null, event_id: E1, comment_id: C1, title: TITLE, excerpt: 'იყიდეთ იაფი გასაღებები', username: 'spam_er', display_name: '',
        status: 'published', hidden_reason: null, flags: 1, reasons: ['რეკლამაა'], at: '2026-10-05T10:00:00Z' }],
      mod_log: [
        { id: 1, actor_id: '11111111-1111-4111-8111-111111111111', action: 'event_reject', target_user: null, target_review: null, detail: { event: E1, title: TITLE, reason: 'გეიმინგ ივენთი არ არის' }, created_at: '2026-10-06T10:00:00Z' },
        { id: 2, actor_id: '11111111-1111-4111-8111-111111111111', action: 'doc_remove', target_user: null, target_review: null, detail: { event: E1, title: TITLE, label: 'ბანკის ამონაწერი', reason: 'ბარათის ნომერი ჩანდა' }, created_at: '2026-10-07T10:00:00Z' },
      ],
    }) });
    await page.goto('/admin/#posts');
    const item = page.locator('#posts [data-content-item]');
    await expect(item).toHaveCount(1);
    await expect(item.getByRole('link', { name: TITLE })).toHaveAttribute('href', new RegExp(`/events/view/\\?id=${E1}#c-${C1}$`));
    await page.getByRole('navigation', { name: 'გუნდის მენიუ' }).getByRole('link', { name: 'ჟურნალი' }).click();
    const log = page.locator('#log');
    await expect(log).toBeVisible();
    await expect(log).toContainText('უარყო ივენთი');
    await expect(log).toContainText(TITLE);
    await expect(log).toContainText('გეიმინგ ივენთი არ არის');
    await expect(log).toContainText('მოხსნა დოკუმენტი');
    await expect(log).toContainText('ბანკის ამონაწერი');
  });
});
