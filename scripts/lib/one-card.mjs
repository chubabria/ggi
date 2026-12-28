// „ერთი თამაში, ერთი ბარათი“ (კრიტერიუმი 4). სუფთა ფუნქციები: მეთვალყურე ყოველ ნაპოვნ თამაშს აქ ატარებს.
import { sameTitle } from './stores.mjs';

// სად ხვდება ნაპოვნი თამაში: {} = ახალი ბარათი; { skip } = ბარათი უკვე არის (მიზეზით); { replaces } = დემოს ბარათი სრულ თამაშად იქცევა.
//   finding: { studio, facts }; games: კატალოგი [{ slug, name, studio, appId, edition, auto }]; rejected: საბოლოოდ უარყოფილები [{ key, name, studio }].
export function placeGame({ studio, facts, returnedAt }, { games = [], rejected = [] }) {
  const same = games.filter((g) => g.studio === studio && sameTitle(g.name, facts.name));
  if (facts.edition) {
    if (facts.fullGame && games.some((g) => g.appId === facts.fullGame)) return { skip: 'სრული თამაში კატალოგშია, დემო მის გვერდზე ჩანს' };
    if (same.length) return { skip: 'ეს თამაში კატალოგში უკვე არის' };
    // დაბლოკილი თამაში დემოს სახით უკან არ უნდა შემოვიდეს.
    if (!returnedAt && rejected.some((r) => r.key === facts.fullGame || (r.studio === studio && sameTitle(r.name, facts.name)))) return { skip: 'სრული თამაში დაბლოკილია' };
    return {};
  }
  if (same.some((g) => !g.edition)) return { skip: 'ეს თამაში კატალოგში უკვე არის სხვა გვერდით' };
  const demo = same.find((g) => g.edition);
  // ხელით ან დეველოპერის კაბინეტიდან დაწერილ ბარათს აგენტი არ გადააწერს.
  if (demo) return demo.auto ? { replaces: demo.slug } : { skip: 'მის დემოს ხელით დაწერილი ბარათი აქვს: შესაცვლელია ხელით' };
  return {};
}

// ერთ გაშვებაში ნაპოვნი დემო და მისი სრული თამაში: რჩება სრული. ორი დემოდან პირველი რჩება.
export function dropOwnDemos(found) {
  const keep = [];
  const dropped = [];
  for (const [i, n] of found.entries()) {
    const twin = n.facts.edition && found.some((m, j) => j !== i && (m.facts.edition ? j < i : true) && m.studio === n.studio
      && ((n.facts.fullGame && m.facts.appId === n.facts.fullGame) || sameTitle(m.facts.name, n.facts.name)));
    (twin ? dropped : keep).push(n);
  }
  return { keep, dropped };
}
