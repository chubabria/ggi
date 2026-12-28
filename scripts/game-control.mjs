// ადმინის გადაწყვეტილებების გადატანა რეპოში: რომელი თამაშია დაბლოკილი (src/data/blocked-games.json, საიტი კითხულობს)
// და რომელი დააბრუნა ან რომელი სახელი დაადასტურა (agents/watch/returned.json, კვირეული მეთვალყურე კითხულობს).
// ეშვება ადმინის ყოველ გადაწყვეტილებაზე და საათში ერთხელ (.github/workflows/game-control.yml).
//
// გაშვება:  node scripts/game-control.mjs           (წერს ფაილებს)
//           node scripts/game-control.mjs --check   (მხოლოდ ამბობს, შეიცვლებოდა თუ არა)
// სჭირდება SUPABASE_URL და SUPABASE_ANON_KEY (ორივე საჯარო მნიშვნელობაა; .env-იდანაც კითხულობს).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseEnv } from './lib/agent-settings.mjs';
import { decisionsRequest, decisionFiles, fileText } from './lib/game-control.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const envFile = path.join(root, '.env');
const env = { ...(fs.existsSync(envFile) ? parseEnv(fs.readFileSync(envFile, 'utf8')) : {}), ...process.env };
const check = process.argv.includes('--check');

const done = (changed, text) => {
  console.log(text);
  if (process.env.GITHUB_OUTPUT) fs.appendFileSync(process.env.GITHUB_OUTPUT, `changed=${changed}\n`);
};
const req = decisionsRequest(env);
let feed = null;
let why = req ? '' : 'Supabase გამართული არ არის';
if (req) {
  try {
    const res = await fetch(req.url, { ...req.init, signal: AbortSignal.timeout(20000) });
    if (res.ok) feed = await res.json();
    else why = res.status === 404 ? 'ბაზაში ფუნქცია ჯერ არ არის (მიგრაცია 027 გასაშვებია)' : `ბაზა არ პასუხობს (HTTP ${res.status})`;
  } catch (e) { why = `ბაზა არ პასუხობს (${e.message})`; }
}
const files = feed && decisionFiles(feed);
if (!files) done(false, `${why || 'ბაზის პასუხი წესებს არ ემთხვევა'}: ფაილები უცვლელი რჩება.`);
else {
  const targets = [['src/data/blocked-games.json', files.blocked], ['agents/watch/returned.json', files.returned]]
    .map(([f, v]) => [path.join(root, f), fileText(v), f])
    .filter(([p, text]) => !fs.existsSync(p) || fs.readFileSync(p, 'utf8').replace(/\r\n/g, '\n') !== text);
  if (!check) for (const [p, text] of targets) fs.writeFileSync(p, text);
  done(targets.length > 0, `დაბლოკილი: ${files.blocked.length}, დაბრუნებული: ${files.returned.games.length}, დადასტურებული სახელი: ${files.returned.names.length}. შეიცვალა: ${targets.map((x) => x[2]).join(', ') || 'არაფერი'}.`);
}
