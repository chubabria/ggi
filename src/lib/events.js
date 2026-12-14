// ივენთები და მათი ფინანსური ანგარიშები. წესებს ბაზა წყვეტს (supabase/migrations/009_events.sql); აქ მხოლოდ ის არის,
// რა წარწერა ჩანდეს, ფორმების შემოწმება გაგზავნამდე, ჯამების დათვლა და ანგარიშის მდგომარეობა (ვადა).
// ეკრანის ტექსტი ლექსიკონიდანაა (ev.*): ბოლო არგუმენტი loc = { lang, t } (src/i18n); მის გარეშე ქართულია.
// KINDS, STATUS_NAMES და REPORT_NAMES ქართული სიაა (ფორმები, გუნდის გვერდი); ka.js-ის ev.* იგივე უნდა იყოს (ტესტი ამოწმებს).
import { kaDate } from './ka.js';
import { isPostId } from './posts.js';
import { KA } from '../i18n/ka-default.js';
import { formatDate } from '../i18n/format.js';

// ტიპები. გასაღებები იგივეა, რაც ბაზაში.
export const KINDS = { jam: 'ჯემი', meetup: 'მითაფი', tournament: 'ტურნირი', conference: 'კონფერენცია', other: 'სხვა' };
export const LINE_TYPES = { income: 'შემოსავალი', expense: 'ხარჯი' };
export const CURRENCIES = ['GEL', 'USD', 'EUR'];
export const STATUS_NAMES = { pending: 'განხილვაშია', published: 'გამოქვეყნებულია', rejected: 'უარყოფილია', hidden: 'დამალულია' };
// იგივე რიცხვებია ბაზაში.
export const LIMITS = {
  title: [5, 120], organizer: [2, 120], place: [2, 120], about: [30, 4000], link: [12, 300],
  party: [2, 120], purpose: [3, 200], label: [2, 120], note: 1000, reason: [3, 300],
  amountMax: 100000000, pending: 3, lines: 300, docs: 100, uploadsPerDay: 40, fileBytes: 5242880,
  firstDay: '2010-01-01', aheadDays: 1100, spanDays: 60, reportDays: 30,
  // ივენთის გვერდი (016_event_page.sql): ბილეთი, დამატებითი ბმულები, ყდა და ფოტოები.
  price: 40, linkLabel: [2, 40], links: 6, photos: 12, mediaPerDay: 60,
};
// დოკუმენტები Supabase Storage-ის საჯარო ყუთში დევს; ნებადართული ტიპი → ფაილის გაფართოება.
export const BUCKET = 'event-docs';
export const DOC_TYPES = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'application/pdf': 'pdf' };

const len = (s) => [...s].length;
const text = (v) => String(v ?? '').trim();
const between = (s, [min, max]) => len(s) >= min && len(s) <= max;
// eslint-disable-next-line no-control-regex
const CONTROL = /[\u0000-\u001f\u007f-\u009f]/;
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const DOC_PATH = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}[.](jpg|png|webp|pdf)$/;
const LINK = /^https:\/\/[^\s<>"']+$/;

const MEDIA_PATH = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}[.](jpg|png|webp)$/;

export const isEventId = isPostId;
export const kindName = (k, loc = KA) => loc.t(Object.hasOwn(KINDS, k) ? `ev.kind.${k}` : 'ev.kind.event');
export const statusName = (s, loc = KA) => (Object.hasOwn(STATUS_NAMES, s) ? loc.t(`ev.status.${s}`) : s);

// ── თარიღები ────────────────────────────────────────────────────────────────
// ივენთის თარიღი დღეა და არა წამი ('2026-12-09'); „დღეს“ თბილისის დროით ითვლება, როგორც ბაზაში.
export const todayTbilisi = (now = new Date()) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Tbilisi' }).format(now);
export function isDay(s) {
  if (typeof s !== 'string' || !DAY.test(s)) return false;
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}
export const addDays = (day, n) => new Date(Date.parse(`${day}T00:00:00Z`) + n * 864e5).toISOString().slice(0, 10);
// ბოლო დღე: ერთდღიან ივენთს ends_on არ აქვს.
export const lastDay = (e) => e?.ends_on || e?.starts_on;
// დღე სიტყვებით („20 დეკემბერი, 2026“). დღე UTC-ად იკითხება, რომ სხვა სასაათო სარტყელში წინა დღედ არ გადაიქცეს.
export const fmtDay = (day, lang = 'ka') => (!isDay(day) ? '' : lang === 'ka' ? kaDate(`${day}T00:00:00Z`, { utc: true }) : formatDate(`${day}T00:00:00Z`, lang, { utc: true }));
// მოკლე თარიღი ცხრილისთვის: „2026-11-14“ → „14.11.2026“.
export const shortDay = (day) => (isDay(day) ? day.split('-').reverse().join('.') : '');
// „20 დეკემბერი, 2026 – 21 დეკემბერი, 2026“ ან ერთი დღე („20 December 2026 – 21 December 2026“).
export const dateRange = (e, lang = 'ka') => (e?.ends_on && e.ends_on !== e.starts_on ? `${fmtDay(e.starts_on, lang)} – ${fmtDay(e.ends_on, lang)}` : fmtDay(e?.starts_on, lang));

// ── ივენთის ფორმა ───────────────────────────────────────────────────────────
function fields(f, today) {
  const kind = text(f.kind);
  const title = text(f.title);
  const organizer = text(f.organizer);
  const starts = text(f.starts);
  const ends = text(f.ends);
  const place = text(f.place);
  const about = text(f.about);
  const link = text(f.link);
  if (!Object.hasOwn(KINDS, kind)) return { error: 'აირჩიე ივენთის ტიპი.' };
  for (const [value, limit, name] of [[title, LIMITS.title, 'სათაური'], [organizer, LIMITS.organizer, 'ორგანიზატორი'], [place, LIMITS.place, 'ადგილი']]) {
    if (CONTROL.test(value)) return { error: `${name} ერთ ხაზზე უნდა იყოს.` };
    if (!between(value, limit)) return { error: `${name} უნდა იყოს ${limit[0]}-დან ${limit[1]} სიმბოლომდე.` };
  }
  if (!isDay(starts)) return { error: 'მიუთითე დაწყების თარიღი.' };
  if (starts < LIMITS.firstDay || starts > addDays(today, LIMITS.aheadDays)) return { error: 'დაწყების თარიღი არასწორია.' };
  if (ends) {
    if (!isDay(ends)) return { error: 'დასრულების თარიღი არასწორია.' };
    if (ends < starts) return { error: 'ივენთი ვერ დასრულდება დაწყებამდე.' };
    if (ends > addDays(starts, LIMITS.spanDays)) return { error: `ივენთი მაქსიმუმ ${LIMITS.spanDays} დღე შეიძლება გაგრძელდეს.` };
  }
  if (len(about) < LIMITS.about[0]) return { error: `აღწერა ძალიან მოკლეა: დაწერე მინიმუმ ${LIMITS.about[0]} სიმბოლო.` };
  if (len(about) > LIMITS.about[1]) return { error: `აღწერა ძალიან გრძელია (მაქსიმუმ ${LIMITS.about[1]} სიმბოლო).` };
  if (link && (!LINK.test(link) || !between(link, LIMITS.link))) return { error: 'ბმული უნდა იწყებოდეს https://-ით.' };
  return { args: {
    p_kind: kind, p_title: title, p_organizer: organizer, p_starts: starts, p_ends: ends && ends !== starts ? ends : null,
    p_place: place, p_about: about, p_link: link || null, p_open_books: Boolean(f.openBooks),
  } };
}

// ახალი ივენთი → submit_event-ის არგუმენტები ან შეცდომა.
export const eventArgs = (f, today = todayTbilisi()) => fields(f || {}, today);
// შესწორება → edit_event-ის არგუმენტები ან შეცდომა.
export function editEventArgs(eid, f, today = todayTbilisi()) {
  if (!isEventId(eid)) return { error: 'ივენთი ვერ მოიძებნა.' };
  const res = fields(f || {}, today);
  return res.error ? res : { args: { eid, ...res.args } };
}

// ── ანგარიშის სტრიქონი ──────────────────────────────────────────────────────
// „1 250,50“ ან „1250.5“ → 1250.5. ორ ათწილადზე მეტი, უარყოფითი ან ძალიან დიდი → null.
export function parseAmount(v) {
  const s = text(v).replace(/[\s  ]/g, '').replace(',', '.');
  if (!/^\d{1,9}(\.\d{1,2})?$/.test(s)) return null;
  const n = Number(s);
  return n > 0 && n <= LIMITS.amountMax ? n : null;
}

// სტრიქონის ფორმა → add_event_line-ის არგუმენტები ან შეცდომა.
export function lineArgs(eid, f, today = todayTbilisi()) {
  const g = f || {};
  const type = text(g.type);
  const currency = text(g.currency);
  const party = text(g.party);
  const purpose = text(g.purpose);
  const date = text(g.date);
  const amount = parseAmount(g.amount);
  if (!isEventId(eid)) return { error: 'ივენთი ვერ მოიძებნა.' };
  if (!Object.hasOwn(LINE_TYPES, type)) return { error: 'აირჩიე: შემოსავალი თუ ხარჯი.' };
  if (amount == null) return { error: 'თანხა უნდა იყოს დადებითი რიცხვი, მაქსიმუმ ორი ათწილადით.' };
  if (!CURRENCIES.includes(currency)) return { error: 'აირჩიე ვალუტა.' };
  if (party && (CONTROL.test(party) || !between(party, LIMITS.party))) return { error: `ვისგან ან ვისთვის: ${LIMITS.party[0]}-დან ${LIMITS.party[1]} სიმბოლომდე, ან დატოვე ცარიელი.` };
  if (CONTROL.test(purpose) || !between(purpose, LIMITS.purpose)) return { error: `დაწერე, რისთვის (${LIMITS.purpose[0]}-დან ${LIMITS.purpose[1]} სიმბოლომდე).` };
  if (!isDay(date)) return { error: 'მიუთითე თარიღი.' };
  if (date < LIMITS.firstDay || date > addDays(today, 1)) return { error: 'თარიღი მომავალში ვერ იქნება.' };
  return { args: { eid, p_type: type, p_amount: amount, p_currency: currency, p_party: party || null, p_purpose: purpose, p_date: date } };
}

// მიზეზი (სტრიქონის გაუქმება, ივენთის უარყოფა ან დამალვა, დოკუმენტის მოხსნა).
export function reasonText(v, loc = KA) {
  const reason = text(v);
  return between(reason, LIMITS.reason) ? { reason } : { error: loc.t('ev.err.reason', { min: LIMITS.reason[0], max: LIMITS.reason[1] }) };
}

// ანგარიშის შენიშვნა (მაგ. სად წავიდა ნაშთი). ცარიელი შეიძლება.
export function noteText(v) {
  const note = text(v);
  return len(note) > LIMITS.note ? { error: `შენიშვნა ძალიან გრძელია (მაქსიმუმ ${LIMITS.note} სიმბოლო).` } : { note: note || null };
}

// ── დოკუმენტები ─────────────────────────────────────────────────────────────
// ფაილი ატვირთვამდე: ტიპი და ზომა. აბრუნებს { ext, type } ან { error }.
export function docCheck(file) {
  const type = String(file?.type ?? '');
  if (!Object.hasOwn(DOC_TYPES, type)) return { error: 'ატვირთე ფოტო (JPG, PNG, WebP) ან PDF.' };
  const size = Number(file?.size);
  if (!(size > 0)) return { error: 'ფაილი ცარიელია.' };
  if (size > LIMITS.fileBytes) return { error: `ფაილი ძალიან დიდია (მაქსიმუმ ${LIMITS.fileBytes / 1048576} MB).` };
  return { ext: DOC_TYPES[type], type };
}
// ფაილის ადგილი ყუთში: <ივენთი>/<შემთხვევითი ნომერი>.<გაფართოება>. ორიგინალი სახელი არ ინახება.
export const docPath = (eid, id, ext) => `${eid}/${id}.${ext}`;
export const isDocPath = (p) => typeof p === 'string' && DOC_PATH.test(p);
// დოკუმენტის ჩანაწერი → add_event_doc-ის არგუმენტები ან შეცდომა. line = სტრიქონის ნომერი ან ცარიელი (მთელ ანგარიშს ეხება).
export function docArgs(eid, line, path, label) {
  const lbl = text(label);
  const lid = line === '' || line == null ? null : Number(line);
  if (!isEventId(eid) || !isDocPath(path) || !path.startsWith(`${eid}/`)) return { error: 'ფაილი ვერ მოიძებნა. სცადე თავიდან.' };
  if (lid !== null && !(Number.isSafeInteger(lid) && lid > 0)) return { error: 'აირჩიე სტრიქონი სიიდან.' };
  if (CONTROL.test(lbl) || !between(lbl, LIMITS.label)) return { error: `დაწერე, რა დოკუმენტია (${LIMITS.label[0]}-დან ${LIMITS.label[1]} სიმბოლომდე).` };
  return { args: { eid, p_line: lid, p_path: path, p_label: lbl } };
}
// საჯარო ბმული ფაილზე. უცნობი ფორმის ბილიკზე null: ბმული მხოლოდ ჩვენს ყუთზე მიდის.
export const docUrl = (supabaseUrl, path) => (isDocPath(path) ? `${String(supabaseUrl).replace(/\/+$/, '')}/storage/v1/object/public/${BUCKET}/${path}` : null);
export const isPdf = (path) => String(path ?? '').endsWith('.pdf');

// ── ივენთის გვერდი: ბილეთი, ბმულები, ყდა და ფოტოები ─────────────────────────
// ყდა და ფოტოები ცალკე საჯარო ყუთშია; სახელი: <ივენთის ნომერი>/<შემთხვევითი ნომერი>.<გაფართოება>.
export const MEDIA_BUCKET = 'event-media';
export const mediaPath = (eid, id, ext) => `${eid}/${id}.${ext}`;
export const isMediaPath = (p) => typeof p === 'string' && MEDIA_PATH.test(p);
// საჯარო ბმული სურათზე. უცნობი ფორმის ბილიკზე null: სურათი მხოლოდ ჩვენი ყუთიდან ჩანს.
export const mediaUrl = (supabaseUrl, path) => (isMediaPath(path) ? `${String(supabaseUrl).replace(/\/+$/, '')}/storage/v1/object/public/${MEDIA_BUCKET}/${path}` : null);
const isLink = (u) => typeof u === 'string' && LINK.test(u) && between(u, LIMITS.link);
// ბაზიდან მოსული ბმულების სია → მხოლოდ სწორი { label, url } წყვილები (გვერდი სხვას ბმულად არ აქცევს).
export const safeLinks = (links) => (Array.isArray(links) ? links : [])
  .filter((l) => l && typeof l.label === 'string' && l.label.trim() && isLink(l.url))
  .slice(0, LIMITS.links).map((l) => ({ label: l.label, url: l.url }));
// ბილეთი: { price, url } ან null, თუ არც ფასია და არც ბმული.
export function ticketOf(e) {
  const price = typeof e?.ticket_price === 'string' ? e.ticket_price.trim() : '';
  const url = isLink(e?.ticket_url) ? e.ticket_url : null;
  return price || url ? { price: price || null, url } : null;
}
// ბმულის საიტის სახელი („tkt.ge“): ბილეთის ღილაკის ქვეშ წერია, სად ხდება გაყიდვა.
export function hostOf(u) {
  try { return isLink(u) ? new URL(u).hostname.replace(/^www[.]/, '') : ''; } catch { return ''; }
}
// ფორმა → set_event_extras-ის არგუმენტები ან შეცდომა. links = [{ label, url }]; სრულად ცარიელი სტრიქონი გამოტოვებულია.
export function extrasArgs(eid, f) {
  if (!isEventId(eid)) return { error: 'ივენთი ვერ მოიძებნა.' };
  const url = text(f?.ticketUrl);
  const price = text(f?.ticketPrice);
  if (url && !isLink(url)) return { error: 'ბილეთის ბმული უნდა იწყებოდეს https://-ით.' };
  if (CONTROL.test(price) || len(price) > LIMITS.price) return { error: `ბილეთის ფასი მოკლედ დაწერე, ერთ ხაზზე (მაქსიმუმ ${LIMITS.price} სიმბოლო).` };
  const links = [];
  for (const row of Array.isArray(f?.links) ? f.links : []) {
    const label = text(row?.label);
    const href = text(row?.url);
    if (!label && !href) continue;
    if (CONTROL.test(label) || !between(label, LIMITS.linkLabel)) return { error: `ბმულს სახელი დაარქვი (${LIMITS.linkLabel[0]}-დან ${LIMITS.linkLabel[1]} სიმბოლომდე).` };
    if (!isLink(href)) return { error: `ბმული „${label}“ უნდა იწყებოდეს https://-ით.` };
    links.push({ label, url: href });
  }
  if (links.length > LIMITS.links) return { error: `მაქსიმუმ ${LIMITS.links} დამატებითი ბმული.` };
  return { args: { eid, p_ticket_url: url || null, p_ticket_price: price || null, p_links: links } };
}
// კალენდრის ფაილი (.ics) მთელი დღის ივენთად. ტექსტი ICS-ის წესით იფარება; არასწორ ივენთზე null.
export function icsFile(e, pageUrl = '') {
  if (!isEventId(e?.id) || !isDay(e.starts_on)) return null;
  const esc = (s) => String(s ?? '').replace(/\\/g, '\\\\').replace(/\r?\n/g, '\\n').replace(/([,;])/g, '\\$1');
  const compact = (d) => d.replaceAll('-', '');
  const last = isDay(e.ends_on) && e.ends_on >= e.starts_on ? e.ends_on : e.starts_on;
  return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//GGI//Events//KA', 'BEGIN:VEVENT',
    `UID:${e.id}@ggi`, `DTSTAMP:${compact(e.starts_on)}T000000Z`,
    `DTSTART;VALUE=DATE:${compact(e.starts_on)}`, `DTEND;VALUE=DATE:${compact(addDays(last, 1))}`,
    `SUMMARY:${esc(e.title)}`, `LOCATION:${esc(e.place)}`, pageUrl && `URL:${esc(pageUrl)}`,
    'END:VEVENT', 'END:VCALENDAR'].filter(Boolean).join('\r\n') + '\r\n';
}

// Storage-ის შეცდომა ყდის ან ფოტოს ატვირთვისას.
export function explainMediaUpload(error, loc = KA) {
  const msg = String(error?.message ?? '').toLowerCase();
  if (msg.includes('maximum allowed size') || msg.includes('too large')) return loc.t('ev.media.tooBig');
  if (msg.includes('mime type')) return loc.t('ev.media.type');
  if (msg.includes('row-level security') || msg.includes('unauthorized')) return loc.t('ev.media.denied', { n: LIMITS.mediaPerDay });
  return loc.t('ev.media.failed');
}
// ივენთი დასრულდა? (ბილეთის ღილაკი და კალენდარი მხოლოდ მომავალ და მიმდინარე ივენთზეა)
export const isOver = (e, today = todayTbilisi()) => Boolean(lastDay(e)) && lastDay(e) < today;

// ── ანგარიშის მდგომარეობა ───────────────────────────────────────────────────
// open     = ანგარიში გამოქვეყნებულია (ნიშანი „ღია ანგარიში“)
// promised = ორგანიზატორი დაჰპირდა ანგარიშს, ივენთი ჯერ არ დასრულებულა
// due      = ივენთი დასრულდა, 30-დღიანი ვადა ჯერ არ გასულა
// overdue  = ვადა გავიდა (საჯაროდ: „მოლოდინში“)
// none     = ანგარიშს არ დებს (ნებაყოფლობითია)
export function reportState(e, today = todayTbilisi()) {
  if (e?.report_at) return 'open';
  if (!e?.open_books || !isDay(lastDay(e))) return 'none';
  if (today <= lastDay(e)) return 'promised';
  return today <= reportDeadline(e) ? 'due' : 'overdue';
}
export const reportDeadline = (e) => addDays(lastDay(e), LIMITS.reportDays);
export const REPORT_NAMES = { open: 'ღია ანგარიში', promised: 'ანგარიშს დადებს', due: 'ანგარიში მზადდება', overdue: 'ანგარიში მოლოდინში' };
export const reportName = (state, loc = KA) => (Object.hasOwn(REPORT_NAMES, state) ? loc.t(`ev.report.${state}`) : null);

// ── ჯამები ──────────────────────────────────────────────────────────────────
// სტრიქონები → [{ currency, income, expense, balance }] ვალუტების მიხედვით; გაუქმებული სტრიქონი არ ითვლება.
// თეთრებში ვითვლით, რომ 0.1 + 0.2 არ გახდეს 0.30000000000000004.
export function totals(lines) {
  const sums = new Map();
  for (const l of Array.isArray(lines) ? lines : []) {
    if (!l || l.voided_at || !CURRENCIES.includes(l.currency) || !Object.hasOwn(LINE_TYPES, l.type)) continue;
    const cents = Math.round(Number(l.amount) * 100);
    if (!Number.isFinite(cents)) continue;
    const s = sums.get(l.currency) || { income: 0, expense: 0 };
    s[l.type] += cents;
    sums.set(l.currency, s);
  }
  return CURRENCIES.filter((c) => sums.has(c)).map((currency) => {
    const s = sums.get(currency);
    return { currency, income: s.income / 100, expense: s.expense / 100, balance: (s.income - s.expense) / 100 };
  });
}

// ── სიები ───────────────────────────────────────────────────────────────────
// ივენთების სია → მომავალი (უახლოესი პირველი) და ჩატარებული (ბოლო პირველი).
export function splitEvents(rows, today = todayTbilisi()) {
  const list = (Array.isArray(rows) ? rows : []).filter((e) => isEventId(e?.id) && isDay(e.starts_on));
  const by = (a, b) => (a.starts_on < b.starts_on ? -1 : a.starts_on > b.starts_on ? 1 : 0);
  return {
    upcoming: list.filter((e) => lastDay(e) >= today).sort(by),
    past: list.filter((e) => lastDay(e) < today).sort((a, b) => by(b, a)),
  };
}
// გუნდის რიგი → გადასაწყვეტი და დამალული.
export function queueParts(rows) {
  const list = (Array.isArray(rows) ? rows : []).filter((e) => isEventId(e?.id));
  return { pending: list.filter((e) => e.status === 'pending'), hidden: list.filter((e) => e.status === 'hidden') };
}

// ── ბაზის შეცდომები ─────────────────────────────────────────────────────────
// კოდი → ლექსიკონის გასაღები (ev.err.*) და მისი რიცხვები.
const ERR = {
  'not signed in': ['signIn'],
  'bad event': ['badEvent'],
  'too many events': ['tooManyEvents', { n: LIMITS.pending }],
  'not approved': ['notApproved'],
  'bad line': ['badLine'],
  'too many lines': ['tooManyLines', { n: LIMITS.lines }],
  'report published': ['reportPublished'],
  'has docs': ['hasDocs'],
  'already voided': ['alreadyVoided'],
  'bad doc': ['badDoc'],
  'no file': ['noFile'],
  'too many docs': ['tooManyDocs', { n: LIMITS.docs }],
  'file not removed': ['fileNotRemoved'],
  'too early': ['tooEarly'],
  'empty report': ['emptyReport'],
  'bad report': ['badReport', { n: LIMITS.note }],
  'bad decision': ['badDecision'],
  'bad ticket': ['badTicket'],
  'bad links': ['badLinks'],
  'bad media': ['badMedia'],
  'too many photos': ['tooManyPhotos', { n: LIMITS.photos }],
  'reason required': ['reason', { min: LIMITS.reason[0], max: LIMITS.reason[1] }],
  'not found': ['notFound'],
  forbidden: ['forbidden'],
};
export function explain(error, loc = KA) {
  const msg = String(error?.message ?? '');
  for (const [code, [key, vars]] of Object.entries(ERR)) if (msg.includes(code)) return loc.t(`ev.err.${key}`, vars);
  return loc.t('ev.err.generic');
}
// Storage-ის შეცდომა ატვირთვისას. უარი უმეტესად ნიშნავს: ივენთი არ არის გამოქვეყნებული ან დღიური ლიმიტი ამოიწურა.
export function explainUpload(error) {
  const msg = String(error?.message ?? '').toLowerCase();
  if (msg.includes('maximum allowed size') || msg.includes('too large')) return `ფაილი ძალიან დიდია (მაქსიმუმ ${LIMITS.fileBytes / 1048576} MB).`;
  if (msg.includes('mime type')) return 'ატვირთე ფოტო (JPG, PNG, WebP) ან PDF.';
  if (msg.includes('row-level security') || msg.includes('unauthorized')) return `ატვირთვა ვერ მოხერხდა: ივენთი უნდა იყოს გამოქვეყნებული და დღეში მაქსიმუმ ${LIMITS.uploadsPerDay} ფაილი იტვირთება.`;
  return 'ფაილი ვერ აიტვირთა. სცადე ცოტა ხანში.';
}
