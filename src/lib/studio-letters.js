// კითხვა სტუდიას: „ეს თამაშები თქვენია?“. ერთი ტექსტი ყველა პლატფორმისთვის; {link} პასუხის ბმულით იცვლება.
// იყენებს ადმინის გვერდი (/admin/games/), მეილის სკრიპტი (scripts/studio-letters.mjs) და მკვლევრის შემოწმება (scripts/research-games.mjs).
export const LETTER_LIMITS = { subjectMin: 3, subject: 150, bodyMin: 20, body: 4000 };
export const REMIND_AFTER = 7 * 24 * 60 * 60 * 1000;

// სად შეიძლება მიწერა. მეილს GGI აგზავნის ადმინის დაჭერით; დანარჩენზე ტექსტი კოპირდება, გვერდი იხსნება და გაგზავნას ადამიანი აჭერს:
// ამ პლატფორმებზე ავტომატურმა შეტყობინებამ შეიძლება ანგარიში დაბლოკოს. hosts: რომელი მისამართი ითვლება ამ არხად.
export const CHANNELS = {
  email: { name: 'ელფოსტა' },
  discord: { name: 'Discord', hosts: ['discord.gg', 'discord.com'] },
  facebook: { name: 'Facebook', hosts: ['facebook.com', 'm.me', 'fb.com'] },
  linkedin: { name: 'LinkedIn', hosts: ['linkedin.com'] },
  instagram: { name: 'Instagram', hosts: ['instagram.com'] },
  telegram: { name: 'Telegram', hosts: ['t.me', 'telegram.me'] },
  x: { name: 'X', hosts: ['x.com', 'twitter.com'] },
  form: { name: 'საიტის ფორმა' },
};
export const isEmail = (v) => typeof v === 'string' && v.length <= 200 && /^[a-z0-9._%+-]+@[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}$/i.test(v);
export function channelOk(c) {
  if (!c || !Object.hasOwn(CHANNELS, c.kind)) return false;
  if (c.kind === 'email') return isEmail(c.value);
  let u;
  try { u = new URL(c.value); } catch { return false; }
  if (u.protocol !== 'https:') return false;
  const hosts = CHANNELS[c.kind].hosts;
  const host = u.hostname.toLowerCase().replace(/^www\./, '');
  return !hosts || hosts.some((x) => host === x || host.endsWith(`.${x}`));
}

export const answerPath = (lang) => (lang === 'en' ? '/en/studio-answer/' : '/studio-answer/');
export function answerLink(site, token, lang) {
  return `${String(site || '').replace(/\/+$/, '')}${answerPath(lang)}?t=${token}`;
}
export const fillLink = (body, link) => String(body ?? '').replaceAll('{link}', link);

export function letterProblems({ subject, body, lang } = {}) {
  const p = [];
  const s = String(subject ?? '').trim();
  const b = String(body ?? '').trim();
  if (!['ka', 'en'].includes(lang)) p.push('ენა უნდა იყოს ka ან en');
  if (s.length < LETTER_LIMITS.subjectMin || s.length > LETTER_LIMITS.subject || /\p{Cc}/u.test(s)) p.push(`თემა: ${LETTER_LIMITS.subjectMin}-${LETTER_LIMITS.subject} სიმბოლო, ერთ ხაზად`);
  if (b.length < LETTER_LIMITS.bodyMin || b.length > LETTER_LIMITS.body) p.push(`წერილი: ${LETTER_LIMITS.bodyMin}-${LETTER_LIMITS.body} სიმბოლო`);
  if (!b.includes('{link}')) p.push('წერილში {link} უნდა ეწეროს: იქ პასუხის ბმული ჩაჯდება');
  return p;
}

// სად დგას წერილი: ადმინის გვერდის წარწერა და რა ღილაკი ჩანს მეილთან. letter: ბაზის letter_json ან null.
export function mailState(letter, now = Date.now()) {
  if (!letter) return { state: 'new', button: 'გაგზავნე' };
  if (letter.answered_at) return { state: 'answered', button: null };
  if (letter.email_state === 'queued') return { state: 'queued', button: null };
  if (letter.email_state === 'failed') return { state: 'failed', button: letter.first_sent_at ? 'შეახსენე' : 'სცადე თავიდან' };
  if (!letter.first_sent_at) return { state: 'new', button: 'გაგზავნე' };
  if (letter.reminded_at) return { state: 'reminded', button: null };
  return now - Date.parse(letter.first_sent_at) >= REMIND_AFTER ? { state: 'remind', button: 'შეახსენე' } : { state: 'sent', button: null };
}

// მეილის ვერსია: ტექსტი და უბრალო HTML (ბმული დასაჭერია). ტექსტი ყოველთვის escape-დება.
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
export function letterMail(letter, site) {
  const link = answerLink(site, letter.token, letter.lang);
  const again = letter.kind === 'reminder';
  const lead = again ? (letter.lang === 'en' ? 'A short reminder about our earlier question:\n\n' : 'შეგახსენებთ ჩვენს წინა კითხვას:\n\n') : '';
  const text = lead + fillLink(letter.body, link);
  const html = `<div style="font:16px/1.6 Arial,sans-serif;color:#111;max-width:600px">${text.split(/\n{2,}/).map((p) => `<p>${esc(p).replace(/\n/g, '<br>').replaceAll(esc(link), `<a href="${esc(link)}">${esc(link)}</a>`)}</p>`).join('')}</div>`;
  return { subject: `${again ? (letter.lang === 'en' ? 'Reminder: ' : 'შეხსენება: ') : ''}${letter.subject}`, text, html };
}

// სტუდიის პასუხის გვერდი (src/views/StudioAnswer.astro): [ქართული, ინგლისური].
export const STUDIO_ANSWER_T = {
  title: ['ეს თამაშები თქვენია?', 'Are these games yours?'],
  desc: ['სტუდიის პასუხი GGI-ის კითხვაზე: რომელი თამაშებია თქვენი. ანგარიში არ არის საჭირო.', 'A studio’s answer to a question from GGI: which of these games are yours. No account needed.'],
  loading: ['იტვირთება…', 'Loading…'],
  question: ['„{dev}“ თქვენი სახელია?', 'Is “{dev}” your name?'],
  lead: ['კითხვა {studio}-ს ეკუთვნის. მაღაზიაში ამ სახელით {n} თამაში ვიპოვეთ და გვინდა ვიცოდეთ, რომელი დავამატოთ თქვენს გვერდზე.', 'This question is for {studio}. We found {n} games under this name in the store and would like to know which ones to add to your page.'],
  leadOne: ['კითხვა {studio}-ს ეკუთვნის. მაღაზიაში ამ სახელით ერთი თამაში ვიპოვეთ და გვინდა ვიცოდეთ, დავამატოთ თუ არა თქვენს გვერდზე.', 'This question is for {studio}. We found one game under this name in the store and would like to know whether to add it to your page.'],
  choose: ['აირჩიეთ პასუხი', 'Choose an answer'],
  all: ['კი, ყველა ჩვენია', 'Yes, all of them are ours'],
  part: ['მხოლოდ ნაწილი', 'Only some of them'],
  none: ['არა, ჩვენი არ არის', 'No, they are not ours'],
  which: ['რომელი თამაშებია თქვენი?', 'Which games are yours?'],
  note: ['კომენტარი, თუ გინდათ', 'Comment, if you like'],
  send: ['პასუხის გაგზავნა', 'Send the answer'],
  hint: ['ანგარიში არ გჭირდებათ. ბმული მხოლოდ თქვენს სტუდიას გავუგზავნეთ.', 'You do not need an account. We sent this link only to your studio.'],
  pick: ['ჯერ აირჩიეთ პასუხი.', 'Choose an answer first.'],
  pickGames: ['მონიშნეთ თამაშები ან დაწერეთ კომენტარში.', 'Tick the games or name them in the comment.'],
  done: ['მადლობა. პასუხი GGI-ის გუნდმა მიიღო.', 'Thank you. The GGI team has your answer.'],
  answered: ['თქვენი პასუხი უკვე მივიღეთ: {a}. თუ შეიცვალა, აქედან გაასწორეთ.', 'We already have your answer: {a}. If it has changed, correct it here.'],
  failed: ['პასუხი ვერ გაიგზავნა. სცადეთ თავიდან.', 'The answer could not be sent. Please try again.'],
  expired: ['ამ პასუხის შეცვლის ვადა გავიდა. უპასუხეთ წერილზე და გავასწორებთ.', 'This answer can no longer be changed. Reply to our message and we will correct it.'],
  invalid: ['ბმული არასწორია. გახსენით ის პირდაპირ წერილიდან.', 'This link is not valid. Open it directly from our message.'],
  offline: ['გვერდი ახლა ვერ ჩაიტვირთა. სცადეთ მოგვიანებით.', 'The page could not load right now. Please try later.'],
};
