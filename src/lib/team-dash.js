// გუნდის დეშბორდისა და აგენტების ფორმის სუფთა გამოთვლები (src/pages/admin.astro): ტესტებში ნებისმიერ მონაცემზე მოწმდება.
import { SPEC, aliasesText } from './agent-settings.js';

// ── ფინანსები: შემოსავალი და ხარჯი თვეების მიხედვით ──
const MONTHS = ['იან', 'თებ', 'მარ', 'აპრ', 'მაი', 'ივნ', 'ივლ', 'აგვ', 'სექ', 'ოქტ', 'ნოე', 'დეკ'];

// ღერძის ზედა ზღვარი: მრგვალი რიცხვი (1, 2, 4, 5, 10 × 10ⁿ), რომელიც უდიდეს სვეტს იტევს.
export function niceMax(m) {
  if (!(m > 4)) return 4;
  const p = 10 ** Math.floor(Math.log10(m));
  for (const s of [1, 2, 4, 5, 10]) if (m <= s * p) return s * p;
  return 10 * p;
}

// რომელ ვალუტაში ვხატავთ: რომელშიც ფანჯარაში მეტი ჩანაწერია; ტოლობისას (და ცარიელზე) ლარი.
function pickCurrency(list) {
  const n = {};
  for (const e of list) n[e.currency] = (n[e.currency] || 0) + 1;
  let best = 'GEL';
  for (const [cur, c] of Object.entries(n)) if (c > (n[best] || 0)) best = cur;
  return best;
}

// ბოლო `count` თვე (მიმდინარის ჩათვლით, ძველიდან ახლისკენ) ერთ ვალუტაში. now: თარიღი, რომლის თვეც ბოლოა.
// დაბრუნებს: { currency, top, months: [{ key: '2026-12', name: 'დეკ', income, expense, inPct, outPct }], empty }.
// თანხები თეთრებში ჯამდება, რომ 0.1 + 0.2 არ აცდეს. pct: სვეტის სიმაღლე ღერძის ზღვრის მიმართ (ნულოვანი სვეტი 0, სხვა მინიმუმ 2).
export function monthlyFlow(ledger, { now = new Date(), count = 6, currency } = {}) {
  const y = now.getUTCFullYear();
  const m = now.getUTCMonth();
  const keys = Array.from({ length: count }, (_, i) => {
    const d = new Date(Date.UTC(y, m - (count - 1 - i), 1));
    return { key: d.toISOString().slice(0, 7), name: MONTHS[d.getUTCMonth()] };
  });
  const inWindow = (ledger || []).filter((e) => typeof e?.date === 'string' && keys.some((k) => e.date.startsWith(k.key)));
  const cur = currency || pickCurrency(inWindow);
  const months = keys.map((k) => {
    let inc = 0;
    let out = 0;
    for (const e of inWindow) {
      if (e.currency !== cur || !e.date.startsWith(k.key)) continue;
      const c = Math.round(Number(e.amount) * 100) || 0;
      if (e.type === 'income') inc += c; else out += c;
    }
    return { key: k.key, name: k.name, income: inc / 100, expense: out / 100 };
  });
  const top = niceMax(Math.max(0, ...months.flatMap((x) => [x.income, x.expense])));
  const pct = (v) => (v > 0 ? Math.max(2, Math.round((v / top) * 1000) / 10) : 0);
  return {
    currency: cur, top,
    empty: !inWindow.some((e) => e.currency === cur),
    months: months.map((x) => ({ ...x, inPct: pct(x.income), outPct: pct(x.expense) })),
  };
}

// ── აგენტების ფორმა: რამდენი ველი განსხვავდება ბოლოს შენახულისგან ──
// saved: შენახული პარამეტრები; values: { path: ფორმის მნიშვნელობა } (ჩამრთველზე true/false, რიცხვზე ტექსტი);
// aliasText: სახელების ველის ტექსტი. ფორმის შემოწმებას არ ელოდება: არასწორი რიცხვიც ცვლილებად ითვლება.
const at = (o, path) => path.split('.').reduce((x, k) => x?.[k], o);
const norm = (s) => String(s ?? '').split('\n').map((l) => l.trim()).filter(Boolean).join('\n');
export function unsavedCount(saved, values, aliasText = '') {
  if (!saved) return 0;
  let n = 0;
  for (const f of SPEC) {
    const was = at(saved, f.path);
    const now = values?.[f.path];
    if (f.kind === 'b' ? (now === true) !== (was === true) : String(now ?? '').trim() !== String(was ?? '')) n++;
  }
  if (norm(aliasText) !== norm(aliasesText(at(saved, 'watch.developerAliases')))) n++;
  return n;
}

// ზოლის ტექსტი: „3 შეუნახავი ცვლილება“ ან „ცვლილება არ არის“.
export const unsavedText = (n) => (n > 0 ? `${n} შეუნახავი ცვლილება` : 'ცვლილება არ არის');

// ── კონტენტი: „რას იყენებენ წევრები“ დეშბორდზე ──
// rows: insights.js-ის featureRows-ის შედეგი (state: used | stale | unused), staff_stats()-ის რიგით.
// დეშბორდზე მოკლე სიაა: ჯერ ყველაზე მეტი წევრის გამოყენებული (მაქსიმუმ n − 2), მერე ორამდე „მდგარი“ ფიჩერი
// (ჯერ 30 დღეა არავის, მერე არავის გამოუყენებია), დარჩენილი ადგილი ივსება დანარჩენით. მთელი სია ანალიტიკის გვერდზეა.
export function usageRows(rows, n = 6) {
  const list = (rows || []).map((r, i) => ({ ...r, i }));
  const used = list.filter((r) => r.state === 'used').sort((a, b) => b.users - a.users || b.d30 - a.d30 || a.i - b.i);
  const stopped = [...list.filter((r) => r.state === 'stale'), ...list.filter((r) => r.state === 'unused')];
  const pick = [...used.slice(0, Math.max(0, n - 2)), ...stopped.slice(0, 2)];
  for (const r of [...used, ...stopped]) { if (pick.length >= n) break; if (!pick.includes(r)) pick.push(r); }
  const order = (r) => (r.state === 'used' ? 0 : 1);
  return pick.slice(0, n).sort((a, b) => order(a) - order(b)).map(({ i, ...r }) => r);
}
