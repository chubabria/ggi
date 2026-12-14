// „გატესტე თამაში“. წესებს ბაზა წყვეტს (supabase/migrations/007_playtests.sql); აქ მხოლოდ ის არის,
// რა წარწერა ჩანდეს, ფორმების შემოწმება გაგზავნამდე და ანგარიშების შეჯამება დეველოპერისთვის.
import { closesAt } from './rewards.js';
import { KA } from '../i18n/ka-default.js';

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

// „1 სთ 30 წთ“ / „1 h 30 min“ (ლექსიკონი: dash.min.*).
export const minutesText = (m, loc = KA) => {
  if (!m) return '';
  const hours = Math.floor(m / 60);
  const rest = m % 60;
  return hours ? loc.t(rest ? 'dash.min.hm' : 'dash.min.h', { h: hours, m: rest }) : loc.t('dash.min.m', { m });
};

// დრო (ბაზიდან) → თბილისის დღე 'YYYY-MM-DD' ფორმის ველისთვის. closesAt-ის შებრუნებული.
export function dayOf(ts) {
  const ms = ts ? new Date(ts).getTime() : NaN;
  return Number.isNaN(ms) ? '' : new Date(ms + 4 * 3600 * 1000).toISOString().slice(0, 10);
}

// ── წევრის ანგარიში ─────────────────────────────────────────────────────────
// ფორმა → submit_report-ის არგუმენტები ან შეცდომა.
// loc = { lang, t } (src/i18n); მის გარეშე ქართულია (ტექსტი იგივეა, რაც აქამდე).
export function reportArgs(pid, f, loc = KA) {
  const device = text(f.device);
  const liked = text(f.liked);
  const problems = text(f.problems);
  const ideas = text(f.ideas);
  const raw = text(f.minutes);
  const minutes = raw === '' ? null : Number(raw);
  if (len(device) < LIMITS.device[0] || len(device) > LIMITS.device[1]) return { error: loc.t('pt.err.device') };
  if (minutes !== null && (!Number.isInteger(minutes) || minutes < LIMITS.minutes[0] || minutes > LIMITS.minutes[1])) return { error: loc.t('pt.err.minutes') };
  if (len(liked) > LIMITS.liked) return { error: loc.t('pt.err.liked') };
  if (len(problems) > LIMITS.problems) return { error: loc.t('pt.err.problems') };
  if (len(ideas) > LIMITS.ideas) return { error: loc.t('pt.err.ideas') };
  if (len(liked) + len(problems) + len(ideas) < REPORT_MIN) return { error: loc.t('pt.err.short', { n: REPORT_MIN }) };
  return { args: { pid, p_device: device, p_minutes: minutes, p_liked: liked, p_problems: problems, p_ideas: ideas } };
}

// ბაზის პასუხი (submit_report) წევრის ენაზე: ლექსიკონის pt.ans.* (ok, updated, unknown, closed, locked).
const ANSWERS = ['ok', 'updated', 'unknown', 'closed', 'locked'];
export function answer(code, loc = KA) {
  const ok = code === 'ok' || code === 'updated';
  return { ok, text: loc.t(ANSWERS.includes(code) ? `pt.ans.${code}` : 'fail.retry') };
}

// ── გუნდის და დეველოპერის ფორმა (ტექსტი: dash.pt.*) ─────────────────────────
function fields(f, now, loc = KA) {
  const link = text(f.url);
  const focus = text(f.focus);
  const platforms = text(f.platforms);
  if (!isBuildUrl(link)) return { error: loc.t('dash.pt.url', { min: LIMITS.url[0], max: LIMITS.url[1] }) };
  if (len(focus) < LIMITS.focus[0] || len(focus) > LIMITS.focus[1]) return { error: loc.t('dash.pt.focus', { min: LIMITS.focus[0], max: LIMITS.focus[1] }) };
  if (len(platforms) > LIMITS.platforms) return { error: loc.t('dash.pt.platforms', { n: LIMITS.platforms }) };
  const closes = closesAt(text(f.closes));
  if (closes && !(new Date(closes).getTime() > now)) return { error: loc.t('dash.pt.closes') };
  return { args: { p_url: link, p_focus: focus, p_platforms: platforms, p_closes_at: closes } };
}

// ახალი ტესტის ფორმა → open_playtest-ის არგუმენტები ან შეცდომა.
export function openArgs(f, now = Date.now(), loc = KA) {
  const game = text(f.game);
  if (!/^[a-z0-9-]{1,80}$/.test(game)) return { error: loc.t('dash.pt.game') };
  const res = fields(f, now, loc);
  return res.error ? res : { args: { p_game: game, ...res.args } };
}

// ღია ტესტის შესწორება → edit_playtest-ის არგუმენტები ან შეცდომა.
export function editArgs(pid, f, now = Date.now(), loc = KA) {
  const res = fields(f, now, loc);
  return res.error ? res : { args: { pid, ...res.args } };
}

// ── შეჯამება დეველოპერისთვის ────────────────────────────────────────────────
// უბრალო ტექსტი, რომელსაც გუნდი აკოპირებს და დეველოპერს უგზავნის. უარყოფილი ანგარიშები არ შედის.
export function digest(test, reports, gameName = '', loc = KA) {
  const t = loc.t;
  const rows = (Array.isArray(reports) ? reports : []).filter((r) => r.status !== 'rejected');
  const out = [
    t('dash.dg.title', { game: gameName || test?.game_slug || t('dash.dg.game') }),
    test?.focus ? t('dash.dg.focus', { text: test.focus }) : null,
    t('dash.dg.count', { n: rows.length }),
  ].filter(Boolean);
  rows.forEach((r, i) => {
    out.push('', `${i + 1}. ${r.display_name || r.username} (@${r.username}) · ${r.device}${r.minutes ? ` · ${minutesText(r.minutes, loc)}` : ''}`);
    if (r.liked) out.push(t('dash.dg.liked', { text: r.liked }));
    if (r.problems) out.push(t('dash.dg.problems', { text: r.problems }));
    if (r.ideas) out.push(t('dash.dg.ideas', { text: r.ideas }));
  });
  return out.join('\n');
}
