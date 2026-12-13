// დეველოპერის მხარე გამომცემლებთან: „გამომცემელს ვეძებ“ (/dev/pitch/) და „პასუხები“ (/dev/replies/).
// აქ მხოლოდ სუფთა ლოგიკაა (ტექსტები, დალაგება, სტატუსები); ბაზის გამოძახებები და სიტყვები src/lib/publishers.js-შია.
// DOM-ს არ ეხება და ბაზის ტექსტს HTML-ად არ აქცევს: გვერდი ყველაფერს textContent-ით წერს.
import { LIMITS, OFFERS, PLATFORMS, STAGES, DECLINE_REASONS, REPLY_STATUS, PITCH_STATUS, initials, labels, stageLabel, replyStatus } from './publishers.js';
import { genreLabels } from './genres.js';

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

// pitchArgs-ის შეცდომა → რომელ ველს ეკუთვნის (შეცდომა ველის ქვეშ ჩანს და ფოკუსი იქ გადადის).
export function errorField(message) {
  const m = str(message);
  if (m.startsWith('აირჩიე თამაში')) return 'game';
  if (m.startsWith('აირჩიე სტადია')) return 'stage';
  if (m.startsWith('მონიშნე, რა გჭირდება')) return 'needs';
  if (m.startsWith('ტრეილერი')) return 'trailer';
  if (m.startsWith('ბილდის')) return 'build';
  if (m.includes('pitch deck')) return 'deck';
  if (m.startsWith('ტექსტი')) return 'note';
  return null;
}

// pitch_matches-ის სტრიქონი → სიის ელემენტი. why: საერთო ჟანრი · პლატფორმა · სტადია; offers: რას სთავაზობს იმიდან, რაც გჭირდება.
export function matchRow(m, stage) {
  return {
    id: str(m?.publisher_id || m?.slug), name: str(m?.name), initials: initials(m?.name),
    why: [genreLabels(list(m?.genre_hits)).join(', '), labels(m?.platform_hits, PLATFORMS).join(', '), stage ? stageLabel(stage) : ''].filter(Boolean).join(' · '),
    offers: list(m?.offer_hits).length ? `გთავაზობს: ${labels(m.offer_hits, OFFERS).join(', ')}` : '',
    demo: m?.is_demo === true, sent: m?.already_sent === true, willReceive: m?.will_receive === true,
  };
}
// „ვის მიუვა“ ზედა ტექსტი. warn = არავის ემთხვევა.
export function matchSummary(rows, gameName) {
  const all = list(rows);
  const name = `„${str(gameName)}“`;
  if (!all.length) return { text: `${name} ჯერ არავის კრიტერიუმებს არ ემთხვევა. pitch-ი შეინახება და პირველივე დამთხვევაზე გაიგზავნება.`, warn: true };
  const real = all.filter((r) => r.will_receive === true || r.willReceive === true).length;
  const text = `ახლა ${name} ემთხვევა ${all.length} გამომცემელს:`;
  if (real === all.length) return { text, warn: false };
  return { text: `${text} მიიღებს ${real} (დემო და უკვე გაგზავნილი არ ითვლება).`, warn: real === 0 };
}

// ── პასუხები ─────────────────────────────────────────────────────────────
// სტრიქონის ფერი: ggi/more_info ლურჯი-ყვითელი, interested მწვანე, declined წითელი, sent/seen ნაცრისფერი.
const TONE = { ggi: 'warn', sent: 'plain', seen: 'plain', interested: 'good', more_info: 'info', declined: 'bad' };
export function replyView(pitch, reply, fmt = (d) => str(d).slice(0, 10)) {
  const status = replyStatus(pitch, reply);
  const answered = reply?.answered_at && status !== 'sent' && status !== 'seen';
  const when = answered ? `უპასუხა ${fmt(reply.answered_at)}` : `გაიგზავნა ${fmt(reply?.created_at)}`;
  const note = str(reply?.note).trim();
  let noteText = '';
  if (status === 'declined') {
    const why = Object.hasOwn(DECLINE_REASONS, reply.reason) ? DECLINE_REASONS[reply.reason].ka : '';
    noteText = [why && `მიზეზი: ${why}.`, note].filter(Boolean).join(' ');
  } else if (status === 'more_info') noteText = note ? `ითხოვს: ${note}` : 'მეტი ინფორმაცია უნდა: მისწერე და დააზუსტე.';
  else noteText = note;
  const email = str(reply?.contact_email).trim();
  const phone = str(reply?.contact_phone).trim();
  return {
    id: str(reply?.delivery_id), name: str(reply?.publisher_name), initials: initials(reply?.publisher_name), when,
    status, label: REPLY_STATUS[status], tone: TONE[status], note: noteText,
    // საკონტაქტოს ბაზა მხოლოდ „მაინტერესებს“-ზე აბრუნებს; აქაც მხოლოდ მაშინ ჩანს, თუ მართლა მოვიდა.
    contact: email || phone ? { email, phone } : null,
  };
}
// ჩანართის რიცხვი: რამდენს გაეგზავნა (ამოღების გარეშე).
export const sentCount = (p) => (Number.isInteger(p?.sent) ? p.sent : 0);
// pitch-ის მოკლე ჯამი: „გაეგზავნა 4 · ნანახია 3 · მაინტერესებს 1“.
export function pitchTotals(p) {
  const parts = [['გაეგზავნა', p?.sent], ['ნანახია', p?.seen], ['მაინტერესებს', p?.interested], ['მეტი ინფო', p?.more_info], ['არ მერგება', p?.declined]]
    .filter(([, n], i) => Number.isInteger(n) && (i === 0 || n > 0)).map(([k, n]) => `${k} ${n}`);
  return parts.join(' · ');
}
export const pitchStatusText = (status) => (Object.hasOwn(PITCH_STATUS, status) ? PITCH_STATUS[status] : str(status));
// ცარიელი სიის ტექსტი pitch-ის მდგომარეობის მიხედვით.
export function emptyReplies(pitch, gameName) {
  const name = `„${str(gameName)}“`;
  switch (pitch?.status) {
    case 'pending': return { title: 'ჯერ არავის გაგზავნია', text: `${name}-ს GGI-ის გუნდი ამოწმებს. დამტკიცების შემდეგ აქ გამოჩნდება, ვის გაეგზავნა.` };
    case 'returned': return { title: 'ჯერ არავის გაგზავნია', text: 'გუნდმა pitch შენიშვნით დააბრუნა: შეასწორე და თავიდან გაგზავნე.' };
    case 'withdrawn': return { title: 'pitch ამოღებულია', text: 'გაგზავნილი pitch-ები გაუქმდა; მასალა გამომცემლებს აღარ უჩანთ.' };
    case 'paused': return { title: 'ჯერ არავის გაგზავნია', text: `${name} შეჩერებულია: ახალ გამომცემლებს აღარ ეგზავნება.` };
    default: return { title: 'ჯერ არავის გაგზავნია', text: `${name} ჯერ არც ერთ კრიტერიუმს არ ემთხვევა: დამთხვევისთანავე აქ გამოჩნდება.` };
  }
}
// რომელი pitch აირჩიოს გვერდმა: ?game= თუ სიაშია, თორემ პირველი.
export function pickPitch(pitches, wanted) {
  const all = list(pitches);
  return all.find((p) => p?.game_slug === wanted) || all[0] || null;
}
