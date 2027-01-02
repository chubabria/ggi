// საიტის საერთო პარამეტრები ერთ ადგილას.
import { kaNumber, kaDay } from './lib/ka.js';
const env = import.meta.env;

export const site = {
  name: 'GGI',
  full: 'Georgian Game Industry',
  origin: 'https://ggi.ge',
  // სად დევს საიტი სინამდვილეში (გაზიარების ბმულებისთვის). გამოქვეყნებისას GitHub Pages ავსებს; დომენის მიბმის შემდეგ origin-ს ემთხვევა.
  deployOrigin: env.PUBLIC_DEPLOY_ORIGIN || 'https://ggi.ge',
  tagline: 'ქართული გეიმინგის სახლი',
  description:
    'GGI — ღია პლატფორმა ქართველი გეიმერებისა და გეიმდეველოპერებისთვის: სიახლეები ქართულად, ქართული თამაშები, რევიუები და საჯარო ფინანსები.',
  donateUrl: env.PUBLIC_DONATE_URL || '',
  contactEmail: env.PUBLIC_CONTACT_EMAIL || '',
  pressEmail: 'press@ggi.ge', // პრესის გვერდზე ჩანს; სანამ contactEmail ცარიელია, გამომცემლებიც აქ გვწერენ
  fbGroupUrl: env.PUBLIC_FB_GROUP_URL || 'https://www.facebook.com/groups/GeorgianGameIndustry',
  // რეპო GitHub-ზე: გუნდის გვერდი აქედან აჩვენებს, სად გაეშვება ბარათების გადატანა ხელით.
  repoUrl: 'https://github.com/chubabria/ggi',
};

// icon: ზედა მენიუს ხატულა (src/layouts/Base.astro-ს ICONS).
export const nav = [
  { href: '/news/', label: 'სიახლეები', icon: 'news' },
  { href: '/games/', label: 'თამაშები', icon: 'games' },
  { href: '/posts/', label: 'პოსტები', icon: 'posts' },
  { href: '/studios/', label: 'სტუდიები', icon: 'studios' },
  { href: '/jobs/', label: 'ვაკანსიები', icon: 'jobs' },
  { href: '/publishers/', label: 'გამომცემლები', icon: 'publishers' },
  { href: '/finances/', label: 'ფინანსები', icon: 'finances' },
  { href: '/support/', label: 'მხარდაჭერა', icon: 'support' },
];

export const statusLabels = {
  released: 'გამოშვებულია',
  'in-development': 'მზადდება',
  prototype: 'პროტოტიპი',
};

export const currencySign = { GEL: '₾', USD: '$', EUR: '€' };
export const money = (amount, currency) => `${kaNumber(amount)} ${currencySign[currency] || currency}`;

// თარიღი ყველგან საქართველოს დროითაა (იხ. kaDay).
export const fmtDate = (d) => kaDay(d);
