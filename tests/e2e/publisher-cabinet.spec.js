// გამომცემლის კაბინეტი (/publishers/cabinet/): წვდომის მდგომარეობები, შემოსული თამაშები, პასუხი, კრიტერიუმები, პაუზა, მეილის სიხშირე.
import { test, expect } from '@playwright/test';
import { mockSupabase, XSS } from './mock.js';

const D1 = 'aaaaaaaa-2222-4000-8000-000000000001';
const D2 = 'bbbbbbbb-2222-4000-8000-000000000002';
const D3 = 'cccccccc-2222-4000-8000-000000000003';
const DECK = '11111111-1111-4111-8111-111111111111/99999999-9999-4999-8999-999999999999.pdf';
const TRAILER = 'https://youtu.be/hellven-trailer';
const BUILD = 'https://antigaming.itch.io/hellven-demo';

const pub = (over = {}) => ({
  id: 'p1', slug: 'quietfox', name: 'Quietfox Publishing', country: 'PL', city: 'Warsaw', site: 'https://quietfox.example', contact_email: 'hi@quietfox.example',
  contact_phone: '+48 100', about: 'We publish indie games.', delivery: 'account', status: 'approved', reason: '', paused: false, paused_until: null, accepting: true,
  genres: ['Strategy', 'Action'], platforms: ['pc', 'console'], stages: ['vertical_slice', 'demo'], offers: ['funding', 'marketing'], budget: '$20k–$150k',
  pitch_wants: 'Trailer first.', response_days: 7, games_published: 24, lang: 'ka', email_freq: 'weekly', created_at: '2026-12-01T10:00:00Z', updated_at: '2026-12-01T10:00:00Z', ...over,
});
const delivery = (over = {}) => ({
  id: D1, pitch_id: 'eeeeeeee-0000-4000-8000-000000000001', game_slug: 'hellven', studio_slug: 'anti-gaming-studio', genres: ['Action'], platforms: ['pc'],
  stage: 'demo', needs: ['funding', 'marketing'], trailer_url: TRAILER, build_url: BUILD, note: `მოკლე აღწერა. ${XSS}`, deck_path: DECK,
  status: 'sent', reason: '', answer_note: '', seen_at: null, answered_at: null, created_at: new Date().toISOString(), pitch_status: 'live', ...over,
});
const rpc = (calls, name) => calls.filter((c) => c.table === `rpc/${name}`).map((c) => c.body);
const noOverflow = async (page) => expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), 'ჰორიზონტალური გადახვევა').toBeLessThanOrEqual(0);
const noXss = async (page) => expect(await page.evaluate(() => window.__xss)).toBeUndefined();
const card = (page, id) => page.locator(`[data-delivery="${id}"]`);
const tab = (page, key) => page.locator(`[data-tab="${key}"]`);
// ერთი გამომცემლის მდგომარეობა, რომელსაც set_my_pause და update_my_publisher ცვლის (ბაზის მსგავსად).
function db(p = pub(), deliveries = [delivery()]) {
  const me = { ...p };
  return {
    'rpc/my_publisher': () => [me],
    'rpc/my_deliveries': () => deliveries,
    'rpc/mark_delivery_seen': null,
    'rpc/answer_delivery': (b) => {
      const d = deliveries.find((x) => x.id === b.p_id);
      if (d.status === 'interested' || d.status === 'declined') return 'already';
      Object.assign(d, { status: b.p_answer, reason: b.p_reason, answer_note: b.p_note, seen_at: d.seen_at || new Date().toISOString() });
      return 'ok';
    },
    'rpc/set_my_pause': (b) => { Object.assign(me, { paused: b.p_paused, paused_until: b.p_until, accepting: !b.p_paused }); return null; },
    'rpc/update_my_publisher': (b) => { Object.assign(me, b.p); return null; },
  };
}

test.describe('კაბინეტი: წვდომა', () => {
  test('სტუმარი ხედავს შესვლის ბმულს; ბაზას კაბინეტზე არ ეკითხება', async ({ page }) => {
    const calls = await mockSupabase(page);
    await page.goto('/publishers/cabinet/');
    await expect(page.getByRole('heading', { level: 1, name: 'გამომცემლის კაბინეტი' })).toBeVisible();
    await expect(page.locator('[data-gate]')).toContainText('კაბინეტის სანახავად შედი ანგარიშში.');
    // მოგვიანებით დახატული ბმული: გვერდი მას შეხებისას (ფოკუსი, დაჭერა) ემატება, რომ შესვლის შემდეგ კაბინეტში დაბრუნდეს.
    await page.locator('[data-gate] a').focus();
    await expect(page.locator('[data-gate] a')).toHaveAttribute('href', '/login/?next=%2Fpublishers%2Fcabinet%2F');
    await expect(page.locator('[data-deliveries]')).toBeHidden();
    await expect(page.locator('[data-side]')).toBeHidden();
    expect(rpc(calls, 'my_publisher')).toEqual([]);
    await noOverflow(page);
  });

  test('შესულს გამომცემელი არ აქვს: განაცხადის ბმული', async ({ page }) => {
    await mockSupabase(page, { signedIn: true, db: { 'rpc/my_publisher': [] } });
    await page.goto('/publishers/cabinet/');
    await expect(page.locator('[data-gate]')).toContainText('გამომცემელი ჯერ არ არის დამატებული');
    await expect(page.locator('[data-gate]').getByRole('link', { name: 'გამომცემლად დამატება' })).toHaveAttribute('href', /\/publishers\/join\/$/);
    await expect(page.locator('[data-side]')).toBeHidden();
  });

  test('განხილვაში: შეტყობინება, კრიტერიუმები და მეილი ჩანს; თამაშები და პაუზა არა', async ({ page }) => {
    const calls = await mockSupabase(page, { signedIn: true, db: db(pub({ status: 'pending', accepting: false })) });
    await page.goto('/publishers/cabinet/');
    await expect(page.locator('[data-status="pending"]')).toContainText('განაცხადი განიხილება');
    await expect(page.locator('[data-pub-name]')).toHaveText('Quietfox Publishing');
    await expect(page.locator('[data-criteria] li')).toHaveText(['Strategy', 'Action', 'PC', 'Console', 'Vertical slice', 'დემო', 'დაფინანსება', 'მარკეტინგი', '$20k–$150k']);
    await expect(page.locator('[data-pause]')).toBeHidden();
    await expect(page.locator('[data-mail]')).toBeVisible();
    await expect(page.locator('[data-deliveries]')).toBeHidden();
    expect(rpc(calls, 'my_deliveries')).toEqual([]);
  });

  test('უარყოფილი: მიზეზი ტექსტად ჩანს და ახალი განაცხადის ბმული', async ({ page }) => {
    await mockSupabase(page, { signedIn: true, db: db(pub({ status: 'rejected', reason: `არასრული ინფორმაცია ${XSS}` })) });
    await page.goto('/publishers/cabinet/');
    await expect(page.locator('[data-status="rejected"]')).toHaveText('განაცხადი უარყოფილია.');
    await expect(page.locator('.pc-reason')).toContainText('<script>window.__xss=1</script>');
    await expect(page.locator('[data-gate]').getByRole('link', { name: 'ახალი განაცხადი' })).toHaveAttribute('href', /\/publishers\/join\/$/);
    await expect(page.locator('[data-side]')).toBeHidden();
    await noXss(page);
  });

  test('გუნდის მიერ შეჩერებული: მიზეზით', async ({ page }) => {
    await mockSupabase(page, { signedIn: true, db: db(pub({ status: 'paused', reason: 'დემო ჩანაწერი' })) });
    await page.goto('/publishers/cabinet/');
    await expect(page.locator('[data-status="staff_paused"]')).toContainText('GGI-ის გუნდმა გამომცემელი შეაჩერა');
    await expect(page.locator('.pc-reason')).toHaveText('მიზეზი: დემო ჩანაწერი');
  });
});

test.describe('კაბინეტი: შემოსული თამაშები', () => {
  test('ბარათი: მდგომარეობა, თამაში, მეტა, ტექსტი, ბმულები; ნახვისას „ნანახია“; deck ხელმოწერილი ბმულით', async ({ page }) => {
    await page.addInitScript(() => { window.__opened = []; window.open = (u) => { window.__opened.push(String(u)); return {}; }; });
    const old = delivery({ id: D2, game_slug: 'not-in-catalog', studio_slug: 'x', seen_at: '2026-12-01T10:00:00Z', created_at: '2026-12-01T10:00:00Z',
      build_url: 'javascript:alert(1)', deck_path: null, note: '' });
    const calls = await mockSupabase(page, { signedIn: true, db: db(pub(), [delivery(), old, delivery({ id: D3, status: 'interested', seen_at: 'x', answer_note: 'დაგიკავშირდებით' })]) });
    await page.goto('/publishers/cabinet/');
    await expect(tab(page, 'new')).toHaveAttribute('aria-pressed', 'true');
    await expect(tab(page, 'new')).toHaveText('ახალი1');
    await expect(tab(page, 'seen')).toHaveText('ნანახი1');
    await expect(tab(page, 'interested')).toHaveText('მაინტერესებს1');
    await expect(tab(page, 'declined')).toHaveText('არ მერგება0');
    const c = card(page, D1);
    await expect(c.locator('[data-card-state]')).toHaveText('ახალი');
    await expect(c.locator('.pc-when')).toHaveText('დღეს');
    await expect(c.getByRole('heading', { name: 'Hellven' })).toBeVisible();
    await expect(c.getByRole('link', { name: 'Hellven' })).toHaveAttribute('href', /\/games\/hellven\/$/);
    await expect(c.locator('.pc-meta')).toHaveText(/· Action · PC · დემო$/);
    await expect(c.locator('.chips li')).toHaveText(['დაფინანსება', 'მარკეტინგი']);
    await expect(c.locator('.pc-note')).toContainText('<img src=x');
    await expect(c.locator('[data-trailer]')).toHaveAttribute('href', TRAILER);
    await expect(c.locator('[data-trailer]')).toHaveAttribute('rel', /noopener/);
    await expect(c.locator('[data-build]')).toHaveAttribute('href', BUILD);
    await c.scrollIntoViewIfNeeded();
    await expect.poll(() => rpc(calls, 'mark_delivery_seen')).toEqual([{ p_id: D1 }]);
    // ნანახად მოინიშნა, მაგრამ ამ ნახვაში „ახალში“ რჩება
    await expect(c.locator('[data-card-state]')).toHaveText('ახალი');
    await c.locator('[data-deck]').click();
    await expect.poll(() => page.evaluate(() => window.__opened)).toEqual([expect.stringContaining('/storage/v1/object/sign/pitch-decks/')]);
    expect(calls.filter((x) => x.storage === 'sign').map((x) => x.path)).toContain(`pitch-decks/${DECK}`);
    // ნანახის ჩანართი: კატალოგს გარეთ თამაში სახელით, სახიფათო ბმული არ ჩანს
    await tab(page, 'seen').click();
    await expect(tab(page, 'seen')).toBeFocused();
    const o = card(page, D2);
    await expect(o.getByRole('heading', { name: 'not-in-catalog' })).toBeVisible();
    await expect(o.locator('[data-build]')).toHaveCount(0);
    await expect(o.locator('[data-deck]')).toHaveCount(0);
    await expect(o.locator('.pc-when')).toHaveText('1 დეკემბერი, 2026');
    expect(rpc(calls, 'mark_delivery_seen')).toEqual([{ p_id: D1 }]); // უკვე ნანახს თავიდან არ ვნიშნავთ
    await tab(page, 'interested').click();
    await expect(card(page, D3).locator('.pc-acts')).toHaveCount(0);
    await expect(card(page, D3).locator('[data-answer]')).toHaveText('შენი შენიშვნა: დაგიკავშირდებით');
    await noXss(page);
  });

  test('„მაინტერესებს“ მაშინვე იგზავნება; რიცხვები და ტექსტი ახლდება', async ({ page }) => {
    const calls = await mockSupabase(page, { signedIn: true, db: db() });
    await page.goto('/publishers/cabinet/');
    const c = card(page, D1);
    await c.getByRole('button', { name: 'მაინტერესებს' }).click();
    await expect(c.locator('.msg')).toHaveText(/დეველოპერი ახლა ხედავს შენს საკონტაქტოს/);
    await expect(c.locator('.msg')).toBeFocused();
    expect(rpc(calls, 'answer_delivery')).toEqual([{ p_id: D1, p_answer: 'interested', p_reason: '', p_note: '' }]);
    await expect(c.locator('.pc-acts')).toHaveCount(0);
    await expect(c.locator('[data-card-state]')).toHaveText('მაინტერესებს');
    await expect(tab(page, 'new')).toHaveText('ახალი0');
    await expect(tab(page, 'interested')).toHaveText('მაინტერესებს1');
  });

  test('„არ მერგება“: მიზეზი და შენიშვნა; გაუქმება ფორმას ხურავს', async ({ page }) => {
    const calls = await mockSupabase(page, { signedIn: true, db: db() });
    await page.goto('/publishers/cabinet/');
    const c = card(page, D1);
    const no = c.getByRole('button', { name: 'არ მერგება', exact: true });
    await no.click();
    await expect(no).toHaveAttribute('aria-expanded', 'true');
    const form = c.getByRole('form', { name: 'არ მერგება' });
    await expect(form.getByRole('group', { name: 'მიზეზი (არასავალდებულო)' })).toBeVisible();
    await form.getByRole('button', { name: 'გაუქმება' }).click();
    await expect(c.locator('form')).toHaveCount(0);
    await expect(no).toBeFocused();
    await no.click();
    await c.getByLabel('ჟანრი არ გვერგება').check();
    await c.getByLabel('შენიშვნა დეველოპერს (არასავალდებულო)').fill('  ჩვენ მხოლოდ სტრატეგიებს ვიღებთ.  ');
    await c.getByRole('button', { name: 'გაგზავნა: არ მერგება' }).click();
    await expect(c.locator('.msg')).toHaveText('პასუხი გაიგზავნა. მადლობა, რომ უპასუხე.');
    expect(rpc(calls, 'answer_delivery')).toEqual([{ p_id: D1, p_answer: 'declined', p_reason: 'genre', p_note: 'ჩვენ მხოლოდ სტრატეგიებს ვიღებთ.' }]);
    await expect(c.locator('[data-answer]')).toHaveText('ჟანრი არ გვერგება · შენი შენიშვნა: ჩვენ მხოლოდ სტრატეგიებს ვიღებთ.');
    await expect(tab(page, 'declined')).toHaveText('არ მერგება1');
  });

  test('„მეტი ინფორმაცია“ შენიშვნით; შემდეგ მხოლოდ საბოლოო ორი ღილაკი რჩება', async ({ page }) => {
    const calls = await mockSupabase(page, { signedIn: true, db: db() });
    await page.goto('/publishers/cabinet/');
    const c = card(page, D1);
    await c.getByRole('button', { name: 'მეტი ინფორმაცია მინდა' }).click();
    await expect(c.getByLabel('რა ინფორმაცია გჭირდება? (არასავალდებულო)')).toBeFocused();
    await c.getByLabel('რა ინფორმაცია გჭირდება? (არასავალდებულო)').fill('გაყიდვების გეგმა');
    await c.getByRole('button', { name: 'გაგზავნა: მეტი ინფორმაცია მინდა' }).click();
    await expect(c.locator('.msg')).toHaveText(/მეტი ინფორმაცია გინდა/);
    expect(rpc(calls, 'answer_delivery')).toEqual([{ p_id: D1, p_answer: 'more_info', p_reason: '', p_note: 'გაყიდვების გეგმა' }]);
    await expect(c.locator('[data-card-state]')).toHaveText('მეტი ინფო მოთხოვნილია');
    await expect(c.locator('[data-answer-btn]')).toHaveText(['მაინტერესებს', 'არ მერგება']);
    await expect(tab(page, 'seen')).toHaveText('ნანახი1');
  });

  test('pitch ამოღებულია: შეტყობინება, ღილაკები ქრება', async ({ page }) => {
    await mockSupabase(page, { signedIn: true, db: { ...db(), 'rpc/answer_delivery': 'invalid' } });
    await page.goto('/publishers/cabinet/');
    const c = card(page, D1);
    await c.getByRole('button', { name: 'მაინტერესებს' }).click();
    await expect(c.locator('.msg.err')).toHaveText('პასუხი ვერ გაიგზავნა: დეველოპერმა თამაში ამოიღო.');
    await expect(c.locator('.pc-acts')).toHaveCount(0);
  });

  test('ცარიელი კაბინეტი', async ({ page }) => {
    await mockSupabase(page, { signedIn: true, db: db(pub(), []) });
    await page.goto('/publishers/cabinet/');
    await expect(page.locator('[data-empty]')).toContainText('ჯერ ცარიელია');
    await expect(page.locator('[data-empty]')).toContainText('როცა შენს კრიტერიუმებს თამაში დაემთხვევა, აქ და მეილში მოვა.');
    await expect(tab(page, 'new')).toHaveText('ახალი0');
  });
});

test.describe('კაბინეტი: პარამეტრები', () => {
  test('კრიტერიუმების შეცვლა: სახელი და ქვეყანა ჩაკეტილია, ბაზას სახელი არ ეგზავნება', async ({ page }) => {
    const calls = await mockSupabase(page, { signedIn: true, db: db() });
    await page.goto('/publishers/cabinet/');
    const toggle = page.getByRole('button', { name: 'კრიტერიუმების შეცვლა' });
    await toggle.click();
    await expect(page.getByRole('button', { name: 'დახურვა' })).toHaveAttribute('aria-expanded', 'true');
    await expect(page.getByLabel('სახელი', { exact: true })).toBeDisabled();
    await expect(page.getByLabel('სახელი', { exact: true })).toHaveValue('Quietfox Publishing');
    await expect(page.getByLabel('ქვეყანა', { exact: true })).toBeDisabled();
    await expect(page.getByLabel('ქვეყანა', { exact: true })).toHaveValue('პოლონეთი');
    const genres = page.getByRole('group', { name: 'ჟანრები' });
    await genres.getByLabel('თავსატეხი', { exact: true }).check();
    await genres.getByLabel('Action', { exact: true }).uncheck();
    await page.getByRole('group', { name: 'პლატფორმები' }).getByLabel('Mobile').check();
    await page.getByLabel('ბიუჯეტი').fill('$50k-მდე');
    // შეცდომა: ყველა სტადია მოხსნილია
    for (const s of ['Vertical slice', 'დემო']) await page.getByRole('group', { name: 'სტადია' }).getByLabel(s).uncheck();
    await page.getByRole('button', { name: 'შენახვა' }).click();
    await expect(page.locator('[data-edit-msg]')).toHaveText('აირჩიე სტადია.');
    expect(rpc(calls, 'update_my_publisher')).toEqual([]);
    await page.getByRole('group', { name: 'სტადია' }).getByLabel('თითქმის მზა').check();
    await page.getByRole('button', { name: 'შენახვა' }).click();
    await expect(page.locator('[data-crit-msg]')).toHaveText('შენახულია.');
    await expect(toggle).toBeFocused();
    const [sent] = rpc(calls, 'update_my_publisher');
    expect(sent.p).toMatchObject({ genres: ['Puzzle', 'Strategy'], platforms: ['pc', 'console', 'mobile'], stages: ['nearly_done'], budget: '$50k-მდე' });
    expect(sent.p).not.toHaveProperty('contact_email');
    expect(sent.p).not.toHaveProperty('name');
    expect(sent.p).not.toHaveProperty('country');
    await expect(page.locator('[data-criteria] li')).toContainText(['თავსატეხი', 'Mobile', 'თითქმის მზა', '$50k-მდე']);
    await expect(page.locator('#pc-edit')).toHaveCount(0);
  });

  test('პაუზა თარიღამდე და გაგრძელება', async ({ page }) => {
    const calls = await mockSupabase(page, { signedIn: true, db: db() });
    await page.goto('/publishers/cabinet/');
    const until = page.getByLabel('თარიღამდე (არასავალდებულო)');
    await until.fill('2020-01-01');
    await page.getByRole('button', { name: 'დაპაუზება' }).click();
    await expect(page.locator('[data-pause-msg]')).toHaveText('თარიღი უნდა იყოს მომავალში, ერთ წლამდე.');
    expect(rpc(calls, 'set_my_pause')).toEqual([]);
    const day = await page.evaluate(() => { const d = new Date(Date.now() + 40 * 864e5); return d.toISOString().slice(0, 10); });
    await until.fill(day);
    await page.getByRole('button', { name: 'დაპაუზება' }).click();
    await expect(page.locator('[data-paused]')).toHaveText(`დაპაუზებულია ${day}-მდე`);
    await expect(page.locator('[data-pause-msg]')).toHaveText('დაპაუზდა. ახალი თამაშები აღარ მოვა.');
    await expect(page.getByRole('button', { name: 'გაგრძელება' })).toBeFocused();
    expect(rpc(calls, 'set_my_pause')).toEqual([{ p_paused: true, p_until: day }]);
    await page.getByRole('button', { name: 'გაგრძელება' }).click();
    await expect(page.locator('[data-pause-msg]')).toHaveText('გაგრძელდა: შესაბამისი თამაშები ისევ მოვა.');
    await expect(page.getByRole('button', { name: 'დაპაუზება' })).toBeFocused();
    expect(rpc(calls, 'set_my_pause')[1]).toEqual({ p_paused: false, p_until: null });
  });

  test('უვადო პაუზა ჩანს გვერდის ჩატვირთვისას', async ({ page }) => {
    await mockSupabase(page, { signedIn: true, db: db(pub({ paused: true, paused_until: null, accepting: false })) });
    await page.goto('/publishers/cabinet/');
    await expect(page.locator('[data-paused]')).toHaveText('დაპაუზებულია');
  });

  test('მეილის სიხშირე', async ({ page }) => {
    const calls = await mockSupabase(page, { signedIn: true, db: db() });
    await page.goto('/publishers/cabinet/');
    const group = page.getByRole('group', { name: 'მეილის სიხშირე' });
    await expect(group.getByLabel('კვირაში ერთხელ, ერთ წერილად')).toBeChecked();
    await group.getByLabel('არასოდეს: მხოლოდ კაბინეტი').check();
    await expect(page.locator('[data-mail-msg]')).toHaveText('მეილის სიხშირე შეიცვალა.');
    expect(rpc(calls, 'update_my_publisher')).toEqual([{ p: { email_freq: 'never' } }]);
  });

  test('ინგლისური ვერსია /en/publishers/cabinet/-ზეა: ცალკე KA / EN ღილაკი აღარ არის', async ({ page }) => {
    // გამომცემლის pub.lang ('ka') მხოლოდ მეილებს ეხება: გვერდის ენა მისამართიდანაა.
    await mockSupabase(page, { signedIn: true, db: db() });
    await page.goto('/en/publishers/cabinet/');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Publisher dashboard');
    await expect(page.locator('html')).toHaveAttribute('lang', 'en');
    await expect(page.locator('[data-lang-key]')).toHaveCount(0);
    await expect(tab(page, 'new')).toHaveText('New1');
    await expect(card(page, D1).getByRole('button', { name: 'Interested' })).toBeVisible();
    await expect(card(page, D1).locator('.pc-note')).toHaveAttribute('data-content', ''); // დეველოპერის ტექსტი არ ითარგმნება
    await expect(page.locator('[data-criteria] li').first()).toHaveText('Strategy');
    await expect(page.locator('[data-crit]')).not.toContainText('null'); // დაკეტილი ფორმა ტექსტს არ ტოვებს
    await page.goto('/publishers/cabinet/');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('გამომცემლის კაბინეტი');
    await expect(page.locator('[data-lang-key]')).toHaveCount(0);
  });

  test('375px: გვერდზე გადახვევა არ არის', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 800 });
    await mockSupabase(page, { signedIn: true, db: db(pub({ name: 'A very very long publisher name that should wrap nicely' }), [delivery({ note: 'x'.repeat(300) })]) });
    await page.goto('/publishers/cabinet/');
    await expect(card(page, D1)).toBeVisible();
    await page.getByRole('button', { name: 'კრიტერიუმების შეცვლა' }).click();
    await noOverflow(page);
  });
});
