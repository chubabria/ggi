// გამომცემლების საჯარო გვერდების ტესტების საერთო მონაცემი: publisher_list-ის ფორმის სტრიქონები (დემო ჩანაწერების მსგავსი).
export const PUB = (over = {}) => ({
  id: '00000000-0000-4000-8000-0000000000a1', slug: 'demo-quietfox-publishing', name: 'Demo Quietfox Publishing', country: 'PL', city: '',
  site: 'https://quietfox.example', about: 'Demo description: we look for small, distinctive PC and console games.', delivery: 'account',
  accepting: true, paused_until: null, genres: ['Indie', 'Simulation', 'Strategy'], platforms: ['pc', 'console'], stages: ['demo', 'vertical_slice'],
  offers: ['funding', 'marketing', 'porting'], budget: '$20k–$150k', pitch_wants: 'Trailer required; pitch deck up to 10 slides.',
  response_days: 7, games_published: 24, is_demo: true, lang: 'en', created_at: '2026-12-01T10:00:00Z', ...over,
});

// ექვსი გამომცემელი შერეული რიგით (გვერდმა თვითონ უნდა დაალაგოს): ერთი პაუზაზეა, ერთი ნამდვილია.
export const LIST = [
  PUB({ id: '00000000-0000-4000-8000-0000000000b1', slug: 'demo-saturn-lane-interactive', name: 'Demo Saturn Lane Interactive', country: 'US', accepting: false, paused_until: '2027-02-01', genres: ['RPG', 'Adventure'], stages: ['vertical_slice'], offers: ['funding'], budget: '' }),
  PUB({ id: '00000000-0000-4000-8000-0000000000b2', slug: 'demo-rkinis-kari', name: 'Demo Rkinis Kari', country: 'GE', city: 'Batumi', delivery: 'email', genres: ['Action', 'Horror'], platforms: ['pc'], stages: ['prototype', 'demo'], offers: ['funding', 'qa'], budget: '₾5 000-მდე' }),
  PUB(),
  PUB({ id: '00000000-0000-4000-8000-0000000000b3', slug: 'demo-orbit-pear-mobile', name: 'Demo Orbit Pear Mobile', country: 'TR', delivery: 'email', genres: ['Hyper-casual', 'Casual', 'Puzzle'], platforms: ['mobile'], stages: ['prototype', 'demo'], offers: ['user_acquisition'], budget: '' }),
  PUB({ id: '00000000-0000-4000-8000-0000000000b4', slug: 'demo-mtsvane-kva-games', name: 'Demo Mtsvane Kva Games', country: 'GE', city: 'Tbilisi', genres: ['Puzzle', 'Casual', 'Narrative'], platforms: ['pc', 'mobile'], stages: ['demo', 'nearly_done'], offers: ['marketing', 'localization', 'festivals'], budget: '' }),
  PUB({ id: '00000000-0000-4000-8000-0000000000b5', slug: 'realfox', name: 'Realfox', country: 'NL', delivery: 'email', is_demo: false, genres: ['Roguelike', 'Action', 'Platformer'], platforms: ['pc'], stages: ['demo', 'nearly_done'], offers: ['marketing'], budget: '' }),
];
// გვერდის მოსალოდნელი რიგი: ჯერ ვინც იღებს (ანბანით), ბოლოს პაუზაზე მყოფი.
export const ORDER = ['Demo Mtsvane Kva Games', 'Demo Orbit Pear Mobile', 'Demo Quietfox Publishing', 'Demo Rkinis Kari', 'Realfox', 'Demo Saturn Lane Interactive'];

export const byslug = (body) => LIST.filter((p) => p.slug === body?.p_slug);
export const TOKEN = 'ab'.repeat(32);
export const noOverflow = async (page, expect) => expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
