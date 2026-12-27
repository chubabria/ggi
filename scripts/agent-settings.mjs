// აგენტების პარამეტრები საიტიდან: გუნდის გვერდზე (/admin/#agents) შენახულს წერს agents/config.json-ში.
// ეშვება აგენტების გაშვების დასაწყისში, სამუშაო ასლში:  node scripts/agent-settings.mjs pull
//   show  აჩვენებს, რა შეიცვლებოდა, და ფაილს არ ეხება.
// კითხულობს საჯარო გასაღებით (SUPABASE_URL და SUPABASE_ANON_KEY, ან PUBLIC_-ით დაწყებული იგივე .env-დან).
// .env-ს ეძებს ამ საქაღალდეში, მერე ძირითად საქაღალდეში (სამუშაო ასლს .env არ აქვს).
// თუ ბაზა გამართული არ არის, არ პასუხობს ან პასუხი წესებს არ ემთხვევა, ფაილი უცვლელი რჩება და აგენტები მას მიჰყვებიან.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { parseEnv, settingsRequest, applyRemote } from './lib/agent-settings.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const FILE = path.join(root, 'agents/config.json');
const cmd = process.argv[2];
if (!['pull', 'show'].includes(cmd)) { console.log('გამოყენება: node scripts/agent-settings.mjs pull | show'); process.exit(1); }

function envFiles() {
  const dirs = [root];
  try {
    const common = execFileSync('git', ['rev-parse', '--path-format=absolute', '--git-common-dir'], { cwd: root, encoding: 'utf8' }).trim();
    dirs.push(path.dirname(common));
  } catch { /* git არ არის: მხოლოდ ეს საქაღალდე */ }
  return [...new Set(dirs)].map((d) => path.join(d, '.env')).filter((f) => fs.existsSync(f));
}
const env = { ...Object.assign({}, ...envFiles().reverse().map((f) => parseEnv(fs.readFileSync(f, 'utf8')))), ...process.env };

const req = settingsRequest(env);
if (!req) { console.log('Supabase გამართული არ არის: რჩება ფაილი (agents/config.json).'); process.exit(0); }

let response;
let failed = null;
try {
  const res = await fetch(req.url, { ...req.init, signal: AbortSignal.timeout(20000) });
  if (res.ok) response = await res.json();
  else failed = res.status === 404 ? 'ბაზაში პარამეტრების ცხრილი ჯერ არ არის (მიგრაცია 013 გასაშვებია)' : `ბაზა არ პასუხობს (HTTP ${res.status})`;
} catch (e) {
  failed = `ბაზა არ პასუხობს (${e.message})`;
}
// process.exit-ს აქ არ ვიძახებთ: Windows-ზე ღია კავშირით გასვლა შეცდომის ტექსტს ბეჭდავს.
if (failed) {
  console.log(`${failed}: რჩება ფაილი (agents/config.json).`);
} else {
  const fileConfig = JSON.parse(fs.readFileSync(FILE, 'utf8'));
  const { config, changed, note, bad } = applyRemote(fileConfig, response);
  console.log(note);
  for (const c of changed) console.log(`  ${c.path}: ${c.from} → ${c.to}`);
  if (!bad && !changed.length) console.log('ფაილი უკვე ემთხვევა.');
  if (cmd === 'pull' && changed.length) {
    fs.writeFileSync(FILE, JSON.stringify(config, null, 2) + '\n');
    console.log(`ჩაიწერა agents/config.json (${changed.length} ცვლილება). ეს მხოლოდ ამ გაშვებისთვისაა: კომიტამდე ფაილი ბრუნდება (git checkout -- agents/config.json), წყარო საიტია.`);
  }
}
