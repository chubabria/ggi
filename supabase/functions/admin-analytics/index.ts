// GGI — ვიზიტების ანალიტიკა ადმინის გვერდისთვის (/admin/analytics/).
// Supabase Edge Function. გვერდი PostHog-ს პირდაპირ ვერ ჰკითხავს: ამას პირადი API გასაღები სჭირდება, რომელიც საიდუმლოა
// და ბრაუზერში არ უნდა მოხვდეს. ამიტომ გასაღები აქ ინახება (Edge Function secret), ფუნქცია კი:
//   1. ამოწმებს, რომ გამომძახებელი შესულია და ადმინია (my_rank() >= 2, იმავე წესით, რითაც ბაზა);
//   2. PostHog-ს უგზავნის მხოლოდ ქვემოთ ჩაწერილ შეკითხვებს (გვერდიდან SQL არ მოდის, მხოლოდ პერიოდი);
//   3. აბრუნებს მხოლოდ ჯამებს: არც ერთი ვიზიტორის ნომერი ან ცალკეული მოვლენა პასუხში არ არის.
// საიდუმლოებები: POSTHOG_PERSONAL_API_KEY (მხოლოდ „Query: Read“ უფლებით) და POSTHOG_PROJECT_ID.
// ფაილს იმპორტი არ აქვს, რომ Supabase-ის პანელიდან ერთ ფაილად დაიდოს და ტესტმაც იგივე კოდი გაუშვას
// (tests/unit/admin-analytics.test.js). ნაბიჯების და მოვლენების ქართული სახელები გვერდზეა: src/lib/insights.js.

export const PERIODS = [7, 30, 90];
const CACHE_MS = 10 * 60 * 1000;
const FRESH_MS = 60 * 1000;

// მისამართი საიტის ფესვიდან: GitHub Pages-ზე საიტი /ggi/-შია, საკუთარ დომენზე ფესვში.
const PATH = "replaceRegexpOne(coalesce(properties.$pathname, ''), '^/ggi(/|$)', '/')";
// განყოფილება = მისამართის პირველი ნაწილი ('' = მთავარი გვერდი).
const SECTION = `splitByChar('/', ${PATH})[2]`;
const since = (days) => `timestamp >= now() - interval ${days} day`;
const view = (cond) => `event = '$pageview' and ${cond}`;

// ძაბრები: თითო ნაბიჯი პირობაა მოვლენაზე. ვიზიტორი ნაბიჯზე ითვლება, თუ წინა ნაბიჯიც გაიარა და ეს მის შემდეგ მოხდა.
// პირობებში p = მისამართი, s = განყოფილება, m = შესულია თუ არა (იხ. funnelSql-ის შიდა შეკითხვა).
const on = (path) => `event = '$pageview' and p = '${path}'`;
const under = (section) => `event = '$pageview' and s = '${section}'`;
const did = (name) => `event = '${name}'`;
export const FUNNELS = [
  { key: 'signin', steps: ["event = '$pageview'", on('/login/'), "m = 'true'"] },
  { key: 'store', steps: ["event = '$pageview' and s = 'games' and p != '/games/'", did('store_click')] },
  { key: 'post', steps: [under('posts'), on('/posts/new/'), did('post_create')] },
  { key: 'comment', steps: [on('/posts/view/'), did('comment_add')] },
  { key: 'playtest', steps: [under('playtests'), did('playtest_build'), did('playtest_report')] },
  { key: 'event', steps: [under('events'), on('/events/new/'), did('event_submit')] },
  { key: 'news', steps: [under('news'), did('news_read')] },
  { key: 'video', steps: [under('videos'), did('video_play'), did('video_watched')] },
];

function funnelSql(days) {
  const inner = [];
  const outer = [];
  FUNNELS.forEach((f, i) => {
    f.steps.forEach((cond, s) => {
      inner.push(`countIf(${cond}) as n${i}_${s}`, `minIf(timestamp, ${cond}) as a${i}_${s}`, `maxIf(timestamp, ${cond}) as z${i}_${s}`);
      // ნაბიჯი s გავლილია, თუ ყველა წინა ნაბიჯი მოხდა და ყოველი მომდევნო წინას პირველი შემთხვევის შემდეგ.
      const passed = [];
      for (let k = 0; k <= s; k++) {
        passed.push(`n${i}_${k} > 0`);
        if (k > 0) passed.push(`z${i}_${k} >= a${i}_${k - 1}`);
      }
      outer.push(`countIf(${passed.join(' and ')}) as f${i}_${s}`);
    });
  });
  return `select ${outer.join(', ')} from (select who, ${inner.join(', ')}
    from (select distinct_id as who, timestamp, event, ${PATH} as p, ${SECTION} as s, properties.member as m from events where ${since(days)})
    group by who)`;
}

// შეკითხვები PostHog-ისთვის (HogQL). ყველა მხოლოდ ჯამებს აბრუნებს.
export const queries = (days) => ({
  daily: `select toDate(timestamp) as day, count() as views, uniq(distinct_id) as visitors, uniq(properties.$session_id) as sessions
            from events where ${view(since(days))} group by day order by day`,
  totals: `select count() as sessions, countIf(n = 1) as bounces, sum(n) as views, uniq(who) as visitors, uniqIf(who, signed > 0) as members
             from (select properties.$session_id as sid, count() as n, any(distinct_id) as who, countIf(properties.member = 'true') as signed
                     from events where ${view(since(days))} group by sid)`,
  sections: `select ${SECTION} as section, count() as views, uniq(distinct_id) as visitors
               from events where ${view(since(days))} group by section order by views desc limit 40`,
  leave: `select ${SECTION} as section, median(toFloat(properties.$prev_pageview_duration)) as seconds,
                 avg(toFloat(properties.$prev_pageview_max_scroll_percentage)) as scroll, count() as leaves
            from events where event = '$pageleave' and ${since(days)} group by section order by leaves desc limit 40`,
  exits: `select section, count() as exits
            from (select properties.$session_id as sid, argMax(${SECTION}, timestamp) as section from events where ${view(since(days))} group by sid)
           group by section order by exits desc limit 40`,
  pages: `select ${PATH} as path, count() as views, uniq(distinct_id) as visitors
            from events where ${view(since(days))} group by path order by views desc limit 15`,
  events: `select event, count() as total, uniq(distinct_id) as visitors
             from events where ${since(days)} and not startsWith(event, '$') group by event order by total desc limit 60`,
  // საიდან დაიწყო სესია; საიტის შიგნით გადასვლა (იგივე მისამართი) წყაროდ არ ითვლება.
  sources: `select if(came = host, '$direct', came) as source, count() as sessions
              from (select properties.$session_id as sid, argMin(coalesce(nullIf(properties.$referring_domain, ''), '$direct'), timestamp) as came,
                           argMin(coalesce(properties.$host, ''), timestamp) as host
                      from events where ${view(since(days))} group by sid)
             group by source order by sessions desc limit 10`,
  devices: `select coalesce(nullIf(properties.$device_type, ''), 'unknown') as device, uniq(distinct_id) as visitors
              from events where ${view(since(days))} group by device order by visitors desc limit 6`,
  funnels: funnelSql(days),
});

const num = (v) => { const n = Number(v); return Number.isFinite(n) ? n : 0; };
const text = (v) => (v == null ? '' : String(v));
const table = (res, cols) => (res?.results || []).map((row) => Object.fromEntries(cols.map(([name, cast], i) => [name, cast(row[i])])));

// PostHog-ის პასუხები → გვერდის მონაცემი.
export function shape(days, r, now = new Date()) {
  const t = (r.totals?.results || [])[0] || [];
  const f = (r.funnels?.results || [])[0] || [];
  let at = 0;
  return {
    days,
    at: now.toISOString(),
    totals: { sessions: num(t[0]), bounces: num(t[1]), views: num(t[2]), visitors: num(t[3]), members: num(t[4]) },
    daily: table(r.daily, [['day', (v) => text(v).slice(0, 10)], ['views', num], ['visitors', num], ['sessions', num]]),
    sections: table(r.sections, [['section', text], ['views', num], ['visitors', num]]),
    leave: table(r.leave, [['section', text], ['seconds', num], ['scroll', num], ['leaves', num]]),
    exits: table(r.exits, [['section', text], ['exits', num]]),
    pages: table(r.pages, [['path', text], ['views', num], ['visitors', num]]),
    events: table(r.events, [['event', text], ['total', num], ['visitors', num]]),
    sources: table(r.sources, [['source', text], ['sessions', num]]),
    devices: table(r.devices, [['device', text], ['visitors', num]]),
    funnels: FUNNELS.map((fn) => ({ key: fn.key, steps: fn.steps.map(() => num(f[at++])) })),
  };
}

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const reply = (status, body) => new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });

const cache = new Map();
export const forget = () => cache.clear();

async function ask(env, name, sql, fetchFn) {
  const host = (env.POSTHOG_HOST || 'https://eu.posthog.com').replace(/\/+$/, '');
  const res = await fetchFn(`${host}/api/projects/${encodeURIComponent(env.POSTHOG_PROJECT_ID)}/query/`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${env.POSTHOG_PERSONAL_API_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ query: { kind: 'HogQLQuery', query: sql }, name: `ggi-admin-${name}` }),
  });
  if (!res.ok) throw Object.assign(new Error(`posthog ${res.status}`), { status: res.status });
  return res.json();
}

// ერთდროულად მაქსიმუმ სამი შეკითხვა: PostHog პარალელურ შეკითხვებს ზღუდავს.
async function runAll(env, days, fetchFn) {
  const list = Object.entries(queries(days));
  const out = {};
  for (let i = 0; i < list.length; i += 3) {
    await Promise.all(list.slice(i, i + 3).map(async ([name, sql]) => { out[name] = await ask(env, name, sql, fetchFn); }));
  }
  return out;
}

export async function handle(req, env, fetchFn = fetch, now = () => Date.now()) {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
  if (req.method !== 'POST') return reply(405, { error: 'method' });

  // ვინ კითხულობს: იგივე შესვლის ნიშნით ბაზას ვეკითხებით დონეს. ნიშანი არსად ინახება.
  const auth = req.headers.get('Authorization') || '';
  if (!/^Bearer \S+$/.test(auth) || !env.SUPABASE_URL) return reply(401, { error: 'not signed in' });
  let rank = null;
  try {
    const who = await fetchFn(`${env.SUPABASE_URL.replace(/\/+$/, '')}/rest/v1/rpc/my_rank`, {
      method: 'POST',
      headers: { Authorization: auth, apikey: req.headers.get('apikey') || env.SUPABASE_ANON_KEY || '', 'Content-Type': 'application/json' },
      body: '{}',
    });
    if (who.ok) rank = Number(await who.json());
  } catch { /* ბაზა არ პასუხობს: უარი */ }
  if (rank === null || !Number.isFinite(rank)) return reply(401, { error: 'not signed in' });
  if (rank < 2) return reply(403, { error: 'forbidden' });

  let body = {};
  try { body = await req.json(); } catch { /* ცარიელი ტანი = ნაგულისხმევი პერიოდი */ }
  const days = PERIODS.includes(body?.days) ? body.days : 30;
  if (!env.POSTHOG_PERSONAL_API_KEY || !/^\d+$/.test(env.POSTHOG_PROJECT_ID || '')) return reply(503, { error: 'not configured' });

  // იგივე პერიოდი 10 წუთი მეხსიერებიდან ბრუნდება; „განახლება“ (fresh) მოქმედებს არა უხშირეს წუთში ერთხელ.
  const hit = cache.get(days);
  const age = hit ? now() - hit.at : Infinity;
  if (hit && age < (body?.fresh === true ? FRESH_MS : CACHE_MS)) return reply(200, { ...hit.data, cached: true });

  try {
    const data = shape(days, await runAll(env, days, fetchFn), new Date(now()));
    cache.set(days, { at: now(), data });
    return reply(200, data);
  } catch (e) {
    const status = e?.status;
    if (status === 401 || status === 403) return reply(502, { error: 'posthog key' });
    if (status === 429) return reply(502, { error: 'posthog busy' });
    return reply(502, { error: 'posthog failed' });
  }
}

// Supabase-ზე ფუნქცია Deno-ში ეშვება; ტესტში Deno არ არის და handle პირდაპირ იძახება.
// deno-lint-ignore no-explicit-any
const D = (globalThis as any).Deno;
if (D?.serve) D.serve((req) => handle(req, D.env.toObject()));
