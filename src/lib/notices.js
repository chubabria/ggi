// შეტყობინებების გვერდის (/notifications/) წმინდა ლოგიკა: ჩანაწერი → სათაური, ტექსტი, ბმული, დრო და ფერი.
// წარწერას noticeText (publishers.js) წერს; აქ მხოლოდ ის ემატება, რაც გვერდს სჭირდება. დაფა: NotifyMobile.
import { noticeText, todayTbilisi } from './publishers.js';
import { kaParts } from './ka.js';
import { addDays } from './pub-cabinet.js';

// რამდენი ხნის წინ, საქართველოს დროით: „ახლახან“, „5 წუთის წინ“, „დღეს, 11:40“, „გუშინ, 18:05“, „3 დეკემბერი“.
export function whenText(ts, now = Date.now()) {
  const ms = new Date(ts).getTime();
  if (Number.isNaN(ms)) return '';
  const min = Math.floor((now - ms) / 60000);
  if (min >= 0 && min < 1) return 'ახლახან';
  if (min >= 1 && min < 60) return `${min} წუთის წინ`;
  const p = kaParts(new Date(ms));
  const today = todayTbilisi(now);
  if (p.key === today) return `დღეს, ${p.time}`;
  if (p.key === addDays(today, -1)) return `გუშინ, ${p.time}`;
  return p.key.slice(0, 4) === today.slice(0, 4) ? p.day : `${p.day}, ${p.key.slice(0, 4)}`;
}

// ფერი (წერტილი სათაურთან): good — დაინტერესდა / დამტკიცდა / რევიუ ისევ ჩანს, info — მეტი ინფო / ახალი მიმღები,
// warn — დაბრუნდა შენიშვნით / რევიუ დაიმალა, bad — არ მერგება, read — წაკითხული (ნაცრისფერი).
export function noticeTone(n) {
  if (n?.read_at) return 'read';
  const d = n?.data || {};
  if (n?.kind === 'pitch_answer') return d.answer === 'interested' ? 'good' : d.answer === 'more_info' ? 'info' : 'bad';
  if (n?.kind === 'pitch_approved' || n?.kind === 'review_restored') return 'good';
  if (n?.kind === 'pitch_returned' || n?.kind === 'review_hidden') return 'warn';
  return 'info';
}

// გამომცემლის პასუხი იხსნება პასუხების გვერდზე, რევიუს ამბავი თამაშის გვერდზე, დანარჩენი დეველოპერის კაბინეტში.
export function noticeView(n, { games = {}, devUrl = '/dev/', repliesUrl = '/dev/replies/', gamesUrl = '/games/', now = Date.now() } = {}) {
  const { title, text, href } = noticeText(n, { games, gamesUrl, devUrl: n?.kind === 'pitch_answer' ? repliesUrl : devUrl });
  return { id: n?.id, title, text, href, when: whenText(n?.created_at, now), unread: !n?.read_at, tone: noticeTone(n) };
}

// „ნახე საკონტაქტო“ ჩანს, როცა რომელიმე გამომცემელი დაინტერესდა (საკონტაქტო მხოლოდ მაშინ იხსნება).
export const hasContacts = (list) => (Array.isArray(list) ? list : []).some((n) => n?.kind === 'pitch_answer' && n?.data?.answer === 'interested');
export const unreadIds = (list) => (Array.isArray(list) ? list : []).filter((n) => n && !n.read_at && n.id != null).map((n) => n.id);
