// ვიზიტების ანალიტიკის თანხმობა და გასაგზავნი მონაცემების გაწმენდა. აქ მხოლოდ სუფთა ფუნქციებია (ტესტებისთვის);
// თვითონ ანალიტიკას src/lib/analytics.js ტვირთავს, და მხოლოდ თანხმობის შემდეგ.
const KEY = 'ggi-consent';
const DAYS = 365; // ამის შემდეგ ისევ ვკითხავთ

// 'yes' | 'no' | null (არ უპასუხია, ვადა გაუვიდა ან ჩანაწერი გაფუჭებულია).
export function readConsent(store = localStorage, now = Date.now()) {
  try {
    const v = JSON.parse(store.getItem(KEY));
    if (!v || (v.v !== 'yes' && v.v !== 'no') || !(now - v.t < DAYS * 864e5) || now < v.t) { if (v) store.removeItem(KEY); return null; }
    return v.v;
  } catch { return null; }
}

export function writeConsent(choice, store = localStorage, now = Date.now()) {
  if (choice !== 'yes' && choice !== 'no') return false;
  try { store.setItem(KEY, JSON.stringify({ v: choice, t: now })); return true; } catch { return false; }
}

// ბანერი ჩანს მხოლოდ მაშინ, როცა ანალიტიკა ჩართულია საიტზე (გასაღები არსებობს), ვიზიტორს ჯერ არ უპასუხია
// და მისი ბრაუზერი თვითონ არ ამბობს „არ მითვალთვალო“ (Global Privacy Control): მაშინ პასუხი უკვე „არა“-ა.
export const needsBanner = ({ key, choice, gpc }) => Boolean(key) && choice == null && !gpc;
export const allowed = ({ key, choice }) => Boolean(key) && choice === 'yes';

// ── მისამართების გაწმენდა ─────────────────────────────────────────────────
// მისამართში შეიძლება იყოს შესვლის კოდი, გამოწერის გაუქმების გასაღები ან მოწვევის კოდი. ესენი ანალიტიკაში არ უნდა
// მოხვდეს: # ნაწილი მთლიანად იჭრება, ქვემოთ ჩამოთვლილი პარამეტრები კი იშლება. ფილტრების პარამეტრები რჩება.
const SECRET_PARAMS = ['code', 'token', 'token_hash', 't', 'ref', 'access_token', 'refresh_token', 'redirect_to', 'next', 'email', 'error_description'];

export function cleanUrl(value) {
  if (typeof value !== 'string' || !/^https?:\/\//i.test(value)) return value;
  try {
    const u = new URL(value);
    for (const p of SECRET_PARAMS) u.searchParams.delete(p);
    u.hash = '';
    return u.toString();
  } catch { return value; }
}

// იგივე, ოღონდ ტექსტის შიგნით ჩაწერილ მისამართებზეც (მაგ. დაჭერილი ბმულის აღწერაში).
const URL_IN_TEXT = /https?:\/\/[^\s"'<>\\]+/gi;
export const cleanText = (value) => (typeof value === 'string' ? value.replace(URL_IN_TEXT, cleanUrl) : value);

const cleanBag = (bag) => {
  if (!bag || typeof bag !== 'object') return;
  for (const [k, v] of Object.entries(bag)) if (typeof v === 'string') bag[k] = cleanText(v);
};

// ── დაჭერილი ელემენტები ──────────────────────────────────────────────────
// PostHog დაჭერისას აგზავნის ელემენტის და მისი მშობლების ყველა ატრიბუტს. data-* ატრიბუტებში შეიძლება იყოს რევიუს ან
// წევრის იდენტიფიკატორი, ამიტომ ვტოვებთ მხოლოდ იმას, რაც ქვემოთ წერია; ყველა სხვა ატრიბუტი გაგზავნამდე იშლება.
const SAFE_ATTRS = new Set(['class', 'id', 'href', 'type', 'name', 'role', 'aria-label', 'aria-pressed', 'aria-current', 'data-key', 'data-value', 'data-store-link']);

const cleanElement = (el) => {
  if (!el || typeof el !== 'object') return;
  for (const k of Object.keys(el)) if (k.startsWith('attr__') && !SAFE_ATTRS.has(k.slice(6))) delete el[k];
  cleanBag(el);
};

// იგივე ელემენტები PostHog-ს ერთ სტრიქონადაც მიაქვს: tag.class:attr__x="…"attr__y="…";parent…
const CHAIN_ATTR = /attr__([^=\s"]+)="(?:[^"\\]|\\.)*"/g;
export const cleanChain = (chain) => (typeof chain === 'string' ? chain.replace(CHAIN_ATTR, (m, name) => (SAFE_ATTRS.has(name) ? m : '')) : chain);

// PostHog-ის before_send: ყოველი მოვლენა იწმინდება გაგზავნამდე.
export function scrub(event) {
  if (!event || typeof event !== 'object') return event;
  const props = event.properties;
  if (props && typeof props === 'object') {
    if (Array.isArray(props.$elements)) for (const el of props.$elements) cleanElement(el);
    if (typeof props.$elements_chain === 'string') props.$elements_chain = cleanChain(props.$elements_chain);
    // გვერდის სათაური არ იგზავნება: პროფილის გვერდზე იქ წევრის სახელი წერია. რომელი გვერდია, მისამართიდანაც ჩანს.
    delete props.title;
  }
  cleanBag(props);
  cleanBag(event.$set);
  cleanBag(event.$set_once);
  cleanBag(props?.$set);
  cleanBag(props?.$set_once);
  return event;
}

// PostHog-ის საკუთარი ჩანაწერები ბრაუზერში (უარის შემდეგ იშლება).
export const isAnalyticsKey = (name) => typeof name === 'string' && /^(ph_|__ph_|posthog)/i.test(name);
