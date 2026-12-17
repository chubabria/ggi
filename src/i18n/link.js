// ბმულის ატრიბუტები ამ ენის გვერდიდან (აწყობისას): { href, hreflang, title }. თუ სამიზნეს ამ ენაზე ვერსია ჯერ არ აქვს,
// ბმული ქართულზე მიდის, hreflang="ka" და title ამას ამბობს (იგივე წესი, რაც src/views/Home.astro-ში).
//   const to = linker(lang); <a {...to('/events/')}>
import { linkTo } from './routes.js';
import { t } from './index.js';
import { url } from '../lib/url.js';

export function linker(lang) {
  return (p) => {
    const l = linkTo(lang, p);
    return { href: url(l.href), hreflang: l.fallback || undefined, title: l.fallback ? t(lang, 'chrome.fallbackLink') : undefined };
  };
}
// მხოლოდ მისამართი (data-* ატრიბუტებისთვის, რომლებსაც ბრაუზერის სკრიპტი კითხულობს).
export const hrefIn = (lang, p) => url(linkTo(lang, p).href);
