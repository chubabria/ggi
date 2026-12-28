// ადმინის გადაწყვეტილებები (/admin/games/, მიგრაცია 027) → რეპოს ფაილები. სუფთა ფუნქციები.
const SLUG = /^[a-z0-9-]{1,80}$/;
const KEY = /^([0-9]{1,10}|gp:[A-Za-z0-9_.]{1,150}|itch:[a-z0-9-]{1,63}\.itch\.io\/[a-z0-9_-]{1,100})$/;

// ბაზის საჯარო ფუნქცია game_decisions(). null = Supabase გამართული არ არის.
export function decisionsRequest(env = {}) {
  const base = String(env.SUPABASE_URL || env.PUBLIC_SUPABASE_URL || '').trim().replace(/\/+$/, '');
  const key = String(env.SUPABASE_ANON_KEY || env.PUBLIC_SUPABASE_ANON_KEY || '').trim();
  if (!key || !/^https:\/\/[a-z0-9.-]+$/i.test(base)) return null;
  return {
    url: `${base}/rest/v1/rpc/game_decisions`,
    init: { method: 'POST', headers: { apikey: key, authorization: `Bearer ${key}`, 'content-type': 'application/json' }, body: '{}' },
  };
}

// ბაზის პასუხი → { blocked: [slug], returned: { games, names } }. არასწორი ფორმის პასუხზე null: მაშინ ფაილები უცვლელი რჩება,
// რომ შეცდომამ დაბლოკილი თამაში საიტზე არ დააბრუნოს.
export function decisionFiles(feed) {
  if (!feed || !['blocked', 'returned', 'names'].every((k) => Array.isArray(feed[k]))) return null;
  if (!feed.blocked.every((s) => SLUG.test(s))) return null;
  if (!feed.returned.every((r) => KEY.test(r?.key ?? '') && SLUG.test(r.studio ?? '') && !Number.isNaN(Date.parse(r.at)))) return null;
  if (!feed.names.every((n) => SLUG.test(n?.studio ?? '') && typeof n.developer === 'string' && n.developer.length <= 60 && !/[<>\p{Cc}]/u.test(n.developer))) return null;
  const by = (f) => (a, b) => (f(a) < f(b) ? -1 : f(a) > f(b) ? 1 : 0);
  return {
    blocked: [...new Set(feed.blocked)].sort(),
    returned: {
      games: feed.returned.map(({ key, studio, at }) => ({ key, studio, at })).sort(by((r) => r.key)),
      names: feed.names.map(({ studio, developer }) => ({ studio, developer })).sort(by((n) => `${n.studio} ${n.developer}`)),
    },
  };
}
export const fileText = (v) => `${JSON.stringify(v, null, 2)}\n`;
