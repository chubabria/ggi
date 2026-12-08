// საიტის საერთო პარამეტრები ერთ ადგილას.
const env = import.meta.env;

export const site = {
  name: 'GGI',
  full: 'Georgian Game Industry',
  origin: 'https://ggi.ge',
  tagline: 'ქართული გეიმინგის სახლი',
  description:
    'GGI — ღია პლატფორმა ქართველი გეიმერებისა და გეიმდეველოპერებისთვის: სიახლეები ქართულად, ქართული თამაშები, რევიუები და საჯარო ფინანსები.',
  donateUrl: env.PUBLIC_DONATE_URL || '',
  contactEmail: env.PUBLIC_CONTACT_EMAIL || '',
  fbGroupUrl: env.PUBLIC_FB_GROUP_URL || '',
};

export const nav = [
  { href: '/news/', label: 'სიახლეები' },
  { href: '/games/', label: 'თამაშები' },
  { href: '/posts/', label: 'პოსტები' },
  { href: '/studios/', label: 'სტუდიები' },
  { href: '/jobs/', label: 'ვაკანსიები' },
  { href: '/finances/', label: 'ფინანსები' },
  { href: '/support/', label: 'მხარდაჭერა' },
];

export const statusLabels = {
  released: 'გამოშვებულია',
  'in-development': 'მზადდება',
  prototype: 'პროტოტიპი',
};

export const currencySign = { GEL: '₾', USD: '$', EUR: '€' };
export const money = (amount, currency) =>
  `${Number(amount).toLocaleString('ka-GE', { maximumFractionDigits: 2 })} ${currencySign[currency] || currency}`;

export const fmtDate = (d) =>
  new Date(d).toLocaleDateString('ka-GE', { year: 'numeric', month: 'long', day: 'numeric' });
