// ენის კონტექსტი საერთო ბრაუზერის ბიბლიოთეკებისთვის (კომენტარები: src/lib/thread.js), რომლებსაც ორივე ენის გვერდი
// იყენებს. ქართულ გვერდზე სრული ქართული ლექსიკონია (src/i18n/ka-default.js), ამიტომ ქართულ გვერდს data-i18n-ში
// ამ გასაღებების ჩადება არ სჭირდება; სხვა ენაზე ტექსტი გვერდის data-i18n ბლოკიდანაა (src/i18n/client.js).
import { pageLang, pageT } from './client.js';
import { KA } from './ka-default.js';

export function autoLocale(doc = globalThis.document) {
  const lang = pageLang(doc);
  return lang === 'ka' ? KA : { lang, t: pageT(doc) };
}
