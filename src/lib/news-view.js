// სიახლეების გვერდების წარმოდგენა: თემის სახელი და ფერი, გამოსვლის მოკლე ხაზი, საკითხავი დრო.
// მონაცემი src/content/news-იდან მოდის; აქ მხოლოდ ის არის, როგორ ჩანს.
import { kaParts } from './ka.js';
import { KA } from '../i18n/ka-default.js';
import { dayParts } from '../i18n/format.js';

// label = ნიშანი ამბავზე, tab = ჩანართის სახელი, color = წერტილი, ink = ტექსტი მუქ ფონზე.
export const TOPICS = {
  georgia: { label: 'ქართული', tab: 'ქართული', color: '#E5202E', ink: '#FF8A90' },
  world: { label: 'მსოფლიო', tab: 'მსოფლიო', color: '#3B82F6', ink: '#8AB8FF' },
  release: { label: 'გამოსვლა', tab: 'გამოსვლები', color: '#22C57A', ink: '#6FE3A8' },
  piracy: { label: 'პირატობა', tab: 'პირატობა', color: '#D28E05', ink: '#E3B866' },
};
export const topicOf = (key) => (Object.hasOwn(TOPICS, key) ? TOPICS[key] : TOPICS.georgia);
// თემის სახელი ლექსიკონიდან (topic.*), ფერები TOPICS-იდან.
export const topicLabel = (key, loc = KA) => loc.t(`topic.${Object.hasOwn(TOPICS, key) ? key : 'georgia'}`);

// რამდენი ამბავი ჩანს სიაში, სანამ „მეტის ჩვენებას“ დააჭერენ; რამდენი გამოსვლა და ქართული ამბავია გვერდით ბლოკებში.
export const LIST_LIMIT = 7;
export const RELEASES_SHOWN = 6;
export const GEO_SHOWN = 2;
export const LATEST_SHOWN = 5;
// მთავარ გვერდზე: რამდენი ამბავი და რამდენი თამაში.
export const HOME_NEWS = 5;
export const HOME_GAMES = 4;

// ამბის ქვედა ხაზი: „· წყარო · 00:40 · AI გადმოცემა“ (რაც არ არის, გამოტოვებულია).
// loc = { lang, t } (src/i18n); მის გარეშე ქართულია.
export function metaLine({ sourceName, date, ai } = {}, loc = KA) {
  return [ai && sourceName, date != null && kaParts(date).time, ai && loc.t('news.ai')].filter(Boolean).map((x) => `· ${x}`).join(' ');
}

// როდის გამოქვეყნდა, მთავარი გვერდის სიისთვის: დღეს მხოლოდ საათი, გუშინ „გუშინ, 21:51“, უფრო ადრე „8 დეკემბერი, 18:19“.
// parts = kaParts(date), today = დღევანდელი დღე საქართველოს დროით ('2026-12-10'). ბრაუზერშიც ეს ითვლება, რომ არ დაძველდეს.
// loc = { lang, t } (src/i18n); მის გარეშე ქართულია. day ენის მიხედვით უკვე დაწერილია (dayParts src/i18n/format.js-ში).
export function whenLabel(parts, today, loc = KA) {
  const { key = '', day = '', time = '' } = parts || {};
  const at = (d) => Date.parse(`${d}T00:00:00Z`);
  const diff = key && today ? Math.round((at(today) - at(key)) / 864e5) : NaN;
  if (diff === 0 && time) return time;
  if (diff === 1) return time ? loc.t('when.yesterday', { time }) : loc.t('when.yesterdayDay');
  return [day, time].filter(Boolean).join(', ');
}

// გვერდითი ბლოკი „ახალი გამოსვლები Steam-ზე“: კალენდრის მონაცემიდან (src/data/releases.json) უკვე გამოსული
// თამაშები, ახლიდან ძველისკენ. sub = „10 დეკემბერი · $7.64“. არასწორი ჩანაწერი გამოტოვებულია.
// lang: დღის სახელის ენა („10 December“).
export function recentReleases(list, n = RELEASES_SHOWN, lang = 'ka') {
  return (Array.isArray(list) ? list : [])
    .filter((e) => e && e.released && typeof e.name === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(e.date || ''))
    .sort((a, b) => b.date.localeCompare(a.date) || a.name.localeCompare(b.name))
    .slice(0, n)
    .map((e) => ({ id: e.id, name: e.name, url: e.url, image: e.image || '', sub: [(lang === 'ka' ? kaParts(e.date) : dayParts(e.date, lang)).day, e.price].filter(Boolean).join(' · ') }));
}

// „N წუთის საკითხავი“: წუთში 200 სიტყვა, არანაკლებ 1 წუთისა.
export function readMinutes(text) {
  const words = String(text || '').trim().split(/\s+/).filter(Boolean).length;
  return Math.max(1, Math.round(words / 200));
}

// წინა და შემდეგი ამბავი ამ ამბის მიმართ (სია ახლიდან ძველისკენაა): newer = უფრო ახალი, older = უფრო ძველი.
export function neighbours(posts, id) {
  const list = Array.isArray(posts) ? posts : [];
  const i = list.findIndex((p) => p?.id === id);
  if (i < 0) return { newer: null, older: null };
  return { newer: list[i - 1] || null, older: list[i + 1] || null };
}
