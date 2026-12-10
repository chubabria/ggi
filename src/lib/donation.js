// მხარდაჭერის ზოლი საიტის თავსა და ბოლოში: რა მიზანზე გროვდება, რამდენია და რამდენი დრო დარჩა.
// სუფთა ფუნქციები: აწყობისას ითვლის ციფრებს, ბრაუზერში კი მხოლოდ თარიღს ანახლებს (საიტი სტატიკურია და
// „დარჩა N დღე“ სხვაგვარად დაძველდებოდა). ფერი პროცენტს მიჰყვება: 30%-მდე წითელი, 70%-მდე ყვითელი, მერე მწვანე.

export const ZONE_MARKS = [30, 70];

export function zone(pct) {
  const p = Number(pct) || 0;
  if (p < ZONE_MARKS[0]) return { key: 'low', status: 'სჭირდება მხარდაჭერა' };
  if (p < ZONE_MARKS[1]) return { key: 'mid', status: 'შეგროვება მიმდინარეობს' };
  return { key: 'high', status: p >= 100 ? 'შეგროვდა, მადლობა!' : 'თითქმის შევსებულია' };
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

// „31 დეკემბრამდე“: თვის სახელი ვითარებით ბრუნვაში.
const UNTIL = ['იანვრამდე', 'თებერვლამდე', 'მარტამდე', 'აპრილამდე', 'მაისამდე', 'ივნისამდე', 'ივლისამდე', 'აგვისტომდე', 'სექტემბრამდე', 'ოქტომბრამდე', 'ნოემბრამდე', 'დეკემბრამდე'];
export function untilLabel(day) {
  if (!isDay(day)) return '';
  const [, m, d] = day.split('-').map(Number);
  return `${d} ${UNTIL[m - 1]}`;
}
export function leftLabel(days) {
  if (days == null || days < 0) return '';
  return days === 0 ? 'ბოლო დღეა' : `დარჩა ${days} დღე`;
}

// ვადა: ყოველთვიურ მიზანს თვის ბოლო, ერთჯერადს თავისი თარიღი (თუ აქვს). გასულ ვადას არ ვაჩვენებთ.
export function deadlineOf(goal, today) {
  const day = goal?.type === 'recurring' ? monthEnd(today) : isDay(goal?.deadline) ? goal.deadline : null;
  if (!day) return null;
  const days = daysBetween(today, day);
  return days == null || days < 0 ? null : { day, until: untilLabel(day), left: leftLabel(days) };
}

// მიზნის ბარათის ხაზი სტატუსის გვერდით: „31 დეკემბრამდე · დარჩა 21 დღე“. when = deadlineOf-ის შედეგი.
export function goalWhen(when, done = false) {
  if (done) return 'მიზანი შესრულდა';
  if (!when || !when.until) return 'ვადა ჯერ არ არის დანიშნული';
  return [when.until, when.left].filter(Boolean).join(' · ');
}

// ზოლის სახელი ეკრანის წამკითხველისთვის: ვადა ბრაუზერში ახლდება, ამიტომ ცალკე ემატება.
export const ariaOf = (base, when) => `${base}${when ? `, ვადა ${when.until}, ${when.left}` : ''}. შემოწირე`;

// ყველაფერი, რაც ზოლს სჭირდება. goal: src/data/goals.json-ის ჩანაწერი; progress: { raised, pct }.
export function donationView(goal, progress, today = tbilisiDay()) {
  if (!goal || !(Number(goal.target) > 0)) return null;
  const pct = Math.max(0, Math.min(100, Math.round(Number(progress?.pct) || 0)));
  const z = zone(pct);
  const done = pct >= 100;
  const when = done ? null : deadlineOf(goal, today);
  const raised = shortMoney(progress?.raised, goal.currency);
  const target = shortMoney(goal.target, goal.currency);
  const ariaBase = `მხარდაჭერა: ${goal.title}, შეგროვდა ${raised} / ${target} (${pct}%)`;
  return {
    title: goal.title, raised, target, pct, zone: z.key, status: z.status, done,
    recurring: goal.type === 'recurring', deadline: when?.day || null,
    until: done ? 'მიზანი შესრულდა' : when?.until || '', left: when?.left || '',
    ariaBase, aria: ariaOf(ariaBase, when),
  };
}
