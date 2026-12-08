import { defineConfig, devices } from '@playwright/test';

// ბრაუზერის ტესტები აწყობილ საიტზე ეშვება. Supabase-ის მისამართი ყალბია: ყველა მოთხოვნას ტესტი თვითონ პასუხობს
// (tests/e2e/mock.js), ამიტომ ნამდვილ ბაზას და ინტერნეტს არ ეხება.
const PORT = 4399;
export const FAKE_SUPABASE = 'http://localhost:54399';

export default defineConfig({
  testDir: 'tests/e2e',
  timeout: 30000,
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['github'], ['html', { open: 'never' }]] : 'list',
  use: { baseURL: `http://localhost:${PORT}`, trace: 'retain-on-failure', locale: 'ka-GE' },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'] } },
    { name: 'mobile', use: { ...devices['Pixel 7'] } },
  ],
  webServer: {
    command: `npx astro build --outDir dist-e2e && npx astro preview --outDir dist-e2e --port ${PORT}`,
    url: `http://localhost:${PORT}`,
    reuseExistingServer: !process.env.CI,
    timeout: 180000,
    env: {
      PUBLIC_SUPABASE_URL: FAKE_SUPABASE,
      PUBLIC_SUPABASE_ANON_KEY: 'test-anon-key',
      PUBLIC_AUTH_PROVIDERS: 'google',
      PUBLIC_TURNSTILE_SITE_KEY: 'test-site-key', // Cloudflare-ის კოდს ტესტი თვითონ პასუხობს (mock.js)
      BASE_PATH: '/',
      VIDEOS_FILE: 'tests/e2e/fixtures/videos.json', // ნამდვილი სია შეიძლება ცარიელი იყოს; ტესტს საკუთარი აქვს
    },
  },
});
