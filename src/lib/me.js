// ზედა ზოლის „ვინ ვარ“: ბოლოს ნანახი სახელი, ქულა და გუნდის ბმული ბრაუზერში ინახება, რომ შემდეგ გვერდზე
// „შესვლა“ ღილაკი არ გაკრთეს, სანამ ბაზა უპასუხებს. ეს მხოლოდ ჩვენებაა: ვინ არის შესული, ისევ სესია და ბაზა წყვეტს.
// წამკითხველი src/layouts/Base.astro-ს პატარა ჩაშენებული სკრიპტია (გვერდის დახატვამდე მუშაობს და import არ შეუძლია);
// ის იმავე გასაღებს და იმავე ფორმას ელოდება, რასაც cleanMe აბრუნებს.
export const ME_KEY = 'ggi:me';

const store = () => { try { return globalThis.localStorage; } catch { return null; } };

// მხოლოდ ის, რაც ზოლში ჩანს. არასწორი ფორმა null-ია.
export function cleanMe(v) {
  if (!v || typeof v !== 'object' || typeof v.id !== 'string' || !v.id) return null;
  if (typeof v.name !== 'string' || !v.name.trim()) return null;
  const points = Number(v.points);
  return { id: v.id, name: v.name.trim().slice(0, 80), points: Number.isFinite(points) ? Math.trunc(points) : 0, team: v.team === true };
}

export function readMe(storage = store()) {
  try { return cleanMe(JSON.parse(storage.getItem(ME_KEY))); } catch { return null; }
}

// აბრუნებს, რა ჩაიწერა (ან null). ჩაკეტილ საცავზე (პირადი რეჟიმი) ჩუმად არაფერს აკეთებს.
export function writeMe(me, storage = store()) {
  const clean = cleanMe(me);
  try {
    if (clean) storage.setItem(ME_KEY, JSON.stringify(clean)); else storage.removeItem(ME_KEY);
  } catch { return null; }
  return clean;
}

export function clearMe(storage = store()) {
  try { storage.removeItem(ME_KEY); } catch { /* საცავი მიუწვდომელია */ }
}
