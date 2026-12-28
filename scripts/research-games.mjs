// მკვლევარი აგენტის კოდი: ვისია თამაშები, რომლებიც აგენტმა დაბლოკა, და სად ჰკითხოს ამის შესახებ ადმინმა სტუდიას.
// AI-ს არ იყენებს და არავის არაფერს უგზავნის: წერილს მხოლოდ ადმინი აგზავნის /admin/games/-დან.
//
//   node scripts/research-games.mjs todo     რა ჯგუფებია საკვლევი; Steam-ის ფაქტებს წერს agents/research/findings.json-ში
//   node scripts/research-games.mjs check    ამოწმებს აგენტის დასკვნებს (agents/research/drafts/<id>.json): ციტატა და საკონტაქტო მართლა გვერდზეა?
//   node scripts/research-games.mjs apply    სწორი დასკვნა გადადის agents/research/dossiers.json-ში (იქიდან კითხულობს ადმინის გვერდი)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import YAML from 'yaml';
import { pageText } from './lib/candidates.mjs';
import { blockedGroups, researchTodo, draftProblems, evidenceProblems, toDossier } from './lib/research.mjs';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const BOX = path.join(root, 'agents/research');
const DRAFTS = path.join(BOX, 'drafts');
const DOSSIERS = path.join(BOX, 'dossiers.json');
const FINDINGS = path.join(BOX, 'findings.json');
const readJson = (f, fallback) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return fallback; } };
const write = (f, v) => fs.writeFileSync(f, `${JSON.stringify(v, null, 2)}\n`);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const studio = (slug) => YAML.parse(fs.readFileSync(path.join(root, 'src/content/studios', `${slug}.md`), 'utf8').replace(/\r\n/g, '\n').match(/^---\n([\s\S]*?)\n---/)[1]);

const groups = blockedGroups(readJson(path.join(root, 'agents/watch/rejected.json'), []), readJson(path.join(root, 'agents/watch/returned.json'), {}).games);
const dossiers = readJson(DOSSIERS, []);
const steamId = (url) => /^https:\/\/store\.steampowered\.com\/app\/(\d+)/.exec(url)?.[1];
const steamApi = (id) => `https://store.steampowered.com/api/appdetails?appids=${id}&cc=us&l=english`;

async function get(url) {
  const res = await fetch(url, { headers: { 'user-agent': 'Mozilla/5.0 (compatible; ggi-reader)' }, signal: AbortSignal.timeout(20000) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.text();
}
// Steam-ის თამაშის გვერდზე მხარდაჭერის ელფოსტა ღილაკის უკანაა, ამიტომ მის ნაცვლად იგივე მონაცემის API იკითხება.
async function steamFacts(id) {
  const d = JSON.parse(await get(steamApi(id)))[id]?.data;
  return d ? { appId: id, name: d.name, developers: d.developers ?? [], publishers: d.publishers ?? [], website: d.website ?? null, supportEmail: d.support_info?.email || null, supportUrl: d.support_info?.url || null, released: d.release_date?.date ?? null } : null;
}
async function readPage(url) {
  try {
    const id = steamId(url);
    if (id) { const f = await steamFacts(id); return f ? [f.name, `Developer: ${f.developers.join(', ')}`, `Publisher: ${f.publishers.join(', ')}`, `Website: ${f.website ?? ''}`, `Support: ${f.supportEmail ?? ''} ${f.supportUrl ?? ''}`].join('\n') : ''; }
    const html = await get(url);
    // ტექსტი ციტატისთვის; ბმულები და ელფოსტა html-ის ატრიბუტებშია, ამიტომ ისიც იძებნება.
    return `${pageText(html)}\n${html}`;
  } catch { return ''; }
}

const cmd = process.argv[2];
if (cmd === 'todo') {
  const todo = researchTodo(groups, dossiers);
  const out = [];
  for (const g of todo) {
    const s = studio(g.studio);
    const facts = [];
    const ids = g.games.map((x) => x.key).filter((k) => /^\d+$/.test(k)).slice(0, 60);
    for (let i = 0; i < ids.length; i += 5) {
      // ხუთ-ხუთი ერთად; ერთი გვერდის შეცდომა კვლევას არ აჩერებს
      facts.push(...(await Promise.all(ids.slice(i, i + 5).map((id) => steamFacts(id).catch(() => null)))).filter(Boolean));
      await sleep(500);
    }
    out.push({ id: g.id, studio: g.studio, studioName: s.name, studioLinks: s.links ?? {}, website: s.website ?? null, developer: g.developer, reasons: g.reasons, games: g.games.map(({ key, name }) => ({ key, name })), steam: facts });
  }
  fs.mkdirSync(DRAFTS, { recursive: true });
  if (out.length) write(FINDINGS, out);
  console.log(todo.length ? `საკვლევია: ${todo.length}` : 'საკვლევი არაფერია: ყველა დაბლოკილ ჯგუფს დასკვნა აქვს.');
  for (const g of out) console.log(`  ${g.id}: ${g.studioName}, მაღაზიაში „${g.developer}“, ${g.games.length} თამაში`);
} else if (cmd === 'check' || cmd === 'apply') {
  const files = fs.existsSync(DRAFTS) ? fs.readdirSync(DRAFTS).filter((f) => f.endsWith('.json')) : [];
  let bad = 0;
  let next = dossiers;
  for (const f of files) {
    const id = f.slice(0, -5);
    const g = groups.find((x) => x.id === id);
    const d = readJson(path.join(DRAFTS, f), null);
    let problems = g ? draftProblems(d, g) : ['ასეთი დაბლოკილი ჯგუფი არ არის'];
    if (!problems.length) {
      const urls = [...new Set([...d.sources.map((s) => s.url), ...d.channels.map((c) => c.source)])];
      const pages = new Map(await Promise.all(urls.map(async (u) => [u, await readPage(u)])));
      problems = evidenceProblems(d, pages, Object.values(studio(g.studio).links ?? {}));
    }
    if (problems.length) { bad++; console.log(`✗ ${id}\n${problems.map((x) => `    - ${x}`).join('\n')}`); continue; }
    console.log(`✓ ${id}`);
    if (cmd === 'apply') {
      next = [...next.filter((x) => x.id !== id), toDossier(d, g, new Date().toISOString().slice(0, 10))].sort((a, b) => (a.id < b.id ? -1 : 1));
      fs.rmSync(path.join(DRAFTS, f));
    }
  }
  if (cmd === 'apply') {
    if (next !== dossiers) write(DOSSIERS, next);
    if (!bad) fs.rmSync(FINDINGS, { force: true });
  }
  if (!files.length) console.log('დასკვნა არ არის.');
  if (bad) process.exitCode = 1;
} else {
  console.log('გამოყენება: node scripts/research-games.mjs todo | check | apply');
  process.exitCode = 1;
}
