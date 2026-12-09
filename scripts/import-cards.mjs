// დეველოპერის გაგზავნილი და ადმინის დამტკიცებული ბარათების გადატანა კატალოგში.
// კითხულობს ბაზის approved_cards()-ს საჯარო გასაღებით, წერს src/content/games/<მისამართი>.md-ს და ყდას
// public/img/games/-ში, და გადატანილს ინიშნავს scripts/cards-imported.json-ში, რომ მეორედ არ გადაიტანოს.
// ეშვება საათში ერთხელ (.github/workflows/cards.yml); ჩაწერამდე იქვე მოწმდება მონაცემები და აწყობილი საიტი.
// ლოგიკა: scripts/lib/import-run.mjs (ნაბიჯები) და scripts/lib/cards.mjs (შემოწმება და ფაილის ფორმა).
//
// გაშვება:  node scripts/import-cards.mjs           (წერს ფაილებს)
//           node scripts/import-cards.mjs --check   (მხოლოდ ითვლის, რამდენია გადასატანი; ფაილებს არ ეხება)
// სჭირდება SUPABASE_URL და SUPABASE_ANON_KEY (ორივე საჯარო მნიშვნელობაა; .env-იდანაც კითხულობს).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseEnv } from './lib/agent-settings.mjs';
import { feedRequest } from './lib/cards.mjs';
import { importCards } from './lib/import-run.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const envFile = path.join(root, '.env');
const env = { ...(fs.existsSync(envFile) ? parseEnv(fs.readFileSync(envFile, 'utf8')) : {}), ...process.env };

const { pending, changed } = await importCards({
  root, req: feedRequest(env), today: new Date().toISOString().slice(0, 10), check: process.argv.includes('--check'),
});
// GitHub Actions-ის შემდეგ ნაბიჯებს ვეუბნებით, არის თუ არა სამუშაო.
if (process.env.GITHUB_OUTPUT) fs.appendFileSync(process.env.GITHUB_OUTPUT, `pending=${pending}\nchanged=${changed}\n`);
