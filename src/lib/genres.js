// ჟანრის წარწერა ეკრანზე. მონაცემში ჟანრი ინგლისურად რჩება (თამაშის ფაილი, ბაზა, ?genre=Puzzle მისამართი,
// გამომცემლის კრიტერიუმები); აქ მხოლოდ ის იცვლება, რასაც მკითხველი ხედავს.
// ახალი თარგმანი = ერთი ხაზი ამ ცხრილში. რაც აქ არ არის, ინგლისურად ჩანს (Action, RPG, Indie…).
// ინგლისურ ვერსიაზე (lang = 'en', გამომცემლის გვერდები) ყოველთვის ინგლისური სახელია.
import { kaCompare } from './ka.js';

export const GENRE_KA = {
  Adventure: 'სათავგადასავლო',
  Educational: 'საგანმანათლებლო',
  Horror: 'საშინელება',
  Puzzle: 'თავსატეხი',
  Racing: 'რბოლა',
  Simulation: 'სიმულაცია',
  Sports: 'სპორტული',
  Survival: 'გადარჩენა',
};

export const genreLabel = (g, lang = 'ka') => {
  const s = String(g ?? '');
  return lang !== 'en' && Object.hasOwn(GENRE_KA, s) ? GENRE_KA[s] : s;
};
export const genreLabels = (list, lang = 'ka') => (Array.isArray(list) ? list : []).map((g) => genreLabel(g, lang));
// სია ეკრანზე ნაჩვენები სახელით: ჯერ ქართული, მერე ლათინური (kaCompare).
export const sortGenres = (list, lang = 'ka') => [...list].sort((a, b) => kaCompare(genreLabel(a, lang), genreLabel(b, lang)));
