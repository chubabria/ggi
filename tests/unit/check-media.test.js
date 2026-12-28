// ფოტოების ფილტრი (supabase/functions/check-media): რას ბლოკავს, რას უგზავნის OpenAI-ს და რა ხდება, როცა რამე არ მუშაობს.
import { describe, it, expect } from 'vitest';
import { handle, judge, LIMITS } from '../../supabase/functions/check-media/index.ts';

const NAME = 'ffffffff-0000-4000-8000-0000000000f1.webp';
const ENV = { SUPABASE_URL: 'https://db.example/', SUPABASE_ANON_KEY: 'anon', SUPABASE_SERVICE_ROLE_KEY: 'service', OPENAI_API_KEY: 'sk-secret' };
const answer = (over = {}) => ({ results: [{ category_scores: { sexual: 0.01, violence: 0.95, 'violence/graphic': 0.2, 'self-harm': 0, ...over } }] });

function net({ begin = 'check', beginStatus = 200, ai = answer(), aiStatus = 200, finish = 204, file = 200 } = {}) {
  const calls = [];
  const fetchFn = async (url, init = {}) => {
    calls.push({ url, init, body: init.body ? JSON.parse(init.body) : null });
    if (url.endsWith('/begin_media_check')) return beginStatus === 200 ? Response.json(begin) : new Response('{}', { status: beginStatus });
    if (url.endsWith('/finish_media_check')) return new Response(null, { status: finish });
    if (url.startsWith('https://api.openai.com/')) { if (ai instanceof Error) throw ai; return aiStatus === 200 ? Response.json(ai) : new Response('{}', { status: aiStatus }); }
    if (init.method === 'DELETE') return Response.json([]);
    return file === 200 ? new Response(new Uint8Array([1, 2, 3])) : new Response('', { status: file });
  };
  return { fetchFn, calls, to: (part) => calls.filter((c) => c.url.includes(part)), removed: () => calls.filter((c) => c.init.method === 'DELETE') };
}
const ask = (body = { bucket: 'post-media', name: NAME }, headers = { Authorization: 'Bearer user-token', apikey: 'pub' }) =>
  new Request('https://fn.example/check-media', { method: 'POST', headers, body: JSON.stringify(body) });
const run = async (n, req = ask(), env = ENV) => { const r = await handle(req, env, n.fetchFn); return { status: r.status, body: await r.json() }; };

describe('გადაწყვეტილება', () => {
  it('სიშიშვლე და სისხლიანი ძალადობა იბლოკება; ჩვეულებრივი ძალადობა თამაშიდან არა', () => {
    expect(judge(answer()).ok).toBe(true);
    for (const [key, limit] of Object.entries(LIMITS)) {
      expect(judge(answer({ [key]: limit })).ok, key).toBe(false);
      expect(judge(answer({ [key]: limit - 0.01 })).ok, key).toBe(true);
    }
    for (const bad of [null, {}, { results: [] }, { results: [{ category_scores: {} }] }]) expect(judge(bad)).toBeNull();
  });
});

describe('შემოწმება', () => {
  it('სუფთა ფოტო: OpenAI-ს მხოლოდ სურათი ეგზავნება, შედეგი სერვერის გასაღებით იწერება, ფაილი რჩება', async () => {
    const n = net();
    expect(await run(n)).toEqual({ status: 200, body: { result: 'ok' } });
    expect(n.to('begin_media_check')[0].init.headers.Authorization).toBe('Bearer user-token');
    const [ai] = n.to('api.openai.com');
    expect(ai.body).toEqual({ model: 'omni-moderation-latest', input: [{ type: 'image_url', image_url: { url: 'data:image/webp;base64,AQID' } }] });
    expect(JSON.stringify(ai)).not.toMatch(/user-token|service/);
    const [fin] = n.to('finish_media_check');
    expect(fin.init.headers.Authorization).toBe('Bearer service');
    expect(fin.body).toMatchObject({ p_bucket: 'post-media', p_name: NAME, p_verdict: 'ok' });
    expect(n.removed()).toEqual([]);
  });
  it('აკრძალული ფოტო: იწერება „blocked“ და ფაილი იშლება', async () => {
    const n = net({ ai: answer({ sexual: 0.97 }) });
    expect(await run(n)).toEqual({ status: 200, body: { result: 'blocked' } });
    expect(n.to('finish_media_check')[0].body.p_verdict).toBe('blocked');
    expect(n.removed().map((c) => [c.url, c.body])).toEqual([['https://db.example/storage/v1/object/post-media', { prefixes: [NAME] }]]);
  });
  it('უკვე შემოწმებული მეორედ აღარ იგზავნება', async () => {
    for (const state of ['ok', 'blocked']) {
      const n = net({ begin: state });
      expect(await run(n)).toEqual({ status: 200, body: { result: state } });
      expect(n.calls).toHaveLength(1);
    }
  });
});

describe('უარი და შეცდომა: ფოტო შემოწმებულად არასდროს ითვლება', () => {
  it('სტუმარი, სხვისი ფაილი, უცხო კალათა ან სახელი, გასაღების გარეშე', async () => {
    const n = net();
    expect((await run(n, ask(undefined, {}))).status).toBe(401);
    for (const body of [{ bucket: 'event-docs', name: NAME }, { bucket: 'post-media', name: `../${NAME}` }, { bucket: 'post-media' }, null]) expect((await run(n, ask(body))).status).toBe(400);
    expect((await run(n, ask(), { ...ENV, OPENAI_API_KEY: '' })).status).toBe(503);
    expect(n.calls).toEqual([]);
    const other = net({ beginStatus: 400 });
    expect((await run(other)).status).toBe(403);
    expect(other.to('api.openai.com')).toEqual([]);
  });
  it('OpenAI, საცავი ან ბაზა არ მუშაობს', async () => {
    for (const [opts, error] of [[{ aiStatus: 401 }, 'openai key'], [{ aiStatus: 429 }, 'openai busy'], [{ aiStatus: 500 }, 'openai failed'], [{ ai: {} }, 'openai failed'], [{ ai: new Error('timeout') }, 'failed'], [{ file: 404 }, 'file']]) {
      const n = net(opts);
      expect(await run(n), error).toEqual({ status: 502, body: { error } });
      expect(n.to('finish_media_check')).toEqual([]);
      expect(n.removed()).toEqual([]);
    }
    expect(await run(net({ finish: 500 }))).toEqual({ status: 502, body: { error: 'database' } });
  });
});
