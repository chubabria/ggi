// GGI — ატვირთული ფოტოს ავტომატური შემოწმება (სიშიშვლე, სისხლიანი ძალადობა, თვითდაზიანება).
// Supabase Edge Function. გვერდი მას ატვირთვის მერე იძახებს, პოსტის ან კომენტარის შენახვამდე:
//   1. ბაზა ამბობს, ამ წევრის ატვირთულია თუ არა ფაილი და საჭიროა თუ არა შემოწმება (begin_media_check);
//   2. ფოტო ეგზავნება OpenAI Moderation-ს (უფასო მოდელია): მხოლოდ სურათი, წევრის სახელისა და ტექსტის გარეშე;
//   3. პასუხი ბაზაში იწერება (finish_media_check); აკრძალული ფაილი მაშინვე იშლება კალათიდან.
// გვერდს არავინ ენდობა: შეუმოწმებელ ფაილს ბაზა პოსტზე ან კომენტარზე არ მიაბამს (027_media_filter.sql), როცა ფილტრი ჩართულია.
// საიდუმლოება: OPENAI_API_KEY. SUPABASE_URL და SUPABASE_SERVICE_ROLE_KEY ფუნქციას თავისით აქვს.
// ფაილს იმპორტი არ აქვს: პანელიდან ერთ ფაილად იდება და ტესტიც იმავე კოდს უშვებს (tests/unit/check-media.test.js).

export const BUCKETS = ['post-media', 'comment-media'];
const NAME = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}[.](jpg|png|webp|gif)$/;
const TYPES = { jpg: 'image/jpeg', png: 'image/png', webp: 'image/webp', gif: 'image/gif' };
const MAX_BYTES = 5242880;
// რა ქულიდან იბლოკება. ძალადობა მხოლოდ სისხლიანი და მაღალი ზღვრით: თამაშის სქრინშოტი სროლით ჩვეულებრივი რამაა.
export const LIMITS = { sexual: 0.5, 'violence/graphic': 0.9, 'self-harm': 0.8, 'self-harm/intent': 0.8, 'self-harm/instructions': 0.8 };

// OpenAI-ის პასუხი → { ok, scores } ან null, თუ პასუხი გაუგებარია (მაშინ ფოტო შემოწმებულად არ ითვლება).
export function judge(answer) {
  const all = answer?.results?.[0]?.category_scores;
  if (!all || !Number.isFinite(all.sexual)) return null;
  const scores = {};
  let ok = true;
  for (const [key, limit] of Object.entries(LIMITS)) {
    const n = Number(all[key]) || 0;
    scores[key] = Math.round(n * 1000) / 1000;
    if (n >= limit) ok = false;
  }
  return { ok, scores };
}

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const reply = (status, body) => new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });

function base64(bytes) {
  let s = '';
  for (let i = 0; i < bytes.length; i += 32768) s += String.fromCharCode(...bytes.subarray(i, i + 32768));
  return btoa(s);
}

export async function handle(req, env, fetchFn = fetch) {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
  if (req.method !== 'POST') return reply(405, { error: 'method' });
  const auth = req.headers.get('Authorization') || '';
  const key = env.SUPABASE_SERVICE_ROLE_KEY;
  if (!/^Bearer \S+$/.test(auth) || !env.SUPABASE_URL) return reply(401, { error: 'not signed in' });
  if (!env.OPENAI_API_KEY || !key) return reply(503, { error: 'not configured' });

  let body = null;
  try { body = await req.json(); } catch { /* ქვემოთ უარი */ }
  const bucket = body?.bucket;
  const name = body?.name;
  if (!BUCKETS.includes(bucket) || typeof name !== 'string' || !NAME.test(name)) return reply(400, { error: 'bad request' });

  const base = env.SUPABASE_URL.replace(/\/+$/, '');
  const rpc = (fn, args, token, apikey) => fetchFn(`${base}/rest/v1/rpc/${fn}`, {
    method: 'POST', headers: { Authorization: token, apikey, 'Content-Type': 'application/json' }, body: JSON.stringify(args),
  });

  try {
    // წევრის საკუთარი ნიშნით: სხვის ფაილზე ბაზა უარს ამბობს.
    const begun = await rpc('begin_media_check', { p_bucket: bucket, p_name: name }, auth, req.headers.get('apikey') || env.SUPABASE_ANON_KEY || '');
    if (!begun.ok) return reply(403, { error: 'refused' });
    const state = await begun.json();
    if (state === 'ok' || state === 'blocked') return reply(200, { result: state });

    const file = await fetchFn(`${base}/storage/v1/object/${bucket}/${name}`, { headers: { Authorization: `Bearer ${key}`, apikey: key } });
    if (!file.ok) return reply(502, { error: 'file' });
    const bytes = new Uint8Array(await file.arrayBuffer());
    if (!bytes.length || bytes.length > MAX_BYTES) return reply(502, { error: 'file' });

    const res = await fetchFn('https://api.openai.com/v1/moderations', {
      method: 'POST',
      headers: { Authorization: `Bearer ${env.OPENAI_API_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ model: 'omni-moderation-latest', input: [{ type: 'image_url', image_url: { url: `data:${TYPES[name.split('.')[1]]};base64,${base64(bytes)}` } }] }),
      signal: AbortSignal.timeout(20000),
    });
    if (!res.ok) { console.error('openai', res.status); return reply(502, { error: res.status === 401 ? 'openai key' : res.status === 429 ? 'openai busy' : 'openai failed' }); }
    const verdict = judge(await res.json());
    if (!verdict) return reply(502, { error: 'openai failed' });

    const result = verdict.ok ? 'ok' : 'blocked';
    const done = await rpc('finish_media_check', { p_bucket: bucket, p_name: name, p_verdict: result, p_scores: verdict.scores }, `Bearer ${key}`, key);
    if (!done.ok) return reply(502, { error: 'database' });
    if (!verdict.ok) {
      const gone = await fetchFn(`${base}/storage/v1/object/${bucket}`, {
        method: 'DELETE', headers: { Authorization: `Bearer ${key}`, apikey: key, 'Content-Type': 'application/json' }, body: JSON.stringify({ prefixes: [name] }),
      });
      if (!gone.ok) console.error('storage delete', gone.status);
    }
    return reply(200, { result });
  } catch (e) {
    console.error('check-media', e?.name || 'error');
    return reply(502, { error: 'failed' });
  }
}

// Supabase-ზე ფუნქცია Deno-ში ეშვება; ტესტში Deno არ არის და handle პირდაპირ იძახება.
// deno-lint-ignore no-explicit-any
const D = (globalThis as any).Deno;
if (D?.serve) D.serve((req) => handle(req, D.env.toObject()));
