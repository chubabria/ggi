// მონაცემთა ფაილების შემოწმება (ჟურნალი, მიზნები, რეკლამა). აბრუნებს შეცდომების სიას; ცარიელი სია = ყველაფერი წესრიგშია.
// იყენებს ტესტები და CI: არასწორი ჩანაწერი საიტზე ვერ მოხვდება.
export const CURRENCIES = ['GEL', 'USD', 'EUR'];
export const AD_POSITIONS = ['top', 'side', 'feed'];

const isDate = (s) => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s)) && new Date(s).toISOString().slice(0, 10) === s;
const isUrl = (s) => typeof s === 'string' && /^https?:\/\/\S+$/.test(s);
const isAmount = (n) => typeof n === 'number' && Number.isFinite(n) && n > 0 && Math.abs(n * 100 - Math.round(n * 100)) < 1e-6;
const dupes = (ids) => [...new Set(ids.filter((id, i) => ids.indexOf(id) !== i))];

export function validateGoals(goals) {
  const errors = [];
  if (!Array.isArray(goals)) return ['goals: მასივი უნდა იყოს'];
  for (const d of dupes(goals.map((g) => g.id))) errors.push(`goals: id მეორდება: ${d}`);
  goals.forEach((g, i) => {
    const at = `goals[${i}] (${g.id ?? '?'})`;
    if (!/^[a-z0-9-]+$/.test(g.id || '')) errors.push(`${at}: id უნდა იყოს ლათინური პატარა ასოებით/ციფრებით/ტირეთი`);
    if (!['recurring', 'one-off'].includes(g.type)) errors.push(`${at}: type უნდა იყოს recurring ან one-off`);
    if (!g.title) errors.push(`${at}: title აკლია`);
    if (!isAmount(g.target)) errors.push(`${at}: target დადებითი რიცხვი უნდა იყოს`);
    if (!CURRENCIES.includes(g.currency)) errors.push(`${at}: უცნობი ვალუტა ${g.currency}`);
    if (!g.description) errors.push(`${at}: description აკლია`);
    if (g.deadline != null && !isDate(g.deadline)) errors.push(`${at}: deadline უნდა იყოს YYYY-MM-DD`);
    if (g.breakdown != null && !Array.isArray(g.breakdown)) errors.push(`${at}: breakdown სია უნდა იყოს`);
  });
  return errors;
}

// fileExists(path) — ამოწმებს, არსებობს თუ არა დოკუმენტი public/-ში (ჩეკი, ამონაწერი).
export function validateLedger(ledger, goals = [], { fileExists = () => true, today = new Date().toISOString().slice(0, 10) } = {}) {
  const errors = [];
  if (!Array.isArray(ledger)) return ['ledger: მასივი უნდა იყოს'];
  const ids = ledger.map((e) => e.id);
  const goalIds = new Set(goals.map((g) => g.id));
  for (const d of dupes(ids)) errors.push(`ledger: id მეორდება: ${d}`);
  ledger.forEach((e, i) => {
    const at = `ledger[${i}] (${e.id ?? '?'})`;
    if (!e.id || typeof e.id !== 'string') errors.push(`${at}: id აკლია`);
    if (!isDate(e.date)) errors.push(`${at}: date უნდა იყოს YYYY-MM-DD`);
    else if (e.date > today) errors.push(`${at}: თარიღი მომავალშია`);
    if (!['income', 'expense'].includes(e.type)) errors.push(`${at}: type უნდა იყოს income ან expense`);
    if (!isAmount(e.amount)) errors.push(`${at}: amount დადებითი რიცხვი უნდა იყოს, მაქსიმუმ 2 ათწილადით`);
    if (!CURRENCIES.includes(e.currency)) errors.push(`${at}: უცნობი ვალუტა ${e.currency}`);
    if (!e.party) errors.push(`${at}: party (ვისგან / ვისთვის) აკლია`);
    if (!e.purpose) errors.push(`${at}: purpose (დანიშნულება) აკლია`);
    if (e.goal != null && !goalIds.has(e.goal)) errors.push(`${at}: მიზანი არ არსებობს: ${e.goal}`);
    if (e.corrects != null) {
      if (e.corrects === e.id) errors.push(`${at}: ჩანაწერი საკუთარ თავს ვერ გაასწორებს`);
      else if (!ids.includes(e.corrects)) errors.push(`${at}: corrects მიუთითებს არარსებულ ჩანაწერზე: ${e.corrects}`);
    }
    if (e.doc != null) {
      if (typeof e.doc !== 'string' || !e.doc) errors.push(`${at}: doc ფაილის მისამართი უნდა იყოს`);
      else if (!isUrl(e.doc) && !fileExists(e.doc)) errors.push(`${at}: დოკუმენტი ვერ მოიძებნა: ${e.doc}`);
    }
  });
  return errors;
}

// ვიდეოების სია (src/data/videos.json): მხოლოდ YouTube-ის ბმულები, სათაურით; ერთი ვიდეო ერთხელ.
export function validateVideos(videos, { youtubeId, kinds = [], studios = null } = {}) {
  const errors = [];
  if (!Array.isArray(videos)) return ['videos: მასივი უნდა იყოს'];
  const ids = videos.map((v) => youtubeId(v?.url));
  for (const d of dupes(ids.filter(Boolean))) errors.push(`videos: ვიდეო მეორდება: ${d}`);
  videos.forEach((v, i) => {
    const at = `videos[${i}] (${v?.title ?? '?'})`;
    if (!ids[i]) errors.push(`${at}: url უნდა იყოს YouTube-ის ბმული (https)`);
    if (!v?.title || typeof v.title !== 'string') errors.push(`${at}: title აკლია`);
    if (v?.kind != null && !kinds.includes(v.kind)) errors.push(`${at}: უცნობი kind ${v.kind}`);
    if (v?.date != null && !isDate(v.date)) errors.push(`${at}: date უნდა იყოს YYYY-MM-DD`);
    if (v?.studio != null && studios && !studios.includes(v.studio)) errors.push(`${at}: სტუდია არ არსებობს: ${v.studio}`);
  });
  return errors;
}

export function validateAds(ads, { fileExists = () => true, today = new Date().toISOString().slice(0, 10) } = {}) {
  const errors = [];
  if (!Array.isArray(ads)) return ['ads: მასივი უნდა იყოს'];
  ads.forEach((a, i) => {
    const at = `ads[${i}] (${a.sponsor ?? '?'})`;
    if (!AD_POSITIONS.includes(a.position)) errors.push(`${at}: position უნდა იყოს ${AD_POSITIONS.join(' / ')}`);
    if (!a.sponsor) errors.push(`${at}: sponsor აკლია (რეკლამა ყოველთვის მონიშნულია)`);
    if (!isUrl(a.href)) errors.push(`${at}: href უნდა იწყებოდეს http(s)://`);
    if (!a.title) errors.push(`${at}: title აკლია`);
    if (a.image && !isUrl(a.image) && !fileExists(a.image)) errors.push(`${at}: სურათი ვერ მოიძებნა: ${a.image}`);
    for (const k of ['from', 'until']) if (a[k] != null && !isDate(a[k])) errors.push(`${at}: ${k} უნდა იყოს YYYY-MM-DD`);
    if (a.from && a.until && a.from > a.until) errors.push(`${at}: from გვიანია until-ზე`);
  });
  return errors;
}
