// მხარდაჭერის ზოლი საიტის თავსა და ბოლოში: რა მიზანზე გროვდება, რამდენია და რამდენი დრო დარჩა.
// სუფთა ფუნქციები: აწყობისას ითვლის ციფრებს, ბრაუზერში კი მხოლოდ თარიღს ანახლებს (საიტი სტატიკურია და
// „დარჩა N დღე“ სხვაგვარად დაძველდებოდა). ფერი პროცენტს მიჰყვება: 30%-მდე წითელი, 70%-მდე ყვითელი, მერე მწვანე.
// ტექსტი ლექსიკონიდანაა (don.*): ბოლო არგუმენტი loc = { lang, t } (იხ. src/i18n/ka-default.js); მის გარეშე ქართულია.
import { KA } from '../i18n/ka-default.js';
import { localized } from '../i18n/core.js';

export const ZONE_MARKS = [30, 70];

export function zone(pct, loc = KA) {
  const p = Number(pct) || 0;
  if (p < ZONE_MARKS[0]) return { key: 'low', status: loc.t('don.status.low') };
  if (p < ZONE_MARKS[1]) return { key: 'mid', status: loc.t('don.status.mid') };
  return { key: 'high', status: loc.t(p >= 100 ? 'don.status.done' : 'don.status.high') };
}

// მოკლე თანხა ზოლისთვის: „$9“, „€15“, „120 ₾“. თეთრები მხოლოდ მაშინ ჩანს, როცა არის.
const SIGN = { USD: '$', EUR: '€', GEL: '₾' };
export function shortMoney(amount, currency) {
  const n = Number(amount) || 0;
  const text = (Math.round(n * 100) / 100).toLocaleString('en-US', { maximumFractionDigits: 2 }).replace(/,/g, ' ');
  if (currency === 'USD' || currency === 'EUR') return `${SIGN[currency]}${text}`;
  return `${text} ${SIGN[currency] || currency || ''}`.trim();
}

const isDay = (d) => typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d) && !Number.isNaN(Date.parse(`${d}T00:00:00Z`));
// დღევანდელი თარიღი თბილისის დროით (YYYY-MM-DD).
export const tbilisiDay = (now = new Date()) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Tbilisi' }).format(now);
// თვის ბოლო დღე: ყოველთვიური მიზნის ვადა.
export function monthEnd(day) {
  if (!isDay(day)) return null;
  const [y, m] = day.split('-').map(Number);
  return new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
}
export function daysBetween(from, to) {
  if (!isDay(from) || !isDay(to)) return null;
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 864e5);
}

// „31 დეკემბრამდე“: თვის სახელი ვითარებით ბრუნვაში (ეს ქართული გრამატიკაა, ამიტომ აქაა და არა ლექსიკონში).
// სხვა ენაზე: don.until თარიღით („until 31 December“).
const UNTIL = ['იანვრამდე', 'თებერვლამდე', 'მარტამდე', 'აპრილამდე', 'მაისამდე', 'ივნისამდე', 'ივლისამდე', 'აგვისტომდე', 'სექტემბრამდე', 'ოქტომბრამდე', 'ნოემბრამდე', 'დეკემბრამდე'];
export function untilLabel(day, loc = KA) {
  if (!isDay(day)) return '';
  const [, m, d] = day.split('-').map(Number);
  if (loc.lang === 'ka') return loc.t('don.until', { date: `${d} ${UNTIL[m - 1]}` });
  const date = new Intl.DateTimeFormat(loc.lang === 'en' ? 'en-GB' : loc.lang, { day: 'numeric', month: 'long', timeZone: 'UTC' }).format(new Date(`${day}T00:00:00Z`));
  return loc.t('don.until', { date });
}
export function leftLabel(days, loc = KA) {
  if (days == null || days < 0) return '';
  return days === 0 ? loc.t('don.lastDay') : loc.t('don.left', { n: days });
}

// ვადა: ყოველთვიურ მიზანს თვის ბოლო, ერთჯერადს თავისი თარიღი (თუ აქვს). გასულ ვადას არ ვაჩვენებთ.
export function deadlineOf(goal, today, loc = KA) {
  const day = goal?.type === 'recurring' ? monthEnd(today) : isDay(goal?.deadline) ? goal.deadline : null;
  if (!day) return null;
  const days = daysBetween(today, day);
  return days == null || days < 0 ? null : { day, until: untilLabel(day, loc), left: leftLabel(days, loc) };
}

// მიზნის ბარათის ხაზი სტატუსის გვერდით: „31 დეკემბრამდე · დარჩა 21 დღე“. when = deadlineOf-ის შედეგი.
export function goalWhen(when, done = false, loc = KA) {
  if (done) return loc.t('don.done');
  if (!when || !when.until) return loc.t('don.noDeadline');
  return [when.until, when.left].filter(Boolean).join(' · ');
}

// ზოლის სახელი ეკრანის წამკითხველისთვის: ვადა ბრაუზერში ახლდება, ამიტომ ცალკე ემატება.
export const ariaOf = (base, when, loc = KA) => (when
  ? loc.t('don.ariaDeadline', { base, until: when.until, left: when.left })
  : loc.t('don.ariaNoDeadline', { base }));

// მიზნის სახელი ენის მიხედვით: titleEn (თუ არის) ინგლისურ გვერდზე, სხვაგან title.
export const goalTitle = (goal, lang = 'ka') => localized(goal, 'title', lang);

// ყველაფერი, რაც ზოლს სჭირდება. goal: src/data/goals.json-ის ჩანაწერი; progress: { raised, pct }.
export function donationView(goal, progress, today = tbilisiDay(), loc = KA) {
  if (!goal || !(Number(goal.target) > 0)) return null;
  const pct = Math.max(0, Math.min(100, Math.round(Number(progress?.pct) || 0)));
  const z = zone(pct, loc);
  const done = pct >= 100;
  const when = done ? null : deadlineOf(goal, today, loc);
  const raised = shortMoney(progress?.raised, goal.currency);
  const target = shortMoney(goal.target, goal.currency);
  const title = goalTitle(goal, loc.lang);
  const ariaBase = loc.t('don.aria', { title, raised, target, pct });
  return {
    title, raised, target, pct, zone: z.key, status: z.status, done,
    recurring: goal.type === 'recurring', deadline: when?.day || null,
    until: done ? loc.t('don.done') : when?.until || '', left: when?.left || '',
    ariaBase, aria: ariaOf(ariaBase, when, loc),
  };
}
