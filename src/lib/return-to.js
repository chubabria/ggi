// შესვლის შემდეგ დაბრუნება იმ გვერდზე, საიდანაც ადამიანი მოვიდა (QA 2.8, 4.7).
// „შესვლა“ ბმული მიმდინარე გვერდს ატარებს: /login/?next=/games/x/. შესვლის ბმული (მეილი ან Google/Discord)
// შესვლის გვერდზე ბრუნდება იმავე next-ით, ის კი სესიის აღმოჩენისთანავე იქ გადადის. next მისამართიდან მოდის, ანუ
// ნებისმიერს შეუძლია ჩაწეროს: ამიტომ მიიღება მხოლოდ საიტის საკუთარი გვერდი (ბილიკი base-ის ქვეშ), სხვა არაფერი.

export const PARAM = 'next';
const MAX = 512;
const HOST = 'https://next.invalid'; // ბილიკის გასარჩევად; ნამდვილ მისამართს არ ეხება

const trim = (b) => String(b || '').replace(/\/+$/, '');

// raw: მისამართიდან წაკითხული ბილიკი; base: '' (ggi.ge) ან '/ggi'. აბრუნებს გასუფთავებულ ბილიკს (pathname+search+hash)
// ან null-ს: სხვა საიტი (//evil, https:, \), base-ის გარეთ, შესვლის გვერდი (წრე), სიცარიელე ან ზედმეტად გრძელი.
export function safeNext(raw, base = '') {
  if (typeof raw !== 'string' || !raw || raw.length > MAX) return null;
  if (raw[0] !== '/' || raw[1] === '/' || /[\\\s\u0000-\u001f\u007f]/.test(raw)) return null;
  if (/^\/%(2f|5c)/i.test(raw)) return null; // /%2F%2Fevil.com: ზოგი სერვერი გაშიფრავს და სხვა საიტზე გადაიყვანს
  let u;
  try { u = new URL(raw, HOST); } catch { return null; }
  if (u.origin !== HOST) return null;
  const root = trim(base);
  if (!u.pathname.startsWith(`${root}/`)) return null; // ../-ს URL უკვე გაშლის, ამიტომ base-დან ვერ გავა
  let rest;
  try { rest = decodeURIComponent(u.pathname.slice(root.length)); } catch { return null; }
  if (/^\/+login(\/|$)/i.test(rest) || rest.includes('\\') || rest.startsWith('//')) return null;
  return u.pathname + u.search + u.hash;
}

// ნაგულისხმევი: პროფილი. მთავარ გვერდსაც არ ვიმახსოვრებთ: იქიდან „შემოგვიერთდი“ ახალ წევრს პროფილზე უნდა მიიყვანდეს.
const plain = (next, base) => !next || next === `${trim(base)}/profile/` || next === `${trim(base)}/`;

// შესვლის გვერდის ?next= (უსაფრთხო) ან null.
export function nextFrom(search, base = '') {
  const v = new URLSearchParams(String(search || '')).get(PARAM);
  return safeNext(v, base);
}

// სად გადავიდეს შესული ადამიანი შესვლის გვერდიდან.
export const afterLogin = (search, base = '') => nextFrom(search, base) || `${trim(base)}/profile/`;

// „შესვლა“ ბმულის მისამართი გვერდიდან here ({ pathname, search, hash }). შესვლის გვერდზე უკვე არსებული next რჩება.
export function loginHref(loginUrl, here, base = '') {
  const root = trim(base);
  const path = here?.pathname || '';
  const onLogin = /^\/login(\/|$)/i.test(path.slice(root.length)) && path.startsWith(`${root}/`);
  const next = onLogin ? nextFrom(here?.search, base) : safeNext(path + (here?.search || '') + (here?.hash || ''), base);
  return plain(next, base) ? loginUrl : `${loginUrl}?${PARAM}=${encodeURIComponent(next)}`;
}

// მეილის ან Google/Discord-ის ბმულის დასაბრუნებელი მისამართი (სრული). next-ის გარეშე პროფილზე, როგორც აქამდე.
export function authRedirect(origin, base, next) {
  const root = trim(origin) + trim(base);
  const safe = safeNext(next, base);
  return plain(safe, base) ? `${root}/profile/` : `${root}/login/?${PARAM}=${encodeURIComponent(safe)}`;
}
