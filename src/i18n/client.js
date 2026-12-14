// ტექსტები ბრაუზერის სკრიპტებისთვის: მხოლოდ ის, რაც გვერდმა ჩადო (<script type="application/json" data-i18n>,
// იხ. pick src/i18n/index.js-ში). ამიტომ ინგლისურ გვერდზე ქართული ტექსტი ბრაუზერში არ ჩადის და პირიქით.
import { translate } from './core.js';
import { DEFAULT_LOCALE, isLocale } from './routes.js';

let cache = null;

export function pageLang(doc = globalThis.document) {
  const l = doc?.documentElement?.lang;
  return isLocale(l) ? l : DEFAULT_LOCALE;
}

export function pageDict(doc = globalThis.document) {
  if (cache && doc === globalThis.document) return cache;
  const dict = {};
  for (const el of doc?.querySelectorAll?.('script[type="application/json"][data-i18n]') || []) {
    try { Object.assign(dict, JSON.parse(el.textContent)); } catch { /* გაფუჭებული ბლოკი: დანარჩენი მაინც მუშაობს */ }
  }
  if (doc === globalThis.document) cache = dict;
  return dict;
}

// const t = pageT(); t('slider.next')
export function pageT(doc = globalThis.document) {
  const lang = pageLang(doc);
  const dict = pageDict(doc);
  return (key, vars) => translate(dict, lang, key, vars);
}

// ენის კონტექსტი ბიბლიოთეკებისთვის: { lang, t } (იგივე ფორმა, რაც locale(lang) აწყობისას).
export const pageLocale = (doc = globalThis.document) => ({ lang: pageLang(doc), t: pageT(doc) });

// ბრაუზერში აწყობილი ბმულის hreflang: ინგლისური გვერდიდან ქართულ (ჯერ უთარგმნელ) გვერდზე „ka“, სხვაგან არაფერი.
// href უკვე hrefIn-ით არის აწყობილი (ინგლისური ვერსიის მქონე გვერდზე /en/-ს შეიცავს).
export function hrefLang(href, doc = globalThis.document) {
  const lang = pageLang(doc);
  if (lang === DEFAULT_LOCALE) return null;
  return String(href || '').includes(`/${lang}/`) ? null : DEFAULT_LOCALE;
}
