import { defineConfig } from 'astro/config';
import sitemap from '@astrojs/sitemap';

// BASE_PATH-ს GitHub Actions ავსებს: სანამ ggi.ge არ არის მიბმული,
// საიტი <account>.github.io/ggi/ მისამართზე იხსნება.
export default defineConfig({
  site: 'https://ggi.ge',
  base: process.env.BASE_PATH || '/',
  // გაუქმების გვერდი მხოლოდ მეილის ბმულით იხსნება; საძიებო სისტემას არ სჭირდება.
  integrations: [sitemap({ filter: (page) => !/\/(unsubscribe|admin|admin\/analytics|posts\/view|posts\/new|events\/view|events\/new|events\/manage|publishers\/view|publishers\/answer|publishers\/manage)\/$/.test(page) })],
});
