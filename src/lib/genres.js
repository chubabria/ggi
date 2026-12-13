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

// ინგლისური: მონაცემის მნიშვნელობა უკვე ინგლისური სახელია, ამიტომ აქ მხოლოდ ის იწერება, რაც ეკრანზე სხვაგვარად
// უნდა ჩანდეს (ახლა არაფერი). ახალი ენა = ახალი ცხრილი GENRE_LABELS-ში.
export const GENRE_EN = {};
export const GENRE_LABELS = { ka: GENRE_KA, en: GENRE_EN };

export const genreLabel = (g, lang = 'ka') => {
  const s = String(g ?? '');
  const map = Object.hasOwn(GENRE_LABELS, lang) ? GENRE_LABELS[lang] : GENRE_KA;
  return Object.hasOwn(map, s) ? map[s] : s;
};
export const genreLabels = (list, lang = 'ka') => (Array.isArray(list) ? list : []).map((g) => genreLabel(g, lang));
// სია ეკრანზე ნაჩვენები სახელით: ჯერ ქართული, მერე ლათინური (kaCompare).
export const sortGenres = (list, lang = 'ka') => [...list].sort((a, b) => kaCompare(genreLabel(a, lang), genreLabel(b, lang)));
