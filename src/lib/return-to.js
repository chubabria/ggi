// შესვლის შემდეგ დაბრუნება იმ გვერდზე, საიდანაც ადამიანი მოვიდა (QA 2.8, 4.7).
// „შესვლა“ ბმული მიმდინარე გვერდს ატარებს: /login/?next=/games/x/. შესვლის ბმული (მეილი ან Google/Discord)
// შესვლის გვერდზე ბრუნდება იმავე next-ით, ის კი სესიის აღმოჩენისთანავე იქ გადადის. next მისამართიდან მოდის, ანუ
// ნებისმიერს შეუძლია ჩაწეროს: ამიტომ მიიღება მხოლოდ საიტის საკუთარი გვერდი (ბილიკი base-ის ქვეშ), სხვა არაფერი.

import { DEFAULT_LOCALE, LOCALES, localePath } from '../i18n/routes.js';

export const PARAM = 'next';
const MAX = 512;
const HOST = 'https://next.invalid'; // ბილიკის გასარჩევად; ნამდვილ მისამართს არ ეხება

const trim = (b) => String(b || '').replace(/\/+$/, '');
// ენის წინსართი (/en/) ბილიკის თავში: შესვლის გვერდი ყველა ენაზე წრეა, ნაგულისხმევი გვერდი ენის პროფილია.
const LANG = `(?:(?:${LOCALES.filter((l) => l !== DEFAULT_LOCALE).join('|')})/+)?`;
const LOGIN = new RegExp(`^/+${LANG}login(/|$)`, 'i');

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
  if (LOGIN.test(rest) || rest.includes('\\') || rest.startsWith('//')) return null;
  return u.pathname + u.search + u.hash;
}

// ნაგულისხმევი: პროფილი (იმავე ენაზე: /en/profile/). მთავარ გვერდსაც არ ვიმახსოვრებთ: იქიდან „შემოგვიერთდი“ ახალ წევრს
// პროფილზე უნდა მიიყვანდეს. ნებისმიერი ენის მთავარი და პროფილი „ჩვეულებრივია“.
const plain = (next, base) => !next || LOCALES.some((l) => next === `${trim(base)}${localePath(l, '/profile/')}` || next === `${trim(base)}${localePath(l, '/')}`);

// შესვლის გვერდის ?next= (უსაფრთხო) ან null.
export function nextFrom(search, base = '') {
  const v = new URLSearchParams(String(search || '')).get(PARAM);
  return safeNext(v, base);
}

// სად გადავიდეს შესული ადამიანი შესვლის გვერდიდან. lang: შესვლის გვერდის ენა (პროფილი იმავე ენაზე).
export const afterLogin = (search, base = '', lang = DEFAULT_LOCALE) => nextFrom(search, base) || `${trim(base)}${localePath(lang, '/profile/')}`;

// „შესვლა“ ბმულის მისამართი გვერდიდან here ({ pathname, search, hash }). შესვლის გვერდზე უკვე არსებული next რჩება.
// loginUrl: შესვლის გვერდი გვერდის ენაზე (/login/ ან /en/login/).
export function loginHref(loginUrl, here, base = '') {
  const root = trim(base);
  const path = here?.pathname || '';
  const onLogin = LOGIN.test(path.slice(root.length)) && path.startsWith(`${root}/`);
  const next = onLogin ? nextFrom(here?.search, base) : safeNext(path + (here?.search || '') + (here?.hash || ''), base);
  return plain(next, base) ? loginUrl : `${loginUrl}?${PARAM}=${encodeURIComponent(next)}`;
}

// მეილის ან Google/Discord-ის ბმულის დასაბრუნებელი მისამართი (სრული). next-ის გარეშე პროფილზე, როგორც აქამდე.
// lang: შესვლის გვერდის ენა: ინგლისური შესვლა ინგლისურ გვერდზე ბრუნდება (/en/login/?next=…, /en/profile/).
export function authRedirect(origin, base, next, lang = DEFAULT_LOCALE) {
  const root = trim(origin) + trim(base);
  const safe = safeNext(next, base);
  return plain(safe, base) ? `${root}${localePath(lang, '/profile/')}` : `${root}${localePath(lang, '/login/')}?${PARAM}=${encodeURIComponent(safe)}`;
}
