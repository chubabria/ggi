// ლიდერბორდის კვარცხლბეკი: სიის პირველი სამი ადგილი (დაფა Leaderboard.dc.html).
// ფართო ეკრანზე პირველი შუაშია, მეორე მარცხნივ, მესამე მარჯვნივ; ვიწროზე რიგით ქვემოთ.
// გაზიარებული ადგილი (ორი პირველი) ნამდვილ ადგილს ინარჩუნებს: ფერი ადგილით, პოზიცია სიის რიგით.
const COLUMN = [2, 1, 3];

export function podium(rows) {
  if (!Array.isArray(rows)) return [];
  return rows
    .filter((r) => r && Number.isInteger(r.place) && r.place >= 1 && r.place <= 3)
    .slice(0, 3)
    .map((r, i) => ({ ...r, column: COLUMN[i] }));
}
