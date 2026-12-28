import { demoUrl, steamPlaytest } from './stats.js';
import { KA } from '../i18n/ka-default.js';

// რა თვისებებით იფილტრება თითოეული ჩანაწერი. ერთ ადგილას, რომ გვერდი და ტესტი ერთსა და იმავეს იყენებდეს.
export const priceLabels = { free: 'უფასო', paid: 'ფასიანი' };
// თამაშის გვერდის „ფასი“: უფასო, მაღაზიის ფასი, ან — როცა ფასი არ ვიცით — გამოშვებულზე „ფასიანი“,
// გამოუსვლელზე „ფასი ჯერ არ არის“ (გაყიდვა ჯერ არ დაწყებულა).
// loc = { lang, t } (src/i18n); მის გარეშე ქართულია.
export function priceText({ free, price, released }, loc = KA) {
  if (free === true) return loc.t('price.free');
  const p = String(price ?? '').trim();
  if (p) return p;
  return released ? loc.t('price.paid') : loc.t('price.none');
}
// „სცადე უფასოდ“: რას გაძლევს Steam ახლავე, თამაშის ყიდვის გარეშე.
export const tryLabels = { demo: 'დემო', playtest: 'Steam Playtest' };
export const aiLabels = { none: 'AI-ის გარეშე', used: 'AI გამოყენებულია' };
export const originLabels = { georgian: 'ქართული', foreign: 'უცხოური, საქართველოში' };
export const kindLabels = { company: 'კომპანია', team: 'გუნდი', solo: 'სოლო დეველოპერი' };
export const hiringLabels = { yes: 'აქვს ვაკანსია' };
// ლოგოს ნაცვლად, როცა სტუდიას ლოგო არ აქვს: სახელის პირველი ორი ასო ან ციფრი („(OGD) one guy“ → „OG“).
// ქართულ ასოებს არ ვადიდებთ: toUpperCase მათ მთავრულად აქცევს, რომელიც ბევრ შრიფტში არ არის.
export const initials = (name) => [...String(name ?? '').replace(/[^\p{L}\p{N}]/gu, '')].slice(0, 2)
  .map((c) => (/[ა-ჿ]/.test(c) ? c : c.toUpperCase())).join('');
export const sizeLabels = { '1-5': '1–5 ადამიანი', '6-20': '6–20', '21-50': '21–50', '51-200': '51–200', '200+': '200+' };

// stats: მაღაზიის მონაცემი (src/lib/stats.js). თუ არის, ფასსა და პლატფორმაზე ის უფრო ზუსტია, ვიდრე ხელით ჩაწერილი.
export function gameFacets(g, stats = null) {
  const s = stats || {};
  const known = typeof s.free === 'boolean';
  return {
    price: known ? [s.free ? 'free' : 'paid'] : g.priceUnknown ? [] : [g.free ? 'free' : 'paid'],
    platform: s.platforms?.length ? s.platforms : g.platforms || [],
    // edition: ბარათი თვითონ არის დემო, პროლოგი ან playtest (პროლოგი უფასო შესავალია, ამიტომ დემოსთან ერთად იფილტრება).
    try: [(demoUrl(s) || g.edition === 'demo' || g.edition === 'prologue') && 'demo', (steamPlaytest(s) || g.edition === 'playtest') && 'playtest'].filter(Boolean),
    ai: g.ai ? [g.ai] : [],
    status: [g.status],
    genre: g.genre ? [g.genre] : [],
    developer: g.developer ? [g.developer] : [],
  };
}

export function jobFacets(job, studio) {
  return {
    studio: [job.studio],
    origin: studio ? [studio.origin] : [],
    location: job.location ? [job.location] : [],
  };
}
