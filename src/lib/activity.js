// აქტივობის ქულები ბრაუზერის მხარეს: ეუბნება ბაზას, რომ წევრმა რაღაც წაიკითხა, ნახა ან მაღაზიაზე გადავიდა.
// ქულას და ლიმიტებს ბაზა წყვეტს (supabase/migrations/003_activity.sql); აქ მხოლოდ ზედმეტ მოთხოვნებს ვარიდებთ თავს.
import { supabase, currentUser } from './supabase.js';
import { KA } from '../i18n/ka-default.js';

const KEY = 'ggi-activity';
const seen = () => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } };
function remember(id, mark) {
  try {
    const all = seen();
    all[id] = mark;
    const keys = Object.keys(all);
    for (const k of keys.slice(0, Math.max(0, keys.length - 400))) delete all[k]; // ძველები იშლება
    localStorage.setItem(KEY, JSON.stringify(all));
  } catch { /* პირადი რეჟიმი: უბრალოდ ყოველ ჯერზე ვკითხავთ ბაზას */ }
}

export function toast(text) {
  let box = document.querySelector('[data-toast]');
  if (!box) {
    box = document.createElement('div');
    box.setAttribute('data-toast', '');
    box.setAttribute('role', 'status');
    box.className = 'toast';
    document.body.append(box);
  }
  box.textContent = text;
  box.classList.add('on');
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => box.classList.remove('on'), 4000);
}

// აბრუნებს დარიცხულ ქულას (0, თუ სტუმარია, უკვე ჩათვლილია ან დღის ლიმიტი ამოიწურა).
// loc = { lang, t } (src/i18n): ქულის შეტყობინების ენა; მის გარეშე ქართულია.
export async function track(kind, ref = 'today', loc = KA) {
  if (!supabase) return 0;
  const user = await currentUser();
  if (!user) return 0;
  const today = new Date().toISOString().slice(0, 10);
  const id = `${user.id}:${kind}:${kind === 'visit' ? today : ref}`;
  const mark = seen()[id];
  if (mark === 'done' || mark === today) return 0;
  const { data, error } = await supabase.rpc('log_activity', { k: kind, r: ref });
  if (error) return 0;
  const got = Number(data) || 0;
  // 0 ქულა = უკვე ჩათვლილია ან დღის ლიმიტია: დღეს აღარ ვკითხავთ, ხვალ ისევ ვცდით.
  remember(id, got > 0 || kind === 'visit' ? 'done' : today);
  if (got > 0) toast(loc.t('act.points', { n: got }));
  return got;
}
