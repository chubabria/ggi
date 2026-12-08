// „ტესტირება ღიაა“ ნიშანი თამაშის ბარათებზე. რომელ თამაშზეა ღია ტესტი, ბაზამ იცის (playtest_list);
// პასუხი რამდენიმე წუთით ამ ჩანართში ინახება, რომ ყოველ გვერდზე ბაზას თავიდან არ ვკითხოთ.
// ინახება მხოლოდ თამაშების სია (საჯარო მონაცემი): არც ვერსიის ბმული, არც წევრის ანგარიში.
import { supabase } from './supabase.js';
import { openSlugs } from './playtests.js';

const KEY = 'ggi-open-tests';
const TTL = 5 * 60 * 1000;

function cached(now) {
  try {
    const c = JSON.parse(sessionStorage.getItem(KEY));
    return c && Array.isArray(c.slugs) && now - c.t < TTL && now >= c.t ? c.slugs.filter((s) => typeof s === 'string') : null;
  } catch { return null; }
}

// გუნდის გვერდი ამას იძახებს ტესტის გახსნის ან დახურვის შემდეგ, რომ ნიშანი მაშინვე განახლდეს.
export function forgetOpenTests() {
  try { sessionStorage.removeItem(KEY); } catch { /* პირადი რეჟიმი */ }
}

let pending = null;
export function openTestSlugs(now = Date.now()) {
  if (!supabase) return Promise.resolve(new Set());
  const hit = cached(now);
  if (hit) return Promise.resolve(new Set(hit));
  pending ||= supabase.rpc('playtest_list').then(({ data, error }) => {
    pending = null;
    if (error || !Array.isArray(data)) return new Set();
    const slugs = openSlugs(data, now);
    try { sessionStorage.setItem(KEY, JSON.stringify({ t: now, slugs: [...slugs] })); } catch { /* პირადი რეჟიმი */ }
    return slugs;
  }, () => { pending = null; return new Set(); });
  return pending;
}

export async function markCards(root = document) {
  const tags = [...root.querySelectorAll('[data-playtest-tag]')];
  if (!tags.length) return;
  const open = await openTestSlugs();
  for (const t of tags) t.hidden = !open.has(t.dataset.playtestTag);
}
