// ქართული თარიღი, რიცხვი და ანბანური დალაგება, ბრაუზერის ენის მონაცემების გარეშე.
// Chrome-სა და Edge-ს კომპიუტერზე ქართული („ka“) არ აქვთ: toLocaleDateString('ka-GE') იქ ინგლისურს აბრუნებს
// („December 9, 2026“), აწყობისას კი (Node) ქართულს. ამიტომ ფორმატს თვითონ ვწერთ და ყველგან ერთნაირია.
// წესი: კოდში toLocale…('ka…') და Intl…('ka…') არ გამოიყენება (tests/unit/ka.test.js ამოწმებს).

export const MONTHS = ['იანვარი', 'თებერვალი', 'მარტი', 'აპრილი', 'მაისი', 'ივნისი', 'ივლისი', 'აგვისტო', 'სექტემბერი', 'ოქტომბერი', 'ნოემბერი', 'დეკემბერი'];
export const MONTHS_SHORT = ['იან', 'თებ', 'მარ', 'აპრ', 'მაი', 'ივნ', 'ივლ', 'აგვ', 'სექ', 'ოქტ', 'ნოე', 'დეკ'];

const valid = (d) => {
  const date = d instanceof Date ? d : new Date(d);
  return Number.isNaN(date.getTime()) ? null : date;
};
const two = (n) => String(n).padStart(2, '0');

// „9 დეკემბერი, 2026“. utc: true, როცა მხოლოდ დღეა ცნობილი („2026-12-09“) და სასაათო სარტყელმა არ უნდა გადაწიოს.
export function kaDate(d, { utc = false } = {}) {
  const date = valid(d);
  if (!date) return '';
  const [y, m, day] = utc ? [date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()] : [date.getFullYear(), date.getMonth(), date.getDate()];
  return `${day} ${MONTHS[m]}, ${y}`;
}

// დღე საქართველოს დროით (UTC+4, ზაფხულის დრო არ არის), სადაც არ უნდა აეწყოს ან გაიხსნას გვერდი.
// საიტი GitHub-ზე UTC-ით ეწყობა: 9 დეკემბერს 20:40 UTC-ზე გამოქვეყნებულ ამბავს „9 დეკემბერი“ ეწერებოდა,
// თუმცა საქართველოში უკვე 10 იყო. მხოლოდ დღე („2026-12-09“, ანუ UTC შუაღამე) იმავე დღედ რჩება.
export function kaDay(d) {
  const date = valid(d);
  return date ? kaDate(new Date(date.getTime() + 4 * 3600e3), { utc: true }) : '';
}

// იგივე საქართველოს დროით, ნაწილებად: key „2026-12-10“ (დღეებად დასაჯგუფებლად), day „10 დეკემბერი“ (წლის გარეშე),
// time „00:40“. მხოლოდ დღეს („2026-12-09“) საათი არ აქვს: time ცარიელია.
export function kaParts(d) {
  const date = valid(d);
  if (!date) return { key: '', day: '', time: '' };
  const t = new Date(date.getTime() + 4 * 3600e3);
  const dateOnly = typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d.trim());
  return {
    key: t.toISOString().slice(0, 10),
    day: `${t.getUTCDate()} ${MONTHS[t.getUTCMonth()]}`,
    time: dateOnly ? '' : `${two(t.getUTCHours())}:${two(t.getUTCMinutes())}`,
  };
}

// „9 დეკ. 2026, 15:04“, მნახველის ადგილობრივი დროით.
export function kaDateTime(d) {
  const date = valid(d);
  if (!date) return '';
  return `${date.getDate()} ${MONTHS_SHORT[date.getMonth()]}. ${date.getFullYear()}, ${two(date.getHours())}:${two(date.getMinutes())}`;
}

// „1 234 567,89“: ათასები უწყვეტი ჰარით (ხუთნიშნადან), წილადი მძიმით; ზედმეტი ნულები არ იწერება.
export function kaNumber(n, maxFraction = 2) {
  const num = Number(n);
  if (!Number.isFinite(num)) return '';
  const [int, frac = ''] = Math.abs(num).toFixed(maxFraction).split('.');
  const cut = frac.replace(/0+$/, '');
  const grouped = int.length > 4 ? int.replace(/\B(?=(\d{3})+$)/g, ' ') : int;
  const text = cut ? `${grouped},${cut}` : grouped;
  return num < 0 && /[1-9]/.test(text) ? `-${text}` : text;
}

// ანბანით: ჯერ ციფრით დაწყებული, მერე ქართული, მერე ლათინური; რეგისტრი და მახვილები არ ითვლება.
const rank = (s) => (/^[Ⴀ-ჿᲐ-Ჿ]/.test(s) ? 1 : /^\p{L}/u.test(s) ? 2 : 0);
export function kaCompare(a, b) {
  const x = String(a ?? '').trim(); const y = String(b ?? '').trim();
  return rank(x) - rank(y) || x.localeCompare(y, 'en', { sensitivity: 'base', numeric: true }) || x.localeCompare(y, 'en');
}
