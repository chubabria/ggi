// ადმინის ანალიტიკა (/admin/analytics/): სახელები და გამოთვლები. აქ მხოლოდ სუფთა ფუნქციებია.
// მონაცემი ორი წყაროდან მოდის:
//   ბაზა (staff_stats, supabase/migrations/012_staff_stats.sql): ყველა წევრი, ზუსტი რიცხვები;
//   PostHog (supabase/functions/admin-analytics): ვიზიტორები, ვინც ანალიტიკას დათანხმდა, სტუმრების ჩათვლით.

import { kaCompare } from './ka.js';

export const PERIODS = [7, 30, 90];
export const periodOf = (v) => (PERIODS.includes(Number(v)) ? Number(v) : 30);

// განყოფილება = მისამართის პირველი ნაწილი.
export const SECTIONS = {
  '': 'მთავარი', games: 'თამაშები', studios: 'სტუდიები', news: 'სიახლეები', videos: 'ვიდეოები', posts: 'პოსტები', events: 'ივენთები',
  jobs: 'ვაკანსიები', publishers: 'გამომცემლები', notifications: 'შეტყობინებები', calendar: 'კალენდარი', playtests: 'გატესტე თამაში', rewards: 'ჯილდოები', leaderboard: 'ლიდერბორდი', finances: 'ფინანსები', support: 'მხარდაჭერა',
  'how-we-work': 'როგორ ვმუშაობთ', press: 'პრესისთვის', privacy: 'კონფიდენციალურობა', login: 'შესვლა', profile: 'პროფილი', dev: 'დეველოპერის კაბინეტი',
  // ინგლისური ვერსიის ყველა გვერდი (/en/…) ანალიტიკაში ერთ განყოფილებად ითვლება.
  en: 'ინგლისური ვერსია',
};
// გვერდები, რომლებსაც ვიზიტორი არ „იყენებს“ (გუნდის გვერდი, გამოწერის გაუქმება, შეცდომის გვერდი): სიაში ჩანს, „არავის გაუხსნია“-ში არა.
const SERVICE_SECTIONS = { admin: 'გუნდის გვერდი', 'studio-answer': 'სტუდიის პასუხი', unsubscribe: 'გამოწერის გაუქმება', subscribe: 'GGI-ის სიახლეების გამოწერა' };
export const sectionName = (s) => SECTIONS[s] ?? SERVICE_SECTIONS[s] ?? `/${s}/`;

// ჩვენი მოვლენები (capture(…) საიტის კოდში). ახალი მოვლენა აქაც უნდა დაემატოს, თორემ სიაში უსახელოდ გამოჩნდება.
export const EVENTS = {
  filter: 'ფილტრის ჩართვა (თამაშები, სტუდიები, ვაკანსიები)',
  store_click: 'მაღაზიაზე გადასვლა თამაშის გვერდიდან',
  demo_click: 'დემოზე გადასვლა (თამაშის ან ტესტირების გვერდიდან)',
  steam_playtest_click: 'Steam Playtest-ზე გადასვლა (თამაშის ან ტესტირების გვერდიდან)',
  news_read: 'სიახლის ბოლომდე წაკითხვა',
  share: 'ბმულის გაზიარება (კოპირება ან Facebook)',
  video_play: 'ვიდეოს ჩართვა',
  video_watched: 'ვიდეოს ყურება',
  playtest_build: 'სატესტო ვერსიის გახსნა',
  playtest_report: 'ტესტის ანგარიშის გაგზავნა',
  studio_claim: 'სტუდიის დადასტურების მოთხოვნა (დეველოპერის კაბინეტი)',
  dev_playtest: 'დეველოპერმა გახსნა, შეასწორა ან დახურა ტესტი',
  card_submit: 'დეველოპერმა გაგზავნა თამაშის ბარათი (ახალი ან შესწორება)',
  post_create: 'პოსტის გამოქვეყნება',
  post_like: 'პოსტის მოწონება',
  comment_add: 'კომენტარის დაწერა',
  comment_vote: 'ხმა კომენტარზე',
  content_flag: '„შეატყობინე“',
  event_submit: 'ივენთის დამატება',
  event_report: 'ივენთის ანგარიშის გამოქვეყნება',
};

// ძაბრები: გასაღებები და ნაბიჯების რაოდენობა იგივეა, რაც სერვერულ ფუნქციაში (FUNNELS).
export const FUNNELS = {
  signin: { name: 'შესვლა და რეგისტრაცია', steps: ['ეწვია საიტს', 'გახსნა შესვლის გვერდი', 'შევიდა ანგარიშში'] },
  store: { name: 'თამაშიდან მაღაზიაში', steps: ['გახსნა თამაშის გვერდი', 'გადავიდა მაღაზიაში'] },
  post: { name: 'პოსტის დაწერა', steps: ['გახსნა პოსტები', 'გახსნა დაწერის ფორმა', 'გამოაქვეყნა პოსტი'] },
  comment: { name: 'კომენტარი პოსტზე', steps: ['გახსნა პოსტი', 'დაწერა კომენტარი'] },
  playtest: { name: 'თამაშის გატესტვა', steps: ['გახსნა ტესტების გვერდი', 'გახსნა სატესტო ვერსია', 'გააგზავნა ანგარიში'] },
  event: { name: 'ივენთის დამატება', steps: ['გახსნა ივენთები', 'გახსნა დამატების ფორმა', 'გააგზავნა ივენთი'] },
  news: { name: 'სიახლის წაკითხვა', steps: ['გახსნა სიახლეები', 'წაიკითხა ბოლომდე'] },
  video: { name: 'ვიდეოს ყურება', steps: ['გახსნა ვიდეოები', 'ჩართო ვიდეო', 'უყურა'] },
};

// ფიჩერები ბაზიდან: გასაღებები, ჯგუფი და რიგი იგივეა, რაც staff_stats()-ში.
export const GROUPS = { write: 'წერს', react: 'ეხმაურება', browse: 'ათვალიერებს' };
export const FEATURES = {
  reviews: { name: 'რევიუ თამაშზე', group: 'write' },
  posts: { name: 'პოსტი', group: 'write' },
  post_comments: { name: 'კომენტარი პოსტზე', group: 'write' },
  event_comments: { name: 'კითხვა ივენთზე', group: 'write' },
  comment_media: { name: 'სურათი ან გიფი კომენტარში', group: 'write' },
  playtest_reports: { name: 'ტესტის ანგარიში', group: 'write' },
  events: { name: 'ივენთის დამატება', group: 'write' },
  event_reports: { name: 'ივენთის ფინანსური ანგარიში', group: 'write' },
  review_votes: { name: '„გამომადგა“ რევიუზე', group: 'react' },
  post_likes: { name: 'პოსტის მოწონება', group: 'react' },
  comment_votes: { name: 'ხმა კომენტარზე', group: 'react' },
  follows: { name: 'სტუდიის გამოწერა', group: 'react' },
  claims: { name: '„მაქვს ეს თამაში“', group: 'react' },
  reward_entries: { name: 'ჯილდოზე ჩაწერა', group: 'react' },
  invites: { name: 'მოწვეული წევრი', group: 'react' },
  flags: { name: '„შეატყობინე“', group: 'react' },
  activity_visit: { name: 'ყოველდღიური ვიზიტი', group: 'browse' },
  activity_read: { name: 'წაკითხული სიახლე', group: 'browse' },
  activity_watch: { name: 'ნანახი ვიდეო', group: 'browse' },
  activity_store: { name: 'მაღაზიაზე გადასვლა', group: 'browse' },
};

// ── რიცხვები ────────────────────────────────────────────────────────────────
const num = (v) => { const n = Number(v); return Number.isFinite(n) && n > 0 ? n : 0; };

// წილი პროცენტებში (მთელი რიცხვი) ან null, თუ მთელი ნულია.
export const pct = (part, whole) => (num(whole) > 0 ? Math.round((num(part) / num(whole)) * 100) : null);
export const pctText = (part, whole) => { const p = pct(part, whole); return p == null ? '—' : `${p}%`; };

// ზოლის სიგრძე პროცენტებში ყველაზე დიდი მნიშვნელობიდან; არანულოვანი მნიშვნელობა ყოველთვის ჩანს (მინიმუმ 2%).
export const barWidth = (n, max) => (num(n) > 0 && num(max) > 0 ? Math.max(2, Math.round((num(n) / num(max)) * 100)) : 0);

// ღერძის ზედა ზღვარი: მრგვალი რიცხვი მაქსიმუმის ზემოთ (1, 2, 5, 10, 20, 50, …), მინიმუმ 4, რომ შუა ნიშნულიც მთელი იყოს.
export function niceMax(max) {
  const m = num(max);
  if (m <= 4) return 4;
  const pow = 10 ** Math.floor(Math.log10(m));
  for (const step of [1, 2, 4, 5, 10]) if (m <= step * pow) return step * pow;
  return 10 * pow;
}

// წამები → „45 წმ“, „2 წთ 5 წმ“, „1 სთ 8 წთ“.
export function fmtDuration(seconds) {
  const s = Math.round(num(seconds));
  if (s < 1) return '—';
  if (s < 60) return `${s} წმ`;
  if (s < 3600) return `${Math.floor(s / 60)} წთ${s % 60 ? ` ${s % 60} წმ` : ''}`;
  return `${Math.floor(s / 3600)} სთ${Math.floor((s % 3600) / 60) ? ` ${Math.floor((s % 3600) / 60)} წთ` : ''}`;
}

// '2026-12-09' → '09.12'
export const shortDate = (day) => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(day ?? '')); return m ? `${m[3]}.${m[2]}` : ''; };

// დღეების სრული რიგი პერიოდისთვის: დღე, რომელზეც ვიზიტი არ ყოფილა, ნულით ჩანს და არ იკარგება.
export function fillDays(daily, days, today = new Date()) {
  const by = new Map((daily || []).map((d) => [d.day, d]));
  const out = [];
  const end = Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate());
  for (let i = days - 1; i >= 0; i--) {
    const day = new Date(end - i * 864e5).toISOString().slice(0, 10);
    const d = by.get(day);
    out.push({ day, views: num(d?.views), visitors: num(d?.visitors), sessions: num(d?.sessions) });
  }
  return out;
}

// ── ძაბრი ────────────────────────────────────────────────────────────────────
// ნაბიჯების რიცხვები → სტრიქონები: რამდენი მივიდა, წილი პირველი ნაბიჯიდან და წინადან, რამდენი დაიკარგა წინა ნაბიჯის შემდეგ.
// worst = ნაბიჯი, რომლის წინაც ყველაზე მეტი დაიკარგა (null, თუ არავინ დაკარგულა).
export function funnelView(key, steps) {
  const def = FUNNELS[key];
  const list = (Array.isArray(steps) ? steps : []).map(num);
  const rows = list.map((n, i) => ({
    name: def?.steps[i] ?? `ნაბიჯი ${i + 1}`,
    n,
    ofFirst: pct(n, list[0]),
    ofPrev: i ? pct(n, list[i - 1]) : null,
    lost: i ? Math.max(0, list[i - 1] - n) : 0,
  }));
  let worst = null;
  rows.forEach((r, i) => { if (i && r.lost > 0 && (worst == null || r.lost > rows[worst].lost)) worst = i; });
  return { key, name: def?.name ?? key, rows, worst, start: list[0] ?? 0, done: list.at(-1) ?? 0 };
}

// ── ვიზიტების ცხრილები ────────────────────────────────────────────────────────
// ჩვენი ყველა მოვლენა, გამოუყენებელიც (ნულით); უცნობი მოვლენა ბოლოში, თავისი სახელით.
export function eventRows(events) {
  const got = new Map((events || []).map((e) => [e.event, e]));
  const known = Object.entries(EVENTS).map(([event, name]) => ({ event, name, total: num(got.get(event)?.total), visitors: num(got.get(event)?.visitors) }));
  const other = (events || []).filter((e) => !(e.event in EVENTS)).map((e) => ({ event: e.event, name: e.event, total: num(e.total), visitors: num(e.visitors), unknown: true }));
  return [...known, ...other].sort((a, b) => b.total - a.total);
}

// განყოფილებები: ნახვები, ვიზიტორები, დრო, სქროლი და რამდენმა დატოვა საიტი აქედან. ცნობილი განყოფილება ნულითაც ჩანს.
export function sectionRows(sections, leave, exits) {
  const rows = new Map(Object.keys(SECTIONS).map((s) => [s, { section: s, name: sectionName(s), views: 0, visitors: 0, seconds: 0, scroll: null, exits: 0 }]));
  const row = (s) => { if (!rows.has(s)) rows.set(s, { section: s, name: sectionName(s), views: 0, visitors: 0, seconds: 0, scroll: null, exits: 0 }); return rows.get(s); };
  for (const s of sections || []) Object.assign(row(s.section), { views: num(s.views), visitors: num(s.visitors) });
  for (const l of leave || []) Object.assign(row(l.section), { seconds: num(l.seconds), scroll: num(l.leaves) ? Math.min(100, Math.round(num(l.scroll) * 100)) : null });
  for (const e of exits || []) row(e.section).exits = num(e.exits);
  return [...rows.values()].sort((a, b) => b.views - a.views || kaCompare(a.name, b.name));
}

// ── წევრები (ბაზა) ───────────────────────────────────────────────────────────
// რეგისტრაციის შემდეგ: ყოველი სტრიქონი ყველა წევრის წილია (ნაბიჯები ერთმანეთს არ ეყრდნობა).
export function memberPath(m = {}) {
  const total = num(m.total);
  const row = (key, name, hint) => ({ key, name, hint, n: num(m[key]), share: pct(m[key], total) });
  return {
    total,
    rows: [
      row('profile', 'შეავსო პროფილი', 'სახელი ან „ჩემ შესახებ“'),
      row('browsed', 'ათვალიერებს', 'ქულიანი ვიზიტი, წაკითხული სიახლე, ნანახი ვიდეო, მაღაზიაზე გადასვლა'),
      row('reacted', 'ეხმაურება', 'მოწონება, ხმა, გამოწერა, „მაქვს ეს თამაში“, ჯილდო, მოწვევა'),
      row('wrote', 'წერს', 'რევიუ, პოსტი, კომენტარი, ტესტის ანგარიში, ივენთი'),
      row('any', 'რამე მაინც გააკეთა', 'ზემოთ ჩამოთვლილიდან ერთი მაინც'),
      row('active_30', 'აქტიურია ბოლო 30 დღეში', 'ბოლო 30 დღეში რამე გააკეთა'),
    ],
    idle: Math.max(0, total - num(m.any)),
  };
}

// ფიჩერები: state = 'unused' (არავის გამოუყენებია), 'stale' (30 დღეა არავის), 'used'.
export function featureRows(features) {
  return (features || []).map((f) => ({
    key: f.key,
    name: FEATURES[f.key]?.name ?? f.key,
    group: FEATURES[f.key]?.group ?? f.group ?? '',
    total: num(f.total), d30: num(f.d30), d7: num(f.d7), users: num(f.users), last: f.last || null,
    state: num(f.total) === 0 ? 'unused' : num(f.d30) === 0 ? 'stale' : 'used',
  }));
}
export const STATE_NAMES = { unused: 'არავის გამოუყენებია', stale: '30 დღეა არავის', used: '' };

// ── მოკლე დასკვნები გვერდის თავში ────────────────────────────────────────────
// ყველა დასკვნა ერთი წინადადებაა რიცხვებით. ცოტა მონაცემზე (პირველ ნაბიჯზე 5-ზე ნაკლები ვიზიტორი) ძაბრზე დასკვნა არ კეთდება.
export const MIN_SAMPLE = 5;
export function highlights({ stats = null, visits = null } = {}) {
  const out = [];
  if (stats?.members) {
    const p = memberPath(stats.members);
    if (p.total > 0) out.push({ kind: 'members', text: `რეგისტრირებული ${p.total} წევრიდან ${num(stats.members.any)}-მა (${pctText(stats.members.any, p.total)}) რამე მაინც გააკეთა; ${p.idle} მხოლოდ დარეგისტრირდა.` });
    const rows = featureRows(stats.features);
    const unused = rows.filter((f) => f.state === 'unused').map((f) => f.name);
    const stale = rows.filter((f) => f.state === 'stale').map((f) => f.name);
    if (unused.length) out.push({ kind: 'unused', text: `ჯერ არავის გამოუყენებია: ${unused.join(', ')}.` });
    if (stale.length) out.push({ kind: 'stale', text: `ბოლო 30 დღეში არავის გამოუყენებია: ${stale.join(', ')}.` });
  }
  if (visits?.funnels) {
    const views = visits.funnels.map((f) => funnelView(f.key, f.steps)).filter((f) => f.start >= MIN_SAMPLE && f.worst != null);
    // ყველაზე მტკივნეული ნაბიჯი: სადაც წინა ნაბიჯიდან ყველაზე მცირე წილი გადადის.
    const worst = views.map((f) => ({ f, r: f.rows[f.worst], prev: f.rows[f.worst - 1] })).sort((a, b) => a.r.ofPrev - b.r.ofPrev)[0];
    if (worst) out.push({ kind: 'drop', text: `ყველაზე მეტი ვიზიტორი იკარგება აქ: „${worst.f.name}“, ნაბიჯი „${worst.r.name}“ — ${worst.prev.n}-დან მხოლოდ ${worst.r.n} გადავიდა (${worst.r.ofPrev}%).` });
    if (visits.funnels.length && !views.length) out.push({ kind: 'few', text: `ვიზიტების მონაცემი ჯერ ცოტაა (ნაბიჯზე ${MIN_SAMPLE}-ზე ნაკლები ვიზიტორი), ამიტომ ძაბრებზე დასკვნა ნაადრევია.` });
  }
  if (visits?.totals && num(visits.totals.sessions) >= MIN_SAMPLE) {
    const exit = sectionRows(visits.sections, visits.leave, visits.exits).filter((s) => s.exits > 0).sort((a, b) => b.exits - a.exits)[0];
    if (exit) out.push({ kind: 'exit', text: `საიტს ყველაზე ხშირად ტოვებენ განყოფილებიდან „${exit.name}“: ${visits.totals.sessions} ვიზიტიდან ${exit.exits} იქ დასრულდა (${pctText(exit.exits, visits.totals.sessions)}).` });
    const quiet = eventRows(visits.events).filter((e) => !e.unknown && e.total === 0).map((e) => e.name);
    if (quiet.length) out.push({ kind: 'quiet', text: `ამ პერიოდში ვიზიტორებს ერთხელაც არ გაუკეთებიათ: ${quiet.join('; ')}.` });
  }
  return out;
}

// ── შეცდომები ────────────────────────────────────────────────────────────────
// სერვერული ფუნქციის პასუხი → რა ვუთხრათ ადმინს. setup = true: ფუნქცია ან გასაღები ჯერ არ არის დაყენებული.
export function explainVisits(code) {
  switch (code) {
    case 'not configured': return { setup: true, text: 'ვიზიტების ანალიტიკა ჯერ არ არის დაკავშირებული: Supabase-ში ფუნქციას PostHog-ის გასაღები აკლია.' };
    case 'missing': return { setup: true, text: 'ვიზიტების ანალიტიკა ჯერ არ არის დაკავშირებული: სერვერული ფუნქცია Supabase-ზე არ დევს.' };
    case 'posthog key': return { setup: true, text: 'PostHog-მა გასაღები არ მიიღო: ის წაშლილია, ვადაგასულია ან „Query: Read“ უფლება აკლია.' };
    case 'gateway': return { text: 'Supabase-მა მოთხოვნა ფუნქციამდე არ მიუშვა. ფუნქციის პარამეტრებში (Edge Functions → admin-analytics → Settings) გამორთე „Verify JWT with legacy secret“: ვინ არის მომთხოვნი, ფუნქცია თვითონ ამოწმებს.' };
    case 'posthog busy': return { text: 'PostHog-ი ახლა დატვირთულია. სცადე რამდენიმე წუთში.' };
    case 'forbidden': return { text: 'ეს გვერდი მხოლოდ ადმინისთვისაა.' };
    case 'not signed in': return { text: 'ჯერ შედი ანგარიშში.' };
    default: return { text: 'ვიზიტების მონაცემი ვერ ჩაიტვირთა. სცადე ცოტა ხანში.' };
  }
}
