// GGI — გამოწერის გაუქმება ერთი დაჭერით, თვითონ მეილის პროგრამიდან (RFC 8058, List-Unsubscribe-Post).
// Supabase Edge Function. Gmail და სხვები ღილაკზე „Unsubscribe“ აგზავნიან POST-ს ამ მისამართზე: ?t=<გასაღები>&l=<ენა>.
// POST აუქმებს მაშინვე (public.unsubscribe). GET არაფერს აუქმებს: მეილის დამცავი პროგრამები ბმულებს თვითონ ხსნიან,
// ამიტომ ადამიანი გაუქმების გვერდზე გადადის და იქ აჭერს ღილაკს.
// შესვლა არ სჭირდება („Verify JWT“ გამორთულია): გასაღები მხოლოდ მეილის მიმღებმა იცის და მხოლოდ ამ ერთ გამოწერას აუქმებს.
// SUPABASE_URL და SUPABASE_ANON_KEY ფუნქციას თავისით აქვს. SITE_URL არასავალდებულოა. გასაღები ლოგში არ იწერება.
// ფაილს იმპორტი არ აქვს: პანელიდან ერთ ფაილად იდება და ტესტიც იმავე კოდს უშვებს (tests/unit/news-mail.test.js).

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const empty = (status, headers = {}) => new Response(null, { status, headers: { 'Cache-Control': 'no-store', ...headers } });

export async function handle(req, env, fetchFn = fetch) {
  const q = new URL(req.url).searchParams;
  const token = q.get('t') || '';
  if (req.method === 'GET' || req.method === 'HEAD') {
    const site = (env.SITE_URL || 'https://ggi.ge').replace(/\/+$/, '');
    return empty(302, { Location: `${site}${q.get('l') === 'ka' ? '' : '/en'}/unsubscribe/${UUID.test(token) ? `?t=${token}` : ''}` });
  }
  if (req.method !== 'POST') return empty(405, { Allow: 'GET, POST' });
  if (!UUID.test(token)) return empty(400);
  if (!env.SUPABASE_URL || !env.SUPABASE_ANON_KEY) return empty(503);
  try {
    const r = await fetchFn(`${env.SUPABASE_URL.replace(/\/+$/, '')}/rest/v1/rpc/unsubscribe`, {
      method: 'POST',
      headers: { apikey: env.SUPABASE_ANON_KEY, Authorization: `Bearer ${env.SUPABASE_ANON_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ t: token }),
    });
    // უკვე გაუქმებულიც წარმატებაა. ბაზის შეცდომაზე 502: მეილის პროგრამა თავიდან სცდის.
    return empty(r.ok ? 200 : 502);
  } catch {
    return empty(502);
  }
}

// Supabase-ზე ფუნქცია Deno-ში ეშვება; ტესტში Deno არ არის და handle პირდაპირ იძახება.
// deno-lint-ignore no-explicit-any
const D = (globalThis as any).Deno;
if (D?.serve) D.serve((req) => handle(req, D.env.toObject()));
