import { demoUrl, steamPlaytest } from './stats.js';

// რა თვისებებით იფილტრება თითოეული ჩანაწერი. ერთ ადგილას, რომ გვერდი და ტესტი ერთსა და იმავეს იყენებდეს.
export const priceLabels = { free: 'უფასო', paid: 'ფასიანი' };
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
    try: [demoUrl(s) && 'demo', steamPlaytest(s) && 'playtest'].filter(Boolean),
    ai: g.ai ? [g.ai] : [],
    status: [g.status],
    genre: g.genre ? [g.genre] : [],
    developer: g.developer ? [g.developer] : [],
  };
}

export function studioFacets(s, jobCount = 0) {
  return {
    origin: [s.origin],
    kind: s.kind ? [s.kind] : [],
    focus: s.focus || [],
    hiring: jobCount > 0 ? ['yes'] : [],
    city: s.city ? [s.city] : [],
    size: s.size ? [s.size] : [],
    platform: s.platforms || [],
  };
}

export function jobFacets(job, studio) {
  return {
    studio: [job.studio],
    origin: studio ? [studio.origin] : [],
    location: job.location ? [job.location] : [],
  };
}
