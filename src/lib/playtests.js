// „გატესტე თამაში“. წესებს ბაზა წყვეტს (supabase/migrations/007_playtests.sql); აქ მხოლოდ ის არის,
// რა წარწერა ჩანდეს, ფორმების შემოწმება გაგზავნამდე და ანგარიშების შეჯამება დეველოპერისთვის.
import { closesAt } from './rewards.js';

export const REPORT_STATUS = { new: 'განხილვაშია', useful: 'სასარგებლოა', rejected: 'არ ჩაითვალა' };
// ანგარიშის ტექსტში (სამ ველში ჯამში) მინიმუმ ამდენი სიმბოლო უნდა იყოს. იგივეა ბაზაში.
export const REPORT_MIN = 30;
export const LIMITS = { device: [2, 80], minutes: [1, 6000], liked: 1000, problems: 2000, ideas: 1000, focus: [10, 600], platforms: 80, url: [12, 300] };

// სიმბოლოებს ისე ვითვლით, როგორც ბაზა (char_length): ემოჯი ერთი სიმბოლოა და არა ორი.
const len = (s) => [...s].length;
const text = (v) => String(v ?? '').trim();

// 'open' | 'closed'. ბაზა მდგომარეობას თვითონ ითვლის, მაგრამ გვერდი შეიძლება ვადის გასვლის შემდეგაც ღია იყოს.
export function phase(t, now = Date.now()) {
  if (t?.status !== 'open') return 'closed';
  return t.closes_at && new Date(t.closes_at).getTime() <= now ? 'closed' : 'open';
}

// ერთი თამაშის ტესტი გვერდისთვის: ღია, თუ არის; თუ არა, ბოლოს დახურული. list = playtest_list-ის პასუხი.
export function testFor(list, slug, now = Date.now()) {
  const mine = (Array.isArray(list) ? list : []).filter((t) => t.game_slug === slug);
  return mine.find((t) => phase(t, now) === 'open')
    || mine.sort((a, b) => String(b.closed_at || b.closes_at || '').localeCompare(String(a.closed_at || a.closes_at || '')))[0]
    || null;
}

// რომელ თამაშებზეა ახლა ღია ტესტი (კატალოგის ბარათების ნიშნისთვის).
export const openSlugs = (list, now = Date.now()) =>
  new Set((Array.isArray(list) ? list : []).filter((t) => phase(t, now) === 'open').map((t) => t.game_slug));

// სატესტო ვერსიის ბმული: მხოლოდ https, ჰარებისა და ბრჭყალების გარეშე. გვერდი სხვა ბმულს არ ხსნის, ბაზაში რაც არ უნდა ეწეროს.
export function isBuildUrl(s) {
  if (typeof s !== 'string' || !/^https:\/\/[^\s<>"']+$/.test(s)) return false;
  if (len(s) < LIMITS.url[0] || len(s) > LIMITS.url[1]) return false;
  try { return new URL(s).protocol === 'https:'; } catch { return false; }
}

export const minutesText = (m) => {
  if (!m) return '';
  const hours = Math.floor(m / 60);
  const rest = m % 60;
  return hours ? `${hours} სთ${rest ? ` ${rest} წთ` : ''}` : `${m} წთ`;
};

// დრო (ბაზიდან) → თბილისის დღე 'YYYY-MM-DD' ფორმის ველისთვის. closesAt-ის შებრუნებული.
export function dayOf(ts) {
  const ms = ts ? new Date(ts).getTime() : NaN;
  return Number.isNaN(ms) ? '' : new Date(ms + 4 * 3600 * 1000).toISOString().slice(0, 10);
}

// ── წევრის ანგარიში ─────────────────────────────────────────────────────────
// ფორმა → submit_report-ის არგუმენტები ან შეცდომა.
export function reportArgs(pid, f) {
  const device = text(f.device);
  const liked = text(f.liked);
  const problems = text(f.problems);
  const ideas = text(f.ideas);
  const raw = text(f.minutes);
  const minutes = raw === '' ? null : Number(raw);
  if (len(device) < LIMITS.device[0] || len(device) > LIMITS.device[1]) return { error: 'ჩაწერე, რაზე ითამაშე (2-დან 80 სიმბოლომდე).' };
  if (minutes !== null && (!Number.isInteger(minutes) || minutes < LIMITS.minutes[0] || minutes > LIMITS.minutes[1])) return { error: 'წუთები უნდა იყოს მთელი რიცხვი 1-დან 6000-მდე, ან დატოვე ცარიელი.' };
  if (len(liked) > LIMITS.liked) return { error: '„რა მოგეწონა“ ძალიან გრძელია (მაქსიმუმ 1000 სიმბოლო).' };
  if (len(problems) > LIMITS.problems) return { error: '„რა გაფუჭდა“ ძალიან გრძელია (მაქსიმუმ 2000 სიმბოლო).' };
  if (len(ideas) > LIMITS.ideas) return { error: '„რას შეცვლიდი“ ძალიან გრძელია (მაქსიმუმ 1000 სიმბოლო).' };
  if (len(liked) + len(problems) + len(ideas) < REPORT_MIN) return { error: `ანგარიში ძალიან მოკლეა: დაწერე მინიმუმ ${REPORT_MIN} სიმბოლო, რომ დეველოპერს გამოადგეს.` };
  return { args: { pid, p_device: device, p_minutes: minutes, p_liked: liked, p_problems: problems, p_ideas: ideas } };
}

// ბაზის პასუხი (submit_report) წევრის ენაზე.
const ANSWERS = {
  ok: 'ანგარიში გაგზავნილია. წაიკითხავს GGI-ს გუნდი და თამაშის დეველოპერი.',
  updated: 'ანგარიში შესწორდა.',
  unknown: 'ასეთი ტესტი ვერ მოიძებნა. განაახლე გვერდი.',
  closed: 'ტესტი უკვე დახურულია, ანგარიში აღარ მიიღება.',
  locked: 'ანგარიში უკვე შეფასებულია და აღარ იცვლება.',
};
export function answer(code) {
  const ok = code === 'ok' || code === 'updated';
  return { ok, text: (Object.hasOwn(ANSWERS, code) && ANSWERS[code]) || 'ვერ მოხერხდა. სცადე ცოტა ხანში.' };
}

// ── გუნდის ფორმა ────────────────────────────────────────────────────────────
function fields(f, now) {
  const link = text(f.url);
  const focus = text(f.focus);
  const platforms = text(f.platforms);
  if (!isBuildUrl(link)) return { error: 'ბმული უნდა იწყებოდეს https://-ით, ჰარების გარეშე (12-დან 300 სიმბოლომდე).' };
  if (len(focus) < LIMITS.focus[0] || len(focus) > LIMITS.focus[1]) return { error: 'ჩაწერე, რა უნდა შემოწმდეს (10-დან 600 სიმბოლომდე).' };
  if (len(platforms) > LIMITS.platforms) return { error: 'პლატფორმა ძალიან გრძელია (მაქსიმუმ 80 სიმბოლო).' };
  const closes = closesAt(text(f.closes));
  if (closes && !(new Date(closes).getTime() > now)) return { error: 'ვადა მომავალში უნდა იყოს.' };
  return { args: { p_url: link, p_focus: focus, p_platforms: platforms, p_closes_at: closes } };
}

// ახალი ტესტის ფორმა → open_playtest-ის არგუმენტები ან შეცდომა.
export function openArgs(f, now = Date.now()) {
  const game = text(f.game);
  if (!/^[a-z0-9-]{1,80}$/.test(game)) return { error: 'აირჩიე თამაში.' };
  const res = fields(f, now);
  return res.error ? res : { args: { p_game: game, ...res.args } };
}

// ღია ტესტის შესწორება → edit_playtest-ის არგუმენტები ან შეცდომა.
export function editArgs(pid, f, now = Date.now()) {
  const res = fields(f, now);
  return res.error ? res : { args: { pid, ...res.args } };
}

// ── შეჯამება დეველოპერისთვის ────────────────────────────────────────────────
// უბრალო ტექსტი, რომელსაც გუნდი აკოპირებს და დეველოპერს უგზავნის. უარყოფილი ანგარიშები არ შედის.
export function digest(test, reports, gameName = '') {
  const rows = (Array.isArray(reports) ? reports : []).filter((r) => r.status !== 'rejected');
  const out = [
    `${gameName || test?.game_slug || 'თამაში'}: ტესტის ანგარიშები (GGI)`,
    test?.focus ? `რა მოწმდებოდა: ${test.focus}` : null,
    `ანგარიში: ${rows.length}`,
  ].filter(Boolean);
  rows.forEach((r, i) => {
    out.push('', `${i + 1}. ${r.display_name || r.username} (@${r.username}) · ${r.device}${r.minutes ? ` · ${minutesText(r.minutes)}` : ''}`);
    if (r.liked) out.push(`მოეწონა: ${r.liked}`);
    if (r.problems) out.push(`პრობლემები: ${r.problems}`);
    if (r.ideas) out.push(`რას შეცვლიდა: ${r.ideas}`);
  });
  return out.join('\n');
}
