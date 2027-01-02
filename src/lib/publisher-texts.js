// გამომცემლის განაცხადის, მეილით პასუხისა და პაუზის გვერდების ტექსტი ორ ენაზე: { key: [ka, en] }.
// გვერდი (src/views/publishers/Join|Answer|Manage.astro) ტექსტს სერვერზე წერს თავისი ენით (tr), ბრაუზერის სკრიპტი კი
// იმავე ლექსიკონით ცვლის იმას, რაც მდგომარეობის მიხედვით იცვლება. ენა გვერდის მისამართიდანაა (/en/publishers/…).
import { GENRE_CODES, STAGES, OFFERS, ANSWERS, DECLINE_REASONS } from './publishers.js';
import { genreLabel } from './genres.js';

// tr(dict, lang)('key') → ტექსტი; ინგლისური თუ ცარიელია, ქართული.
export const tr = (dict, lang) => (k) => (Object.hasOwn(dict, k) ? dict[k][lang === 'en' ? 1 : 0] || dict[k][0] : k);

export const JOIN_T = {
  pageDesc: ['გამომცემლები GGI-ზე პირადი ბმულით შემოდიან: ირჩევენ, რას ეძებენ, და GGI-ის გუნდის შემოწმებული ქართული თამაშები თავისით მოდის.', 'Publishers join GGI with a personal link: they choose what they look for, and Georgian games checked by the GGI team come to them on their own.'],
  back: ['გამომცემლები', 'Publishers'],
  title: ['დაემატე როგორც გამომცემელი', 'Join as a publisher'],
  sub: ['მონიშნე, რას ეძებ, და შერჩეული ქართული თამაშები თავისით მოვა, კვირაში ერთ მეილად.', 'Tick what you are looking for and matching Georgian games come to you on their own, in one email a week.'],
  name: ['გამომცემლის სახელი', 'Publisher name'], site: ['ვებსაიტი', 'Website'], optional: ['(არასავალდებულო)', '(optional)'],
  country: ['ქვეყანა', 'Country'], countryPick: ['აირჩიე ქვეყანა', 'Choose a country'], city: ['ქალაქი', 'City'],
  email: ['საკონტაქტო მეილი', 'Contact email'], emailHint: ['საჯაროდ არ ჩანს. აქ მოვა კვირის შერჩევა.', 'Never public. The weekly matches arrive here.'],
  phone: ['ტელეფონი', 'Phone'],
  genres: ['ჟანრები, რომლებსაც ეძებ', 'Genres you look for'], moreGenres: ['სხვა ჟანრები', 'More genres'],
  more: ['დაამატე მეტი', 'Add more'], moreHint: ['ვებსაიტი, ქვეყანა, რას სთავაზობ. შეგიძლია გამოტოვო.', 'Website, country, what you offer. You can skip this.'],
  plats: ['პლატფორმები', 'Platforms'], stages: ['რა სტადიაზე იღებ', 'Accepted stages'], offers: ['რას სთავაზობ დეველოპერს', 'What you offer'],
  budget: ['ბიუჯეტის დიაპაზონი', 'Budget range'], inPitch: ['რა გინდა pitch-ში', 'Pitch requirements'], inPitchPh: ['მაგ.: ტრეილერი სავალდებულოა', 'e.g. trailer required'],
  about: ['მოკლედ თქვენ შესახებ', 'About you, briefly'], resp: ['რამდენ დღეში პასუხობთ', 'Usual reply time, days'], published: ['გამოცემული თამაშები', 'Games published'],
  how: ['როგორ მიიღებ თამაშებს', 'How you receive games'],
  account: ['საიტის კაბინეტით', 'In a dashboard on the site'], accountSub: ['შენი ანგარიში გახდება გამომცემლის კაბინეტი; მეილიც მოვა.', 'Your account becomes your publisher dashboard; email still arrives.'],
  mailOnlyTitle: ['მხოლოდ მეილით', 'Email only'],
  mailOnly: ['ანგარიში არ მინდა: მეილი მეყოფა. ღილაკები მეილშიც მუშაობს, ერთჯერადი ბმულით.', 'I do not need an account: email is enough. Email buttons work without signing in.'],
  guest: ['თამაშები მეილით მოვა და პასუხის ღილაკებიც მეილშივეა: ანგარიში არ გჭირდება.', 'Games arrive by email and you answer with the buttons in it: no account needed.'],
  consent: ['ვეთანხმები, რომ სახელი და კრიტერიუმები საჯარო იქნება კატალოგში. მეილი და ტელეფონი საჯარო არ არის.', 'I agree that the name and criteria will be public in the catalogue. Email and phone stay private.'],
  submit: ['დაადასტურე', 'Confirm'], sending: ['იგზავნება…', 'Sending…'],
  sentTitle: ['მზადაა!', 'You are in!'],
  sentText: ['შენი გვერდი უკვე ჩანს კატალოგში. დამთხვეული თამაშები მეილით მოგივა.', 'Your page is now in the catalogue. Matching games will come to you by email.'],
  seePage: ['ნახე შენი გვერდი', 'See your page'],
  waitTitle: ['მივიღეთ!', 'We got it!'],
  waitText: ['GGI-ის გუნდი გადახედავს და როცა კატალოგში გამოჩნდები, მეილს მოგწერთ.', 'The GGI team will take a look and email you once you are in the catalogue.'],
  exists: ['შენს ანგარიშს უკვე აქვს გამომცემლის კაბინეტი.', 'Your account already has a publisher dashboard.'],
  emailTaken: ['ეს მეილი უკვე დარეგისტრირებულია. ჩაწერე სხვა.', 'This email is already registered. Use another one.'],
  loading: ['იტვირთება…', 'Loading…'],
  countrySet: ['ქვეყანა უკვე ჩაწერილია: {c}. აქ შეცვლი.', 'Country is already filled in: {c}. You can change it here.'],
  closedTitle: ['გამომცემლებს ჩვენ ვიწვევთ', 'Publishers join by invitation'],
  closedText: ['თუ GGI-ისგან პირადი ბმული მიიღე, გახსენი ის: ფორმა იქ დაგხვდება და ერთ წუთში მორჩები.', 'If you received a personal link from GGI, open it: the form is there and takes a minute.'],
  s_used: ['ეს ბმული უკვე გამოყენებულია.', 'This link has already been used.'],
  s_expired: ['ბმულს ვადა გაუვიდა.', 'This link has expired.'],
  s_cancelled: ['ეს ბმული აღარ მოქმედებს.', 'This link is no longer active.'],
  s_invalid: ['ბმული არასწორია. შეამოწმე, რომ მთლიანად დააკოპირე.', 'This link is wrong. Check that you copied all of it.'],
  contact: ['ბმული არ გაქვს ან ახალი გჭირდება? მოგვწერე:', 'No link, or need a new one? Write to us:'],
  cabinet: ['კაბინეტში გადასვლა', 'Open the dashboard'],
  offline: ['ფორმა ახლა არ მუშაობს. სცადე მოგვიანებით.', 'The form is unavailable right now. Please try later.'],
  getTitle: ['რას მიიღებ', 'What you get'],
  get1: ['მხოლოდ შენს კრიტერიუმებზე მორგებული, GGI-ის გუნდის გადამოწმებული თამაშები. სპამი არ იქნება.', 'Only games that match your criteria, checked by the GGI team. No spam.'],
  get2: ['მეილი კვირაში ერთხელ, ერთ წერილად; გაუქმება ერთი ღილაკია.', 'One email a week; unsubscribe in one click.'],
  get3: ['უფასოა: GGI დაკავშირებაში ფულს არ იღებს.', 'Free: GGI takes no fee.'],
  ...Object.fromEntries(GENRE_CODES.map((g) => [`genre.${g}`, [genreLabel(g), genreLabel(g, 'en')]])),
  ...Object.fromEntries(Object.entries(STAGES).map(([k, v]) => [`stage.${k}`, [v.ka, v.en]])),
  ...Object.fromEntries(Object.entries(OFFERS).map(([k, v]) => [`offer.${k}`, [v.ka, v.en]])),
};

export const ANSWER_T = {
  pageDesc: ['გამომცემლის პასუხი GGI-ის შერჩეულ თამაშზე: მაინტერესებს, მეტი ინფორმაცია მინდა ან არ მერგება.', 'A publisher’s answer to a game matched by GGI: interested, need more information, or not a fit.'],
  back: ['გამომცემლები', 'Publishers'], title: ['პასუხი თამაშზე', 'Your answer'],
  lead: ['პასუხი იგზავნება მხოლოდ ღილაკზე დაჭერის შემდეგ. „მაინტერესებს“-ზე დეველოპერი შენს საკონტაქტოს მიიღებს.', 'Nothing is sent until you press the button. On “Interested” the developer receives your contact details.'],
  gameK: ['თამაში', 'Game'], choose: ['აირჩიე პასუხი. „მაინტერესებს“ და „არ მერგება“ საბოლოოა და ერთხელ ითვლება.', 'Choose your answer. “Interested” and “Not a fit” are final and count once.'],
  reason: ['მიზეზი', 'Reason'], optional: ['(არასავალდებულო)', '(optional)'], note: ['შენიშვნა დეველოპერს', 'Note to the developer'],
  current: ['ახლანდელი პასუხი:', 'Current answer:'], loading: ['იტვირთება…', 'Loading…'], sending: ['იგზავნება…', 'Sending…'],
  send: ['დაადასტურე: ', 'Confirm: '], offline: ['პასუხის გაგზავნა ახლა შეუძლებელია. სცადე მოგვიანებით.', 'Answering is unavailable right now. Please try later.'],
  ...Object.fromEntries(Object.entries(ANSWERS).map(([k, v]) => [`a.${k}`, [v.ka, v.en]])),
  ...Object.fromEntries(Object.entries(DECLINE_REASONS).map(([k, v]) => [`r.${k}`, [v.ka, v.en]])),
};

export const MANAGE_T = {
  pageTitle: ['გამომცემლის მეილის პარამეტრები', 'Publisher email settings'],
  pageDesc: ['გამომცემლის პაუზა და მეილის გამოწერა GGI-ზე ანგარიშის გარეშე: დააპაუზე, დაბრუნდი ან გააუქმე გამოწერა.', 'Pause receiving games or manage GGI email without an account: pause, resume or unsubscribe.'],
  back: ['გამომცემლები', 'Publishers'], title: ['პაუზა და გამოწერა', 'Pause and email settings'],
  lead: ['აქედან შეგიძლია დააპაუზო თამაშების მიღება ან გააუქმო მეილის გამოწერა. არაფერი იცვლება, სანამ ღილაკს არ დააჭერ.', 'Pause new games or unsubscribe from email here. Nothing changes until you press a button.'],
  pubK: ['გამომცემელი', 'Publisher'], optional: ['(არასავალდებულო)', '(optional)'],
  pauseH: ['დააპაუზე', 'Pause'], pauseP: ['ახალი თამაშები არ მოვა, სანამ არ დაბრუნდები ან არ მოვა არჩეული დღე.', 'No new games until you resume or the chosen day comes.'],
  until: ['რომელი დღიდან ისევ მიიღებ', 'Resume automatically on'], pauseB: ['დააპაუზე', 'Pause'],
  resumeH: ['დაბრუნდი', 'Resume'], resumeP: ['ისევ დაიწყებ თამაშების მიღებას: პაუზის დროს დამტკიცებული თამაშებიც მოვა, თუ კრიტერიუმებს ემთხვევა.', 'You start receiving games again, including matching games approved during the pause.'], resumeB: ['დაბრუნდი', 'Resume'],
  unsubH: ['გააუქმე გამოწერა', 'Unsubscribe'], unsubP: ['მეილი აღარ მოვა. თუ თამაშებს მხოლოდ მეილით იღებ, ახალი თამაშებიც შეჩერდება, სანამ ისევ არ გამოიწერ და არ დაბრუნდები.', 'No more email. If email is your only channel, new games also stop until you subscribe and resume again.'], unsubB: ['გააუქმე გამოწერა', 'Unsubscribe'],
  subH: ['ისევ გამოიწერე', 'Subscribe again'], subP: ['მეილი ისევ მოვა კვირაში ერთხელ, ერთ წერილად.', 'Email comes again once a week, in one message.'], subB: ['ისევ გამოიწერე', 'Subscribe again'],
  open: ['იღებს თამაშებს', 'Receiving games'], paused: ['დაპაუზებულია', 'Paused'], pausedUntil: ['დაპაუზებულია {d}-მდე', 'Paused until {d}'],
  mail: ['მეილი: ', 'Email: '],
  done: { pause: ['დაპაუზებულია.', 'Paused.'], resume: ['დაბრუნდი: თამაშები ისევ მოვა.', 'Resumed: games will come again.'], unsubscribe: ['გამოწერა გაუქმდა.', 'Unsubscribed.'], subscribe: ['გამოწერა აღდგა.', 'Subscribed again.'] },
  invalid: ['ბმული აღარ მუშაობს ან არასწორია. გამოიყენე ბოლო მეილის ბმული ან მოგვწერე.', 'This link no longer works or is wrong. Use the link from your latest email or contact us.'],
  expired: ['ბმულს ვადა გაუვიდა. გამოიყენე ბოლო მეილის ბმული ან მოგვწერე.', 'This link has expired. Use the link from your latest email or contact us.'],
  loading: ['იტვირთება…', 'Loading…'], saving: ['ინახება…', 'Saving…'], offline: ['პარამეტრების შეცვლა ახლა შეუძლებელია. სცადე მოგვიანებით.', 'Settings are unavailable right now. Please try later.'],
};
