// თამაშების კონტროლი (/admin/games/): ბაზის ფუნქციები (მიგრაცია 027), შეცდომების ტექსტი და რა ჩანს რომელ ჩანართში.
// სუფთა ფუნქციები: ბრაუზერის გარეშე იტესტება. ვის რა შეუძლია, წყვეტს ბაზა.
import { groupRejected } from './game-rules.js';

export function controlApi(supabase) {
  const rpc = (fn, args) => supabase.rpc(fn, args);
  return {
    load: () => rpc('game_control'),
    block: (g, reasons, note = '') => rpc('block_game', { p_slug: g.slug, p_name: g.name, p_reasons: reasons, p_note: note }),
    unblock: (slug) => rpc('unblock_game', { p_slug: slug }),
    giveBack: (studio, games, developer = null) => rpc('return_games', { p_studio: studio, p_games: games.map(({ key, name }) => ({ key, name })), p_developer: developer }),
    undoReturn: (keys, studio = null, developer = null) => rpc('undo_return', { p_keys: keys, p_studio: studio, p_developer: developer }),
    saveLetter: (g, l) => rpc('save_studio_letter', { p_group: g.id, p_studio_name: g.studioName, p_developer: g.developer, p_games: g.games.map((x) => x.name), p_lang: l.lang, p_subject: l.subject, p_body: l.body }),
    sendLetter: (id, to) => rpc('send_studio_letter', { p_id: id, p_to: to }),
    markChannel: (id, channel, sent = true) => rpc('mark_letter_channel', { p_id: id, p_channel: channel, p_sent: sent }),
  };
}

const ERRORS = {
  forbidden: 'ეს მხოლოდ ადმინს შეუძლია.',
  'bad game': 'ეს თამაში ვერ ვიცანი. განაახლე გვერდი.',
  'need two reasons': 'დაბლოკვას მინიმუმ 2 მიზეზი სჭირდება.',
  'bad reason': 'მიზეზი სიიდან უნდა აირჩიო.',
  'too long': 'შენიშვნა ზედმეტად გრძელია.',
  'bad name': 'ეს სახელი ვერ შეინახა.',
  'no link': 'წერილში {link} უნდა დარჩეს: იქ პასუხის ბმული ჩაჯდება.',
  'bad subject': 'თემა ერთ ხაზად უნდა იყოს.',
  'bad email': 'ელფოსტის მისამართი არასწორია.',
  'not found': 'წერილი ვერ მოიძებნა. განაახლე გვერდი.',
  answered: 'სტუდიამ უკვე უპასუხა. განაახლე გვერდი.',
  'already reminded': 'შეხსენება უკვე გაიგზავნა. მეტს აღარ ვწერთ.',
  'too soon': 'შეხსენება პირველი წერილიდან 7 დღის მერე შეიძლება.',
  'rate limited': 'დღეს 20 წერილი უკვე გაიგზავნა. სცადე ხვალ.',
  'bad channel': 'ეს პლატფორმა ვერ ვიცანი.',
};
// ბაზაში ფუნქცია ჯერ არ არის: მიგრაცია 027 გასაშვებია.
export const notReady = (error) => error?.code === 'PGRST202' || /could not find the function|schema cache/i.test(String(error?.message ?? ''));
export function explainControl(error) {
  if (notReady(error)) return 'ბაზაში ეს ნაწილი ჯერ ჩართული არ არის (მიგრაცია 027).';
  const m = String(error?.message ?? '');
  return Object.hasOwn(ERRORS, m) ? ERRORS[m] : 'ვერ შეინახა. სცადე თავიდან.';
}

// ძებნა: თამაში, სტუდია ან სახელი მაღაზიაში.
export const hit = (q, ...values) => { const s = String(q ?? '').trim().toLowerCase(); return !s || values.some((v) => String(v ?? '').toLowerCase().includes(s)); };

// დაბრუნება ძალაშია, სანამ აგენტი იმავე დაბრუნების მერე საბოლოოდ უარს არ იტყვის (იგივე წესი: scripts/lib/watch.mjs → activeReturns).
const FINAL = 2;
const same = (a, b) => Boolean(a && b) && new Date(a).getTime() === new Date(b).getTime();

// site: რა წერია გვერდში აწყობისას { games, rejected }; db: game_control()-ის პასუხი ან null. → სამი ჩანართის შიგთავსი.
export function controlView(site, db) {
  const blocks = db?.blocks ?? [];
  const bySlug = new Map(site.games.map((g) => [g.slug, g]));
  const blocked = new Set(blocks.map((b) => b.slug));
  // ბაზის გარეშე (ან სანამ ჩაიტვირთება) იმას ვაჩვენებთ, რაც საიტზე უკვე დაბლოკილია.
  const mine = db ? blocks.map((b) => ({ ...b, game: bySlug.get(b.slug) ?? null }))
    : site.games.filter((g) => g.blocked).map((g) => ({ slug: g.slug, name: g.name, reasons: [], note: '', at: null, by: null, game: g }));
  const added = site.games.filter((g) => (db ? !blocked.has(g.slug) : !g.blocked));
  const inCatalog = new Set(site.games.map((g) => g.key).filter(Boolean));
  const rejected = new Map(site.rejected.map((r) => [r.key, r]));
  const active = (db?.returns ?? []).filter((r) => {
    const x = rejected.get(r.key);
    return !inCatalog.has(r.key) && (!x || !same(x.returnedAt, r.at) || x.tries < FINAL);
  });
  const back = new Set(active.map((r) => r.key));
  const groups = groupRejected(site.rejected.filter((r) => r.tries >= FINAL && !back.has(r.key)));
  const retry = site.rejected.filter((r) => r.tries < FINAL && !back.has(r.key));
  return {
    mine, added, groups, retry, returned: active,
    counts: { blocked: mine.length + groups.reduce((n, g) => n + g.games.length, 0), added: added.length, retry: retry.length + active.length },
  };
}

// სტუდიის პასუხი: რა წერია და რომელი თამაშები აბრუნდება ერთი დაჭერით.
export const ANSWERS = { all: 'კი, ყველა ჩვენია', part: 'მხოლოდ ნაწილი', none: 'არა, ჩვენი არ არის' };
export function answerGames(group, letter) {
  if (letter?.answer === 'all') return group.games;
  return letter?.answer === 'part' ? group.games.filter((g) => (letter.answer_games ?? []).includes(g.name)) : [];
}
