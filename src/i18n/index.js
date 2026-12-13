// საიტის ტექსტები ენების მიხედვით (აწყობისას). ბრაუზერის სკრიპტები ამას არ იმპორტავს: ორივე ლექსიკონი
// მათ ფაილებში ჩავიდოდა. მათ გვერდი აწვდის საჭირო ნაწილს (pick → <script type="application/json" data-i18n>,
// წამკითხველი src/i18n/client.js).
//
//   t('en', 'nav.news')                    → 'News'
//   t('en', 'home.stat.games', { n: 5 })    → 'games'
//   const tr = translator(lang); tr('chrome.signIn')
import ka from './ka.js';
import en from './en.js';
import { translate } from './core.js';

export { localized } from './core.js';
import { DEFAULT_LOCALE } from './routes.js';

export const DICTS = { ka, en };

export function t(lang, key, vars) {
  const dict = DICTS[lang] || DICTS[DEFAULT_LOCALE];
  return translate(dict, lang, key, vars);
}

export const translator = (lang) => (key, vars) => t(lang, key, vars);
// ენის კონტექსტი ბიბლიოთეკებისთვის (src/lib/donation.js, stats.js…): { lang, t }.
export const locale = (lang) => ({ lang, t: translator(lang) });

// ლექსიკონის ნაწილი ბრაუზერისთვის: გასაღებები, რომლებიც ამ წინსართებით იწყება.
export function pick(lang, prefixes) {
  const dict = DICTS[lang] || DICTS[DEFAULT_LOCALE];
  const list = [].concat(prefixes);
  return Object.fromEntries(Object.entries(dict).filter(([k]) => list.some((p) => k === p || k.startsWith(p))));
}

// JSON-ი <script>-ში ჩასადებად: „</script>“ ან „<!--“ ბლოკს ვერ დახურავს.
export const inlineJson = (value) => JSON.stringify(value).replace(/</g, '\\u003c').replace(/>/g, '\\u003e').replace(/&/g, '\\u0026');

export * from './routes.js';
export * from './format.js';
