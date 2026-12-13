// შესვლის გარე სერვისები (OAuth). რომელი ჩანს, წყვეტს PUBLIC_AUTH_PROVIDERS: მძიმით გამოყოფილი სია,
// მაგ. "google,discord". თითოეული Supabase-ში უნდა იყოს ჩართული (Authentication → Sign In / Providers).
export const NAMES = { google: 'Google', discord: 'Discord' };

export function parseProviders(raw) {
  const seen = new Set();
  for (const s of String(raw || '').split(',')) {
    const p = s.trim().toLowerCase();
    if (/^[a-z0-9_]{2,20}$/.test(p)) seen.add(p);
  }
  return [...seen];
}

export const providerName = (p) => NAMES[p] || p;

// „Google-ით“, „Google-ით ან Discord-ით“, „Google-ით, Discord-ით ან X-ით“; ცარიელ სიაზე ''.
export function providerList(list) {
  const words = (list || []).map((p) => `${providerName(p)}-ით`);
  if (words.length < 2) return words.join('');
  return `${words.slice(0, -1).join(', ')} ან ${words.at(-1)}`;
}
