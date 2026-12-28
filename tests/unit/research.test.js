// მკვლევარი (scripts/lib/research.mjs): რა უნდა იკვლიოს, რა დასკვნა გადის და რომ დაუდასტურებელი საკონტაქტო ადმინამდე ვერ მივა.
// აქვეა ადმინის გვერდის ლოგიკა (src/lib/game-control.js): რომელ ჩანართში რა ჩანს.
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import { blockedGroups, researchTodo, draftProblems, evidenceProblems, toDossier } from '../../scripts/lib/research.mjs';
import { controlView, answerGames, explainControl, notReady, hit } from '../../src/lib/game-control.js';

const read = (f) => fs.readFileSync(new URL(`../../${f}`, import.meta.url), 'utf8');
const game = (key, o = {}) => ({ key, name: `Game ${key}`, studio: 'kolkhi-games', matched: 'Other Dev', tries: 2, reasons: [{ rule: 2, text: 'მიზეზი პირველი' }, { rule: 2, text: 'მიზეზი მეორე' }], date: '2026-12-25', ...o });
const group = blockedGroups([game('1'), game('2')])[0];
const draft = (o = {}) => ({
  verdict: 'likely_no', title: 'დიდი ალბათობით, მათი არ არის', finding: 'მაღაზიაში სხვა დეველოპერი წერია და მხარდაჭერის ელფოსტაც სხვა აქვს.',
  sources: [{ label: 'Steam: Game 1', url: 'https://store.steampowered.com/app/1/', quote: 'Developer: Other Dev' }, { label: 'საიტი', url: 'https://kolkhi.example/', quote: 'Kolkhi makes games' }],
  channels: [{ kind: 'discord', value: 'https://discord.gg/kolkhi', source: 'https://kolkhi.example/' }, { kind: 'email', value: 'team@kolkhi.example', source: 'https://kolkhi.example/' }],
  letter: { lang: 'ka', subject: 'კითხვა: „Other Dev“ თქვენი სახელია?', body: 'გამარჯობა,\n\nSteam-ზე „Other Dev“-ის სახელით 2 თამაში ვიპოვეთ. რომელია თქვენი?\n\n{link}\n\nGGI-ის გუნდი' }, ...o,
});
const pages = (o = {}) => new Map(Object.entries({ 'https://store.steampowered.com/app/1/': 'Game 1\nDeveloper: Other Dev', 'https://kolkhi.example/': 'Kolkhi makes games <a href="https://discord.gg/kolkhi">x</a> TEAM@kolkhi.example', ...o }));

describe('რა არის საკვლევი', () => {
  it('მხოლოდ დაბლოკილი: მეორე ცდაზე მყოფი და ადმინის დაბრუნებული არა', () => {
    expect(blockedGroups([game('1', { tries: 1 })])).toEqual([]);
    expect(blockedGroups([game('1'), game('2')], [{ key: '1', studio: 'kolkhi-games', at: '2026-12-28T00:00:00Z' }])[0].games.map((g) => g.key)).toEqual(['2']);
  });
  it('დასკვნა მეორდება მხოლოდ მაშინ, როცა ჯგუფს თამაში დაემატა', () => {
    expect(researchTodo([group], [])).toEqual([group]);
    expect(researchTodo([group], [{ id: group.id, games: ['1', '2', '3'] }])).toEqual([]);
    expect(researchTodo([group], [{ id: group.id, games: ['1'] }])).toEqual([group]);
  });
});

describe('დასკვნის შემოწმება', () => {
  it('სრული დასკვნა გადის', () => { expect(draftProblems(draft(), group)).toEqual([]); expect(evidenceProblems(draft(), pages())).toEqual([]); });
  it.each([
    ['ვერდიქტი სიიდან', { verdict: 'maybe' }], ['ერთი წყარო', { sources: draft().sources.slice(1) }], ['უარხო', { channels: [] }],
    ['არხი სხვა საიტზე', { channels: [{ kind: 'discord', value: 'https://evil.example/x', source: 'https://kolkhi.example/' }] }],
    ['ერთი ტიპი ორჯერ', { channels: [draft().channels[0], draft().channels[0]] }],
    ['ბმულის ადგილის გარეშე', { letter: { ...draft().letter, body: draft().letter.body.replace('{link}', '') } }],
    ['სახელის გარეშე', { letter: { ...draft().letter, body: draft().letter.body.replace('Other Dev', 'X') } }],
    ['უცხო ბმული წერილში', { letter: { ...draft().letter, body: `${draft().letter.body} https://evil.example` } }],
    ['ვარაუდი წერილში', { letter: { ...draft().letter, body: `დიდი ალბათობით, თქვენი არ არის. ${draft().letter.body}` } }],
  ])('არ გადის: %s', (_, o) => expect(draftProblems(draft(o), group)).not.toEqual([]));
  it('გამოგონილი ციტატა, გაუხსნელი გვერდი და საკონტაქტო, რომელიც გვერდზე არ წერია, არ გადის', () => {
    expect(evidenceProblems(draft(), pages({ 'https://store.steampowered.com/app/1/': 'Developer: Kolkhi' }))).toHaveLength(1);
    expect(evidenceProblems(draft(), pages({ 'https://kolkhi.example/': '' }))).toHaveLength(3);
    expect(evidenceProblems(draft(), pages({ 'https://kolkhi.example/': 'Kolkhi makes games https://discord.gg/kolkhi' }))).toHaveLength(1);
  });
  it('სტუდიის ფაილში უკვე შემოწმებული ბმული ხელახლა არ მოწმდება, ელფოსტა კი ყოველთვის', () => {
    const p = pages({ 'https://kolkhi.example/': 'Kolkhi makes games' });
    expect(evidenceProblems(draft(), p, ['https://discord.gg/kolkhi/', 'team@kolkhi.example'])).toHaveLength(1);
  });
  it('ინახება მხოლოდ ნაცნობი ველები', () => {
    const d = toDossier({ ...draft(), phone: '555', channels: [{ ...draft().channels[0], person: 'x' }] }, group, '2026-12-28');
    expect(d).not.toHaveProperty('phone'); expect(d.channels[0]).not.toHaveProperty('person'); expect(d.games).toEqual(['1', '2']);
  });
  it('რეპოში შენახული დასკვნები იმავე წესებს გადის', () => {
    const groups = blockedGroups(JSON.parse(read('agents/watch/rejected.json')));
    for (const d of JSON.parse(read('agents/research/dossiers.json'))) expect(draftProblems(d, groups.find((g) => g.id === d.id) ?? null), d.id).toEqual([]);
  });
  it('მკვლევარი ვერაფერს აგზავნის: სკრიპტში გაგზავნა და გასაღები არ არის', () => {
    const code = read('scripts/research-games.mjs') + read('scripts/lib/research.mjs');
    expect(code).not.toMatch(/resend|RESEND|method:\s*'(POST|PUT|PATCH)'|SERVICE_ROLE|send_studio_letter/);
  });
});

describe('ადმინის გვერდი: რა სად ჩანს', () => {
  const site = { games: [{ slug: 'a', name: 'A', key: '10' }, { slug: 'b', name: 'B', key: '20', blocked: true }], rejected: [game('1'), game('2'), game('3', { tries: 1 })] };
  const db = (o = {}) => ({ blocks: [], returns: [], letters: [], names: [], ...o });
  it('ბაზის გარეშე საიტის მდგომარეობა ჩანს, ბაზით კი ბაზისა', () => {
    expect(controlView(site, null).counts).toEqual({ blocked: 3, added: 1, retry: 1 });
    expect(controlView(site, db()).counts).toEqual({ blocked: 2, added: 2, retry: 1 });
    expect(controlView(site, db({ blocks: [{ slug: 'a', reasons: [] }] })).added.map((g) => g.slug)).toEqual(['b']);
  });
  it('დაბრუნებული თამაში მეორე ცდის ჩანართშია, სანამ აგენტი ხელახლა არ დაბლოკავს ან არ დაამატებს', () => {
    const at = '2026-12-28T09:00:00Z'; const returns = [{ key: '1', name: 'Game 1', at }];
    expect(controlView(site, db({ returns })).counts).toEqual({ blocked: 1, added: 2, retry: 2 });
    const again = { ...site, rejected: [game('1', { returnedAt: '2026-12-28T09:00:00.000Z' }), game('2')] };
    expect(controlView(again, db({ returns })).counts.blocked).toBe(2);
    const added = { games: [...site.games, { slug: 'c', name: 'Game 1', key: '1' }], rejected: [game('2')] };
    expect(controlView(added, db({ returns })).returned).toEqual([]);
  });
  it('პასუხი: ყველა, ნაწილი, არცერთი; უცნობი სახელი არაფერს აბრუნებს', () => {
    expect(answerGames(group, { answer: 'all' })).toHaveLength(2);
    expect(answerGames(group, { answer: 'part', answer_games: ['Game 2', 'უცნობი'] }).map((g) => g.key)).toEqual(['2']);
    expect(answerGames(group, { answer: 'none' })).toEqual([]); expect(answerGames(group, null)).toEqual([]);
  });
  it('შეცდომა ქართულად იხსნება და ბაზის ტექსტი არ გამოდის', () => {
    expect(notReady({ code: 'PGRST202' })).toBe(true);
    expect(explainControl({ message: 'need two reasons' })).toContain('2 მიზეზი');
    expect(explainControl({ message: 'relation "x" violates' })).toBe('ვერ შეინახა. სცადე თავიდან.');
    expect(explainControl({ message: 'constructor' })).toBe('ვერ შეინახა. სცადე თავიდან.');
    expect(hit(' dig ', 'DIG Games')).toBe(true); expect(hit('x', null, 'abc')).toBe(false);
  });
});
