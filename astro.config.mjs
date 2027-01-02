import { defineConfig } from 'astro/config';
import sitemap from '@astrojs/sitemap';

// BASE_PATH-ს GitHub Actions ავსებს: სანამ ggi.ge არ არის მიბმული,
// საიტი <account>.github.io/ggi/ მისამართზე იხსნება.
export default defineConfig({
  site: 'https://ggi.ge',
  base: process.env.BASE_PATH || '/',
  // ორი ენა: ქართული მისამართები უცვლელია (/games/), ინგლისური /en/-ით იწყება (/en/games/). რომელ გვერდს აქვს
  // ინგლისური ვერსია, src/i18n/routes.js წერს (TRANSLATED); ლექსიკონები src/i18n/ka.js და en.js.
  i18n: { locales: ['ka', 'en'], defaultLocale: 'ka', routing: { prefixDefaultLocale: false } },
  // გაუქმების გვერდი მხოლოდ მეილის ბმულით იხსნება; საძიებო სისტემას არ სჭირდება.
  // i18n: საიტის რუკაში ორივე ენის ვერსიას xhtml:link alternate ერთვის (მხოლოდ იქ, სადაც ორივე არსებობს).
  integrations: [sitemap({ i18n: { defaultLocale: 'ka', locales: { ka: 'ka', en: 'en' } }, filter: (page) => !/\/(unsubscribe|subscribe|admin|admin\/analytics|admin\/games|studio-answer|posts\/view|posts\/new|events\/view|events\/new|events\/manage|publishers\/view|publishers\/answer|publishers\/manage)\/$/.test(page) })],
});
