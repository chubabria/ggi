// გამომცემლები: სიტყვები (კოდი → ქართული/ინგლისური), წესების ტექსტები, დამთხვევის წესი ბრაუზერისთვის, ფორმების
// შემოწმება და ბაზის ფუნქციების თხელი გამოძახებები. წესებს ბაზა წყვეტს (supabase/migrations/018_publishers.sql);
// სიტყვები და ზღვრები იგივეა, რაც იქ: ერთის შეცვლისას მეორეც შეცვალე (ამას ტესტი ამოწმებს).
// ეს ფაილი Supabase-ს არ იმპორტავს: გვერდი თავის კლიენტს გადასცემს (publishersApi(supabase)), ამიტომ მას
// იყენებს მეილის სკრიპტიც (scripts/publisher-digest.mjs).
//
// ── API (ბაზის ფუნქციები) ─────────────────────────────────────────────────────────────────────────────
// ყველა გამოძახება აბრუნებს Supabase-ის { data, error }-ს. შეცდომის ტექსტი → explain(error).
// კოდები: genres = GENRE_CODES (ინგლისური სახელები), platforms = pc|console|mobile, stages = STAGES-ის გასაღებები,
// offers/needs = OFFERS-ის გასაღებები, reason = DECLINE_REASONS-ის გასაღებები, answer = interested|more_info|declined.
//
// საჯარო (სტუმარიც):
//   publisher_list()                    → [{ id, slug, name, country, city, site, about, delivery, accepting, paused_until,
//                                           genres, platforms, stages, offers, budget, pitch_wants, response_days,
//                                           games_published, is_demo, lang, created_at }]
//                                           მხოლოდ დამტკიცებული; დალაგებული: ჯერ accepting, მერე ანბანით. საკონტაქტო არ არის.
//   publisher_get(p_slug)               → იგივე ფორმის 0 ან 1 სტრიქონი.
//   publisher_invite(p_token)           → { state: open|used|expired|cancelled|invalid }; open: + name, email, country; used: + slug (ან null).
//   accept_publisher_invite(p_token, p) → { state: 'ok', status: approved|pending, slug } | { state: used|expired|cancelled|invalid|email|exists }.
//                                           p = applyArgs(form).p. სტუმარი მხოლოდ delivery 'email'. ბმული მხოლოდ 'ok'-ზე იხარჯება.
//   apply_publisher(p)                  → დახურულია (029): საიტიდან ვერავინ იძახებს.
//   answer_by_token(p_token, p_answer, p_reason, p_note) → 'ok' | 'already' | 'invalid' | 'expired'  (მეილის ბმული)
//   token_delivery(p_token)             → { state: 'ok'|'invalid'|'expired', game?, status? } (ხსნისას „ნანახია“)
//   manage_by_token(p_token, p_action, p_until) → { state, name?, paused?, paused_until?, email_freq? }
//                                           p_action: 'status' | 'pause' | 'resume' | 'unsubscribe' | 'subscribe'
// გამომცემლის კაბინეტი (შესული მფლობელი):
//   my_publisher()                      → [{ ...publisher_list-ის ველები, contact_email, contact_phone, status, reason,
//                                           paused, paused_until, email_freq, updated_at }] (ჯერ ცოცხალი)
//   update_my_publisher(p)              → void. p: ნებისმიერი ველი გარდა name/country/contact_email (კრიტერიუმები, about,
//                                           contact_phone, lang, email_freq). ხელახალ განხილვას არ საჭიროებს; ჟურნალში იწერება.
//                                           name/country/contact_email ჩუმად იგნორდება: მათ მხოლოდ გუნდი ცვლის.
//   set_my_pause(p_paused, p_until)     → void. p_until: 'YYYY-MM-DD' (რომლიდანაც ისევ იღებს) ან null.
//   my_deliveries()                     → [{ id, pitch_id, game_slug, studio_slug, genres, platforms, stage, needs,
//                                           trailer_url, build_url, note, deck_path, status, reason, answer_note,
//                                           seen_at, answered_at, created_at, pitch_status }]
//   mark_delivery_seen(p_id)            → void
//   answer_delivery(p_id, p_answer, p_reason, p_note) → 'ok' | 'already' | 'invalid'
//   deck: client.storage.from(DECK_BUCKET).createSignedUrl(deck_path, 600) (Storage-ის წესი უშვებს მიმღებს).
// დეველოპერი (დადასტურებული სტუდიის წევრი):
//   my_pitchable_games()                → [{ game_slug, studio_slug, genres, platforms, pitch_id, pitch_status }]
//   pitch_matches(p_game, p_stage, p_needs) → [{ publisher_id, slug, name, country, is_demo, delivery, genre_hits,
//                                           platform_hits, offer_hits, already_sent, will_receive }] („ვის მიუვა“)
//   submit_pitch(p_game, p_stage, p_needs, p_deck, p_trailer, p_build, p_note) → pitch id (uuid). p = pitchArgs(form).args
//   my_pitches()                        → [{ id, game_slug, studio_slug, stage, needs, deck_path, trailer_url, build_url,
//                                           note, status, staff_note, created_at, updated_at, reviewed_at, mine,
//                                           sent, seen, interested, more_info, declined }]
//   my_pitch_replies(p_pitch)           → [{ delivery_id, publisher_slug, publisher_name, country, site, status, reason,
//                                           note, seen, created_at, answered_at, contact_email, contact_phone }]
//                                           contact_* მხოლოდ status = 'interested'-ზე, სხვაგან null.
//   pause_pitch(p_id) → void; resume_pitch(p_id) → integer (ახალი მიწოდებები); withdraw_pitch(p_id) → void
//   deck upload: client.storage.from(DECK_BUCKET).upload(deckPath(user.id, crypto.randomUUID()), file,
//                { contentType: 'application/pdf' }) — ჯერ deckCheck(file).
// შეტყობინებები (ნებისმიერი შესული წევრი):
//   my_notifications(p_limit)           → [{ id, kind, data, created_at, read_at }] (noticeText-ით წარწერა; review_hidden/restored: 022)
//   unread_notifications()              → integer
//   mark_notifications_read(p_ids)      → integer (p_ids = null: ყველა)
// გუნდი (ადმინი, my_rank() >= 2):
//   staff_publishers()                  → ყველა ველი + owner_username, applicant_username, deliveries
//   decide_publisher(p_id, p_verdict, p_reason) → void. verdict: 'approved' | 'rejected' | 'paused' (შეჩერება)
//   staff_edit_publisher(p_id, p)       → void (სახელიც, ქვეყანაც, მეილიც). საკუთარზე 'not yourself'; დაკავებულ მეილზე 'email in use'.
//   staff_pitches()                     → [{ ...pitch, username, display_name, genres, platforms, excluded,
//                                           matches: [{ id, slug, name, is_demo, delivery, excluded, already_sent }], deliveries }]
//   decide_pitch(p_id, p_verdict, p_note, p_exclude) → integer (გაგზავნილი). verdict: 'approved' | 'returned'.
//                                           საკუთარი სტუდიის თამაშზე 'not yourself'.
//   sync_catalog(catalogSyncMap(games)) → integer (ადმინის გვერდი; თამაშის ჟანრი და პლატფორმები ბაზაში)
// რიგის ტიპები (team.js → WAITING-ში დასამატებლად): QUEUE_KINDS.

import { GENRES as CARD_GENRES } from './cards.js';
import { genreLabel } from './genres.js';

// ── სიტყვები ────────────────────────────────────────────────────────────────
// ჟანრის კოდი ინგლისურია (ეკრანზე წარწერა genres.js-დანაა: genreLabel): თამაშის ბარათის სია + ორი, რასაც გამომცემლები ეძებენ.
export const GENRE_CODES = [...CARD_GENRES, 'Narrative', 'Hyper-casual'];
// ჟანრები, რომლებიც განაცხადის ფორმაში პირველ რიგში ჩანს (PubJoin).
export const GENRES_COMMON = ['Puzzle', 'Casual', 'Action', 'Strategy', 'Simulation', 'Roguelike', 'RPG', 'Horror', 'Platformer', 'Hyper-casual'];
export const PLATFORMS = { pc: { ka: 'PC', en: 'PC' }, console: { ka: 'Console', en: 'Console' }, mobile: { ka: 'Mobile', en: 'Mobile' } };
export const STAGES = {
  prototype: { ka: 'პროტოტიპი', en: 'Prototype' },
  demo: { ka: 'დემო', en: 'Demo' },
  vertical_slice: { ka: 'Vertical slice', en: 'Vertical slice' },
  nearly_done: { ka: 'თითქმის მზა', en: 'Nearly done' },
};
export const OFFERS = {
  funding: { ka: 'დაფინანსება', en: 'Funding' },
  marketing: { ka: 'მარკეტინგი', en: 'Marketing' },
  porting: { ka: 'პორტირება', en: 'Porting' },
  localization: { ka: 'ლოკალიზაცია', en: 'Localisation' },
  qa: { ka: 'QA', en: 'QA' },
  festivals: { ka: 'ფესტივალები', en: 'Festivals & events' },
  user_acquisition: { ka: 'User acquisition', en: 'User acquisition' },
};
export const ANSWERS = {
  interested: { ka: 'მაინტერესებს', en: 'Interested' },
  more_info: { ka: 'მეტი ინფორმაცია მინდა', en: 'Need more info' },
  declined: { ka: 'არ მერგება', en: 'Not a fit' },
};
// „არ მერგება“-ს მიზეზი (არჩევითი).
export const DECLINE_REASONS = {
  genre: { ka: 'ჟანრი არ გვერგება', en: 'Genre not a fit' },
  too_early: { ka: 'სტადია ადრეა', en: 'Too early' },
  budget: { ka: 'ბიუჯეტი ვერ ემთხვევა', en: 'Budget mismatch' },
  other: { ka: 'სხვა მიზეზი', en: 'Other' },
};
export const EMAIL_FREQ = {
  weekly: { ka: 'კვირაში ერთხელ, ერთ წერილად', en: 'Once a week, one email' },
  each: { ka: 'ყოველ თამაშზე ცალკე', en: 'An email per game' },
  never: { ka: 'არასოდეს: მხოლოდ კაბინეტი', en: 'Never: dashboard only' },
};
export const DELIVERY_MODES = { account: { ka: 'ანგარიშით', en: 'In dashboard' }, email: { ka: 'მეილით', en: 'By email' } };
export const LANGS = ['ka', 'en'];
// კატალოგის ფილები.
export const TABS = {
  all: { ka: 'ყველა', en: 'All' },
  geo: { ka: 'ქართული', en: 'Georgian' },
  intl: { ka: 'უცხოური', en: 'International' },
  open: { ka: 'იღებს ახლა', en: 'Open now' },
};
// pitch-ის მდგომარეობა დეველოპერისთვის.
export const PITCH_STATUS = { pending: 'განიხილება GGI-ში', returned: 'დაბრუნდა შენიშვნით', live: 'იგზავნება', paused: 'შეჩერებულია', withdrawn: 'ამოღებულია' };
// ერთი გამომცემლის სტრიქონი დეველოპერის „პასუხებში“ (replyStatus).
export const REPLY_STATUS = { ggi: 'განიხილება GGI-ში', sent: 'გაიგზავნა', seen: 'ნანახია', interested: 'მაინტერესებს', more_info: 'მეტი ინფო უნდა', declined: 'არ მერგება' };
// გამომცემლის კაბინეტის ჩანართები (deliveryTab).
export const CABINET_TABS = { new: { ka: 'ახალი', en: 'New' }, seen: { ka: 'ნანახი', en: 'Seen' }, interested: { ka: 'მაინტერესებს', en: 'Interested' }, declined: { ka: 'არ მერგება', en: 'Not a fit' } };
export const PUBLISHER_STATUS = { pending: 'განიხილება', approved: 'დამტკიცებულია', rejected: 'უარყოფილია', paused: 'შეჩერებულია გუნდის მიერ' };

// ── წესები და ტექსტები (საიტზე ჩანს) ─────────────────────────────────────────
export const RULES = {
  free: { ka: 'GGI დაკავშირებაში ფულს არ იღებს, არც დეველოპერისგან, არც გამომცემლისგან.', en: 'GGI takes no fee from developers or publishers.' },
  order: { ka: 'ადგილი კატალოგში ვერ იყიდება: ჯერ ის გამომცემლები ჩანან, ვინც ახლა იღებს pitch-ებს, შემდეგ ანბანით.', en: 'Places in the catalogue cannot be bought: publishers open to pitches come first, then alphabetical order.' },
  review: { ka: 'თამაშს GGI-ის გუნდი ამოწმებს, სანამ გამოგიგზავნით. მეილი მოდის კვირაში ერთხელ. გამოწერის გაუქმება ერთი ღილაკია.', en: 'Every game is checked by the GGI team before it reaches you. One email a week. Unsubscribe in one click.' },
  once: { ka: 'ერთი თამაში ერთ გამომცემელთან მხოლოდ ერთხელ მიდის.', en: 'A game is sent to a publisher only once.' },
  contacts: { ka: 'გამომცემლის მეილი და ტელეფონი საჯაროდ არ ჩანს. დეველოპერი საკონტაქტოს ხედავს მხოლოდ მას შემდეგ, რაც გამომცემელი უპასუხებს: „მაინტერესებს“.', en: 'The publisher’s email and phone are never public. A developer sees contact details only after the publisher answers “Interested”.' },
  privacy: { ka: 'შენს pitch deck-ს, ბილდს და ტრეილერს ნახავენ მხოლოდ ის გამომცემლები, ვისაც თამაში მოერგება. საჯაროდ ეს მასალა არ ჩანს.', en: 'Your pitch deck, build and trailer are seen only by the publishers your game matches. This material is never public.' },
  demo: { ka: 'დემო ჩანაწერი: გამომცემელი გამოგონილია და pitch-ს არ იღებს.', en: 'Demo entry: this publisher is fictional and does not receive pitches.' },
};
export const TEXTS = {
  title: { ka: 'გამომცემლები', en: 'Publishers' },
  subtitle: { ka: 'გამომცემლები, რომლებიც ქართულ თამაშებს ეძებენ. მონიშნე თამაში და ის თავისით მივა მათთან, ვისაც მოერგება.', en: 'Publishers looking for games from Georgia. Tell us what you are looking for and matching games come to you.' },
  devButton: { ka: 'გამომცემელს ვეძებ', en: 'Find a publisher' },
  joinButton: { ka: 'გამომცემლებს ჩვენ ვიწვევთ', en: 'Publishers join by invitation' },
  emptyFilter: { ka: 'ამ ფილტრებით გამომცემელი ვერ მოიძებნა. მოხსენი ერთი ფილტრი.', en: 'No publishers match these filters.' },
  emptyCabinet: { ka: 'ჯერ ცარიელია. როცა შენს კრიტერიუმებს თამაში დაემთხვევა, აქ და მეილში მოვა.', en: 'No matching games yet. We will email you when one comes in.' },
  demoTag: { ka: 'დემო', en: 'Demo' },
};
// გუნდის რიგის ორი ახალი ტიპი: src/lib/team.js → WAITING-ში ჩასამატებელი (min: ვის უჩანს; ბაზაც ადმინს ითხოვს).
export const QUEUE_KINDS = [
  { id: 'publishers', name: 'გამომცემლის განაცხადი', color: '#3b82f6', min: 2 },
  { id: 'pitches', name: 'pitch გამომცემლებს', color: '#22c57a', min: 2 },
];

// ── ზღვრები (იგივეა ბაზაში) ──────────────────────────────────────────────────
export const LIMITS = {
  name: [2, 80], city: 60, url: [12, 300], email: 254, phone: 40, about: 1000, pitchWants: 400, budget: 80,
  responseDays: [1, 60], gamesPublished: 5000, genres: 12, note: 600, answerNote: 500, reason: [3, 300],
};
export const DECK_BUCKET = 'pitch-decks';
export const DECK_LIMITS = { bytes: 10485760, perDay: 10 };
const UUID = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
const DECK_PATH = new RegExp(`^${UUID}/${UUID}[.]pdf$`);
export const isDeckPath = (p) => typeof p === 'string' && DECK_PATH.test(p);
export const deckPath = (userId, id) => `${userId}/${id}.pdf`;
// ფაილი ატვირთვამდე: მხოლოდ PDF, 10 MB-მდე. → null (კარგია) ან შეცდომის ტექსტი.
export function deckCheck(file, lang = 'ka') {
  const L = (ka, en) => (lang === 'en' ? en : ka);
  if (!file) return L('აირჩიე ფაილი.', 'Choose a file.');
  if (file.type !== 'application/pdf' && !/\.pdf$/i.test(String(file.name || ''))) return L('pitch deck უნდა იყოს PDF.', 'The pitch deck must be a PDF.');
  if (!(file.size > 0)) return L('ფაილი ცარიელია.', 'The file is empty.');
  if (file.size > DECK_LIMITS.bytes) return L('pitch deck 10 MB-ზე დიდია. შეკუმშე ან დაყავი.', 'The pitch deck is larger than 10 MB. Compress or split it.');
  return null;
}

// ── თამაში → გამომცემლის სიტყვები (იგივე, რაც pub_game_meta ბაზაში) ─────────────
export const GENRE_ALIASES = { 'Visual Novel': ['Narrative'] };
const PLATFORM_CODE = { Windows: 'pc', macOS: 'pc', Linux: 'pc', Web: 'pc', VR: 'pc', Switch: 'console', Xbox: 'console', PlayStation: 'console', Android: 'mobile', iOS: 'mobile' };
export const platformCode = (p) => (Object.hasOwn(PLATFORM_CODE, p) ? PLATFORM_CODE[p] : null);
// { genre: 'Puzzle', platforms: ['Windows', 'Android'] } (თამაშის ფაილი) → { genres: ['Puzzle'], platforms: ['pc', 'mobile'] }
export function gameCodes(game) {
  const genre = typeof game?.genre === 'string' ? game.genre.trim() : '';
  const genres = genre ? [genre, ...(Object.hasOwn(GENRE_ALIASES, genre) ? GENRE_ALIASES[genre] : [])] : [];
  const got = new Set((Array.isArray(game?.platforms) ? game.platforms : []).map(platformCode).filter(Boolean));
  return { genres, platforms: Object.keys(PLATFORMS).filter((c) => got.has(c)) };
}

// კატალოგი → sync_catalog-ის არგუმენტი ჟანრით და პლატფორმებით. games: [{ slug, studio, genre, platforms }].
// სტუდიის გარეშე ან არასწორი სახელით ჩანაწერი არ შედის (ბაზა ერთ არასწორზე მთელ სიას უარყოფს).
const SLUG = /^[a-z0-9-]{1,80}$/;
// eslint-disable-next-line no-control-regex
const CONTROL = /[\u0000-\u001f\u007f-\u009f]/;
export function catalogSyncMap(games) {
  const out = {};
  for (const g of Array.isArray(games) ? games : []) {
    if (!SLUG.test(String(g?.slug ?? '')) || !SLUG.test(String(g?.studio ?? ''))) continue;
    const v = { studio: g.studio };
    if (typeof g.genre === 'string' && g.genre.trim() && g.genre.length <= 40 && !CONTROL.test(g.genre)) v.genre = g.genre.trim();
    if (Array.isArray(g.platforms)) v.platforms = g.platforms.filter((p) => typeof p === 'string' && p.length <= 20).slice(0, 12);
    out[g.slug] = v;
  }
  return out;
}

// ── დამთხვევა (იგივე, რაც pub_fits და pub_accepting ბაზაში) ────────────────────
// დღევანდელი თარიღი თბილისის დროით, 'YYYY-MM-DD'.
export const todayTbilisi = (now = Date.now()) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Tbilisi' }).format(new Date(now));
// იღებს თუ არა ახლა. publisher_list-ის სტრიქონს accepting უკვე აქვს; სხვას (my_publisher, staff) ვითვლით.
export function isAccepting(pub, today = todayTbilisi()) {
  if (!pub) return false;
  if (typeof pub.accepting === 'boolean') return pub.accepting;
  if (pub.status !== 'approved') return false;
  // არხი: მეილი ან კაბინეტი (იგივე, რაც pub_accepting ბაზაში). ველი თუ არ მოსულა, ვერ შევამოწმებთ.
  if (pub.email_freq === 'never' && !(pub.delivery === 'account' && (pub.owner_id || pub.owner_id === undefined))) return false;
  return !(pub.paused && (!pub.paused_until || String(pub.paused_until).slice(0, 10) > today));
}
const overlap = (a, b) => (Array.isArray(a) ? a : []).filter((x) => (Array.isArray(b) ? b : []).includes(x));
// ჟანრი ∩ ≠ ∅ და პლატფორმა ∩ ≠ ∅ და სტადია გამომცემლის სიაშია. game = gameCodes(...) ფორმა.
export function fits(pub, game, stage) {
  return overlap(pub?.genres, game?.genres).length > 0 && overlap(pub?.platforms, game?.platforms).length > 0
    && Array.isArray(pub?.stages) && pub.stages.includes(stage);
}
// „ვის მიუვა“ ბრაუზერში (pitch_matches-ის სარკე, მაგ. კატალოგის ბანერისთვის „შენი 2 თამაში ემთხვევა 4 გამომცემელს“).
// აბრუნებს მხოლოდ ახლა მიმღებებს, დემო ბოლოში; willReceive = false დემოზე.
export function matchPublishers(publishers, game, stage, { needs = [], today = todayTbilisi() } = {}) {
  return sortPublishers((Array.isArray(publishers) ? publishers : []).filter((p) => isAccepting(p, today) && fits(p, game, stage)))
    .sort((a, b) => Number(Boolean(a.is_demo)) - Number(Boolean(b.is_demo)))
    .map((p) => ({ ...p, genreHits: overlap(p.genres, game.genres), platformHits: overlap(p.platforms, game.platforms), offerHits: overlap(p.offers, needs), willReceive: !p.is_demo }));
}
// კატალოგის დალაგება: ჯერ ვინც ახლა იღებს, მერე ანბანით (ფულით არ იცვლება).
const byName = (a, b) => String(a?.name ?? '').toLowerCase().localeCompare(String(b?.name ?? '').toLowerCase(), 'en');
export function sortPublishers(list, today = todayTbilisi()) {
  return [...(Array.isArray(list) ? list : [])].sort((a, b) => Number(isAccepting(b, today)) - Number(isAccepting(a, today)) || byName(a, b));
}

// ── კატალოგის ფილტრები ───────────────────────────────────────────────────────
export const isGeorgian = (pub) => pub?.country === 'GE';
const inTab = (p, tab, today) => tab === 'all' || (tab === 'geo' && isGeorgian(p)) || (tab === 'intl' && Boolean(p.country) && !isGeorgian(p)) || (tab === 'open' && isAccepting(p, today));
// f: { tab, q, genre, platform, stage, offer }. ცარიელი ველი = ფილტრი არ არის.
export function filterPublishers(list, f = {}, today = todayTbilisi()) {
  const q = String(f.q ?? '').trim().toLowerCase();
  const tab = Object.hasOwn(TABS, f.tab) ? f.tab : 'all';
  return sortPublishers(list, today).filter((p) => inTab(p, tab, today)
    && (!q || `${p.name} ${p.city} ${(p.genres || []).map((g) => `${g} ${genreLabel(g)}`).join(' ')}`.toLowerCase().includes(q))
    && (!f.genre || (p.genres || []).includes(f.genre)) && (!f.platform || (p.platforms || []).includes(f.platform))
    && (!f.stage || (p.stages || []).includes(f.stage)) && (!f.offer || (p.offers || []).includes(f.offer)));
}
export function tabCounts(list, today = todayTbilisi()) {
  const rows = Array.isArray(list) ? list : [];
  return Object.fromEntries(Object.keys(TABS).map((t) => [t, rows.filter((p) => inTab(p, t, today)).length]));
}

// ── წარწერები ────────────────────────────────────────────────────────────────
const pick = (entry, lang) => (entry ? entry[lang === 'en' ? 'en' : 'ka'] || entry.ka : '');
// კოდები → წარწერები (უცნობი კოდი ისე ჩანს, როგორც არის; ჟანრი ყოველთვის ინგლისურად).
export function labels(codes, vocab, lang = 'ka') {
  return (Array.isArray(codes) ? codes : []).map((c) => (vocab && Object.hasOwn(vocab, c) ? pick(vocab[c], lang) : String(c)));
}
export const stageLabel = (code, lang = 'ka') => labels([code], STAGES, lang)[0];
const CITIES = { Tbilisi: 'თბილისი', Batumi: 'ბათუმი', Kutaisi: 'ქუთაისი', Rustavi: 'რუსთავი', Zugdidi: 'ზუგდიდი' };
const COUNTRY_KA = {
  GE: 'საქართველო', PL: 'პოლონეთი', NL: 'ნიდერლანდები', US: 'აშშ', TR: 'თურქეთი', DE: 'გერმანია', GB: 'გაერთიანებული სამეფო', FR: 'საფრანგეთი',
  UA: 'უკრაინა', AM: 'სომხეთი', AZ: 'აზერბაიჯანი', ES: 'ესპანეთი', IT: 'იტალია', SE: 'შვედეთი', FI: 'ფინეთი', DK: 'დანია', NO: 'ნორვეგია', CZ: 'ჩეხეთი',
  EE: 'ესტონეთი', LT: 'ლიტვა', LV: 'ლატვია', AT: 'ავსტრია', CH: 'შვეიცარია', BE: 'ბელგია', IE: 'ირლანდია', PT: 'პორტუგალია', CA: 'კანადა',
  JP: 'იაპონია', KR: 'სამხრეთ კორეა', CN: 'ჩინეთი', SG: 'სინგაპური', AE: 'არაბთა გაერთიანებული საამიროები', IL: 'ისრაელი', CY: 'კვიპროსი',
  KZ: 'ყაზახეთი', RO: 'რუმინეთი', BG: 'ბულგარეთი', GR: 'საბერძნეთი', HU: 'უნგრეთი', AU: 'ავსტრალია', BR: 'ბრაზილია',
};
export function countryName(code, lang = 'ka') {
  const c = String(code || '').toUpperCase();
  if (!/^[A-Z]{2}$/.test(c)) return '';
  if (lang !== 'en' && Object.hasOwn(COUNTRY_KA, c)) return COUNTRY_KA[c];
  // ბრაუზერის ქართულ თარგმანს არ ვენდობით (იხ. src/lib/ka.js): სიაში არმყოფი ქვეყანა ინგლისურად ჩანს.
  try { return new Intl.DisplayNames(['en'], { type: 'region' }).of(c) || c; } catch { return c; }
}
// „საქართველო, თბილისი“ / „Georgia, Tbilisi“.
export function placeText(pub, lang = 'ka') {
  const city = String(pub?.city ?? '').trim();
  const cityText = lang !== 'en' && Object.hasOwn(CITIES, city) ? CITIES[city] : city;
  return [countryName(pub?.country, lang), cityText].filter(Boolean).join(', ');
}
export const originText = (pub, lang = 'ka') => (!pub?.country ? '' : pick(isGeorgian(pub) ? TABS.geo : TABS.intl, lang));
export const budgetText = (pub, lang = 'ka') => String(pub?.budget ?? '').trim() || (lang === 'en' ? 'Budget not specified' : 'ბიუჯეტი არ არის მითითებული');
// „იღებს pitch-ებს“ / „დაპაუზებულია 2027-02-01-მდე“.
export function statusText(pub, lang = 'ka', today = todayTbilisi()) {
  if (isAccepting(pub, today)) return lang === 'en' ? 'Open to pitches' : 'იღებს pitch-ებს';
  const until = pub?.paused_until ? String(pub.paused_until).slice(0, 10) : '';
  if (lang === 'en') return until ? `Paused until ${until}` : 'Paused';
  return until ? `დაპაუზებულია ${until}-მდე` : 'დაპაუზებულია';
}
// „გამოცემული: 24 · პასუხი ~7 დღეში“. უცნობი რიცხვი არ ჩანს.
export function numsText(pub, lang = 'ka') {
  const parts = [];
  if (Number.isInteger(pub?.games_published)) parts.push(`${lang === 'en' ? 'Published' : 'გამოცემული'}: ${pub.games_published}`);
  if (Number.isInteger(pub?.response_days)) parts.push(lang === 'en' ? `replies in ~${pub.response_days} d` : `პასუხი ~${pub.response_days} დღეში`);
  return parts.join(' · ');
}
// ლოგოს ადგილას ინიციალები: „Demo Quietfox Publishing“ → „QP“ (სიტყვა Demo არ ითვლება).
export function initials(name) {
  const words = String(name ?? '').trim().split(/\s+/).filter((w) => w && w.toLowerCase() !== 'demo');
  // მხოლოდ ლათინური ასო დიდდება: ქართულის toUpperCase მთავრულს იძლევა.
  return words.slice(0, 2).map((w) => [...w][0]).map((c) => (/[a-z]/.test(c) ? c.toUpperCase() : c)).join('');
}

// ── დეველოპერის მხარე ───────────────────────────────────────────────────────
// ერთი სტრიქონი „პასუხებში“: pitch ჯერ გუნდთანაა → ggi; გაგზავნილი, მაგრამ გაუხსნელი → sent; გახსნილი → seen; სხვა → პასუხი.
export function replyStatus(pitch, reply) {
  if (!reply || pitch?.status === 'pending') return 'ggi';
  if (reply.status === 'sent') return reply.seen ? 'seen' : 'sent';
  return Object.hasOwn(REPLY_STATUS, reply.status) ? reply.status : 'sent';
}
// გამომცემლის კაბინეტის ჩანართი: new (უნახავი), seen (ნანახი ან „მეტი ინფო“), interested, declined.
export function deliveryTab(d) {
  if (d?.status === 'interested' || d?.status === 'declined') return d.status;
  return d?.seen_at || d?.status === 'more_info' ? 'seen' : 'new';
}

// შეტყობინება (my_notifications) → { title, text, href }. games: { slug: name } თამაშის სახელისთვის.
export function noticeText(n, { games = {}, devUrl = '/dev/', gamesUrl = '/games/' } = {}) {
  const d = n?.data || {};
  const game = (d.game && Object.hasOwn(games, d.game) && games[d.game]) || d.game || 'თამაში';
  // რევიუს ამბები თამაშის გვერდზე მიდის (#reviews); უცნობი ან უცნაური მისამართის ნაცვლად კატალოგზე.
  const gameHref = typeof d.game === 'string' && /^[a-z0-9-]{1,80}$/.test(d.game) ? `${gamesUrl}${d.game}/#reviews` : gamesUrl;
  switch (n?.kind) {
    case 'review_hidden': return { title: `„${game}“: შენი რევიუ გუნდმა დამალა`, text: d.reason ? `მიზეზი: ${d.reason}` : 'რევიუ სხვებს აღარ უჩანს.', href: gameHref };
    case 'review_restored': return { title: `„${game}“: შენი რევიუ ისევ ჩანს`, text: 'გუნდმა დამალვა მოხსნა.', href: gameHref };
    case 'pitch_approved': return { title: `„${game}“: pitch დამტკიცდა`, text: d.count ? `გაეგზავნა ${d.count} გამომცემელს.` : 'ჯერ არავის კრიტერიუმებს არ ემთხვევა: პირველივე დამთხვევაზე გაიგზავნება.', href: devUrl };
    case 'pitch_sent': return { title: `„${game}“ გაეგზავნა ახალ გამომცემელს`, text: `ახალი მიმღები: ${d.count || 1}.`, href: devUrl };
    case 'pitch_returned': return { title: `„${game}“: pitch დაბრუნდა`, text: d.note ? `გუნდის შენიშვნა: ${d.note}` : 'გუნდმა შენიშვნით დააბრუნა.', href: devUrl };
    case 'pitch_answer': {
      const who = d.publisher || 'გამომცემელი';
      if (d.answer === 'interested') return { title: `${who} დაინტერესდა „${game}“-ით`, text: 'საკონტაქტო ახლა ჩანს შენს კაბინეტში.', href: devUrl };
      if (d.answer === 'more_info') return { title: `${who}: მეტი ინფორმაცია უნდა`, text: `„${game}“ — ნახე, რას ითხოვს.`, href: devUrl };
      return { title: `${who}: არ მერგება`, text: `„${game}“${Object.hasOwn(DECLINE_REASONS, d.reason) ? ` — ${DECLINE_REASONS[d.reason].ka}` : ''}`, href: devUrl };
    }
    default: return { title: 'შეტყობინება', text: '', href: devUrl };
  }
}

// ── ფორმები ──────────────────────────────────────────────────────────────────
const len = (s) => [...s].length;
const text = (v) => String(v ?? '').trim();
const HTTPS = /^https:\/\/[^\s<>"'\\]+$/;
const EMAIL = /^[^\s@<>,;"'\\]+@[^\s@<>,;"'\\]+\.[^\s@<>,;"'\\]+$/;
const codesIn = (list, allowed) => {
  const arr = Array.isArray(list) ? list.map(String) : [];
  return arr.length > 0 && arr.every((c) => allowed.includes(c)) && new Set(arr).size === arr.length ? allowed.filter((c) => arr.includes(c)) : null;
};
const optInt = (v, lo, hi) => {
  if (v === '' || v === null || v === undefined) return { ok: true, n: null };
  const n = Number(v);
  return Number.isInteger(n) && n >= lo && n <= hi ? { ok: true, n } : { ok: false };
};

// ბმულის ფორმა → accept_publisher_invite-ის (იგივე ველებია apply_publisher-შიც) არგუმენტი { p } ან { error }. f: { name, site, country, city, email, phone,
// about, genres, platforms, stages, offers, budget, pitchWants, responseDays, gamesPublished, lang, mailOnly, consent, signedIn }.
// mailOnly ან სტუმარი → delivery 'email'; შესული და mailOnly = false → 'account' (მფლობელი ხდება).
export function applyArgs(f, lang = 'ka') {
  const L = (ka, en) => (lang === 'en' ? en : ka);
  const name = text(f?.name);
  // „realfox.com“ → „https://realfox.com“; სხვა სქემა (http:, javascript:) ისევ შეცდომაა.
  const typed = text(f?.site);
  const site = typed && !/^[a-z]+:/i.test(typed) ? `https://${typed}` : typed;
  const email = text(f?.email).toLowerCase();
  const country = text(f?.country).toUpperCase();
  if (len(name) < LIMITS.name[0] || len(name) > LIMITS.name[1] || CONTROL.test(name)) return { error: L('ჩაწერე გამომცემლის სახელი.', 'Enter the publisher name.') };
  // ქვეყანა და შეთავაზება არასავალდებულოა (029): ცარიელი ნიშნავს, რომ გამომცემელს არ უთქვამს.
  if (country && !/^[A-Z]{2}$/.test(country)) return { error: L('აირჩიე ქვეყანა.', 'Choose a country.') };
  if (!EMAIL.test(email) || email.length > LIMITS.email) return { error: L('ჩაწერე სწორი მეილი.', 'Enter a valid email.') };
  if (site && (!HTTPS.test(site) || len(site) < LIMITS.url[0] || len(site) > LIMITS.url[1])) return { error: L('ვებსაიტი https://-ით უნდა იწყებოდეს.', 'The website must start with https://.') };
  const genres = codesIn(f?.genres, GENRE_CODES);
  const platforms = codesIn(f?.platforms, Object.keys(PLATFORMS));
  const stages = codesIn(f?.stages, Object.keys(STAGES));
  const offers = Array.isArray(f?.offers) && f.offers.length === 0 ? [] : codesIn(f?.offers, Object.keys(OFFERS));
  if (!genres || genres.length > LIMITS.genres) return { error: L(`აირჩიე ჟანრები (1–${LIMITS.genres}).`, `Choose genres (1–${LIMITS.genres}).`) };
  if (!platforms) return { error: L('აირჩიე პლატფორმა.', 'Choose a platform.') };
  if (!stages) return { error: L('აირჩიე სტადია.', 'Choose a stage.') };
  if (!offers) return { error: L('აირჩიე, რას სთავაზობ.', 'Choose what you offer.') };
  const about = text(f?.about);
  const pitchWants = text(f?.pitchWants);
  const budget = text(f?.budget);
  const city = text(f?.city);
  const phone = text(f?.phone);
  if (len(about) > LIMITS.about || len(pitchWants) > LIMITS.pitchWants || len(budget) > LIMITS.budget || len(city) > LIMITS.city || CONTROL.test(budget + city)) return { error: L('ტექსტი ძალიან გრძელია.', 'The text is too long.') };
  if (!/^[0-9 +().-]{0,40}$/.test(phone)) return { error: L('ტელეფონი არასწორია.', 'Invalid phone number.') };
  const resp = optInt(f?.responseDays, ...LIMITS.responseDays);
  const pub = optInt(f?.gamesPublished, 0, LIMITS.gamesPublished);
  if (!resp.ok || !pub.ok) return { error: L('რიცხვი არასწორია.', 'Invalid number.') };
  if (f?.consent !== true) return { error: L('საჯაროობაზე თანხმობა აუცილებელია: კატალოგი ღიაა.', 'Public listing consent is required.') };
  return {
    p: {
      name, site, country, city, contact_email: email, contact_phone: phone, about, genres, platforms, stages, offers, budget,
      pitch_wants: pitchWants, response_days: resp.n, games_published: pub.n, lang: LANGS.includes(f?.lang) ? f.lang : lang,
      delivery: f?.signedIn && !f?.mailOnly ? 'account' : 'email', consent: true,
    },
  };
}

// pitch-ის ფორმა → submit_pitch-ის არგუმენტები ან { error }. f: { game, stage, needs, deck, trailer, build, note }.
export function pitchArgs(f, lang = 'ka') {
  const L = (ka, en) => (lang === 'en' ? en : ka);
  const game = text(f?.game);
  const stage = text(f?.stage);
  const trailer = text(f?.trailer);
  const build = text(f?.build);
  const note = text(f?.note);
  const deck = f?.deck ? String(f.deck) : null;
  // field: რომელ ველს ეკუთვნის შეცდომა (გვერდი მას ველის ქვეშ წერს).
  if (!SLUG.test(game)) return { error: L('აირჩიე თამაში.', 'Choose a game.'), field: 'game' };
  if (!Object.hasOwn(STAGES, stage)) return { error: L('აირჩიე სტადია.', 'Choose a stage.'), field: 'stage' };
  const needs = codesIn(f?.needs, Object.keys(OFFERS));
  if (!needs) return { error: L('მონიშნე, რა გჭირდება.', 'Tick what you need.'), field: 'needs' };
  if (!HTTPS.test(trailer) || len(trailer) < LIMITS.url[0] || len(trailer) > LIMITS.url[1]) return { error: L('ტრეილერი სავალდებულოა: ზოგი გამომცემელი უამისოდ pitch-ს არ იღებს. ბმული https://-ით.', 'A trailer is required: some publishers do not take pitches without one. The link must start with https://.'), field: 'trailer' };
  if (build && (!HTTPS.test(build) || len(build) < LIMITS.url[0] || len(build) > LIMITS.url[1])) return { error: L('ბილდის ბმული https://-ით უნდა იწყებოდეს.', 'The build link must start with https://.'), field: 'build' };
  if (deck && !isDeckPath(deck)) return { error: L('pitch deck ვერ აიტვირთა. სცადე თავიდან.', 'The pitch deck could not be uploaded. Try again.'), field: 'deck' };
  if (!deck && !build) return { error: L('დაამატე pitch deck ან ბილდის ბმული: ერთი მაინც უნდა იყოს.', 'Add a pitch deck or a build link: at least one is required.'), field: 'deck' };
  if (len(note) > LIMITS.note) return { error: L(`ტექსტი ძალიან გრძელია (მაქსიმუმ ${LIMITS.note} სიმბოლო).`, `The text is too long (${LIMITS.note} characters at most).`), field: 'note' };
  return { args: { p_game: game, p_stage: stage, p_needs: needs, p_deck: deck, p_trailer: trailer, p_build: build, p_note: note } };
}

// პასუხი (კაბინეტი ან მეილის ბმული) → არგუმენტები ან { error }.
export function answerArgs(answer, reason = '', note = '') {
  if (!Object.hasOwn(ANSWERS, answer)) return { error: 'bad answer' };
  const why = answer === 'declined' && Object.hasOwn(DECLINE_REASONS, reason) ? reason : '';
  const t = text(note);
  if (len(t) > LIMITS.answerNote) return { error: 'too long' };
  return { args: { p_answer: answer, p_reason: why, p_note: t } };
}

// ბაზის უარი გასაგებ ენაზე.
const ERRORS = {
  forbidden: { ka: 'ამის უფლება არ გაქვს. თუ სტუდია ახლახან დაგიმტკიცეს, განაახლე გვერდი.', en: 'You are not allowed to do this. If your studio was approved just now, refresh the page.' },
  'not signed in': { ka: 'ჯერ შედი ანგარიშში.', en: 'Please sign in first.' },
  'consent required': { ka: 'საჯაროობაზე თანხმობა აუცილებელია.', en: 'Public listing consent is required.' },
  'bad publisher': { ka: 'განაცხადის ველები არასწორია. შეამოწმე სახელი, მეილი, ქვეყანა და კრიტერიუმები.', en: 'Some fields are invalid. Check the name, email, country and criteria.' },
  'too many applications': { ka: 'ახლა ძალიან ბევრი განაცხადია. სცადე ხვალ.', en: 'Too many applications right now. Please try again tomorrow.' },
  'bad pitch': { ka: 'pitch-ის ველები არასწორია. შეამოწმე სტადია, საჭიროებები და ბმულები.', en: 'Some pitch fields are not valid. Check the stage, needs and links.' },
  'bad deck': { ka: 'pitch deck ვერ მოიძებნა. ატვირთე თავიდან.', en: 'The pitch deck was not found. Upload it again.' },
  'deck or build required': { ka: 'დაამატე pitch deck ან ბილდის ბმული.', en: 'Add a pitch deck or a build link.' },
  'game meta unknown': { ka: 'თამაშის ჟანრი ან პლატფორმა ბაზაში ჯერ არ ჩანს. სცადე მოგვიანებით ან მოგვწერე.', en: 'The game’s genre or platform is not in the database yet. Try later or contact us.' },
  'pitch exists': { ka: 'ამ თამაშზე pitch უკვე იგზავნება. შეაჩერე ან ამოიღე ძველი.', en: 'A pitch for this game is already being sent. Pause or withdraw the old one.' },
  'too many pitches': { ka: 'დღეს ძალიან ბევრი pitch გაგზავნე. სცადე ხვალ.', en: 'You have sent too many pitches today. Try again tomorrow.' },
  'bad answer': { ka: 'პასუხი არასწორია.', en: 'Invalid answer.' },
  'bad date': { ka: 'თარიღი უნდა იყოს მომავალში, ერთ წლამდე.', en: 'The date must be in the future, within a year.' },
  'bad invite': { ka: 'შეამოწმე სახელი, მეილი და ვადა.', en: 'Check the name, email and expiry.' },
  'bad state': { ka: 'ეს მოქმედება ახლა შეუძლებელია. განაახლე გვერდი.', en: 'Not possible right now. Refresh the page.' },
  'already decided': { ka: 'უკვე განხილულია. განაახლე გვერდი.', en: 'Already reviewed. Refresh the page.' },
  'reason required': { ka: `ჩაწერე მიზეზი (${LIMITS.reason[0]} სიმბოლოდან).`, en: `Write a reason (at least ${LIMITS.reason[0]} characters).` },
  'not yourself': { ka: 'საკუთარ განაცხადს სხვა ადმინი განიხილავს.', en: 'Another admin reviews your own application.' },
  'email in use': { ka: 'ეს მეილი სხვა გამომცემელს აქვს.', en: 'Another publisher already uses this email.' },
  'not found': { ka: 'ვერ მოიძებნა. განაახლე გვერდი.', en: 'Not found. Refresh the page.' },
};
export const FAIL = { ka: 'ვერ მოხერხდა. სცადე ცოტა ხანში.', en: 'Something went wrong. Please try again.' };
export function explain(error, lang = 'ka') {
  const msg = String(error?.message ?? '');
  const key = Object.keys(ERRORS).find((k) => msg.includes(k));
  return pick(key ? ERRORS[key] : FAIL, lang) || pick(FAIL, lang);
}
// მეილის ბმულის პასუხი (answer_by_token / token_delivery / manage_by_token-ის state) → ტექსტი.
const TOKEN_TEXT = {
  ok: { ka: 'მადლობა! პასუხი გადაეცა დეველოპერს.', en: 'Thank you! Your answer was sent to the developer.' },
  already: { ka: 'ამ თამაშზე უკვე უპასუხე. პასუხი არ შეცვლილა.', en: 'You have already answered for this game. Nothing changed.' },
  invalid: { ka: 'ბმული აღარ მუშაობს: თამაში ამოღებულია ან ბმული არასწორია.', en: 'This link no longer works: the game was withdrawn or the link is wrong.' },
  expired: { ka: 'ბმულს ვადა გაუვიდა. პასუხისთვის მოგვწერე.', en: 'This link has expired. Please contact us to answer.' },
};
export const tokenText = (state, lang = 'en') => pick(Object.hasOwn(TOKEN_TEXT, state) ? TOKEN_TEXT[state] : TOKEN_TEXT.invalid, lang);

// ── ბაზის გამოძახებები ──────────────────────────────────────────────────────
// const api = publishersApi(supabase); const { data, error } = await api.list();
// კლიენტის გარეშე (Supabase გამორთულია) ყველა აბრუნებს { data: null, error: { message: 'offline' } }.
export function publishersApi(client) {
  const rpc = (fn, args) => (client ? client.rpc(fn, args) : Promise.resolve({ data: null, error: { message: 'offline' } }));
  return {
    // საჯარო
    list: () => rpc('publisher_list'),
    get: (slug) => rpc('publisher_get', { p_slug: slug }),
    invite: (token) => rpc('publisher_invite', { p_token: token }),
    acceptInvite: (token, p) => rpc('accept_publisher_invite', { p_token: token, p }),
    answerByToken: (token, answer, reason = '', note = '') => rpc('answer_by_token', { p_token: token, p_answer: answer, p_reason: reason, p_note: note }),
    tokenDelivery: (token) => rpc('token_delivery', { p_token: token }),
    manageByToken: (token, action = 'status', until = null) => rpc('manage_by_token', { p_token: token, p_action: action, p_until: until }),
    // გამომცემლის კაბინეტი
    mine: () => rpc('my_publisher'),
    update: (p) => rpc('update_my_publisher', { p }),
    pause: (until = null) => rpc('set_my_pause', { p_paused: true, p_until: until }),
    resume: () => rpc('set_my_pause', { p_paused: false, p_until: null }),
    deliveries: () => rpc('my_deliveries'),
    seen: (id) => rpc('mark_delivery_seen', { p_id: id }),
    answer: (id, answer, reason = '', note = '') => rpc('answer_delivery', { p_id: id, p_answer: answer, p_reason: reason, p_note: note }),
    deckUrl: (path, seconds = 600) => (client ? client.storage.from(DECK_BUCKET).createSignedUrl(path, seconds) : Promise.resolve({ data: null, error: { message: 'offline' } })),
    // დეველოპერი
    pitchableGames: () => rpc('my_pitchable_games'),
    matches: (game, stage, needs = []) => rpc('pitch_matches', { p_game: game, p_stage: stage, p_needs: needs }),
    submitPitch: (args) => rpc('submit_pitch', args),
    pitches: () => rpc('my_pitches'),
    replies: (pitchId) => rpc('my_pitch_replies', { p_pitch: pitchId }),
    pausePitch: (id) => rpc('pause_pitch', { p_id: id }),
    resumePitch: (id) => rpc('resume_pitch', { p_id: id }),
    withdrawPitch: (id) => rpc('withdraw_pitch', { p_id: id }),
    uploadDeck: (userId, id, file) => (client ? client.storage.from(DECK_BUCKET).upload(deckPath(userId, id), file, { contentType: 'application/pdf', upsert: false }) : Promise.resolve({ data: null, error: { message: 'offline' } })),
    // შეტყობინებები
    notifications: (limit = 30) => rpc('my_notifications', { p_limit: limit }),
    unread: () => rpc('unread_notifications'),
    markRead: (ids = null) => rpc('mark_notifications_read', { p_ids: ids }),
    // გუნდი
    invites: () => rpc('staff_publisher_invites'),
    createInvite: (p) => rpc('create_publisher_invite', { p }),
    cancelInvite: (id) => rpc('cancel_publisher_invite', { p_id: id }),
    inviteAutoApprove: (on) => rpc('set_invite_auto_approve', { p_on: on }),
    staffPublishers: () => rpc('staff_publishers'),
    decidePublisher: (id, verdict, reason = '') => rpc('decide_publisher', { p_id: id, p_verdict: verdict, p_reason: reason }),
    staffEditPublisher: (id, p) => rpc('staff_edit_publisher', { p_id: id, p }),
    staffPitches: () => rpc('staff_pitches'),
    decidePitch: (id, verdict, note = '', exclude = []) => rpc('decide_pitch', { p_id: id, p_verdict: verdict, p_note: note, p_exclude: exclude }),
  };
}
