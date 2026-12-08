// ქეფჩა (Cloudflare Turnstile) ფორმებზე, რომლებიც მეილს აგზავნის: ბოტმა რომ სხვის მისამართებზე ბმულები არ აგზავნოს.
// გასაღების (PUBLIC_TURNSTILE_SITE_KEY) გარეშე გამორთულია და ფორმა ისე მუშაობს, როგორც ადრე.
// Cloudflare-ის კოდი იტვირთება მხოლოდ მაშინ, როცა ადამიანი ფორმას შეეხება: უბრალოდ გვერდის გახსნაზე არაფერი ეგზავნება.
const KEY = import.meta.env.PUBLIC_TURNSTILE_SITE_KEY || '';
const SRC = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
const WAIT_MS = 30000;

export const captchaOn = Boolean(KEY);
export const CAPTCHA_FAIL = 'შემოწმება ვერ გაიარა. გამორთე რეკლამის ბლოკერი ან სცადე გვერდის განახლება.';

let api;
const load = () => api || (api = new Promise((ok, fail) => {
  if (window.turnstile) return ok(window.turnstile);
  const s = document.createElement('script');
  s.src = SRC;
  s.onload = () => (window.turnstile ? ok(window.turnstile) : fail(new Error('captcha: no api')));
  s.onerror = () => { api = null; s.remove(); fail(new Error('captcha: blocked')); };
  document.head.append(s);
}));

// el: სად ჩაიხატოს; form: რომელ ფორმას იცავს. აბრუნებს { token(), reset() }.
// token() ელოდება, სანამ შემოწმება დასრულდება, და აგდებს შეცდომას, თუ ვერ დასრულდა.
export function captcha(el, form) {
  if (!KEY) return { token: async () => undefined, reset() {} };
  let ts, id, current = null, ready = null, waiters = [];
  const flush = (fn) => { const w = waiters; waiters = []; w.forEach(fn); };
  const start = () => ready || (ready = load().then((t) => {
    ts = t;
    el.hidden = false;
    id = t.render(el, {
      sitekey: KEY, theme: 'dark', size: 'flexible',
      callback: (tok) => { current = tok; flush((w) => w.ok(tok)); },
      'expired-callback': () => { current = null; },
      'error-callback': () => { current = null; flush((w) => w.fail(new Error('captcha: error'))); return true; },
    });
  }).catch((e) => { ready = null; throw e; }));
  form.addEventListener('focusin', () => start().catch(() => {}), { once: true });
  return {
    async token() {
      await start();
      if (current) return current;
      return new Promise((ok, fail) => {
        const t = setTimeout(() => fail(new Error('captcha: timeout')), window.GGI_CAPTCHA_MS || WAIT_MS);
        waiters.push({ ok: (v) => { clearTimeout(t); ok(v); }, fail: (e) => { clearTimeout(t); fail(e); } });
      });
    },
    // ერთი გასაღები ერთხელ გამოიყენება: ყოველი გაგზავნის შემდეგ ახალი გვჭირდება.
    reset() { current = null; if (ts && id != null) ts.reset(id); },
  };
}
