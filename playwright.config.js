import { defineConfig, devices } from '@playwright/test';

// ბრაუზერის ტესტები აწყობილ საიტზე ეშვება. Supabase-ის მისამართი ყალბია: ყველა მოთხოვნას ტესტი თვითონ პასუხობს
// (tests/e2e/mock.js), ამიტომ ნამდვილ ბაზას და ინტერნეტს არ ეხება.
// E2E_PORT: თუ ამ პორტს სხვა პროგრამა იკავებს (მაგ. მეორე სესიის გაშვება), აირჩიე სხვა.
const PORT = Number(process.env.E2E_PORT) || 4399;
export const ORIGIN = `http://localhost:${PORT}`;
export const FAKE_SUPABASE = 'http://localhost:54399';
export const FAKE_POSTHOG = 'http://localhost:54398';
// ანალიტიკის ბანერზე პასუხი ნაგულისხმევად „არა“-ა, რომ სხვა ტესტებს ბანერი ხელს არ უშლიდეს;
// ანალიტიკის ტესტები (tests/e2e/analytics.spec.js) ამას თვითონ ცვლის.
export const NO_ANALYTICS = { cookies: [], origins: [{ origin: ORIGIN, localStorage: [{ name: 'ggi-consent', value: JSON.stringify({ v: 'no', t: Date.now() }) }] }] };

export default defineConfig({
  testDir: 'tests/e2e',
  timeout: 30000,
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['github'], ['html', { open: 'never' }]] : 'list',
  use: { baseURL: ORIGIN, trace: 'retain-on-failure', locale: 'ka-GE', storageState: NO_ANALYTICS },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'] } },
    { name: 'mobile', use: { ...devices['Pixel 7'] } },
  ],
  webServer: {
    command: `npx astro build --outDir dist-e2e && npx astro preview --outDir dist-e2e --port ${PORT}`,
    url: ORIGIN,
    reuseExistingServer: !process.env.CI,
    timeout: 180000,
    env: {
      PUBLIC_SUPABASE_URL: FAKE_SUPABASE,
      PUBLIC_SUPABASE_ANON_KEY: 'test-anon-key',
      PUBLIC_AUTH_PROVIDERS: 'google,discord',
      PUBLIC_TURNSTILE_SITE_KEY: 'test-site-key', // Cloudflare-ის კოდს ტესტი თვითონ პასუხობს (mock.js)
      PUBLIC_POSTHOG_KEY: 'phc_test_key', // PostHog-ის მოთხოვნებსაც ტესტი იჭერს (analytics.spec.js)
      PUBLIC_POSTHOG_HOST: FAKE_POSTHOG,
      BASE_PATH: '/',
      BLOCKED_GAMES_FILE: 'tests/e2e/fixtures/blocked-games.json', // რასაც ადმინი დაბლოკავს, ტესტებს არ ტეხს
      AGENTS_DIR: 'tests/e2e/fixtures/agents', // უარყოფილი თამაშები და მკვლევრის დასკვნა
      VIDEOS_FILE: 'tests/e2e/fixtures/videos.json', // ნამდვილი სია შეიძლება ცარიელი იყოს; ტესტს საკუთარი აქვს
    },
  },
});
