// თამაშების კონტროლი: რით ხელმძღვანელობს აგენტი და რატომ შეიძლება თამაში დაიბლოკოს. ერთი წყარო საიტისთვის,
// აგენტისთვის (scripts/watch-catalog.mjs, .claude/agents/) და ბაზისთვის (მიგრაცია 027; სია იქაც წერია, ტესტი ადარებს).

// ემატება მხოლოდ ის თამაში, რომელზეც ექვსივე სრულდება. n იცვლება მხოლოდ დამატებით: უარის მიზეზები ამ ნომრებს იყენებს.
export const RULES = [
  { n: 1, title: 'სტუდია კატალოგშია', text: 'აგენტი მხოლოდ დადასტურებული ქართული სტუდიების თამაშებს ეძებს.', who: 'კოდი' },
  { n: 2, title: 'თამაში ამ სტუდიისაა', text: 'დეველოპერის სახელი მაღაზიაში ემთხვევა სტუდიას ან მის დადასტურებულ სახელს, ან თამაში სტუდიის საკუთარ გვერდზეა.', who: 'კოდი და გადამმოწმებელი' },
  { n: 3, title: 'თამაშია, დემოც ითვლება', text: 'დემო, პროლოგი და playtest თავისი ნიშნით ემატება. DLC ცალკე ბარათი არ არის: თამაშის გვერდზე ჩანს.', who: 'კოდი' },
  { n: 4, title: 'ერთი თამაში, ერთი ბარათი', text: 'თუ თამაში უკვე გვაქვს, სხვა მაღაზიიდან მეორე ბარათი არ იქმნება. მისი დემოც იმავე გვერდზე ჩანს.', who: 'კოდი' },
  { n: 5, title: 'მაღაზიაში აღწერა აქვს', text: 'აღწერის გარეშე თამაში ელოდება, სანამ დეველოპერი დაწერს.', who: 'კოდი' },
  { n: 6, title: 'ტექსტი წყაროს ემთხვევა', text: 'ქართულ აღწერაში არაფერია დამატებული ან ნავარაუდევი, შეფასება და რეკლამა არ არის.', who: 'გადამმოწმებელი' },
];
export const RULE_NUMBERS = RULES.map((r) => r.n);

// დაბლოკვას ყოველთვის მინიმუმ ორი მიზეზი სჭირდება: აგენტისასაც და ადმინისასაც.
export const MIN_REASONS = 2;
export const NOTE_MAX = 500;
export const BLOCK_REASONS = [
  { id: 'not_studio', text: 'ამ სტუდიის თამაში არ არის' },
  { id: 'not_georgian', text: 'სტუდია ქართული არ არის' },
  { id: 'not_game', text: 'ეს თამაში არ არის (აპი, DLC)' },
  { id: 'duplicate', text: 'კატალოგში უკვე გვაქვს' },
  { id: 'dead_page', text: 'მაღაზიის გვერდი აღარ იხსნება' },
  { id: 'wrong_data', text: 'აღწერა ან მონაცემი არასწორია' },
  { id: 'dev_request', text: 'დეველოპერმა მოითხოვა წაშლა' },
  { id: 'unfit', text: 'საიტისთვის შეუფერებელია' },
];
export const reasonText = (id) => BLOCK_REASONS.find((r) => r.id === id)?.text ?? id;

// ვერსია, რომელიც სრული თამაში არ არის. ფაილში: edition; ბარათზე და თამაშის გვერდზე ნიშნად ჩანს.
export const EDITIONS = ['demo', 'prologue', 'playtest'];

// ადმინის არჩეული მიზეზები → { reasons } ან { error }.
export function pickReasons(ids) {
  const known = BLOCK_REASONS.map((r) => r.id);
  const reasons = known.filter((id) => (Array.isArray(ids) ? ids : []).includes(id));
  return reasons.length < MIN_REASONS ? { error: `აირჩიე კიდევ ${MIN_REASONS - reasons.length} მიზეზი` } : { reasons };
}

// უარნათქვამი თამაშები ჯგუფებად: სტუდია + სახელი, რომლითაც მაღაზიაში წერია. ერთ ჯგუფს ერთი კვლევა და ერთი წერილი აქვს.
const part = (s) => String(s ?? '').toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60) || 'x';
export const groupId = (studio, developer) => `${part(studio)}--${part(developer)}`;
export function groupRejected(list) {
  const groups = new Map();
  for (const r of Array.isArray(list) ? list : []) {
    const id = groupId(r.studio, r.matched);
    if (!groups.has(id)) groups.set(id, { id, studio: r.studio, developer: r.matched, games: [], reasons: [] });
    const g = groups.get(id);
    g.games.push(r);
    for (const x of r.reasons ?? []) if (!g.reasons.some((y) => y.text === x.text)) g.reasons.push({ ...x });
  }
  for (const g of groups.values()) g.games.sort((a, b) => a.name.localeCompare(b.name));
  return [...groups.values()].sort((a, b) => b.games.length - a.games.length || a.id.localeCompare(b.id));
}

// მაღაზიის გასაღები (rejected.json, კატალოგი) → თამაშის გვერდი. Steam: ნომერი; gp:<პაკეტი>; itch:<ავტორი>.itch.io/<თამაში>.
export function storePage(key) {
  const k = String(key ?? '');
  if (/^\d{1,10}$/.test(k)) return `https://store.steampowered.com/app/${k}/`;
  if (/^gp:[A-Za-z0-9_.]+$/.test(k)) return `https://play.google.com/store/apps/details?id=${k.slice(3)}`;
  if (/^itch:[a-z0-9-]+\.itch\.io\/[a-z0-9_-]+$/.test(k)) return `https://${k.slice(5)}`;
  return null;
}
