// გუნდის გვერდი (/admin/): მენიუ, ხედები და „ელოდება შენს გადაწყვეტილებას“ ბლოკი. სუფთა ფუნქციები: ბრაუზერის გარეშე იტესტება.
// ვის რა შეუძლია, წყვეტს ბაზა; min აქ მხოლოდ იმას ამბობს, ვის უჩანს მენიუს პუნქტი (1 მოდერატორი, 2 ადმინი).

// მენიუ რიგით. group: ჯგუფის სათაური. href: ცალკე გვერდი; დანარჩენი გუნდის გვერდის ხედია (#id).
// wait: რიგის ტიპი, რომლის რიცხვიც პუნქტთან ჩანს.
export const NAV = [
  { id: 'dashboard', label: 'დეშბორდი', min: 1 },
  { id: 'analytics', label: 'ანალიტიკა', min: 2, href: '/admin/analytics/' },
  { group: 'კონტენტი' },
  { id: 'reviews', label: 'რევიუები', min: 1 },
  { id: 'posts', label: 'პოსტები და კომენტარები', min: 1, wait: 'posts' },
  { id: 'events', label: 'ივენთები', min: 2, wait: 'events' },
  { id: 'playtests', label: 'ტესტირება', min: 1, wait: 'playtests' },
  { id: 'cards', label: 'თამაშის ბარათები', min: 2, wait: 'cards' },
  { id: 'slides', label: 'სლაიდები', min: 2 },
  { group: 'ხალხი' },
  { id: 'users', label: 'მომხმარებლები', min: 1 },
  { id: 'claims', label: '„მაქვს ეს თამაში“', min: 1, wait: 'claims' },
  { id: 'developers', label: 'დეველოპერები', min: 2, wait: 'developers' },
  { id: 'rewards', label: 'ჯილდოები', min: 2 },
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
    out[item.id] = { title: item.label, kicker: `/// ${group}`, min: item.min };
  }
  return out;
})();

// მისამართის # ნაწილიდან ხედი. უცნობი ან ამ როლისთვის დახურული ხედი დეშბორდზე ბრუნდება.
export function viewOf(hash, rank = 1) {
  const id = String(hash || '').replace(/^#/, '');
  return Object.hasOwn(VIEWS, id) && rank >= VIEWS[id].min ? id : 'dashboard';
}

// რიგის ტიპები იმ რიგით, როგორც დეშბორდზე ჩანს. view: სად იხსნება.
export const WAITING = [
  { id: 'posts', name: 'შეტყობინებები', view: 'posts', min: 1 },
  { id: 'claims', name: '„მაქვს ეს თამაში“', view: 'claims', min: 1 },
  { id: 'events', name: 'ივენთები', view: 'events', min: 2 },
  { id: 'developers', name: 'დეველოპერები', view: 'developers', min: 2 },
  { id: 'cards', name: 'თამაშის ბარათები', view: 'cards', min: 2 },
  { id: 'playtests', name: 'ტესტის ანგარიშები', view: 'playtests', min: 1 },
];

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
      id: k.id, name: k.name, view: k.view, known, failed: counts[k.id] === null, n: n(k),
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
