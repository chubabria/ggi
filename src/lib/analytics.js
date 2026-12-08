// ვიზიტების ანალიტიკა (PostHog, ევროპული სერვერი). წესი ერთია: სანამ ვიზიტორი არ დაგვთანხმდება, PostHog-ის კოდი
// არც იტვირთება და მას არაფერი ეგზავნება. გასაღების გარეშე (PUBLIC_POSTHOG_KEY) ანალიტიკა საერთოდ გამორთულია.
// რას არ ვაკეთებთ: ეკრანის ჩანაწერი, გამოკითხვები, გარე სკრიპტების ჩატვირთვა, ვიზიტორის ანგარიშთან დაკავშირება.
import { readConsent, writeConsent, allowed, scrub, isAnalyticsKey } from './privacy.js';

export const KEY = import.meta.env.PUBLIC_POSTHOG_KEY || '';
const HOST = import.meta.env.PUBLIC_POSTHOG_HOST || 'https://eu.i.posthog.com';

const gpc = () => { try { return navigator.globalPrivacyControl === true; } catch { return false; } };
export const state = () => ({ key: KEY, choice: readConsent(), gpc: gpc() });

let ready = null;
let member = null;
// პირველივე მოვლენას (გვერდის ნახვა) უნდა ახლდეს, შესულია თუ არა ვიზიტორი, ამიტომ ჩართვა ელოდება setMember-ს;
// თუ პასუხი 2 წამში არ მოვიდა (ბაზა არ პასუხობს), ანალიტიკა მის გარეშე ირთვება.
let memberKnown;
const whenMember = new Promise((resolve) => { memberKnown = resolve; });
const soon = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); });

// იტვირთება ერთხელ და მხოლოდ თანხმობით. აბრუნებს PostHog-ს ან null-ს.
export function start() {
  if (!allowed(state())) {
    if (KEY && !ready) forget(); // თანხმობის გარეშე ბრაუზერში PostHog-ის არაფერი უნდა ეგდოს
    return Promise.resolve(null);
  }
  ready ??= Promise.all([import('posthog-js'), Promise.race([whenMember, soon(2000)])]).then(([{ default: posthog }]) => {
    posthog.init(KEY, {
      api_host: HOST,
      defaults: '2026-06-25',
      person_profiles: 'never', // ვიზიტორი ანონიმურია: PostHog-ში პიროვნების პროფილი არასდროს იქმნება
      internal_or_test_user_hostname: null, // localhost-ზეც იგივე წესი
      autocapture: true,
      capture_pageview: 'history_change',
      capture_pageleave: true, // დრო გვერდზე და რამდენად ჩამოსქროლა
      capture_heatmaps: true,
      disable_capture_url_hashes: true,
      cross_subdomain_cookie: false, // ქუქი მხოლოდ ამ მისამართზე
      // თანხმობა ყოველ გაგზავნაზე თავიდან მოწმდება: გამორთვის შემდეგ იმავე გვერდიდანაც აღარაფერი მიდის.
      before_send: (event) => (allowed(state()) ? scrub(event) : null),
      disable_external_dependency_loading: true,
      disable_session_recording: true,
      disable_surveys: true,
      disable_conversations: true,
      disable_product_tours: true,
      disable_web_experiments: true,
      capture_dead_clicks: false,
      capture_performance: false,
      capture_exceptions: false,
      advanced_disable_flags: true,
    });
    if (member != null) posthog.register({ member });
    return posthog;
  }).catch(() => null);
  return ready;
}

// საკუთარი მოვლენა (ფილტრი, მაღაზიაზე გადასვლა, ნანახი ვიდეო…). თანხმობის გარეშე არაფერს აკეთებს.
// leaving: მოვლენის შემდეგ გვერდი მაშინვე იცვლება (მაგ. პოსტის გამოქვეყნება). მაშინ მოვლენა რიგში არ ელოდება,
// იგზავნება დაუყოვნებლივ sendBeacon-ით; გამომძახებელი ელოდება დაბრუნებულ დაპირებას (მაქსიმუმ 800 მწმ) და მერე გადადის.
export function capture(name, props = {}, { leaving = false } = {}) {
  if (!allowed(state())) return Promise.resolve();
  const sent = start().then((ph) => { ph?.capture(name, props, leaving ? { transport: 'sendBeacon', send_instantly: true } : undefined); });
  return leaving ? Promise.race([sent, soon(800)]) : sent;
}

// შესულია თუ არა ვიზიტორი: მხოლოდ კი/არა, ვინ არის, არ იგზავნება.
export function setMember(isMember) {
  member = Boolean(isMember);
  memberKnown();
  if (ready) ready.then((ph) => ph?.register({ member }));
}

export function accept() {
  writeConsent('yes');
  return start().then((ph) => {
    ph?.set_config({ disable_persistence: false });
    ph?.opt_in_capturing();
    return ph;
  });
}

// უარი ან თანხმობის გაუქმება: გაგზავნა ჩერდება და PostHog-ის ჩანაწერები ბრაუზერიდან იშლება.
export async function decline() {
  writeConsent('no');
  if (ready) {
    const ph = await ready;
    try { ph?.opt_out_capturing(); ph?.set_config({ disable_persistence: true }); } catch { /* უკვე გამორთულია */ }
  }
  forget();
}

// შლის PostHog-ის ქუქის და ჩანაწერებს ამ ბრაუზერიდან. საიტის საკუთარ ჩანაწერებს არ ეხება.
export function forget() {
  try { for (const k of Object.keys(localStorage)) if (isAnalyticsKey(k)) localStorage.removeItem(k); } catch { /* პირადი რეჟიმი */ }
  try { for (const k of Object.keys(sessionStorage)) if (isAnalyticsKey(k)) sessionStorage.removeItem(k); } catch { /* იგივე */ }
  try {
    for (const c of document.cookie.split(';')) {
      const name = c.split('=')[0].trim();
      if (!isAnalyticsKey(name)) continue;
      document.cookie = `${name}=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/`;
      // იგივე მშობელ დომენებზეც (მაგ. www.ggi.ge → .www.ggi.ge და .ggi.ge)
      const labels = location.hostname.split('.');
      for (let i = 0; i + 1 < labels.length; i++) {
        document.cookie = `${name}=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/; domain=.${labels.slice(i).join('.')}`;
      }
    }
  } catch { /* ქუქიები მიუწვდომელია */ }
}
