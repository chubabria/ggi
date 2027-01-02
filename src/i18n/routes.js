// ენები და მისამართები. ქართული მთავარია და წინსართი არ აქვს (/games/), დანარჩენ ენებს აქვს (/en/games/).
// ლექსიკონს არ ტვირთავს: ბრაუზერის სკრიპტებიც იყენებს (ენის ზოლი, გადამრთველი).
//
// ახალი ენა: LOCALES-ში და LOCALE_META-ში ერთი ჩანაწერი, TRANSLATED-ში მისი გვერდები, src/i18n/<lang>.js ლექსიკონი
// და astro.config.mjs-ის i18n.locales.

export const DEFAULT_LOCALE = 'ka';
export const LOCALES = ['ka', 'en'];

// html: <html lang>, og: og:locale, name: ენის სახელი თავისივე ენაზე (გადამრთველი), short: გადამრთველის წარწერა.
export const LOCALE_META = {
  ka: { html: 'ka', og: 'ka_GE', name: 'ქართული', short: 'KA' },
  en: { html: 'en', og: 'en_GB', name: 'English', short: 'EN' },
};

// რომელი გვერდი არსებობს ამ ენაზე (წინსართის გარეშე). ქართულზე ყველა არსებობს.
// '/games/*' = ყველა გვერდი /games/-ის ქვეშ. ეტაპი 1: მხოლოდ მთავარი გვერდი.
// ვარსკვლავიანი ჩანაწერის გვერდით სიის გვერდიც ცალკე წერია ('/games/'): ტესტები მას hreflang-ის წყვილად ამოწმებს.
export const TRANSLATED = {
  en: [
    '/',
    '/games/', '/games/*', // 2A
    '/studios/', '/studios/*', // 2A
    '/news/', '/news/*', // 2A
    '/videos/', // 2A
    '/jobs/', // 2A
    '/calendar/', // 2B
    '/events/', '/events/view/', // 2B
    '/leaderboard/', // 2B
    '/publishers/', '/publishers/view/', '/publishers/join/', '/publishers/answer/', '/publishers/manage/', // 2B
    '/subscribe/', // GGI-ის სიახლეები პირადი ბმულით
    '/studio-answer/', // კითხვა სტუდიას: ბმულს ადმინი აგზავნის (/admin/games/)
    '/how-we-work/', '/press/', '/support/', '/finances/', '/privacy/', // 2B
    '/login/', '/profile/', '/notifications/', '/unsubscribe/', // 3A
    '/rewards/', '/playtests/', // 3A
    '/posts/', '/posts/new/', '/posts/view/', // 3A
    '/events/new/', '/events/manage/', // 3B
    '/dev/', '/dev/pitch/', '/dev/replies/', // 3B
    '/publishers/cabinet/', // 3B
  ],
};

const norm = (p) => {
  const s = String(p || '/').split(/[?#]/)[0];
  return (s.startsWith('/') ? s : `/${s}`).replace(/\/?$/, '/');
};

export const isLocale = (l) => LOCALES.includes(l);

// აქვს თუ არა ამ გვერდს ვერსია ამ ენაზე.
export function hasVersion(lang, path) {
  if (lang === DEFAULT_LOCALE) return true;
  const p = norm(path);
  return (TRANSLATED[lang] || []).some((x) => (x.endsWith('*') ? p.startsWith(x.slice(0, -1)) : p === x));
}

// გვერდის მისამართი ამ ენაზე (base-ის გარეშე): ('en', '/news/') → '/en/news/'.
export function localePath(lang, path = '/') {
  const p = norm(path);
  return lang === DEFAULT_LOCALE || !isLocale(lang) ? p : `/${lang}${p}`;
}

// ბმული lang-ის გვერდიდან path-ზე: თუ ამ ენაზე ვერსია არ არის, მიდის მთავარ ენაზე და fallback ამას ამბობს
// (ბმულს hreflang ემატება, ტესტი ასეთ ბმულებს განზრახ გადასვლად ცნობს).
export function linkTo(lang, path = '/') {
  const p = String(path || '/');
  const hash = p.includes('#') ? p.slice(p.indexOf('#')) : '';
  const query = p.includes('?') ? p.slice(p.indexOf('?'), hash ? p.indexOf('#') : undefined) : '';
  if (hasVersion(lang, p)) return { href: localePath(lang, p) + query + hash, fallback: null };
  return { href: norm(p) + query + hash, fallback: DEFAULT_LOCALE };
}

// ბრაუზერის მისამართი → { lang, path }. pathname შეიცავს base-ს ('/ggi/en/news/'), base = '' ან '/ggi'.
export function splitPath(pathname, base = '') {
  let p = String(pathname || '/');
  if (base && p.startsWith(base)) p = p.slice(base.length);
  p = norm(p);
  for (const l of LOCALES) {
    if (l !== DEFAULT_LOCALE && (p === `/${l}/` || p.startsWith(`/${l}/`))) return { lang: l, path: norm(p.slice(l.length + 1)) };
  }
  return { lang: DEFAULT_LOCALE, path: p };
}

// ბრაუზერში დამახსოვრებული ენა (გადამრთველზე დაჭერისას იწერება).
export const LANG_KEY = 'ggi-lang';
// „This page is available in English“ ზოლი დახურულია.
export const LANG_BAR_KEY = 'ggi-lang-bar';
