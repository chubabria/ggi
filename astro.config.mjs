import { defineConfig } from 'astro/config';
import sitemap from '@astrojs/sitemap';

// BASE_PATH-ს GitHub Actions ავსებს: სანამ ggi.ge არ არის მიბმული,
// საიტი <account>.github.io/ggi/ მისამართზე იხსნება.
export default defineConfig({
  site: 'https://ggi.ge',
  base: process.env.BASE_PATH || '/',
  integrations: [sitemap()],
});
