// მოწვევის ბმული: ?ref=<კოდი>. სტუმრის ბრაუზერი კოდს იმახსოვრებს, სანამ ის დარეგისტრირდება;
// შესვლის შემდეგ ბაზას ვეუბნებით, ვისი ბმულით მოვიდა (accept_invite). ქულას და წესებს ბაზა წყვეტს
// (supabase/migrations/005_invites.sql); აქ მხოლოდ კოდის გადატანაა.
const KEY = 'ggi-ref';
const DAYS = 30;
const CODE = /^[0-9a-f]{10}$/;

export const validCode = (c) => typeof c === 'string' && CODE.test(c);

// კოდი მისამართის ?ref= პარამეტრიდან; არასწორი ფორმა = null.
export function refFromSearch(search) {
  const c = new URLSearchParams(search || '').get('ref');
  return validCode(c) ? c : null;
}

// იგივე მისამართი ref-ის გარეშე (დანარჩენი პარამეტრები და # რჩება): კოდი მისამართის ზოლში არ უნდა დარჩეს.
export function withoutRef(href) {
  const u = new URL(href);
  u.searchParams.delete('ref');
  return u.pathname + u.search + u.hash;
}

// მისამართს კოდს ამატებს: შესვლის ბმული მეილიდან სხვა ბრაუზერშიც რომ გაიხსნას, მომწვევი არ დაიკარგოს.
export function withRef(href, code) {
  if (!validCode(code)) return href;
  const u = new URL(href);
  u.searchParams.set('ref', code);
  return u.toString();
}

// ბმული, რომელსაც წევრი მეგობარს უგზავნის. home = მთავარი გვერდის სრული მისამართი.
export const inviteLink = (home, code) => withRef(home, code);

export function storeRef(code, store = localStorage, now = Date.now()) {
  if (!validCode(code)) return false;
  try { store.setItem(KEY, JSON.stringify({ c: code, t: now })); return true; } catch { return false; }
}

export function storedRef(store = localStorage, now = Date.now()) {
  try {
    const v = JSON.parse(store.getItem(KEY));
    if (!v || !validCode(v.c) || !(now - v.t < DAYS * 864e5) || now < v.t) { if (v) store.removeItem(KEY); return null; }
    return v.c;
  } catch { return null; }
}

export function clearRef(store = localStorage) {
  try { store.removeItem(KEY); } catch { /* პირადი რეჟიმი */ }
}

// გვერდის ჩატვირთვისას: თუ მისამართში კოდია, იმახსოვრებს და მისამართს ასუფთავებს.
// პირველი მომწვევი რჩება: სხვა ბმულზე გადასვლა უკვე დამახსოვრებულ კოდს არ ცვლის.
export function captureRef(loc = location, hist = history, store = localStorage) {
  const params = new URLSearchParams(loc.search);
  if (!params.has('ref')) return null;
  const code = refFromSearch(loc.search);
  if (code && !storedRef(store)) storeRef(code, store);
  hist.replaceState(hist.state, '', withoutRef(loc.href));
  return code;
}
