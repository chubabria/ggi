// სტუდიების კატალოგის ლოგიკა: ტიპი, პლატფორმის ჯგუფები, მისამართი ↔ ფილტრები, ძებნა, დალაგება და როლების ცნობა.
import { describe, it, expect } from 'vitest';
import {
  TYPES, typeOf, PLATFORM_ORDER, platformGroups, SORTS, EMPTY, parseState, toSearch, anyActive, filterCount,
  matches, compare, view, ROLES, rolesIn, isRole,
} from '../../src/lib/studio-catalog.js';

const options = { cities: ['თბილისი', 'ბათუმი'], platforms: ['PC', 'Mobile'], focuses: ['ინდი', 'აუთსორსი'] };
const rows = [
  { type: 'studio', name: 'Zeta Works', city: 'თბილისი', platforms: ['PC'], focus: ['ინდი'], games: 3, added: '2026-01-10' },
  { type: 'solo', name: 'alpha dev', city: 'ბათუმი', platforms: ['Mobile'], focus: [], games: 5, added: '2026-03-01' },
  { type: 'studio', name: 'Beta Games', city: 'თბილისი', platforms: ['PC', 'Mobile'], focus: ['აუთსორსი'], games: 5, added: '2026-03-01' },
  { type: 'solo', name: 'ნიკა', city: '', platforms: [], focus: ['ინდი'], games: 0, added: '' },
];
const names = (list) => list.map((r) => r.name);

describe('ტიპი', () => {
  it('სოლო ცალკეა; კომპანია, გუნდი და უცნობი ფორმა სტუდიაა', () => {
    expect(Object.keys(TYPES)).toEqual(['studio', 'solo', 'early']);
    expect(typeOf('solo')).toBe('solo');
    for (const kind of ['company', 'team', undefined, null, '', 'სხვა']) expect(typeOf(kind)).toBe('studio');
  });
});

describe('პლატფორმის ჯგუფები', () => {
  it('ერთი ჯგუფის პლატფორმები ერთხელ ჩანს, დადგენილი რიგით', () => {
    expect(platformGroups(['Android', 'Windows', 'iOS', 'Linux'])).toEqual(['PC', 'Mobile']);
    expect(platformGroups(['Web', 'PlayStation', 'Xbox', 'Switch', 'VR'])).toEqual(['Console', 'VR', 'Web']);
    expect(platformGroups(['windows', ' macOS '])).toEqual(['PC']);
    expect(PLATFORM_ORDER).toEqual(['PC', 'Console', 'Mobile', 'VR', 'Web']);
  });
  it('უცნობი პლატფორმა თავისი სახელით რჩება, ბოლოში', () => {
    expect(platformGroups(['Amiga', 'Windows'])).toEqual(['PC', 'Amiga']);
  });
  it('ცარიელი ან არასწორი სია', () => {
    for (const bad of [undefined, null, 'Windows', [], ['', null, '  ']]) expect(platformGroups(bad)).toEqual([]);
  });
});

describe('მისამართი ↔ ფილტრები', () => {
  it('ცარიელი მისამართი = ყველაფერი, ახალი დამატებულით', () => {
    expect(parseState('', options)).toEqual(EMPTY);
    expect(toSearch(EMPTY)).toBe('');
  });
  it('კითხულობს და ისევ იმავე მისამართს წერს', () => {
    const state = parseState('?type=solo&q=alpha&city=ბათუმი&platform=Mobile&focus=ინდი&sort=az', options);
    expect(state).toEqual({ type: 'solo', q: 'alpha', city: 'ბათუმი', platform: 'Mobile', focus: 'ინდი', sort: 'az' });
    expect(parseState(toSearch(state), options)).toEqual(state);
  });
  it('უცნობი მნიშვნელობა იგნორირდება', () => {
    expect(parseState('?type=team&city=პარიზი&platform=Amiga&focus=x&sort=random', options)).toEqual(EMPTY);
    expect(parseState('?city=თბილისი', {})).toEqual(EMPTY); // არჩევანის სიის გარეშე არაფერია დასაშვები
    expect(parseState('?type=__proto__&sort=constructor', options)).toEqual(EMPTY);
  });
  it('ძებნის ტექსტი სუფთავდება და 60 სიმბოლოზე იჭრება', () => {
    expect(parseState('?q=%20%20two%20%20%20words%20', options).q).toBe('two words');
    expect(parseState(`?q=${'a'.repeat(200)}`, options).q).toHaveLength(60);
    expect(parseState('?q=%3Cscript%3E', options).q).toBe('<script>'); // ტექსტია; გვერდზე მხოლოდ ველის მნიშვნელობად იწერება
  });
  it('ნაგულისხმევი მნიშვნელობები მისამართში არ იწერება', () => {
    expect(toSearch({ ...EMPTY, type: 'studio' })).toBe('?type=studio');
    expect(toSearch({ ...EMPTY, sort: 'games' })).toBe('?sort=games');
    expect(toSearch({ ...EMPTY, q: '   ' })).toBe('');
  });
  it('აქტიური ფილტრები: დალაგება ფილტრად არ ითვლება', () => {
    expect(anyActive(EMPTY)).toBe(false);
    expect(anyActive({ ...EMPTY, sort: 'az' })).toBe(false);
    expect(anyActive({ ...EMPTY, q: '  ' })).toBe(false);
    for (const patch of [{ type: 'solo' }, { q: 'a' }, { city: 'თბილისი' }, { platform: 'PC' }, { focus: 'ინდი' }]) expect(anyActive({ ...EMPTY, ...patch })).toBe(true);
    expect(filterCount(EMPTY)).toBe(0);
    expect(filterCount({ ...EMPTY, type: 'solo', q: 'a' })).toBe(0); // ტიპი და ძებნა ღილაკის გარეთაა
    expect(filterCount({ ...EMPTY, city: 'თბილისი', platform: 'PC', focus: 'ინდი' })).toBe(3);
  });
});

describe('ფილტრი და დალაგება', () => {
  it('ტიპი, ქალაქი, პლატფორმა და თემა ერთად = და', () => {
    expect(names(view(rows, { ...EMPTY, type: 'studio' }))).toEqual(['Beta Games', 'Zeta Works']);
    expect(names(view(rows, { ...EMPTY, city: 'თბილისი', platform: 'Mobile' }))).toEqual(['Beta Games']);
    expect(names(view(rows, { ...EMPTY, focus: 'ინდი', type: 'solo' }))).toEqual(['ნიკა']);
    expect(view(rows, { ...EMPTY, type: 'solo', city: 'თბილისი' })).toEqual([]);
  });
  it('ძებნა სახელში, რეგისტრის მიუხედავად', () => {
    expect(names(view(rows, { ...EMPTY, q: 'ALPHA' }))).toEqual(['alpha dev']);
    expect(names(view(rows, { ...EMPTY, q: ' games ' }))).toEqual(['Beta Games']);
    expect(names(view(rows, { ...EMPTY, q: 'ნიკ' }))).toEqual(['ნიკა']);
    expect(view(rows, { ...EMPTY, q: 'თბილისი' })).toEqual([]); // ქალაქს ძებნა არ ეძებს
    expect(matches({ type: 'studio', name: 'X' }, { ...EMPTY, platform: 'PC' })).toBe(false); // ველი აკლია
  });
  it('ახალი დამატებული: თარიღით, ტოლზე ანბანით; უთარიღო ბოლოში', () => {
    expect(names(view(rows, EMPTY))).toEqual(['alpha dev', 'Beta Games', 'Zeta Works', 'ნიკა']);
  });
  it('მეტი თამაშით და ანბანით', () => {
    expect(names(view(rows, { ...EMPTY, sort: 'games' }))).toEqual(['alpha dev', 'Beta Games', 'Zeta Works', 'ნიკა']);
    // ანბანით: ქართული სახელები წინ, მერე ლათინური, რეგისტრის მიუხედავად.
    expect(names(view(rows, { ...EMPTY, sort: 'az' }))).toEqual(['ნიკა', 'alpha dev', 'Beta Games', 'Zeta Works']);
    expect(Object.keys(SORTS)).toEqual(['new', 'games', 'az']);
    expect([{ name: 'b' }, { name: 'a' }].sort(compare('unknown')).map((r) => r.name)).toEqual(['a', 'b']);
  });
  it('საწყის სიას არ ცვლის', () => {
    const before = names(rows);
    view(rows, { ...EMPTY, sort: 'az' });
    expect(names(rows)).toEqual(before);
  });
});

describe('როლის ცნობა ტექსტიდან', () => {
  it('ინგლისური ვაკანსიის სათაურები', () => {
    expect(rolesIn('Senior Unity Developer')).toEqual(['dev']);
    expect(rolesIn('3D Artist')).toEqual(['art']);
    expect(rolesIn('Game Designer / AI Game Prototyper')).toEqual(['design']);
    expect(rolesIn('Sound Designer')).toEqual(['design', 'audio']);
    expect(rolesIn('QA Engineer')).toEqual(['dev', 'qa']);
    expect(rolesIn('Data Analyst')).toEqual([]);
    expect(rolesIn('HR People Partner')).toEqual([]);
  });
  it('ქართული პოსტი: სათაური და ტექსტი ერთად', () => {
    expect(rolesIn('ვეძებ პროგრამისტს', 'გვჭირდება ასევე მხატვარი და კომპოზიტორი')).toEqual(['dev', 'art', 'audio']);
    expect(rolesIn('გეიმ დიზაინერი ვარ')).toEqual(['design']);
    expect(rolesIn('ტესტერი გვჭირდება')).toEqual(['qa']);
    expect(rolesIn('ხმა და მუსიკა')).toEqual(['audio']);
  });
  it('სიტყვის ნაწილი როლად არ ითვლება', () => {
    expect(rolesIn('ხმამაღლა ვთქვი')).toEqual([]);
    expect(rolesIn('Squad lead')).toEqual([]); // „qa“ სიტყვის შუაშია
    expect(rolesIn('build tools')).toEqual([]); // „ui“ სიტყვის შუაშია
  });
  it('ცარიელი და არასწორი შეყვანა', () => {
    expect(rolesIn()).toEqual([]);
    expect(rolesIn(null, undefined, 42)).toEqual([]);
  });
  it('როლის გასაღები', () => {
    expect(Object.keys(ROLES)).toEqual(['dev', 'art', 'design', 'audio', 'qa']);
    expect(isRole('art')).toBe(true);
    for (const bad of ['all', '', 'toString', undefined]) expect(isRole(bad)).toBe(false);
  });
});

describe('გუნდი: ვისაც ჯერ საჩვენებელი არაფერი აქვს', () => {
  it('თამაშის, საიტის და მაღაზიის გვერდის გარეშე ჩანაწერი ცალკე ტიპია', async () => {
    const { showsSomething, matches } = await import('../../src/lib/studio-catalog.js');
    expect(showsSomething({ games: 0, links: { LinkedIn: 'https://www.linkedin.com/in/x', Instagram: 'https://www.instagram.com/x' } })).toBe(false);
    expect(showsSomething({})).toBe(false);
    expect(showsSomething({ games: 1 })).toBe(true);
    expect(showsSomething({ website: 'https://fndr.ge/' })).toBe(true);
    expect(showsSomething({ links: { Steam: 'https://store.steampowered.com/app/2412280/' } })).toBe(true);
    expect(showsSomething({ links: { 'itch.io': 'https://nebitula.itch.io/' } })).toBe(true);
    expect(typeOf('solo', false)).toBe('early'); expect(typeOf('team', false)).toBe('early'); expect(typeOf('team', true)).toBe('studio');
    // „ყველა“ გუნდებს არ აჩვენებს; მათი ჩანართი მხოლოდ მათ.
    const all = { type: 'all', q: '', city: '', platform: '', focus: '' };
    expect(matches({ type: 'early', name: 'Rodi' }, all)).toBe(false);
    expect(matches({ type: 'studio', name: 'Kolkhi' }, all)).toBe(true);
    expect(matches({ type: 'early', name: 'Rodi' }, { ...all, type: 'early' })).toBe(true);
    expect(matches({ type: 'studio', name: 'Kolkhi' }, { ...all, type: 'early' })).toBe(false);
  });
});
