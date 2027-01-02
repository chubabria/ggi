// გუნდის გვერდი → გამომცემლები: რიგის ორი ბარათი (განაცხადი და pitch) და გამომცემლების სია. სუფთა ფუნქციები:
// ბაზის სტრიქონი → რა ჩანს ბარათზე (ტექსტი და ბმულები). ყველაფერი ტექსტად იწერება (h(), textContent), HTML-ად არასდროს.
// ბაზის ფუნქციები: src/lib/publishers.js (staff_publishers, decide_publisher, staff_pitches, decide_pitch).
import { PLATFORMS, STAGES, OFFERS, LIMITS, PUBLISHER_STATUS, labels, stageLabel, placeText, numsText, initials, isAccepting, statusText } from './publishers.js';
import { canDecideOwn, SELF_OK } from './roles.js';
import { genreLabels } from './genres.js';

const len = (s) => [...s].length;
const text = (v) => String(v ?? '').trim();
const HTTPS = /^https:\/\/[^\s<>"'\\]+$/;
const safeUrl = (u) => (typeof u === 'string' && HTTPS.test(u) ? u : '');

// „https://www.pixelharbor.example/“ → „pixelharbor.example“ (ბმულის წარწერა).
export function siteLabel(u) {
  const s = safeUrl(u);
  if (!s) return '';
  return s.replace(/^https:\/\/(www\.)?/, '').replace(/\/$/, '');
}

// როგორ იღებს: „მეილით, ანგარიშის გარეშე“ ან „ანგარიშით“ (+ მფლობელი).
export function deliveryText(p) {
  if (p?.delivery === 'email') return 'მეილით, ანგარიშის გარეშე';
  return p?.owner_username ? `ანგარიშით: @${p.owner_username}` : 'ანგარიშით';
}

// კრიტერიუმების ჩიპები ერთ რიგად: ჟანრები, პლატფორმები, სტადიები, შეთავაზება.
export function criteria(p) {
  const arr = (v) => (Array.isArray(v) ? v : []);
  return [...genreLabels(arr(p?.genres).map(String)), ...labels(p?.platforms, PLATFORMS), ...labels(p?.stages, STAGES), ...labels(p?.offers, OFFERS)];
}

export const PUB_CHECK = 'საიტი ცოცხალია, გამოცემული თამაშები ჩანს, მეილი კორპორატიულია.';
// ანგარიშით მიმღები კაბინეტის მფლობელი ხდება, ამიტომ ესეც მოწმდება.
export const PUB_CHECK_ACCOUNT = 'ანგარიში: დარწმუნდი, რომ ეს წევრი ნამდვილად ამ კომპანიისაა. თუ არ ხარ დარწმუნებული, ჯერ კომპანიის მეილზე ჰკითხე.';

// გამომცემლის განაცხადი → ბარათის ხედი (team: label/tags/who/facts/chips/check/parts). me: შესული ადმინის id.
// me: ვინ ათვალიერებს; rank: მისი საფეხური (სუპერ ადმინი საკუთარსაც წყვეტს: self ცარიელია, selfOk ჩანს).
export function publisherView(p, { me = null, rank = 0 } = {}) {
  const site = safeUrl(p?.site);
  const nums = numsText(p);
  const phone = text(p?.contact_phone);
  return {
    label: 'გამომცემლის განაცხადი',
    tags: p?.is_demo ? ['დემო'] : [],
    who: { text: text(p?.name) || 'უსახელო' },
    facts: [
      { text: placeText(p) },
      site && { text: siteLabel(site), href: site },
      { text: deliveryText(p), muted: true },
      { text: `მეილი: ${text(p?.contact_email)}` },
      phone && { text: `ტელ.: ${phone}` },
      nums && { text: nums, muted: true },
    ].filter((f) => f && f.text),
    chips: { label: 'კრიტერიუმები:', items: criteria(p) },
    parts: [
      text(p?.about) && { k: 'გამომცემლის შესახებ', v: text(p.about) },
      text(p?.pitch_wants) && { k: 'რას ელის pitch-ში', v: text(p.pitch_wants) },
      text(p?.budget) && { k: 'ბიუჯეტი', v: text(p.budget) },
    ].filter(Boolean),
    check: { label: 'შესამოწმებელი:', text: p?.delivery === 'account' ? `${PUB_CHECK} ${PUB_CHECK_ACCOUNT}` : PUB_CHECK },
    self: me && p?.owner_id === me && !canDecideOwn(rank) ? 'საკუთარ განაცხადს სხვა ადმინი განიხილავს.' : '',
    selfOk: me && p?.owner_id === me && canDecideOwn(rank) ? SELF_OK : '',
  };
}

// pitch-ის დამთხვევები ჩიპებად. excluded: Set(id) — გუნდის მოხსნილი. already_sent: უკვე მიუვიდა (მეორედ არ მიდის).
export function matchRows(matches, excluded = new Set()) {
  return (Array.isArray(matches) ? matches : []).filter((m) => m && m.id).map((m) => ({
    id: String(m.id),
    name: text(m.name) || 'უსახელო',
    initials: initials(m.name) || '?',
    sub: [m.is_demo ? 'დემო: არაფერი მიდის' : '', m.delivery === 'email' ? 'მეილით' : 'ანგარიშით', m.already_sent ? 'უკვე მიუვიდა' : ''].filter(Boolean).join(' · '),
    excluded: excluded.has(String(m.id)),
    locked: Boolean(m.already_sent),
  }));
}
// „ემთხვევა 3 გამომცემელს; ზედმეტის მოხსნა შეგიძლია:“. ცარიელზე: რა მოხდება დამტკიცების შემდეგ.
export function matchLead(n) {
  if (!(n > 0)) return 'ჯერ არცერთ გამომცემელს არ ემთხვევა: დამტკიცების შემდეგ პირველივე დამთხვევაზე გაიგზავნება.';
  return `ემთხვევა ${n} გამომცემელს; ზედმეტის მოხსნა შეგიძლია:`;
}
// საწყისი მოხსნილები: pitch-ის excluded + დამთხვევაზე მონიშნული.
export function startExcluded(x) {
  const ids = [...(Array.isArray(x?.excluded) ? x.excluded : []), ...(Array.isArray(x?.matches) ? x.matches.filter((m) => m?.excluded).map((m) => m.id) : [])];
  return new Set(ids.filter(Boolean).map(String));
}
// decide_pitch-ის p_exclude: მხოლოდ მოხსნილი და ჯერ არ გაგზავნილი დამთხვევები (+ ძველი excluded, თუ დამთხვევაში აღარ ჩანს).
export function excludeArg(x, excluded) {
  const out = new Set((Array.isArray(x?.excluded) ? x.excluded : []).map(String));
  for (const m of Array.isArray(x?.matches) ? x.matches : []) {
    const id = String(m?.id ?? '');
    if (!id) continue;
    if (excluded.has(id)) out.add(id); else out.delete(id);
  }
  return [...out];
}

// pitch → ბარათის ხედი. o: { gameName, studioName, gamesUrl, profileUrl, me, rank }.
export function pitchView(x, o = {}) {
  const game = (o.gameName || String)(x?.game_slug ?? '');
  const genres = genreLabels(x?.genres).join(', ');
  const platforms = labels(x?.platforms, PLATFORMS).join(', ');
  const author = text(x?.display_name) || text(x?.username) || 'წევრი';
  const trailer = safeUrl(x?.trailer_url);
  const build = safeUrl(x?.build_url);
  const n = Array.isArray(x?.matches) ? x.matches.length : 0;
  return {
    label: 'pitch გამომცემლებთან',
    tags: [],
    who: { text: game, href: o.gamesUrl ? `${o.gamesUrl}${encodeURIComponent(x?.game_slug ?? '')}/` : '' },
    facts: [
      { text: [genres, platforms, stageLabel(x?.stage)].filter(Boolean).join(' · '), muted: true },
      o.studioName && x?.studio_slug && { text: `სტუდია: ${o.studioName(x.studio_slug)}`, muted: true },
      { text: `ავტორი: ${author}`, href: o.profileUrl && x?.username ? `${o.profileUrl}?u=${encodeURIComponent(x.username)}` : '' },
    ].filter((f) => f && f.text),
    chips: { label: 'რა სჭირდება:', items: labels(x?.needs, OFFERS) },
    files: [
      x?.deck_path && { kind: 'deck', text: 'deck', deck: String(x.deck_path) },
      trailer && { kind: 'trailer', text: 'ტრეილერი', href: trailer },
      build && { kind: 'build', text: 'ბილდი', href: build },
    ].filter(Boolean),
    parts: text(x?.note) ? [{ k: 'დეველოპერის შენიშვნა', v: text(x.note) }] : [],
    note: text(x?.staff_note) ? `გუნდის წინა შენიშვნა: ${text(x.staff_note)}` : '',
    matchLead: matchLead(n),
    self: o.me && x?.user_id === o.me && !canDecideOwn(o.rank) ? 'საკუთარ pitch-ს სხვა ადმინი განიხილავს.' : '',
    selfOk: o.me && x?.user_id === o.me && canDecideOwn(o.rank) ? SELF_OK : '',
  };
}

// „დაბრუნება შენიშვნით“: შენიშვნა 3-დან 600 სიმბოლომდე (იგივე, რაც decide_pitch).
export function noteArg(value) {
  const note = text(value);
  if (len(note) < LIMITS.reason[0]) return { error: `ჩაწერე შენიშვნა (${LIMITS.reason[0]} სიმბოლოდან): დეველოპერი მას დაინახავს.` };
  if (len(note) > LIMITS.note) return { error: `შენიშვნა ძალიან გრძელია (მაქსიმუმ ${LIMITS.note} სიმბოლო).` };
  return { reason: note };
}
// „დამტკიცდა, გაეგზავნა 2 გამომცემელს“ (decide_pitch აბრუნებს რიცხვს).
export function pitchDone(n) {
  const k = Number.isInteger(n) ? n : 0;
  return k > 0 ? `დამტკიცდა, გაეგზავნა ${k} გამომცემელს` : 'დამტკიცდა, ჯერ არავის გაეგზავნა';
}

// ── გამომცემლების სია (გუნდის ხედი) ─────────────────────────────────────────────
// რა შეუძლია გუნდს: დამტკიცებულს შეაჩერებს (მიზეზით), შეჩერებულს აღადგენს, განსახილველი რიგშია.
export function manageAction(p) {
  if (p?.status === 'approved') return 'suspend';
  if (p?.status === 'paused') return 'restore';
  if (p?.status === 'pending') return 'queue';
  return '';
}
export const MANAGE_ORDER = ['pending', 'approved', 'paused', 'rejected'];
// staff_publishers → სიის სტრიქონები: ჯერ განსახილველი, მერე დამტკიცებული, შეჩერებული, უარყოფილი; ჯგუფში ანბანით.
export function manageRows(list, today) {
  const rank = (s) => { const i = MANAGE_ORDER.indexOf(s); return i < 0 ? MANAGE_ORDER.length : i; };
  return [...(Array.isArray(list) ? list : [])].filter((p) => p && p.id)
    .sort((a, b) => rank(a.status) - rank(b.status) || String(a.name ?? '').toLowerCase().localeCompare(String(b.name ?? '').toLowerCase(), 'en'))
    .map((p) => ({
      id: String(p.id),
      name: text(p.name) || 'უსახელო',
      status: p.status,
      statusText: Object.hasOwn(PUBLISHER_STATUS, p.status) ? PUBLISHER_STATUS[p.status] : String(p.status ?? ''),
      // დამტკიცებულზე: იღებს თუ არა ახლა (გამომცემლის საკუთარი პაუზა).
      accepting: p.status === 'approved' ? statusText(p, 'ka', today) : '',
      open: p.status === 'approved' && isAccepting(p, today),
      meta: [placeText(p), deliveryText(p), Number.isInteger(p.deliveries) ? `მიუვიდა: ${p.deliveries}` : ''].filter(Boolean).join(' · '),
      reason: p.status === 'rejected' || p.status === 'paused' ? text(p.reason) : '',
      demo: Boolean(p.is_demo),
      site: safeUrl(p.site),
      slug: String(p.slug ?? ''),
      action: manageAction(p),
    }));
}
// ფილტრის რიცხვები: { all, pending, approved, paused, rejected }.
export function manageCounts(rows) {
  const list = Array.isArray(rows) ? rows : [];
  return Object.fromEntries([['all', list.length], ...MANAGE_ORDER.map((s) => [s, list.filter((r) => r.status === s).length])]);
}

// ── პირადი ბმულები ─────────────────────────────────────────────────────────────
export const INVITE_STATE = { open: 'მოქმედებს', used: 'გამოყენებულია', expired: 'ვადა გაუვიდა', cancelled: 'გაუქმებულია' };
export const INVITE_DAYS = [7, 14, 30, 60, 90];
const INVITE_MAIL = /^[^\s@<>,;"'\\]+@[^\s@<>,;"'\\]+\.[^\s@<>,;"'\\]+$/;
// ფორმა → create_publisher_invite-ის არგუმენტი { p } ან { error, field }. იგივე წესი, რაც ბაზაშია (029).
export function inviteArgs(f) {
  const name = text(f?.name);
  const email = text(f?.email).toLowerCase();
  const days = Number(f?.days);
  if (len(name) < LIMITS.name[0] || len(name) > LIMITS.name[1]) return { error: 'ჩაწერე გამომცემლის სახელი.', field: 'name' };
  if (email && (!INVITE_MAIL.test(email) || email.length > LIMITS.email)) return { error: 'მეილი არასწორია. თუ არ იცი, ცარიელი დატოვე.', field: 'email' };
  return { p: { name, email, country: /^[A-Z]{2}$/.test(f?.country) ? f.country : '', lang: f?.lang === 'ka' ? 'ka' : 'en', days: INVITE_DAYS.includes(days) ? days : 30 } };
}
// root: საიტის მისამართი base-ით, ბოლო დახრილის გარეშე (https://ggi.ge).
export const inviteLink = (root, token, lang) => `${String(root).replace(/\/+$/, '')}${lang === 'en' ? '/en' : ''}/publishers/join/?t=${token}`;
// staff_publisher_invites-ის სტრიქონი → სიის სტრიქონი. day: თარიღის ფორმატი (fmtDate).
export function inviteRow(i, day) {
  const state = Object.hasOwn(INVITE_STATE, i?.state) ? i.state : 'cancelled';
  const other = state === 'used' && text(i.publisher) && text(i.publisher) !== text(i.name) ? `დარეგისტრირდა როგორც ${text(i.publisher)}` : '';
  return {
    id: String(i?.id ?? ''), name: text(i?.name), state, stateText: INVITE_STATE[state],
    meta: [text(i?.email) || (state === 'open' ? 'მეილის გარეშე: შენ ამტკიცებ' : ''), i?.lang === 'ka' ? 'ქართულად' : 'ინგლისურად', i?.by ? `შექმნა @${i.by}` : '',
      state === 'open' ? `ვადა: ${day(i.expires_at)}` : state === 'used' ? `შემოვიდა ${day(i.used_at)}` : '', other].filter(Boolean).join(' · '),
  };
}
