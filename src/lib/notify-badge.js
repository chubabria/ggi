// ზედა ზოლის ზარის ნიშანი: რამდენი წაუკითხავი შეტყობინება აქვს შესულ წევრს (unread_notifications, 018).
// Supabase-ს არ იმპორტავს: კლიენტს გამომძახებელი აწვდის.
//   import { unreadCount, badgeText, UNREAD_EVENT } from '../lib/notify-badge.js';
//   const n = await unreadCount(supabase);  // სტუმარზე, შეცდომაზე ან ბაზის გარეშე: 0
// შეტყობინებების გვერდი წაკითხვის შემდეგ window-ზე უშვებს UNREAD_EVENT-ს ({ detail: ახალი რიცხვი }), რომ ნიშანი
// გვერდის გადატვირთვის გარეშე განახლდეს: window.addEventListener(UNREAD_EVENT, (e) => show(e.detail)).

import { KA } from '../i18n/ka-default.js';

export const UNREAD_EVENT = 'ggi:unread';

export async function unreadCount(client) {
  if (!client) return 0;
  try {
    const { data, error } = await client.rpc('unread_notifications');
    const n = Number(data);
    return error || !Number.isFinite(n) ? 0 : Math.max(0, Math.floor(n));
  } catch {
    return 0;
  }
}

// ნიშნის ტექსტი: 0 → '' (ნიშანი არ ჩანს), 100 და მეტი → '99+'.
export const badgeText = (n) => {
  const k = Math.max(0, Math.floor(Number(n) || 0));
  return k === 0 ? '' : k > 99 ? '99+' : String(k);
};
// ეკრანის მკითხველისთვის: „შეტყობინებები, 3 წაუკითხავი“.
// loc = { lang, t } (src/i18n); მის გარეშე ქართულია.
export const badgeLabel = (n, loc = KA) => {
  const k = Math.max(0, Math.floor(Number(n) || 0));
  return k ? loc.t('chrome.bellUnread', { n: k }) : loc.t('chrome.bell');
};

export function announceUnread(n) {
  if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent(UNREAD_EVENT, { detail: Math.max(0, Math.floor(Number(n) || 0)) }));
}
