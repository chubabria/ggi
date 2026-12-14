// გამომცემლის კაბინეტის (/publishers/cabinet/) წმინდა ლოგიკა: გვერდის მდგომარეობა, ჩანართები, ბარათის წარწერები,
// კრიტერიუმების ფორმა და პაუზის თარიღი. ბაზას აქ არაფერი ეძახის: გვერდი publishersApi(supabase)-ს იყენებს.
// ტექსტები ორ ენაზეა (ka/en), როგორც src/lib/publisher-texts.js-ში: ენა გვერდის მისამართიდანაა (/en/publishers/cabinet/).
// ინგლისური ტერმინები: src/i18n/glossary.md (კაბინეტი = dashboard, კატალოგი = catalogue).
import {
  ANSWERS, CABINET_TABS, DECLINE_REASONS, EMAIL_FREQ, GENRE_CODES, OFFERS, PLATFORMS, STAGES,
  applyArgs, deliveryTab, isAccepting, labels, stageLabel, todayTbilisi,
} from './publishers.js';
import { MONTHS } from './ka.js';
import { genreLabel, genreLabels, sortGenres } from './genres.js';

const pick = (entry, lang) => (entry ? (lang === 'en' ? entry.en || entry.ka : entry.ka) : '');

// ── ტექსტები ────────────────────────────────────────────────────────────────
export const T = {
  title: { ka: 'გამომცემლის კაბინეტი', en: 'Publisher dashboard' },
  sub: { ka: 'შემოსული თამაშები შენი კრიტერიუმებით. ყველა მათგანი GGI-ის გუნდმა შეამოწმა; ერთი თამაში მხოლოდ ერთხელ მოდის.', en: 'Games that match your criteria. Each one was checked by the GGI team; a game arrives only once.' },
  lang: { ka: 'ენა', en: 'Language' },
  tabs: { ka: 'თამაშები სტატუსით', en: 'Games by status' },
  loading: { ka: 'იტვირთება…', en: 'Loading…' },
  loadFail: { ka: 'კაბინეტი ვერ ჩაიტვირთა. სცადე გვერდის განახლება.', en: 'The dashboard could not be loaded. Please refresh the page.' },
  offline: { ka: 'კაბინეტი რეგისტრაციის ჩართვის შემდეგ გამოჩნდება.', en: 'The dashboard will be available once accounts are switched on.' },
  guest: { ka: 'კაბინეტის სანახავად შედი ანგარიშში.', en: 'Sign in to open your dashboard.' },
  login: { ka: 'შედი ანგარიშში', en: 'Sign in' },
  none: { ka: 'შენს ანგარიშზე გამომცემელი ჯერ არ არის დამატებული. თამაშების მისაღებად შეავსე განაცხადი: GGI-ის გუნდი გადახედავს.', en: 'There is no publisher on your account yet. Apply to receive games: the GGI team will review it.' },
  join: { ka: 'გამომცემლად დამატება', en: 'Apply as a publisher' },
  pending: { ka: 'განაცხადი განიხილება. როცა GGI-ის გუნდი დაამტკიცებს, თამაშები აქ და მეილში მოვა. კრიტერიუმები მანამდეც შეგიძლია შეცვალო.', en: 'Your application is under review. Once the GGI team approves it, games will arrive here and by email. You can edit your criteria meanwhile.' },
  rejected: { ka: 'განაცხადი უარყოფილია.', en: 'Your application was rejected.' },
  staffPaused: { ka: 'GGI-ის გუნდმა გამომცემელი შეაჩერა: ახალი თამაშები ახლა არ მოდის.', en: 'The GGI team has paused this publisher: no new games arrive for now.' },
  reasonLabel: { ka: 'მიზეზი', en: 'Reason' },
  reapply: { ka: 'ახალი განაცხადი', en: 'Apply again' },
  emptyTitle: { ka: 'ჯერ ცარიელია', en: 'No matching games yet' },
  emptyText: { ka: 'როცა შენს კრიტერიუმებს თამაში დაემთხვევა, აქ და მეილში მოვა.', en: 'We will show it here and email you when one comes in.' },
  emptyTab: { ka: 'ამ ჩანართში თამაში არ არის.', en: 'No games in this tab.' },
  trailer: { ka: 'ტრეილერი', en: 'Trailer' },
  build: { ka: 'ბილდი', en: 'Build' },
  deck: { ka: 'pitch deck', en: 'pitch deck' },
  deckFail: { ka: 'pitch deck ვერ გაიხსნა. სცადე თავიდან.', en: 'Could not open the pitch deck. Try again.' },
  deckRenewed: { ka: 'ბმული განახლდა: დააჭირე ხელახლა.', en: 'The link was renewed: click again.' },
  newWin: { ka: '(იხსნება ახალ ჩანართში)', en: '(opens in a new tab)' },
  answers: { ka: 'პასუხი', en: 'Answer' },
  why: { ka: 'მიზეზი (არასავალდებულო)', en: 'Reason (optional)' },
  noReason: { ka: 'მიზეზის გარეშე', en: 'No reason' },
  declineNote: { ka: 'შენიშვნა დეველოპერს (არასავალდებულო)', en: 'Note to the developer (optional)' },
  moreNote: { ka: 'რა ინფორმაცია გჭირდება? (არასავალდებულო)', en: 'What do you need? (optional)' },
  send: { ka: 'გაგზავნა', en: 'Send' },
  cancel: { ka: 'გაუქმება', en: 'Cancel' },
  sending: { ka: 'იგზავნება…', en: 'Sending…' },
  devPaused: { ka: 'დეველოპერმა pitch შეაჩერა', en: 'The developer paused this pitch' },
  yourNote: { ka: 'შენი შენიშვნა', en: 'Your note' },
  needs: { ka: 'რა სჭირდება', en: 'Needs' },
  pageDesc: { ka: 'გამომცემლის კაბინეტი GGI-ზე: შენს კრიტერიუმებს დამთხვეული ქართული თამაშები, პასუხი დეველოპერს, პაუზა და მეილის სიხშირე.', en: 'Your publisher dashboard on GGI: Georgian games that match your criteria, replies to developers, pausing and email frequency.' },
  critTitle: { ka: 'შენი კრიტერიუმები', en: 'Your criteria' },
  editCrit: { ka: 'კრიტერიუმების შეცვლა', en: 'Edit criteria' },
  closeEdit: { ka: 'დახურვა', en: 'Close' },
  save: { ka: 'შენახვა', en: 'Save' },
  saved: { ka: 'შენახულია.', en: 'Saved.' },
  emailLocked: { ka: 'ცვლილებისთვის მოგვწერე.', en: 'To change it, write to us.' },
  locked: { ka: 'სახელს და ქვეყანას მხოლოდ GGI-ის გუნდი ცვლის: მოგვწერე, თუ შესაცვლელია.', en: 'Only the GGI team can change the name and country: contact us if needed.' },
  fName: { ka: 'სახელი', en: 'Name' },
  fCountry: { ka: 'ქვეყანა', en: 'Country' },
  fCity: { ka: 'ქალაქი', en: 'City' },
  fSite: { ka: 'ვებსაიტი', en: 'Website' },
  fEmail: { ka: 'საკონტაქტო მეილი', en: 'Contact email' },
  fPhone: { ka: 'ტელეფონი', en: 'Phone' },
  fAbout: { ka: 'შენს შესახებ', en: 'About' },
  fGenres: { ka: 'ჟანრები', en: 'Genres' },
  fPlatforms: { ka: 'პლატფორმები', en: 'Platforms' },
  fStages: { ka: 'სტადია', en: 'Stage' },
  fOffers: { ka: 'რას სთავაზობ', en: 'What you offer' },
  fBudget: { ka: 'ბიუჯეტი', en: 'Budget' },
  fWants: { ka: 'რას ელი pitch-ში', en: 'What you expect in a pitch' },
  fResp: { ka: 'პასუხი რამდენ დღეში', en: 'Reply time, days' },
  fGames: { ka: 'გამოცემული თამაშები', en: 'Games published' },
  contactsNote: { ka: 'მეილი და ტელეფონი საჯაროდ არ ჩანს: დეველოპერი მათ ხედავს მხოლოდ შენი „მაინტერესებს“-ის შემდეგ.', en: 'Email and phone are never public: a developer sees them only after you answer “Interested”.' },
  pauseTitle: { ka: 'პაუზა', en: 'Pause' },
  pauseNote: { ka: 'თარიღამდე ახალი თამაშები აღარ მოვა; ბარათი კატალოგში მკრთალი გახდება.', en: 'No new games until the date; your card in the catalogue is dimmed.' },
  pauseUntil: { ka: 'თარიღამდე (არასავალდებულო)', en: 'Until (optional)' },
  pauseBtn: { ka: 'დაპაუზება', en: 'Pause' },
  resume: { ka: 'გაგრძელება', en: 'Resume' },
  paused: { ka: 'დაპაუზებულია', en: 'Paused' },
  pausedUntil: { ka: 'დაპაუზებულია {d}-მდე', en: 'Paused until {d}' },
  pausedOk: { ka: 'დაპაუზდა. ახალი თამაშები აღარ მოვა.', en: 'Paused. No new games will arrive.' },
  resumedOk: { ka: 'გაგრძელდა: შესაბამისი თამაშები ისევ მოვა.', en: 'Resumed: matching games will arrive again.' },
  pauseOnlyApproved: { ka: 'პაუზა დამტკიცების შემდეგ ჩაირთვება.', en: 'Pause becomes available after approval.' },
  mailTitle: { ka: 'მეილის სიხშირე', en: 'Email frequency' },
  freqSaved: { ka: 'მეილის სიხშირე შეიცვალა.', en: 'Email frequency updated.' },
  badDate: { ka: 'თარიღი უნდა იყოს მომავალში, ერთ წლამდე.', en: 'The date must be in the future, within a year.' },
  tooLong: { ka: 'ტექსტი ძალიან გრძელია.', en: 'The text is too long.' },
};
export const t = (key, lang = 'ka', vars = {}) => pick(T[key], lang).replace(/\{(\w+)\}/g, (_, k) => String(vars[k] ?? ''));

// ── გვერდის მდგომარეობა ─────────────────────────────────────────────────────
// my_publisher()-ის სტრიქონები → ერთი გამომცემელი (ბაზა ცოცხალს პირველს აბრუნებს) და ხედი:
// 'none' (გამომცემელი არ აქვს), 'pending', 'rejected', 'staff_paused' (გუნდმა შეაჩერა), 'approved'.
export function cabinetView(rows) {
  const pub = Array.isArray(rows) && rows.length ? rows[0] : null;
  if (!pub) return { view: 'none', pub: null };
  if (pub.status === 'approved') return { view: 'approved', pub };
  if (pub.status === 'pending') return { view: 'pending', pub };
  if (pub.status === 'paused') return { view: 'staff_paused', pub };
  return { view: 'rejected', pub };
}

// საკუთარი პაუზა: { paused, until } ('YYYY-MM-DD' ან ''). ვადაგასული თარიღი პაუზად აღარ ითვლება.
export function pauseState(pub, today = todayTbilisi()) {
  if (!pub || pub.status !== 'approved') return { paused: false, until: '' };
  const paused = !isAccepting({ ...pub, accepting: undefined }, today);
  return { paused, until: paused && pub.paused_until ? String(pub.paused_until).slice(0, 10) : '' };
}
export function pauseLabel(pub, lang = 'ka', today = todayTbilisi()) {
  const s = pauseState(pub, today);
  if (!s.paused) return '';
  return s.until ? t('pausedUntil', lang, { d: s.until }) : t('paused', lang);
}

// 'YYYY-MM-DD' + n დღე (UTC-ით, დღის საზღვარი არ იწევს).
export function addDays(day, n) {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
// პაუზის ფორმა → { until } (null = სანამ თვითონ არ გააგრძელებს) ან { error }. იგივე წესი, რაც set_my_pause-ში.
export function pauseArgs(value, today = todayTbilisi(), lang = 'ka') {
  const v = String(value ?? '').trim();
  if (!v) return { until: null };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v) || Number.isNaN(new Date(`${v}T00:00:00Z`).getTime()) || new Date(`${v}T00:00:00Z`).toISOString().slice(0, 10) !== v) return { error: t('badDate', lang) };
  if (v <= today || v > addDays(today, 366)) return { error: t('badDate', lang) };
  return { until: v };
}

// ── ჩანართები ───────────────────────────────────────────────────────────────
// ჩანართს ბარათი ჩატვირთვის დროინდელი „ნანახით“ იღებს: ეკრანზე გამოჩენისას ის ბაზაში „ნანახად“ ინიშნება, მაგრამ
// „ახალი“ ჩანართიდან ამის გამო არ ქრება და რიცხვები არ ხტება. პასუხის შემდეგ ბარათი შესაბამის ჩანართში გადადის.
export const tabOf = (d) => deliveryTab({ ...d, seen_at: d?.seen0 === undefined ? d?.seen_at : d.seen0 });
export const TAB_KEYS = Object.keys(CABINET_TABS);
export function tabCounts(list) {
  const out = Object.fromEntries(TAB_KEYS.map((k) => [k, 0]));
  for (const d of Array.isArray(list) ? list : []) out[tabOf(d)] += 1;
  return out;
}
// პირველი ჩანართი, სადაც რამე დევს (ახალს უპირატესობა აქვს).
export const firstTab = (counts) => TAB_KEYS.find((k) => counts[k] > 0) || 'new';
export const tabLabel = (key, lang = 'ka') => pick(CABINET_TABS[key], lang);

// ── ბარათი ──────────────────────────────────────────────────────────────────
// ბარათის ნიშანი: { key, text }. key: new | seen | more_info | interested | declined.
const STATE_TEXT = {
  new: { ka: 'ახალი', en: 'New' },
  seen: { ka: 'ნანახია', en: 'Seen' },
  more_info: { ka: 'მეტი ინფო მოთხოვნილია', en: 'More info requested' },
  interested: ANSWERS.interested,
  declined: ANSWERS.declined,
};
export function cardState(d, lang = 'ka') {
  const key = d?.status === 'interested' || d?.status === 'declined' || d?.status === 'more_info' ? d.status : tabOf(d) === 'new' ? 'new' : 'seen';
  return { key, text: pick(STATE_TEXT[key], lang) };
}
// რომელი პასუხის ღილაკები ჩანს: საბოლოო პასუხის შემდეგ არც ერთი; „მეტი ინფო“-ს შემდეგ მხოლოდ საბოლოო ორი.
export function answerButtons(d) {
  if (d?.status === 'interested' || d?.status === 'declined') return [];
  if (d?.status === 'more_info') return ['interested', 'declined'];
  return ['interested', 'more_info', 'declined'];
}
export const answerLabel = (a, lang = 'ka') => pick(ANSWERS[a], lang);
export const reasonOptions = (lang = 'ka') => Object.keys(DECLINE_REASONS).map((k) => ({ value: k, label: pick(DECLINE_REASONS[k], lang) }));
export const reasonLabel = (k, lang = 'ka') => (Object.hasOwn(DECLINE_REASONS, k) ? pick(DECLINE_REASONS[k], lang) : '');

// პასუხის შემდეგ (answer_delivery-ის პასუხი) → { ok, text }.
const DONE = {
  interested: { ka: 'პასუხი გაიგზავნა: დეველოპერი ახლა ხედავს შენს საკონტაქტოს და დაგიკავშირდება.', en: 'Sent: the developer can now see your contact details and will reach out.' },
  more_info: { ka: 'გაიგზავნა: დეველოპერს ეცნობა, რომ მეტი ინფორმაცია გინდა.', en: 'Sent: the developer will know you need more info.' },
  declined: { ka: 'პასუხი გაიგზავნა. მადლობა, რომ უპასუხე.', en: 'Sent. Thank you for answering.' },
  already: { ka: 'ამ თამაშზე უკვე უპასუხე. პასუხი არ შეცვლილა.', en: 'You have already answered for this game. Nothing changed.' },
  invalid: { ka: 'პასუხი ვერ გაიგზავნა: დეველოპერმა თამაში ამოიღო.', en: 'Could not send: the developer withdrew this game.' },
};
export function doneText(answer, result, lang = 'ka') {
  if (result === 'ok' && Object.hasOwn(DONE, answer)) return { ok: true, text: pick(DONE[answer], lang) };
  if (result === 'already') return { ok: true, text: pick(DONE.already, lang) };
  return { ok: false, text: pick(DONE.invalid, lang) };
}

// „თავსატეხი, სიმულაცია · PC, Mobile · დემო“ (ინგლისურზე „Puzzle, Simulation · …“; + სტუდია თავში, თუ ცნობილია).
export function deliveryMeta(d, { studio = '', lang = 'ka' } = {}) {
  return [studio, genreLabels(d?.genres, lang).join(', '), labels(d?.platforms, PLATFORMS, lang).join(', '), d?.stage ? stageLabel(d.stage, lang) : '']
    .filter(Boolean).join(' · ');
}
export const needLabels = (d, lang = 'ka') => labels(d?.needs, OFFERS, lang);

// ბაზიდან მოსული ბმული მხოლოდ https:// (ბაზაც ასე ამოწმებს; აქ მეორედ, რომ javascript: არასდროს მოხვდეს href-ში).
export function safeUrl(u) {
  const s = String(u ?? '').trim();
  if (!/^https:\/\/[^\s<>"'\\]+$/.test(s)) return '';
  try { return new URL(s).protocol === 'https:' ? s : ''; } catch { return ''; }
}

// „დღეს“ / „გუშინ“ / „3 დეკემბერი“ (თბილისის დღით). ბარათის თავისთვის.
const MONTHS_EN = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
export function dayText(ts, now = Date.now(), lang = 'ka') {
  const ms = new Date(ts).getTime();
  if (Number.isNaN(ms)) return '';
  const day = todayTbilisi(ms);
  const today = todayTbilisi(now);
  if (day === today) return lang === 'en' ? 'today' : 'დღეს';
  if (day === addDays(today, -1)) return lang === 'en' ? 'yesterday' : 'გუშინ';
  const [y, m, dd] = day.split('-').map(Number);
  const sameYear = day.slice(0, 4) === today.slice(0, 4);
  if (lang === 'en') return `${dd} ${MONTHS_EN[m - 1]}${sameYear ? '' : ` ${y}`}`; // en-GB: „3 December 2025“
  return `${dd} ${MONTHS[m - 1]}${sameYear ? '' : `, ${y}`}`;
}

// ── კრიტერიუმები ─────────────────────────────────────────────────────────────
// შეჯამება: ჟანრები, პლატფორმები, სტადიები, შეთავაზებები, ბიუჯეტი (ცარიელი არ ჩანს).
export function criteriaChips(pub, lang = 'ka') {
  if (!pub) return [];
  return [...genreLabels(pub.genres, lang), ...labels(pub.platforms, PLATFORMS, lang), ...labels(pub.stages, STAGES, lang),
    ...labels(pub.offers, OFFERS, lang), String(pub.budget ?? '').trim()].filter(Boolean);
}
// ფორმის არჩევანი: [{ value, label }].
export const choices = (lang = 'ka') => ({
  genres: sortGenres(GENRE_CODES, lang).map((g) => ({ value: g, label: genreLabel(g, lang) })),
  platforms: Object.keys(PLATFORMS).map((k) => ({ value: k, label: pick(PLATFORMS[k], lang) })),
  stages: Object.keys(STAGES).map((k) => ({ value: k, label: pick(STAGES[k], lang) })),
  offers: Object.keys(OFFERS).map((k) => ({ value: k, label: pick(OFFERS[k], lang) })),
});
// ფორმა → update_my_publisher-ის არგუმენტი { p } ან { error }. შემოწმება იგივეა, რაც განაცხადისას (applyArgs);
// სახელი, ქვეყანა, საკონტაქტო მეილი, მიწოდების სახე და თანხმობა ბაზაში ისედაც არ იცვლება, ამიტომ p-ში არ იგზავნება
// (მეილს მხოლოდ გუნდი ცვლის: staff_edit_publisher).
// f: { city, site, email, phone, about, genres, platforms, stages, offers, budget, pitchWants, responseDays, gamesPublished }.
export function criteriaArgs(f, pub, lang = 'ka') {
  const r = applyArgs({ ...f, email: pub?.contact_email, name: pub?.name, country: pub?.country, lang: pub?.lang, consent: true, signedIn: true }, lang);
  if (r.error) return r;
  const { name: _n, country: _c, contact_email: _e, delivery: _d, consent: _k, ...p } = r.p;
  return { p };
}
// my_publisher-ის სტრიქონი → ფორმის საწყისი მნიშვნელობები (criteriaArgs-ის f ფორმით).
export function criteriaForm(pub) {
  return {
    city: pub?.city || '', site: pub?.site || '', email: pub?.contact_email || '', phone: pub?.contact_phone || '', about: pub?.about || '',
    genres: [...(pub?.genres || [])], platforms: [...(pub?.platforms || [])], stages: [...(pub?.stages || [])], offers: [...(pub?.offers || [])],
    budget: pub?.budget || '', pitchWants: pub?.pitch_wants || '',
    responseDays: Number.isInteger(pub?.response_days) ? String(pub.response_days) : '',
    gamesPublished: Number.isInteger(pub?.games_published) ? String(pub.games_published) : '',
  };
}

export const freqOptions = (lang = 'ka') => Object.keys(EMAIL_FREQ).map((k) => ({ value: k, label: pick(EMAIL_FREQ[k], lang) }));
export const freqOf = (pub) => (pub && Object.hasOwn(EMAIL_FREQ, pub.email_freq) ? pub.email_freq : 'weekly');
