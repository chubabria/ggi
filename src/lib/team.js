// გუნდის გვერდი (/admin/): მენიუ, ხედები და „ელოდება შენს გადაწყვეტილებას“ ბლოკი. სუფთა ფუნქციები: ბრაუზერის გარეშე იტესტება.
// ვის რა შეუძლია, წყვეტს ბაზა; min აქ მხოლოდ იმას ამბობს, ვის უჩანს მენიუს პუნქტი (1 მოდერატორი, 2 ადმინი).
import { QUEUE_KINDS } from './publishers.js';

// მენიუ რიგით. group: ჯგუფის სათაური. href: ცალკე გვერდი; დანარჩენი გუნდის გვერდის ხედია (#id).
// wait: 'all' ნიშნავს, რომ პუნქტთან ჩანს, სულ რამდენი რამ ელოდება გადაწყვეტილებას. kicker: ზედა წარწერა, თუ ჯგუფის სახელი არ არის.
export const NAV = [
  { id: 'dashboard', label: 'დეშბორდი', min: 1 },
  { id: 'queue', label: 'რიგი', min: 1, wait: 'all', kicker: 'მოდერაცია' },
  { id: 'analytics', label: 'ანალიტიკა', min: 2, href: '/admin/analytics/' },
  { group: 'კონტენტი' },
  { id: 'reviews', label: 'რევიუები', min: 1 },
  { id: 'posts', label: 'პოსტები და კომენტარები', min: 1 },
  { id: 'events', label: 'ივენთები', min: 2 },
  { id: 'playtests', label: 'ტესტირება', min: 1 },
  { id: 'cards', label: 'თამაშის ბარათები', min: 2 },
  { id: 'games', label: 'თამაშების კონტროლი', min: 2, href: '/admin/games/' },
  // მთავარი გვერდის სლაიდერი გამორთულია (2026-12-18, ახალი დიზაინი). დასაბრუნებლად ეს პუნქტი გახსენი; იხ. src/views/legacy/HomeSlider.astro.
  // { id: 'slides', label: 'სლაიდები', min: 2 },
  { group: 'ხალხი' },
  { id: 'users', label: 'მომხმარებლები', min: 1 },
  { id: 'developers', label: 'დეველოპერები', min: 2 },
  { id: 'publishers', label: 'გამომცემლები', min: 2 },
  { id: 'rewards', label: 'ჯილდოები', min: 2 },
  { id: 'subscriptions', label: 'გამოწერები', min: 2 },
  { group: 'სისტემა' },
  { id: 'agents', label: 'აგენტები', min: 2 },
  { id: 'log', label: 'ჟურნალი', min: 1 },
];

// ხედი: სათაური, ზედა წარწერა (ჯგუფის სახელი) და ვის უჩანს.
export const VIEWS = (() => {
  const out = {};
  let group = 'გუნდის გვერდი';
  for (const item of NAV) {
    if (item.group) { group = item.group; continue; }
    if (item.href) continue;
    out[item.id] = { title: item.label, kicker: `/// ${item.kicker || group}`, min: item.min };
  }
  return out;
})();

// მისამართის # ნაწილიდან ხედი. უცნობი ან ამ როლისთვის დახურული ხედი დეშბორდზე ბრუნდება.
// რიგს ტიპიც შეიძლება ახლდეს: #queue/claims (იხ. queueKind).
export function viewOf(hash, rank = 1) {
  const id = String(hash || '').replace(/^#/, '').split('/')[0];
  return Object.hasOwn(VIEWS, id) && rank >= VIEWS[id].min ? id : 'dashboard';
}

// რიგის ტიპები იმ რიგით, როგორც დეშბორდზე და რიგის ფილტრში ჩანს. color: ტიპის ნიშნის ფერი ბარათზე.
export const WAITING = [
  { id: 'posts', name: 'შეტყობინებები', color: '#e76624', min: 1 },
  { id: 'claims', name: '„მაქვს ეს თამაში“', color: '#338ced', min: 1 },
  { id: 'events', name: 'ივენთები', color: '#00a888', min: 2 },
  { id: 'developers', name: 'დეველოპერები', color: '#d28e05', min: 2 },
  { id: 'cards', name: 'თამაშის ბარათები', color: '#e24d8b', min: 2 },
  { id: 'playtests', name: 'ტესტის ანგარიშები', color: '#9887ef', min: 1 },
  // გამომცემლის განაცხადი და pitch გამომცემლებს (src/lib/publishers.js → QUEUE_KINDS): მხოლოდ ადმინი.
  ...QUEUE_KINDS,
];

// ── რიგი: ყველა ტიპი ერთ სიაში, ჯერ ყველაზე ძველი ──────────────────────────────

// რომელი ტიპია არჩეული მისამართში (#queue/claims). უცნობი, ამ როლისთვის დახურული ან სხვა ხედი: 'all'.
export function queueKind(hash, rank = 1) {
  const [view, kind] = String(hash || '').replace(/^#/, '').split('/');
  const found = view === 'queue' ? WAITING.find((k) => k.id === kind) : null;
  return found && rank >= found.min ? found.id : 'all';
}
export const queueHash = (kind) => (kind && kind !== 'all' ? `#queue/${kind}` : '#queue');

// ძველიდან ახლისკენ. უთარიღო ბოლოშია; ტოლი თარიღის შემთხვევაში რიგი არ იცვლება.
export function sortQueue(items) {
  const time = (i) => { const t = new Date(i?.at).getTime(); return i?.at && !Number.isNaN(t) ? t : Infinity; };
  return (Array.isArray(items) ? items : []).map((item, n) => ({ item, n, t: time(item) }))
    .sort((a, b) => (a.t === b.t ? a.n - b.n : a.t < b.t ? -1 : 1)).map((x) => x.item);
}

// ფილტრის ღილაკები: „ყველა“ და ამ როლის ტიპები, თავ-თავისი რიცხვით. items: რაც ჯერ ელოდება.
export function queueChips(items, rank = 1, picked = 'all') {
  const list = Array.isArray(items) ? items : [];
  const kinds = WAITING.filter((k) => rank >= k.min);
  const mine = list.filter((i) => kinds.some((k) => k.id === i.kind));
  return [{ id: 'all', label: 'ყველა', n: mine.length, pressed: picked === 'all' },
    ...kinds.map((k) => ({ id: k.id, label: k.name, n: mine.filter((i) => i.kind === k.id).length, pressed: picked === k.id }))];
}

// ბარათის წარწერა: „ელოდება 4 დღე“; old: ორ დღეზე მეტია (ყვითლად და მსხვილად ჩანს).
export function waitText(at, now = Date.now()) {
  const age = ageText(at, now);
  if (!age) return { text: '', old: false };
  return { text: age === 'ახლახან' ? 'ახლახან შემოვიდა' : `ელოდება ${age}`, old: now - new Date(at).getTime() >= OLD_AFTER };
}

const MIN = 60 * 1000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;
export const OLD_AFTER = 2 * DAY; // ამაზე ძველი მოლოდინი ყვითლად ჩანს

// რამდენი ხანია ელოდება: „5 წთ“, „20 სთ“, „4 დღე“. არასწორ თარიღზე ცარიელია.
export function ageText(from, now = Date.now()) {
  const t = new Date(from).getTime();
  if (!from || Number.isNaN(t)) return '';
  const ms = Math.max(0, now - t);
  if (ms < MIN) return 'ახლახან';
  if (ms < HOUR) return `${Math.floor(ms / MIN)} წთ`;
  if (ms < DAY) return `${Math.floor(ms / HOUR)} სთ`;
  return `${Math.floor(ms / DAY)} დღე`;
}

// ყველაზე ადრინდელი თარიღი სიიდან (ISO სტრიქონები); ცარიელ ან არასწორ სიაზე null.
export function oldest(dates) {
  let best = null;
  for (const d of Array.isArray(dates) ? dates : []) {
    const t = new Date(d).getTime();
    if (d && !Number.isNaN(t) && (best === null || t < best.t)) best = { t, d };
  }
  return best ? best.d : null;
}

// დეშბორდის ბლოკი. counts: { ტიპი: რიცხვი }; რაც ჯერ იტვირთება, აკლია (undefined); რაც ვერ ჩაიტვირთა, null-ია.
// since: { ტიპი: უძველესის თარიღი }. rows: მხოლოდ ის ტიპები, რომლებიც ამ როლს უჩანს. w: ზოლის სიგანე ყველაზე დიდი რიცხვის მიმართ.
// loaded: ყველა სია დასრულდა (ჩაიტვირთა ან ვერ ჩაიტვირთა); ჯამში მხოლოდ ცნობილი რიცხვებია.
export function waitingView(counts = {}, since = {}, rank = 1, now = Date.now()) {
  const kinds = WAITING.filter((k) => rank >= k.min);
  const n = (k) => (Number.isInteger(counts[k.id]) && counts[k.id] > 0 ? counts[k.id] : 0);
  const max = Math.max(0, ...kinds.map(n));
  const rows = kinds.map((k) => {
    const known = Number.isInteger(counts[k.id]);
    const at = n(k) ? since[k.id] || null : null;
    return {
      id: k.id, name: k.name, known, failed: counts[k.id] === null, n: n(k),
      w: max ? Math.round((n(k) / max) * 100) : 0,
      age: at ? ageText(at, now) : '',
      old: Boolean(at) && now - new Date(at).getTime() >= OLD_AFTER,
    };
  });
  const first = oldest(rows.map((r) => (r.n ? since[r.id] : null)));
  return {
    rows,
    total: rows.reduce((sum, r) => sum + r.n, 0),
    loaded: rows.every((r) => r.known || r.failed),
    failed: rows.some((r) => r.failed),
    oldest: first ? ageText(first, now) : '',
    oldestOld: Boolean(first) && now - new Date(first).getTime() >= OLD_AFTER,
  };
}

// მენიუს პუნქტის რიცხვი: მხოლოდ დადებითი ჩანს.
export const badgeText = (n) => (Number.isInteger(n) && n > 0 ? (n > 99 ? '99+' : String(n)) : '');
