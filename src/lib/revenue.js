// Steam-ის თამაშის გაყიდვებისა და შემოსავლის უხეში შეფასება საჯარო მონაცემებიდან.
// Steam გაყიდვებს არ აქვეყნებს. ინდუსტრიაში მიღებული წესი (ე.წ. Boxleiter-ის მეთოდი): რევიუს მყიდველების მცირე ნაწილი წერს,
// ამიტომ გაყიდული ასლები ≈ რევიუები × კოეფიციენტი. ყველა დაშვება აქ არის და /how-we-work/#revenue გვერდზე ჩანს.
import { num } from './stats.js';

export const MODEL = {
  // რამდენი გაყიდვა მოდის ერთ რევიუზე: ფრთხილი, საშუალო და ოპტიმისტური.
  perReview: { low: 20, mid: 30, high: 50 },
  // სრული ფასის რა ნაწილს იხდის საშუალო მყიდველი (ფასდაკლებები და რეგიონული ფასები).
  paid: { low: 0.5, mid: 0.65, high: 0.8 },
  // გადახდილი თანხიდან: გადასახადები (დღგ) საშუალოდ და Steam-ის წილი.
  tax: 0.1,
  storeCut: 0.3,
  // ამაზე ნაკლებ რევიუზე შეფასებას არ ვაჩვენებთ; ამაზე ნაკლებზე ვამბობთ, რომ განსაკუთრებით უხეშია.
  minReviews: 10,
  shakyBelow: 50,
};
export const NET_SHARE = (1 - MODEL.tax) * (1 - MODEL.storeCut);

// ორი მნიშვნელოვანი ციფრი: 7 123 → 7 100. ზუსტი რიცხვი ცრუ სიზუსტეს აჩვენებდა.
export function round2(n) {
  if (!(n > 0)) return 0;
  const p = 10 ** Math.max(0, Math.floor(Math.log10(n)) - 1);
  return Math.round(n / p) * p;
}

const priceOf = (s) => {
  if (typeof s.basePrice === 'number' && s.basePrice > 0) return s.basePrice;
  const m = /^\$(\d+(?:\.\d{1,2})?)$/.exec(s.price || ''); // ძველი ჩანაწერი სრული ფასის გარეშე
  return m ? Number(m[1]) : null;
};

// stats: game-stats.json-ის ჩანაწერი. შედეგი: null (შეფასება შეუძლებელია) ან დიაპაზონები.
export function estimate(stats) {
  const s = stats;
  if (!s || s.store !== 'steam' || s.free === true || s.comingSoon === true) return null;
  const price = priceOf(s);
  const reviews = Number.isInteger(s.bought) ? s.bought : s.total;
  if (!price || !Number.isInteger(reviews) || reviews < MODEL.minReviews) return null;
  const out = { reviews, price, buyersOnly: Number.isInteger(s.bought), shaky: reviews < MODEL.shakyBelow, copies: {}, gross: {}, net: {} };
  for (const k of ['low', 'mid', 'high']) {
    const copies = reviews * MODEL.perReview[k];
    const gross = copies * price * MODEL.paid[k];
    out.copies[k] = round2(copies);
    out.gross[k] = round2(gross);
    out.net[k] = round2(gross * NET_SHARE);
  }
  return out;
}

export const usd = (n) => `$${num(Math.round(n))}`;
// „2 800 – 7 100“ ან „$14 000 – $57 000“.
export const span = (r, fmt = num) => `${fmt(r.low)} – ${fmt(r.high)}`;
