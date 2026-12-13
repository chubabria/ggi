// თარიღი და რიცხვი ენის მიხედვით. ქართული: src/lib/ka.js (საკუთარი ფორმატი; ბრაუზერის „ka“-ზე არ ვეყრდნობით).
// ინგლისური: Intl en-GB („9 December 2026“, „1,234.5“). ლექსიკონს არ ტვირთავს, ამიტომ ბრაუზერის სკრიპტებსაც შეუძლიათ.
// ახალი ენა = INTL-ში ერთი ხაზი (ან საკუთარი ფორმატი, როგორც ქართულს აქვს).
import { kaDate, kaDay, kaParts, kaNumber } from '../lib/ka.js';

export const INTL = { en: 'en-GB' };
const TZ = 'Asia/Tbilisi'; // თარიღი ყველგან საქართველოს დროითაა (იხ. kaDay)

const valid = (d) => {
  const date = d instanceof Date ? d : new Date(d);
  return Number.isNaN(date.getTime()) ? null : date;
};
const intl = (lang) => INTL[lang] || INTL.en;

// „9 დეკემბერი, 2026“ / „9 December 2026“. utc: მხოლოდ დღეა ცნობილი და სასაათო სარტყელმა არ უნდა გადაწიოს.
export function formatDate(d, lang = 'ka', { utc = false } = {}) {
  if (lang === 'ka') return kaDate(d, { utc });
  const date = valid(d);
  if (!date) return '';
  return new Intl.DateTimeFormat(intl(lang), { day: 'numeric', month: 'long', year: 'numeric', ...(utc ? { timeZone: 'UTC' } : {}) }).format(date);
}

// დღე საქართველოს დროით (იხ. kaDay).
export function formatDay(d, lang = 'ka') {
  if (lang === 'ka') return kaDay(d);
  const date = valid(d);
  return date ? new Intl.DateTimeFormat(intl(lang), { day: 'numeric', month: 'long', year: 'numeric', timeZone: TZ }).format(date) : '';
}

// ნაწილებად, საქართველოს დროით: key „2026-12-10“, day „10 December“ (წლის გარეშე), time „00:40“ (მხოლოდ დღეს საათი არ აქვს).
export function dayParts(d, lang = 'ka') {
  const parts = kaParts(d);
  if (lang === 'ka' || !parts.key) return parts;
  const day = new Intl.DateTimeFormat(intl(lang), { day: 'numeric', month: 'long', timeZone: 'UTC' }).format(new Date(`${parts.key}T00:00:00Z`));
  return { ...parts, day };
}

// „1 234 567,89“ / „1,234,567.89“.
export function formatNumber(n, lang = 'ka', maxFraction = 2) {
  if (lang === 'ka') return kaNumber(n, maxFraction);
  const num = Number(n);
  return Number.isFinite(num) ? new Intl.NumberFormat(intl(lang), { maximumFractionDigits: maxFraction }).format(num) : '';
}
