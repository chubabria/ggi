// სერვერული ფუნქცია ადმინის ანალიტიკისთვის (supabase/functions/admin-analytics): ვის პასუხობს, რას ეკითხება PostHog-ს
// და რას აბრუნებს. PostHog და ბაზა აქ ყალბია (fetch-ის ნაცვლად ფუნქცია).
import { describe, it, expect, beforeEach } from 'vitest';
import fs from 'node:fs';
import { handle, queries, shape, forget, FUNNELS, PERIODS } from '../../supabase/functions/admin-analytics/index.ts';

const SRC = fs.readFileSync(new URL('../../supabase/functions/admin-analytics/index.ts', import.meta.url), 'utf8');
const ENV = { SUPABASE_URL: 'https://db.example', SUPABASE_ANON_KEY: 'anon', POSTHOG_PERSONAL_API_KEY: 'phx_secret', POSTHOG_PROJECT_ID: '389794' };
const STEPS = FUNNELS.flatMap((f) => f.steps);
const ROWS = {
  daily: [['2026-12-08', 3, 2, 2], ['2026-12-09T00:00:00Z', 25, 2, 3]],
  totals: [[5, 1, 28, 4, 2]],
  sections: [['posts', 8, 2], ['', 1, 1]],
  leave: [['posts', 31.335, 0.3195, 7]],
  exits: [['privacy', 2]],
  pages: [['/posts/view/', 4, 2]],
  events: [['comment_add', 2, 2]],
  sources: [['$direct', 5]],
  devices: [['Desktop', 4]],
  funnels: [STEPS.map((_, i) => 100 - i)],
};

// ყალბი ქსელი: rank = რას აბრუნებს my_rank (null = უარი), ph = PostHog-ის პასუხის სტატუსი.
function net({ rank = 2, ph = 200 } = {}) {
  const calls = [];
  const fetchFn = async (url, init) => {
    calls.push({ url, init });
    if (url.includes('/rest/v1/rpc/my_rank')) return rank === null ? new Response('{"message":"denied"}', { status: 401 }) : Response.json(rank);
    if (ph !== 200) return new Response('{}', { status: ph });
    const name = JSON.parse(init.body).name.replace('ggi-admin-', '');
    return Response.json({ results: ROWS[name], columns: [] });
  };
  return { calls, fetchFn, posthog: () => calls.filter((c) => c.url.includes('/api/projects/')) };
}
const post = (body = {}, headers = { Authorization: 'Bearer user-token', apikey: 'pub' }) =>
  new Request('https://fn.example/admin-analytics', { method: 'POST', headers, body: JSON.stringify(body) });

beforeEach(() => forget());

describe('ვის პასუხობს', () => {
  it('შესვლის ნიშნის გარეშე ან არასწორი ნიშნით: უარი, PostHog-ს არაფერი ეგზავნება', async () => {
    for (const headers of [{}, { Authorization: 'Basic abc' }, { Authorization: 'Bearer ' }]) {
      const n = net();
      const res = await handle(post({}, headers), ENV, n.fetchFn);
      expect(res.status).toBe(401);
      expect(n.calls).toEqual([]);
    }
    const n = net({ rank: null });
    expect((await handle(post(), ENV, n.fetchFn)).status).toBe(401);
    expect(n.posthog()).toEqual([]);
  });

  it('წევრი და მოდერატორი ვერ ხედავს; ადმინი და მთავარი ადმინი ხედავს', async () => {
    for (const rank of [0, 1]) {
      const n = net({ rank });
      const res = await handle(post(), ENV, n.fetchFn);
      expect(res.status).toBe(403);
      expect(await res.json()).toEqual({ error: 'forbidden' });
      expect(n.posthog()).toEqual([]);
    }
    for (const rank of [2, 3]) {
      forget();
      expect((await handle(post(), ENV, net({ rank }).fetchFn)).status).toBe(200);
    }
  });

  it('დონეს ბაზას ეკითხება გამომძახებლის ნიშნით; PostHog-ის გასაღები ბაზასთან არ მიდის', async () => {
    const n = net();
    await handle(post(), ENV, n.fetchFn);
    const who = n.calls[0];
    expect(who.url).toBe('https://db.example/rest/v1/rpc/my_rank');
    expect(who.init.headers).toMatchObject({ Authorization: 'Bearer user-token', apikey: 'pub' });
    expect(JSON.stringify(who)).not.toContain('phx_secret');
    for (const c of n.posthog()) {
      expect(c.url).toBe('https://eu.posthog.com/api/projects/389794/query/');
      expect(c.init.headers.Authorization).toBe('Bearer phx_secret');
      expect(JSON.stringify(c)).not.toContain('user-token');
    }
  });

  it('სხვა მეთოდი არ მიიღება; OPTIONS პასუხობს CORS-ით', async () => {
    const n = net();
    expect((await handle(new Request('https://fn.example/x', { method: 'GET' }), ENV, n.fetchFn)).status).toBe(405);
    const pre = await handle(new Request('https://fn.example/x', { method: 'OPTIONS' }), ENV, n.fetchFn);
    expect(pre.status).toBe(204);
    expect(pre.headers.get('Access-Control-Allow-Headers')).toContain('authorization');
    expect(n.calls).toEqual([]);
  });

  it('გასაღების ან პროექტის ნომრის გარეშე: „არ არის დაყენებული“', async () => {
    for (const env of [{ ...ENV, POSTHOG_PERSONAL_API_KEY: '' }, { ...ENV, POSTHOG_PROJECT_ID: undefined }, { ...ENV, POSTHOG_PROJECT_ID: '1/../2' }]) {
      const n = net();
      const res = await handle(post(), env, n.fetchFn);
      expect(res.status).toBe(503);
      expect(await res.json()).toEqual({ error: 'not configured' });
      expect(n.posthog()).toEqual([]);
    }
  });
});

describe('რას ეკითხება PostHog-ს', () => {
  it('პერიოდი მხოლოდ 7, 30 ან 90 დღეა; სხვა მნიშვნელობა 30-ად ითვლება და შეკითხვაში ვერ ხვდება', async () => {
    expect(PERIODS).toEqual([7, 30, 90]);
    for (const [days, used] of [[7, 7], [90, 90], [30, 30], [1, 30], ['7', 30], ['7 day) or 1=1 --', 30], [null, 30], [{ a: 1 }, 30]]) {
      forget();
      const n = net();
      const res = await handle(post({ days }), ENV, n.fetchFn);
      expect((await res.json()).days).toBe(used);
      for (const c of n.posthog()) {
        const sql = JSON.parse(c.init.body).query.query;
        expect(sql).toContain(`interval ${used} day`);
        expect(sql).not.toContain('1=1');
      }
    }
  });

  it('ათი ფიქსირებული შეკითხვა, ყველა HogQL; გვერდიდან მოსული ტექსტი SQL-ში არ ხვდება', async () => {
    const n = net();
    await handle(post({ days: 30, sql: 'select * from persons', query: 'drop', name: 'x' }), ENV, n.fetchFn);
    const sent = n.posthog().map((c) => JSON.parse(c.init.body));
    expect(sent.map((b) => b.name.replace('ggi-admin-', '')).sort()).toEqual(Object.keys(queries(30)).sort());
    expect(sent).toHaveLength(10);
    for (const b of sent) {
      expect(b.query.kind).toBe('HogQLQuery');
      expect(b.query.query).toBe(queries(30)[b.name.replace('ggi-admin-', '')]);
      expect(b.query.query).not.toMatch(/persons|drop/);
    }
  });

  it('შეკითხვები მხოლოდ ჯამებს ითხოვს: ცალკეული ვიზიტორი ან მოვლენა პასუხში ვერ მოხვდება', () => {
    for (const [name, sql] of Object.entries(queries(30))) {
      const first = sql.replace(/\s+/g, ' ').match(/^select (.*?) from /)[1];
      // გარე select-ში არც distinct_id-ია, არც სესიის ნომერი, არც ელემენტები ან IP
      expect(first, name).not.toMatch(/distinct_id\b(?![^(]*\))|\$session_id\b(?![^(]*\))|\$ip|elements|person/);
      expect(sql, name).toMatch(/group by|countIf\(/);
      // HogQL-ში {…} ცვლადია: შეკითხვაში ფიგურული ფრჩხილი არ უნდა დარჩეს
      expect(sql, name).not.toMatch(/[{}]/);
      expect(sql, name).toContain('interval 30 day');
    }
  });

  it('ერთდროულად მაქსიმუმ სამი შეკითხვა მიდის', async () => {
    let live = 0;
    let peak = 0;
    const fetchFn = async (url, init) => {
      if (url.includes('my_rank')) return Response.json(3);
      live++;
      peak = Math.max(peak, live);
      await new Promise((r) => setTimeout(r, 5));
      live--;
      return Response.json({ results: ROWS[JSON.parse(init.body).name.replace('ggi-admin-', '')] });
    };
    expect((await handle(post(), ENV, fetchFn)).status).toBe(200);
    expect(peak).toBe(3);
  });

  it('ძაბრები: ყოველ ნაბიჯს პირობა აქვს და მომდევნო ნაბიჯი წინას შემდეგ უნდა მოხდეს', () => {
    expect(FUNNELS.map((f) => f.key)).toEqual(['signin', 'store', 'post', 'comment', 'playtest', 'event', 'news', 'video']);
    for (const f of FUNNELS) expect(f.steps.length, f.key).toBeGreaterThanOrEqual(2);
    const sql = queries(7).funnels;
    expect(sql).toContain('countIf(n0_0 > 0) as f0_0');
    expect(sql).toContain('countIf(n0_0 > 0 and n0_1 > 0 and z0_1 >= a0_0 and n0_2 > 0 and z0_2 >= a0_1) as f0_2');
    expect(sql.match(/ as f\d+_\d+/g)).toHaveLength(STEPS.length);
    expect(sql).toContain("replaceRegexpOne(coalesce(properties.$pathname, ''), '^/ggi(/|$)', '/') as p");
    // მოვლენების სახელები, რომლებსაც ძაბრები ეყრდნობა, საიტის კოდშიც არსებობს
    const src = ['src/lib/thread.js', 'src/views/posts/Write.astro', 'src/pages/events/new.astro'].map((f) => fs.readFileSync(new URL(`../../${f}`, import.meta.url), 'utf8')).join('\n');
    for (const name of ['comment_add', 'post_create', 'event_submit']) expect(src).toContain(`capture('${name}'`);
  });
});

describe('რას აბრუნებს', () => {
  it('PostHog-ის სტრიქონები → გვერდის მონაცემი', async () => {
    const res = await handle(post({ days: 7 }), ENV, net().fetchFn, () => Date.parse('2026-12-09T12:00:00Z'));
    expect(res.headers.get('Access-Control-Allow-Origin')).toBe('*');
    expect(res.headers.get('Cache-Control')).toBe('no-store');
    const data = await res.json();
    expect(data).toMatchObject({
      days: 7, at: '2026-12-09T12:00:00.000Z',
      totals: { sessions: 5, bounces: 1, views: 28, visitors: 4, members: 2 },
      daily: [{ day: '2026-12-08', views: 3, visitors: 2, sessions: 2 }, { day: '2026-12-09', views: 25, visitors: 2, sessions: 3 }],
      sections: [{ section: 'posts', views: 8, visitors: 2 }, { section: '', views: 1, visitors: 1 }],
      leave: [{ section: 'posts', seconds: 31.335, scroll: 0.3195, leaves: 7 }],
      exits: [{ section: 'privacy', exits: 2 }],
      pages: [{ path: '/posts/view/', views: 4, visitors: 2 }],
      events: [{ event: 'comment_add', total: 2, visitors: 2 }],
      sources: [{ source: '$direct', sessions: 5 }],
      devices: [{ device: 'Desktop', visitors: 4 }],
    });
    expect(data.funnels.map((f) => f.key)).toEqual(FUNNELS.map((f) => f.key));
    expect(data.funnels[0].steps).toEqual([100, 99, 98]);
    expect(data.funnels.flatMap((f) => f.steps)).toEqual(STEPS.map((_, i) => 100 - i));
    expect(data.cached).toBeUndefined();
  });

  it('ცარიელი ან გაფუჭებული პასუხი ნულებად იქცევა და არ ტყდება', () => {
    const data = shape(30, {}, new Date(0));
    expect(data.totals).toEqual({ sessions: 0, bounces: 0, views: 0, visitors: 0, members: 0 });
    expect(data.daily).toEqual([]);
    expect(data.funnels.every((f) => f.steps.every((n) => n === 0))).toBe(true);
    expect(shape(30, { totals: { results: [[null, 'x', '7']] }, sections: { results: [[null, null, null]] } }).totals).toMatchObject({ sessions: 0, bounces: 0, views: 7 });
    expect(shape(30, { sections: { results: [[null, 'x', 2]] } }).sections).toEqual([{ section: '', views: 0, visitors: 2 }]);
  });

  it('იგივე პერიოდი 10 წუთი მეხსიერებიდან ბრუნდება; „განახლება“ წუთში ერთხელ მოქმედებს', async () => {
    const n = net();
    let t = Date.parse('2026-12-09T12:00:00Z');
    const now = () => t;
    await handle(post({ days: 30 }), ENV, n.fetchFn, now);
    expect(n.posthog()).toHaveLength(10);
    t += 5 * 60 * 1000;
    const again = await (await handle(post({ days: 30 }), ENV, n.fetchFn, now)).json();
    expect(again.cached).toBe(true);
    expect(again.at).toBe('2026-12-09T12:00:00.000Z');
    expect(n.posthog()).toHaveLength(10);
    // სხვა პერიოდი ცალკე ინახება
    await handle(post({ days: 7 }), ENV, n.fetchFn, now);
    expect(n.posthog()).toHaveLength(20);
    // „განახლება“ 5 წუთის მერე მუშაობს, მაშინვე გამეორებული არა
    expect((await (await handle(post({ days: 30, fresh: true }), ENV, n.fetchFn, now)).json()).cached).toBeUndefined();
    expect(n.posthog()).toHaveLength(30);
    t += 20 * 1000;
    expect((await (await handle(post({ days: 30, fresh: true }), ENV, n.fetchFn, now)).json()).cached).toBe(true);
    t += 11 * 60 * 1000;
    expect((await (await handle(post({ days: 30 }), ENV, n.fetchFn, now)).json()).cached).toBeUndefined();
    // მეხსიერება დონის შემოწმებას არ ცვლის
    expect((await handle(post({ days: 30 }), ENV, net({ rank: 1 }).fetchFn, now)).status).toBe(403);
  });

  it('PostHog-ის უარი გასაგები კოდით ბრუნდება და გასაღები პასუხში არ ჩანს', async () => {
    for (const [ph, error] of [[401, 'posthog key'], [403, 'posthog key'], [429, 'posthog busy'], [500, 'posthog failed']]) {
      forget();
      const res = await handle(post(), ENV, net({ ph }).fetchFn);
      expect(res.status).toBe(502);
      const text = await res.text();
      expect(JSON.parse(text)).toEqual({ error });
      expect(text).not.toContain('phx_');
    }
    // ჩავარდნილი პასუხი მეხსიერებაში არ რჩება
    expect((await handle(post(), ENV, net().fetchFn)).status).toBe(200);
  });

  it('ფაილს იმპორტი არ აქვს (პანელიდან ერთ ფაილად იდება) და გასაღები კოდში არ წერია', () => {
    expect(SRC).not.toMatch(/^\s*import\s/m);
    expect(SRC).not.toMatch(/phx_[A-Za-z0-9]/);
    expect(SRC).toContain('D.serve(');
  });
});
