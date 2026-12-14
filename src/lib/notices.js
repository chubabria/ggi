// შეტყობინებების გვერდის (/notifications/) წმინდა ლოგიკა: ჩანაწერი → სათაური, ტექსტი, ბმული, დრო და ფერი.
// ქართულ წარწერას noticeText (publishers.js) წერს; სხვა ენაზე ტექსტი ლექსიკონიდანაა (nt.k.*), შეტყობინების ტიპის
// (kind) და მონაცემის კოდების მიხედვით. დაფა: NotifyMobile.
// loc = { lang, t } (src/i18n); მის გარეშე ქართულია (ტექსტი იგივეა, რაც აქამდე).
import { noticeText, todayTbilisi, DECLINE_REASONS } from './publishers.js';
import { addDays } from './pub-cabinet.js';
import { dayParts } from '../i18n/format.js';
import { KA } from '../i18n/ka-default.js';

// რამდენი ხნის წინ, საქართველოს დროით: „ახლახან“, „5 წუთის წინ“, „დღეს, 11:40“, „გუშინ, 18:05“, „3 დეკემბერი“.
export function whenText(ts, now = Date.now(), loc = KA) {
  const ms = new Date(ts).getTime();
  if (Number.isNaN(ms)) return '';
  const min = Math.floor((now - ms) / 60000);
  if (min >= 0 && min < 1) return loc.t('nt.when.now');
  if (min >= 1 && min < 60) return loc.t('nt.when.min', { n: min });
  const p = dayParts(new Date(ms), loc.lang);
  const today = todayTbilisi(now);
  if (p.key === today) return loc.t('nt.when.today', { time: p.time });
  if (p.key === addDays(today, -1)) return loc.t('nt.when.yesterday', { time: p.time });
  return p.key.slice(0, 4) === today.slice(0, 4) ? p.day : loc.t('nt.when.year', { day: p.day, year: p.key.slice(0, 4) });
}

// ფერი (წერტილი სათაურთან): good — დაინტერესდა / დამტკიცდა / რევიუ ისევ ჩანს, info — მეტი ინფო / ახალი მიმღები,
// warn — დაბრუნდა შენიშვნით / რევიუ დაიმალა, bad — არ მერგება, read — წაკითხული (ნაცრისფერი).
export function noticeTone(n) {
  if (n?.read_at) return 'read';
  const d = n?.data || {};
  if (n?.kind === 'pitch_answer') return d.answer === 'interested' ? 'good' : d.answer === 'more_info' ? 'info' : 'bad';
  if (n?.kind === 'pitch_approved' || n?.kind === 'review_restored') return 'good';
  if (n?.kind === 'pitch_returned' || n?.kind === 'review_hidden') return 'warn';
  return 'info';
}

// ლექსიკონის წინადადება ნაწილებად: [{ text }] ან [{ content }]. content = თამაშის, გამომცემლის სახელი ან გუნდის
// შენიშვნა (მომხმარებლის ტექსტი): გვერდი მას data-content-ით ნიშნავს და არ ითარგმნება.
export function parts(sentence, values = {}) {
  const out = [];
  let last = 0;
  const s = String(sentence ?? '');
  for (const m of s.matchAll(/\{(\w+)\}/g)) {
    if (!Object.hasOwn(values, m[1])) continue;
    if (m.index > last) out.push({ text: s.slice(last, m.index) });
    const v = values[m[1]];
    if (v && typeof v === 'object') out.push(v); else out.push({ text: String(v ?? '') });
    last = m.index + m[0].length;
  }
  if (last < s.length) out.push({ text: s.slice(last) });
  return out;
}
const joined = (list) => list.map((p) => p.text ?? p.content).join('');

// შეტყობინება ლექსიკონიდან (ქართულის გარდა ყველა ენა). კოდები: kind, data.answer, data.reason (უარის მიზეზი).
// data.reason (რევიუს დამალვა) და data.note გუნდის თავისუფალი ტექსტია: ითარგმნება არა, ინიშნება.
function fromDict(n, { games, devUrl, gamesUrl }, loc) {
  const d = n?.data || {};
  const t = (k, v) => loc.t(k, v);
  const known = typeof d.game === 'string' && d.game ? ((Object.hasOwn(games, d.game) && games[d.game]) || d.game) : null;
  const game = known ? { content: known } : { text: t('nt.game') };
  const gameHref = typeof d.game === 'string' && /^[a-z0-9-]{1,80}$/.test(d.game) ? `${gamesUrl}${d.game}/#reviews` : gamesUrl;
  const say = (key, vars = {}, raw = {}) => parts(t(key, vars), raw);
  const text = (s) => (s ? [{ text: s }] : []);
  switch (n?.kind) {
    case 'review_hidden': return { title: say('nt.k.review_hidden', {}, { game }), text: d.reason ? say('nt.k.review_hidden.reason', {}, { reason: { content: String(d.reason) } }) : text(t('nt.k.review_hidden.text')), href: gameHref };
    case 'review_restored': return { title: say('nt.k.review_restored', {}, { game }), text: text(t('nt.k.review_restored.text')), href: gameHref };
    case 'pitch_approved': return { title: say('nt.k.pitch_approved', {}, { game }), text: text(d.count ? t('nt.k.pitch_approved.sent', { n: d.count }) : t('nt.k.pitch_approved.wait')), href: devUrl };
    case 'pitch_sent': return { title: say('nt.k.pitch_sent', {}, { game }), text: text(t('nt.k.pitch_sent.text', { n: d.count || 1 })), href: devUrl };
    case 'pitch_returned': return { title: say('nt.k.pitch_returned', {}, { game }), text: d.note ? say('nt.k.pitch_returned.note', {}, { note: { content: String(d.note) } }) : text(t('nt.k.pitch_returned.text')), href: devUrl };
    case 'pitch_answer': {
      const who = d.publisher ? { content: String(d.publisher) } : { text: t('nt.publisher') };
      if (d.answer === 'interested') return { title: say('nt.k.interested', {}, { who, game }), text: text(t('nt.k.interested.text')), href: devUrl };
      if (d.answer === 'more_info') return { title: say('nt.k.more_info', {}, { who }), text: say('nt.k.more_info.text', {}, { game }), href: devUrl };
      const reason = Object.hasOwn(DECLINE_REASONS, d.reason) ? DECLINE_REASONS[d.reason][loc.lang] || DECLINE_REASONS[d.reason].en : null;
      return { title: say('nt.k.declined', {}, { who }), text: reason ? say('nt.k.declined.reason', { reason }, { game }) : say('nt.k.declined.text', {}, { game }), href: devUrl };
    }
    default: return { title: text(t('nt.k.other')), text: [], href: devUrl };
  }
}

// გამომცემლის პასუხი იხსნება პასუხების გვერდზე, რევიუს ამბავი თამაშის გვერდზე, დანარჩენი დეველოპერის კაბინეტში.
// loc-ით ემატება titleParts / textParts (იხ. parts): გვერდი მათ ხატავს, მომხმარებლის ტექსტს ნიშნავს.
export function noticeView(n, { games = {}, devUrl = '/dev/', repliesUrl = '/dev/replies/', gamesUrl = '/games/', now = Date.now(), loc } = {}) {
  const opts = { games, gamesUrl, devUrl: n?.kind === 'pitch_answer' ? repliesUrl : devUrl };
  let view;
  if (loc && loc.lang !== 'ka') {
    const v = fromDict(n, opts, loc);
    view = { title: joined(v.title), text: joined(v.text), href: v.href, titleParts: v.title, textParts: v.text };
  } else {
    const v = noticeText(n, opts);
    view = { ...v, ...(loc && { titleParts: [{ text: v.title }], textParts: v.text ? [{ text: v.text }] : [] }) };
  }
  const { titleParts, textParts, ...rest } = view;
  return { id: n?.id, ...rest, when: whenText(n?.created_at, now, loc || KA), unread: !n?.read_at, tone: noticeTone(n), ...(loc && { titleParts, textParts }) };
}

// „ნახე საკონტაქტო“ ჩანს, როცა რომელიმე გამომცემელი დაინტერესდა (საკონტაქტო მხოლოდ მაშინ იხსნება).
export const hasContacts = (list) => (Array.isArray(list) ? list : []).some((n) => n?.kind === 'pitch_answer' && n?.data?.answer === 'interested');
export const unreadIds = (list) => (Array.isArray(list) ? list : []).filter((n) => n && !n.read_at && n.id != null).map((n) => n.id);
