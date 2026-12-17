// დეველოპერის მხარე გამომცემლებთან: „გამომცემელს ვეძებ“ (/dev/pitch/) და „პასუხები“ (/dev/replies/).
// აქ მხოლოდ სუფთა ლოგიკაა (ტექსტები, დალაგება, სტატუსები); ბაზის გამოძახებები და სიტყვები src/lib/publishers.js-შია.
// DOM-ს არ ეხება და ბაზის ტექსტს HTML-ად არ აქცევს: გვერდი ყველაფერს textContent-ით წერს.
import { LIMITS, OFFERS, PLATFORMS, STAGES, DECLINE_REASONS, REPLY_STATUS, PITCH_STATUS, initials, labels, stageLabel, replyStatus } from './publishers.js';
import { genreLabels } from './genres.js';
import { KA } from '../i18n/ka-default.js';

const list = (v) => (Array.isArray(v) ? v : []);
const str = (v) => String(v ?? '');

// ფაილის ზომა: „2.1 MB“, „340 KB“.
export function fileSize(bytes) {
  const n = Number(bytes);
  if (!Number.isFinite(n) || n < 0) return '';
  if (n >= 1024 * 1024) return `${(n / (1024 * 1024)).toFixed(1)} MB`;
  return `${Math.max(1, Math.round(n / 1024))} KB`;
}
// „123 / 600“ (ასოები, არა ბაიტები).
export const noteCount = (text) => `${[...str(text)].length} / ${LIMITS.note}`;

// თამაშის მდგომარეობა ფორმისთვის: ცოცხალ ან შეჩერებულ pitch-ს ფორმა ვერ შეცვლის (ჯერ „პასუხებში“ უნდა ამოიღოს),
// ჟანრის ან პლატფორმის გარეშე თამაშს pitch ვერ ექნება; pending/returned სწორდება იმავე ჩანაწერით.
export function gameGate(game) {
  if (!game) return 'none';
  if (game.pitch_status === 'live' || game.pitch_status === 'paused') return 'locked';
  if (!list(game.genres).length || !list(game.platforms).length) return 'meta';
  if (game.pitch_status === 'pending' || game.pitch_status === 'returned') return 'edit';
  return 'new';
}
// შესასწორებელი pitch (განსახილველი ან დაბრუნებული) ამ თამაშზე, თუ არის.
export const editablePitch = (pitches, slug) => list(pitches).find((p) => p?.game_slug === slug && (p.status === 'pending' || p.status === 'returned')) || null;

// ფორმის შევსება არსებული pitch-ით.
export function prefill(p) {
  if (!p) return { stage: '', needs: [], trailer: '', build: '', note: '', deck: null };
  return {
    stage: Object.hasOwn(STAGES, p.stage) ? p.stage : '',
    needs: list(p.needs).filter((n) => Object.hasOwn(OFFERS, n)),
    trailer: str(p.trailer_url), build: str(p.build_url), note: str(p.note), deck: p.deck_path || null,
  };
}

// pitchArgs-ის შეცდომა → რომელ ველს ეკუთვნის (შეცდომა ველის ქვეშ ჩანს და ფოკუსი იქ გადადის). ახალ კოდს pitchArgs
// თვითონ აბრუნებს field-ს; ეს ფუნქცია ტექსტით ცნობს (ქართულს და ინგლისურს).
export function errorField(message) {
  const m = str(message);
  if (m.startsWith('აირჩიე თამაში') || m.startsWith('Choose a game')) return 'game';
  if (m.startsWith('აირჩიე სტადია') || m.startsWith('Choose a stage')) return 'stage';
  if (m.startsWith('მონიშნე, რა გჭირდება') || m.startsWith('Tick what you need')) return 'needs';
  if (m.startsWith('ტრეილერი') || m.startsWith('A trailer')) return 'trailer';
  if (m.startsWith('ბილდის') || m.startsWith('The build link')) return 'build';
  if (m.includes('pitch deck')) return 'deck';
  if (m.startsWith('ტექსტი') || m.startsWith('The text')) return 'note';
  return null;
}

// pitch_matches-ის სტრიქონი → სიის ელემენტი. why: საერთო ჟანრი · პლატფორმა · სტადია; offers: რას სთავაზობს იმიდან, რაც გჭირდება.
// ეკრანის ტექსტი ლექსიკონიდანაა (pitch.*): ბოლო არგუმენტი loc = { lang, t }; მის გარეშე ქართულია.
export function matchRow(m, stage, loc = KA) {
  const lang = loc.lang;
  return {
    id: str(m?.publisher_id || m?.slug), name: str(m?.name), initials: initials(m?.name),
    why: [genreLabels(list(m?.genre_hits), lang).join(', '), labels(m?.platform_hits, PLATFORMS, lang).join(', '), stage ? stageLabel(stage, lang) : ''].filter(Boolean).join(' · '),
    offers: list(m?.offer_hits).length ? loc.t('pitch.offers', { list: labels(m.offer_hits, OFFERS, lang).join(', ') }) : '',
    demo: m?.is_demo === true, sent: m?.already_sent === true, willReceive: m?.will_receive === true,
  };
}
// „ვის მიუვა“ ზედა ტექსტი. warn = არავის ემთხვევა.
export function matchSummary(rows, gameName, loc = KA) {
  const all = list(rows);
  const game = str(gameName);
  if (!all.length) return { text: loc.t('pitch.match.none', { game }), warn: true };
  const real = all.filter((r) => r.will_receive === true || r.willReceive === true).length;
  if (real === all.length) return { text: loc.t('pitch.match.all', { game, n: all.length }), warn: false };
  return { text: loc.t('pitch.match.some', { game, n: all.length, real }), warn: real === 0 };
}

// ── პასუხები ─────────────────────────────────────────────────────────────
// სტრიქონის ფერი: ggi/more_info ლურჯი-ყვითელი, interested მწვანე, declined წითელი, sent/seen ნაცრისფერი.
const TONE = { ggi: 'warn', sent: 'plain', seen: 'plain', interested: 'good', more_info: 'info', declined: 'bad' };
export const replyStatusText = (status, loc = KA) => (Object.hasOwn(REPLY_STATUS, status) ? loc.t(`pitch.reply.${status}`) : str(status));
export function replyView(pitch, reply, fmt = (d) => str(d).slice(0, 10), loc = KA) {
  const t = loc.t;
  const status = replyStatus(pitch, reply);
  const answered = reply?.answered_at && status !== 'sent' && status !== 'seen';
  const when = answered ? t('pitch.answered', { d: fmt(reply.answered_at) }) : t('pitch.sentOn', { d: fmt(reply?.created_at) });
  const note = str(reply?.note).trim();
  let noteText = '';
  if (status === 'declined') {
    const why = Object.hasOwn(DECLINE_REASONS, reply.reason) ? DECLINE_REASONS[reply.reason][loc.lang === 'en' ? 'en' : 'ka'] : '';
    noteText = [why && t('pitch.why', { why }), note].filter(Boolean).join(' ');
  } else if (status === 'more_info') noteText = note ? t('pitch.asks', { note }) : t('pitch.asksEmpty');
  else noteText = note;
  const email = str(reply?.contact_email).trim();
  const phone = str(reply?.contact_phone).trim();
  return {
    id: str(reply?.delivery_id), name: str(reply?.publisher_name), initials: initials(reply?.publisher_name), when,
    status, label: replyStatusText(status, loc), tone: TONE[status], note: noteText,
    // საკონტაქტოს ბაზა მხოლოდ „მაინტერესებს“-ზე აბრუნებს; აქაც მხოლოდ მაშინ ჩანს, თუ მართლა მოვიდა.
    contact: email || phone ? { email, phone } : null,
  };
}
// ჩანართის რიცხვი: რამდენს გაეგზავნა (ამოღების გარეშე).
export const sentCount = (p) => (Number.isInteger(p?.sent) ? p.sent : 0);
// pitch-ის მოკლე ჯამი: „გაეგზავნა 4 · ნანახია 3 · მაინტერესებს 1“.
export function pitchTotals(p, loc = KA) {
  const parts = [['sent', p?.sent], ['seen', p?.seen], ['interested', p?.interested], ['more_info', p?.more_info], ['declined', p?.declined]]
    .filter(([, n], i) => Number.isInteger(n) && (i === 0 || n > 0)).map(([k, n]) => loc.t(`pitch.total.${k}`, { n }));
  return parts.join(' · ');
}
export const pitchStatusText = (status, loc = KA) => (Object.hasOwn(PITCH_STATUS, status) ? loc.t(`pitch.status.${status}`) : str(status));
// ცარიელი სიის ტექსტი pitch-ის მდგომარეობის მიხედვით.
export function emptyReplies(pitch, gameName, loc = KA) {
  const game = str(gameName);
  const st = ['pending', 'returned', 'withdrawn', 'paused'].includes(pitch?.status) ? pitch.status : 'live';
  return { title: loc.t(st === 'withdrawn' ? 'pitch.empty.withdrawnTitle' : 'pitch.empty.title'), text: loc.t(`pitch.empty.${st}`, { game }) };
}
// რომელი pitch აირჩიოს გვერდმა: ?game= თუ სიაშია, თორემ პირველი.
export function pickPitch(pitches, wanted) {
  const all = list(pitches);
  return all.find((p) => p?.game_slug === wanted) || all[0] || null;
}
