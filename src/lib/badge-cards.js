// პროფილის ბეჯების ბარათები (დაფა Profile.dc.html): ყველა ცნობილი ბეჯი, მიღებული ჩართულია, დანარჩენი დაკეტილი.
// წყარო მხოლოდ ბაზის user_badges ცხრილია; ბეჯი, რომელიც კატალოგში (BADGES) ჯერ არ არის, მიღებულად ჩანს თავისი კოდით.
import { BADGES } from './levels.js';

export function badgeCards(earned, catalog = BADGES) {
  const got = new Set((Array.isArray(earned) ? earned : []).map((b) => (typeof b === 'string' ? b : b?.badge)).filter((b) => typeof b === 'string' && b));
  const known = Object.entries(catalog).map(([id, b]) => ({ id, name: b.name, text: b.text, got: got.has(id) }));
  const extra = [...got].filter((id) => !Object.hasOwn(catalog, id)).map((id) => ({ id, name: id, text: '', got: true }));
  const cards = [...known.filter((c) => c.got), ...extra, ...known.filter((c) => !c.got)];
  return { cards, got: got.size, total: known.length + extra.length };
}
