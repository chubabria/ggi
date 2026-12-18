// ყალბი Supabase ბრაუზერის ტესტებისთვის: იჭერს ყველა მოთხოვნას და პასუხობს მეხსიერებიდან.
import { expect } from '@playwright/test';
import { FAKE_SUPABASE } from '../../playwright.config.js';

export const USER = { id: '11111111-1111-4111-8111-111111111111', email: 'tester@example.test' };
export const OTHER = { id: '22222222-2222-4222-8222-222222222222' };
export const XSS = '<img src=x onerror="window.__xss=1"><script>window.__xss=1</script>';

// 1×1 წერტილი: ნამდვილი PNG და GIF, რომ ბრაუზერმა სურათად წაიკითხოს.
export const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');
export const GIF = Buffer.from('R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7', 'base64');

const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*', 'access-control-expose-headers': '*' };

export const review = (over = {}) => ({
  id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', game_slug: 'hellven', user_id: OTHER.id, rating: 4,
  body: 'კარგი თამაშია, განსაკუთრებით მეორე სამყაროს მექანიკა მომეწონა.', created_at: '2026-12-01T10:00:00Z', updated_at: '2026-12-01T10:00:00Z',
  username: 'gamer_one', display_name: 'გეიმერი', helpful: 2, ...over,
});

export const profile = (over = {}) => ({
  id: USER.id, username: 'tester', display_name: 'ტესტერი', bio: 'ვთამაშობ ქართულ თამაშებს', created_at: '2026-11-01T10:00:00Z',
  reviews: 3, helpful: 5, points: 30, ...over,
});

// roll_name-ის ნაგულისხმევი პასუხები რიგით (პროფილის 🎲 ღილაკი).
export const ROLLED = ['მამაცი მოთამაშე', 'ჭკვიანი გეიმერი', 'მხიარული რაინდი'];

// db: { review_feed: [...], profile_stats: [...], review_votes: [...], user_badges: [...] }
// აბრუნებს `calls` მასივს: ყველა ჩაწერის მოთხოვნა (POST/PATCH/DELETE), რომ ტესტმა შეამოწმოს, რა გაიგზავნა.
// captcha: 'ok' (ყალბი Turnstile მაშინვე ამოწმებს), 'stuck' (არასდროს ამთავრებს), 'blocked' (კოდი ვერ იტვირთება).
const TURNSTILE = (mode) => `window.__captcha = { renders: 0, resets: 0 };
window.turnstile = {
  render(el, o) { window.__captcha.renders++; window.__captcha.sitekey = o.sitekey; el.textContent = 'captcha'; this.o = o; this.solve(); return 'w1'; },
  reset() { window.__captcha.resets++; this.solve(); },
  solve() { if (${JSON.stringify(mode)} === 'ok') setTimeout(() => this.o.callback('captcha-token-' + (window.__captcha.renders + window.__captcha.resets)), 0); },
};`;

// ვიწრო ეკრანზე მთავარი მენიუ ღილაკის ქვეშაა: ბმულზე დაჭერამდე უნდა გაიხსნას. ფართოზე არაფერს აკეთებს.
export async function openMenu(page) {
  const button = page.locator('[data-nav-toggle]');
  await page.waitForLoadState('load'); // სტილის ჩატვირთვამდე ღილაკი ფართო ეკრანზეც „ჩანს“
  await button.waitFor({ state: 'attached' });
  if (!(await button.isVisible())) return;
  // გვერდის ჩატვირთვისთანავე სკრიპტი შეიძლება ჯერ არ იყოს მიბმული: ვიმეორებთ, სანამ მენიუ არ გაიხსნება.
  await expect(async () => {
    if ((await button.getAttribute('aria-expanded')) !== 'true') await button.click();
    await expect(button).toHaveAttribute('aria-expanded', 'true', { timeout: 500 });
  }).toPass({ timeout: 10000 });
}

// user: შესული წევრის auth-ის ჩანაწერის ცვლილებები (მაგ. { user_metadata: { lang: 'en' }, created_at }).
export async function mockSupabase(page, { signedIn = false, db = {}, fail = {}, captcha = 'ok', user = {} } = {}) {
  const calls = [];
  // გარე სურათები (თამაშების ყდები, სიახლეების ფოტოები) ტესტში ქსელიდან არ იტვირთება: გვერდის ჩატვირთვა სხვის
  // სერვერის სისწრაფეზე არ უნდა იყოს დამოკიდებული. ყველა ერთ პატარა სურათს იღებს; ტესტი, რომელსაც კონკრეტული
  // მისამართი სჭირდება, თავის წესს ამის შემდეგ ამატებს და ის იმარჯვებს.
  await page.route((u) => u.hostname !== 'localhost' && u.hostname !== '127.0.0.1', (route) =>
    (route.request().resourceType() === 'image' ? route.fulfill({ status: 200, contentType: 'image/png', body: PNG }) : route.fallback()));
  await page.route('https://challenges.cloudflare.com/**', (route) =>
    captcha === 'blocked' ? route.abort() : route.fulfill({ status: 200, contentType: 'text/javascript', body: TURNSTILE(captcha) }));
  const authUser = { id: USER.id, aud: 'authenticated', role: 'authenticated', email: USER.email, app_metadata: {}, user_metadata: {}, created_at: '2026-11-01T10:00:00Z', ...user };
  if (signedIn) {
    const exp = Math.floor(Date.now() / 1000) + 3600;
    const session = {
      access_token: `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: USER.id, role: 'authenticated', exp, email: USER.email })}.sig`,
      refresh_token: 'refresh', token_type: 'bearer', expires_in: 3600, expires_at: exp,
      user: authUser,
    };
    await page.addInitScript((s) => {
      if (!sessionStorage.getItem('__signed_out')) localStorage.setItem('sb-localhost-auth-token', JSON.stringify(s));
    }, session);
  }

  await page.route(`${FAKE_SUPABASE}/**`, async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    const method = req.method();
    const json = (status, body) => route.fulfill({ status, headers: { ...CORS, 'content-type': 'application/json' }, body: JSON.stringify(body) });
    if (method === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS });
    let body = null;
    try { body = req.postDataJSON(); } catch { body = null; }

    if (url.pathname.startsWith('/auth/v1/')) {
      calls.push({ method, path: url.pathname, query: Object.fromEntries(url.searchParams), body });
      // updateUser (PUT /auth/v1/user): პასუხად წევრი ახალი user_metadata-ით; fail['auth/user'] = შეცდომა.
      if (url.pathname.endsWith('/user') && method === 'PUT') {
        if (fail['auth/user']) return json(500, { code: 'unexpected_failure', msg: 'failed' });
        return json(200, { ...authUser, user_metadata: { ...authUser.user_metadata, ...(body?.data || {}) } });
      }
      if (url.pathname.endsWith('/otp')) return fail.otp ? json(typeof fail.otp === 'number' ? fail.otp : 429, { code: fail.otp === 500 ? 'unexpected_failure' : 'over_email_send_rate_limit', msg: 'failed' }) : json(200, {});
      return json(200, {});
    }

    // Storage (ივენთის დოკუმენტები): ატვირთვა POST /storage/v1/object/<ყუთი>/<ბილიკი>, წაშლა DELETE /storage/v1/object/<ყუთი>
    // სხეულით { prefixes }. calls-ში იწერება { storage: 'upload' | 'remove', path, body, type }; fail['storage/upload'] და
    // fail['storage/remove'] = { status, message } Storage-ის შეცდომის ფორმით.
    if (url.pathname.startsWith('/storage/v1/')) {
      const path = url.pathname.replace('/storage/v1/object/', '');
      // საჯარო ფაილის წაკითხვა: სურათზე პატარა PNG, სხვაზე PDF; fail['storage/get'] = სახელის ნაწილი, რომელზეც 404 ბრუნდება.
      if (method === 'GET') {
        if (fail['storage/get'] && path.includes(fail['storage/get'])) return json(404, { statusCode: '404', error: 'not_found', message: 'Object not found' });
        if (/[.](jpg|png|webp|gif)$/.test(path)) return route.fulfill({ status: 200, headers: { ...CORS, 'content-type': 'image/png' }, body: PNG });
        return route.fulfill({ status: 200, headers: { ...CORS, 'content-type': 'application/pdf' }, body: '%PDF-1.4' });
      }
      // პირადი ფაილის დროებითი ბმული (createSignedUrl): POST /storage/v1/object/sign/<ყუთი>/<ბილიკი>; calls-ში { storage: 'sign', path }.
      if (method === 'POST' && path.startsWith('sign/')) {
        calls.push({ method, storage: 'sign', path: path.slice(5), body });
        if (fail['storage/sign']) return json(400, { statusCode: '400', error: 'Error', message: 'failed' });
        return json(200, { signedURL: `/object/${path}?token=test-token` });
      }
      const op = method === 'DELETE' ? 'remove' : 'upload';
      calls.push({ method, storage: op, path, body, type: req.headers()['content-type'] || '' });
      const bad = fail[`storage/${op}`];
      if (bad) return json(bad.status || 400, { statusCode: String(bad.status || 400), error: bad.error || 'Error', message: bad.message || 'failed' });
      if (op === 'remove') return json(200, (body?.prefixes || []).map((name) => ({ name })));
      return json(200, { Id: 'ffffffff-0000-4000-8000-00000000000f', Key: path });
    }

    // სერვერული ფუნქციები (Edge Functions): POST /functions/v1/<სახელი>. calls-ში იწერება { fn, body };
    // db['fn/<სახელი>'] = პასუხი ან ფუნქცია (body) => პასუხი; fail['fn/<სახელი>'] = { status, error } (404-ზე და { status, code }-ზე სხეული Supabase-ის კარიბჭის ფორმისაა).
    if (url.pathname.startsWith('/functions/v1/')) {
      const fn = url.pathname.replace('/functions/v1/', '');
      calls.push({ method, fn, body });
      const bad = fail[`fn/${fn}`];
      if (bad) return json(bad.status || 500, bad.status === 404 ? { code: 'NOT_FOUND', message: 'Requested function was not found' } : bad.code ? { code: bad.code, message: 'refused' } : { error: bad.error || 'failed' });
      return json(200, (typeof db[`fn/${fn}`] === 'function' ? db[`fn/${fn}`](body) : db[`fn/${fn}`]) ?? null);
    }

    const table = url.pathname.replace('/rest/v1/', '');
    if (method !== 'GET') {
      calls.push({ method, table, query: Object.fromEntries(url.searchParams), body });
      if (fail[table]) return json(fail[table].status || 400, fail[table]);
      // 🎲 (019): თუ ტესტმა თავისი პასუხი არ მისცა, ყოველ დაჭერაზე შემდეგი სახელი ROLLED სიიდან.
      if (table === 'rpc/roll_name' && !(table in db)) return json(200, ROLLED[calls.filter((c) => c.table === table).length - 1] ?? ROLLED[0]);
      // db['rpc/<name>'] = ფუნქციის პასუხი, ან ფუნქცია (body) => პასუხი, როცა პასუხი არგუმენტებზეა დამოკიდებული
      if (table.startsWith('rpc/')) return json(200, (typeof db[table] === 'function' ? db[table](body) : db[table]) ?? null);
      return json(method === 'POST' ? 201 : 200, []);
    }

    // fail['get/<ცხრილი>'] = true: წაკითხვა ვერ ხერხდება (ბაზა არ პასუხობს).
    if (fail[`get/${table}`]) return json(500, { code: 'XX000', message: 'failed' });
    let rows = db[table] || [];
    for (const [k, v] of url.searchParams) {
      if (v.startsWith('eq.')) rows = rows.filter((r) => String(r[k]) === v.slice(3));
    }
    const single = (req.headers().accept || '').includes('vnd.pgrst.object');
    if (single) return rows.length ? json(200, rows[0]) : json(406, { code: 'PGRST116', message: 'no rows' });
    return json(200, rows);
  });
  return calls;
}
