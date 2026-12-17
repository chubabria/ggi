// პროფილის „საიდან მოვიდა ქულები“ (დაფა Profile.dc.html). ფორმულა იგივეა, რაც profile_stats ხედსა და private_points-ში.
// ყველასთვის ჩანს: რევიუები და „სასარგებლოა“ (profile_stats), გუნდის დარიცხული ქულა (point_awards, საჯაროა).
// მხოლოდ საკუთარ პროფილზე: აქტივობა, დადასტურებული თამაშები, მოწვევა, ტესტირება (ბაზა სხვისას არ აჩვენებს).
// რაც ცალკე ვერ წავიკითხეთ, ჯამიდან დარჩენილია: საკუთარზე ეს პოსტების მოწონებებია (მათი ჯამი ცალკე არსად იკითხება),
// სხვისაზე ან რომელიმე წყაროს შეცდომისას — „სხვა“. null = არ ვიცით, 0 = ვიცით, რომ არ არის.
// ტექსტი ლექსიკონიდანაა (psrc.*): ბოლო არგუმენტი loc = { lang, t } (src/i18n); მის გარეშე ქართულია.
import { POINTS } from './levels.js';
import { KA } from '../i18n/ka-default.js';

const n = (v) => (Number.isFinite(v) ? v : null);

export function pointSources({ total, reviews, helpful, awards, activity = null, claims = null, invites = null, tests = null }, loc = KA) {
  const t = loc.t;
  const rows = [];
  const add = (key, label, how, pts) => rows.push({ key, label, how, pts });
  const count = (key, label, k, each) => { if (n(k) !== null) add(key, label, `${k} × ${each}`, k * each); };

  count('reviews', t('psrc.reviews'), n(reviews) ?? 0, POINTS.review);
  count('helpful', t('psrc.helpful'), n(helpful) ?? 0, POINTS.helpful);
  count('tests', t('psrc.tests'), n(tests), POINTS.test);
  count('claims', t('psrc.claims'), n(claims), POINTS.claim);
  count('invites', t('psrc.invites'), n(invites), POINTS.invite);
  if (n(activity) !== null) add('activity', t('psrc.activity'), t('psrc.activityHow'), activity);
  if (n(awards) !== null) add('awards', t('psrc.awards'), t('psrc.awardsHow'), awards);

  const known = rows.reduce((s, r) => s + r.pts, 0);
  const rest = (n(total) ?? 0) - known;
  const allKnown = [activity, claims, invites, tests, awards].every((v) => n(v) !== null);
  if (rest > 0) {
    if (allKnown) add('likes', t('psrc.likes'), `${rest} × ${POINTS.like}`, rest);
    else add('other', t('psrc.other'), t('psrc.otherHow'), rest);
  }

  const shown = rows.filter((r) => r.pts !== 0).sort((a, b) => b.pts - a.pts);
  const top = Math.max(1, ...shown.map((r) => Math.abs(r.pts)));
  return shown.map((r) => ({ ...r, text: r.pts > 0 ? `+${r.pts}` : `−${Math.abs(r.pts)}`, width: Math.max(3, Math.round((Math.abs(r.pts) / top) * 100)) }));
}
