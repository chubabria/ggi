import { describe, it, expect } from 'vitest';
import { siteLabel, deliveryText, criteria, publisherView, matchRows, matchLead, startExcluded, excludeArg, pitchView, noteArg, pitchDone, manageAction, manageRows, manageCounts, PUB_CHECK, PUB_CHECK_ACCOUNT } from '../../src/lib/team-publishers.js';
import { QUEUE_KINDS } from '../../src/lib/publishers.js';
import { SELF_OK } from '../../src/lib/roles.js';
import { WAITING, NAV, VIEWS, queueKind, queueHash } from '../../src/lib/team.js';

const pub = (over = {}) => ({
  id: 'p1', slug: 'demo-pixelharbor', name: 'Demo Pixelharbor', country: 'NL', city: '', site: 'https://www.pixelharbor.example/', contact_email: 'hello@pixelharbor.example',
  contact_phone: '', about: '', delivery: 'email', owner_id: null, owner_username: null, status: 'pending', reason: '', paused: false, paused_until: null,
  genres: ['Roguelike', 'Action'], platforms: ['pc'], stages: ['demo', 'nearly_done'], offers: ['marketing'], budget: '', pitch_wants: '', response_days: null, games_published: null,
  is_demo: true, deliveries: 0, ...over,
});
const pitch = (over = {}) => ({
  id: 'x1', user_id: 'u1', username: 'gamer_one', display_name: 'გეიმერი', game_slug: 'hellven', studio_slug: 'anti', genres: ['Puzzle', 'Simulation'], platforms: ['pc', 'mobile'],
  stage: 'demo', needs: ['funding'], deck_path: 'a/b.pdf', trailer_url: 'https://youtu.be/x', build_url: '', note: '', status: 'pending', staff_note: '', excluded: [],
  matches: [{ id: 'm1', name: 'Demo Mtsvane Kva Games', is_demo: true, delivery: 'account', excluded: false, already_sent: false },
    { id: 'm2', name: 'Orbit Pear', is_demo: false, delivery: 'email', excluded: true, already_sent: false },
    { id: 'm3', name: 'Old Friend', is_demo: false, delivery: 'account', excluded: false, already_sent: true }],
  ...over,
});

describe('რიგის ტიპები', () => {
  it('გამომცემლის ორი ტიპი WAITING-შია ერთხელ, ადმინისთვის', () => {
    for (const k of QUEUE_KINDS) {
      expect(WAITING.filter((w) => w.id === k.id)).toEqual([k]);
      expect(queueKind(queueHash(k.id), 2)).toBe(k.id);
      expect(queueKind(queueHash(k.id), 1)).toBe('all');
    }
  });
  it('„გამომცემლები“ ადმინის ხედია ჯგუფში „ხალხი“', () => {
    expect(NAV.find((i) => i.id === 'publishers')).toMatchObject({ label: 'გამომცემლები', min: 2 });
    expect(VIEWS.publishers.kicker).toBe('/// ხალხი');
  });
});

describe('გამომცემლის განაცხადი', () => {
  it('საიტის წარწერა და მიწოდება', () => {
    expect(siteLabel('https://www.pixelharbor.example/')).toBe('pixelharbor.example');
    expect(siteLabel('javascript:alert(1)')).toBe('');
    expect(siteLabel('http://x.example')).toBe('');
    expect(deliveryText({ delivery: 'email' })).toBe('მეილით, ანგარიშის გარეშე');
    expect(deliveryText({ delivery: 'account', owner_username: 'boss' })).toBe('ანგარიშით: @boss');
    expect(deliveryText({ delivery: 'account' })).toBe('ანგარიშით');
  });
  it('კრიტერიუმები: ჟანრი ისე, პლატფორმა/სტადია/შეთავაზება ქართულად', () => {
    expect(criteria(pub())).toEqual(['Roguelike', 'Action', 'PC', 'დემო', 'თითქმის მზა', 'მარკეტინგი']);
    expect(criteria({})).toEqual([]);
  });
  it('ბარათის ხედი: ქვეყანა, საიტი, მიწოდება, მეილი, შესამოწმებელი; საკუთარი ჩაკეტილია', () => {
    const v = publisherView(pub({ contact_phone: '+995 555', about: 'ვართ', games_published: 24 }));
    expect(v.label).toBe('გამომცემლის განაცხადი');
    expect(v.tags).toEqual(['დემო']);
    expect(v.who).toEqual({ text: 'Demo Pixelharbor' });
    expect(v.facts.map((f) => f.text)).toEqual(['ნიდერლანდები', 'pixelharbor.example', 'მეილით, ანგარიშის გარეშე', 'მეილი: hello@pixelharbor.example', 'ტელ.: +995 555', 'გამოცემული: 24']);
    expect(v.facts[1].href).toBe('https://www.pixelharbor.example/');
    expect(v.parts).toEqual([{ k: 'გამომცემლის შესახებ', v: 'ვართ' }]);
    expect(v.check).toEqual({ label: 'შესამოწმებელი:', text: PUB_CHECK });
    expect(publisherView(pub({ delivery: 'account', owner_username: 'boss' })).check.text).toBe(`${PUB_CHECK} ${PUB_CHECK_ACCOUNT}`);
    expect(PUB_CHECK).toBe('საიტი ცოცხალია, გამოცემული თამაშები ჩანს, მეილი კორპორატიულია.');
    expect(v.self).toBe('');
    expect(publisherView(pub({ owner_id: 'me' }), { me: 'me' }).self).toMatch(/სხვა ადმინი/);
    expect(publisherView(pub({ owner_id: 'me' }), { me: 'me', rank: 2 })).toMatchObject({ self: expect.stringMatching(/სხვა ადმინი/), selfOk: '' });
    // სუპერ ადმინი საკუთარსაც წყვეტს: ღილაკები ჩანს, გვერდით შენიშვნა.
    expect(publisherView(pub({ owner_id: 'me' }), { me: 'me', rank: 3 })).toMatchObject({ self: '', selfOk: SELF_OK });
    expect(publisherView(pub(), { me: 'me', rank: 3 }).selfOk).toBe('');
    expect(publisherView(pub({ site: '', is_demo: false })).facts.some((f) => f.href)).toBe(false);
  });
});

describe('pitch', () => {
  it('დამთხვევები: ინიციალები, ქვეწარწერა, მოხსნილი, უკვე გაგზავნილი ჩაკეტილია', () => {
    const rows = matchRows(pitch().matches, new Set(['m2']));
    expect(rows.map((r) => [r.id, r.initials, r.excluded, r.locked])).toEqual([['m1', 'MK', false, false], ['m2', 'OP', true, false], ['m3', 'OF', false, true]]);
    expect(rows[0].sub).toBe('დემო: არაფერი მიდის · ანგარიშით');
    expect(rows[2].sub).toBe('ანგარიშით · უკვე მიუვიდა');
    expect(matchRows(null)).toEqual([]);
    expect(matchLead(3)).toBe('ემთხვევა 3 გამომცემელს; ზედმეტის მოხსნა შეგიძლია:');
    expect(matchLead(0)).toMatch(/ჯერ არცერთ/);
  });
  it('მოხსნილები: საწყისი და გასაგზავნი', () => {
    const x = pitch({ excluded: ['gone'] });
    const set = startExcluded(x);
    expect([...set].sort()).toEqual(['gone', 'm2']);
    set.delete('m2'); set.add('m1');
    expect(excludeArg(x, set).sort()).toEqual(['gone', 'm1']);
    expect(excludeArg(pitch(), new Set())).toEqual([]);
  });
  it('ბარათის ხედი: თამაში, ჟანრი · პლატფორმა · სტადია, ავტორი, ფაილები', () => {
    const v = pitchView(pitch({ build_url: 'https://itch.io/b', note: 'გთხოვთ' }), { gameName: () => 'Hellven', studioName: () => 'Anti', gamesUrl: '/games/', profileUrl: '/profile/', me: 'u2' });
    expect(v.label).toBe('pitch გამომცემლებთან');
    expect(v.who).toEqual({ text: 'Hellven', href: '/games/hellven/' });
    expect(v.facts.map((f) => f.text)).toEqual(['თავსატეხი, სიმულაცია · PC, Mobile · დემო', 'სტუდია: Anti', 'ავტორი: გეიმერი']);
    expect(v.facts[2].href).toBe('/profile/?u=gamer_one');
    expect(v.files).toEqual([{ kind: 'deck', text: 'deck', deck: 'a/b.pdf' }, { kind: 'trailer', text: 'ტრეილერი', href: 'https://youtu.be/x' }, { kind: 'build', text: 'ბილდი', href: 'https://itch.io/b' }]);
    expect(v.chips.items).toEqual(['დაფინანსება']);
    expect(v.parts).toEqual([{ k: 'დეველოპერის შენიშვნა', v: 'გთხოვთ' }]);
    expect(v.matchLead).toBe('ემთხვევა 3 გამომცემელს; ზედმეტის მოხსნა შეგიძლია:');
    expect(v.self).toBe('');
    expect(pitchView(pitch(), { me: 'u1' }).self).toMatch(/სხვა ადმინი/);
    expect(pitchView(pitch(), { me: 'u1', rank: 2 }).selfOk).toBe('');
    expect(pitchView(pitch(), { me: 'u1', rank: 3 })).toMatchObject({ self: '', selfOk: SELF_OK });
    expect(pitchView(pitch({ deck_path: null, trailer_url: 'javascript:x' })).files).toEqual([]);
  });
  it('შენიშვნა 3–600 სიმბოლო; შედეგის წარწერა', () => {
    expect(noteArg(' ab ').error).toMatch(/3 სიმბოლოდან/);
    expect(noteArg('x'.repeat(601)).error).toMatch(/600/);
    expect(noteArg('  deck ძველია ')).toEqual({ reason: 'deck ძველია' });
    expect(pitchDone(2)).toBe('დამტკიცდა, გაეგზავნა 2 გამომცემელს');
    expect(pitchDone(0)).toBe('დამტკიცდა, ჯერ არავის გაეგზავნა');
    expect(pitchDone(null)).toBe('დამტკიცდა, ჯერ არავის გაეგზავნა');
  });
});

describe('გამომცემლების სია', () => {
  it('მოქმედება სტატუსით', () => {
    expect(['approved', 'paused', 'pending', 'rejected', 'x'].map((status) => manageAction({ status }))).toEqual(['suspend', 'restore', 'queue', '', '']);
  });
  it('დალაგება: განსახილველი, დამტკიცებული, შეჩერებული, უარყოფილი; ჯგუფში ანბანით', () => {
    const rows = manageRows([
      pub({ id: 'a', name: 'Zeta', status: 'approved' }), pub({ id: 'b', name: 'alpha', status: 'approved', paused: true, paused_until: '2099-01-01' }),
      pub({ id: 'c', name: 'Rej', status: 'rejected', reason: 'სპამი' }), pub({ id: 'd', name: 'New', status: 'pending' }), pub({ id: 'e', name: 'Stop', status: 'paused', reason: 'დემო ჩანაწერი' }),
    ], '2026-12-11');
    expect(rows.map((r) => r.id)).toEqual(['d', 'b', 'a', 'e', 'c']);
    expect(rows[1]).toMatchObject({ statusText: 'დამტკიცებულია', accepting: 'დაპაუზებულია 2099-01-01-მდე', open: false, action: 'suspend' });
    expect(rows[2]).toMatchObject({ accepting: 'იღებს pitch-ებს', open: true });
    expect(rows[3]).toMatchObject({ statusText: 'შეჩერებულია გუნდის მიერ', reason: 'დემო ჩანაწერი', action: 'restore' });
    expect(rows[4]).toMatchObject({ reason: 'სპამი', action: '' });
    expect(rows[0].meta).toBe('ნიდერლანდები · მეილით, ანგარიშის გარეშე · მიუვიდა: 0');
    expect(manageCounts(rows)).toEqual({ all: 5, pending: 1, approved: 2, paused: 1, rejected: 1 });
    expect(manageRows(null)).toEqual([]);
  });
});
