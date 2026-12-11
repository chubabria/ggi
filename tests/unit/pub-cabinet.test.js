// გამომცემლის კაბინეტი: მდგომარეობა, ჩანართები, ბარათის წარწერები, კრიტერიუმების ფორმა და პაუზის თარიღი.
import { describe, it, expect } from 'vitest';
import {
  t, T, cabinetView, pauseState, pauseLabel, pauseArgs, addDays, tabOf, tabCounts, firstTab, tabLabel, cardState, answerButtons,
  doneText, deliveryMeta, needLabels, safeUrl, dayText, criteriaChips, criteriaArgs, criteriaForm, freqOf, freqOptions, reasonOptions, choices,
} from '../../src/lib/pub-cabinet.js';
import { GENRE_CODES, DECLINE_REASONS, EMAIL_FREQ } from '../../src/lib/publishers.js';

const pub = (over = {}) => ({
  id: 'p1', slug: 'quietfox', name: 'Quietfox Publishing', country: 'PL', city: 'Warsaw', site: 'https://quietfox.example', contact_email: 'hi@quietfox.example',
  contact_phone: '+48 1', about: 'We publish.', delivery: 'account', status: 'approved', reason: '', paused: false, paused_until: null, accepting: true,
  genres: ['Strategy', 'Simulation'], platforms: ['pc', 'console'], stages: ['vertical_slice', 'demo'], offers: ['funding', 'marketing'], budget: '$20k–$150k',
  pitch_wants: 'Trailer first.', response_days: 7, games_published: 24, lang: 'en', email_freq: 'weekly', ...over,
});

describe('ტექსტები', () => {
  it('ყველა ტექსტს ორივე ენა აქვს; ცვლადი ჩაისმება', () => {
    for (const [k, v] of Object.entries(T)) { expect(v.ka, k).toBeTruthy(); expect(v.en, k).toBeTruthy(); }
    expect(t('pausedUntil', 'ka', { d: '2027-02-01' })).toBe('დაპაუზებულია 2027-02-01-მდე');
    expect(t('pausedUntil', 'en', { d: '2027-02-01' })).toBe('Paused until 2027-02-01');
    expect(t('title', 'xx')).toBe('გამომცემლის კაბინეტი');
  });
});

describe('cabinetView', () => {
  it('გამომცემლის გარეშე, განხილვაში, უარყოფილი, გუნდის მიერ შეჩერებული, დამტკიცებული', () => {
    expect(cabinetView([])).toEqual({ view: 'none', pub: null });
    expect(cabinetView(null).view).toBe('none');
    expect(cabinetView([pub({ status: 'pending' })]).view).toBe('pending');
    expect(cabinetView([pub({ status: 'rejected', reason: 'no' })]).view).toBe('rejected');
    expect(cabinetView([pub({ status: 'paused' })]).view).toBe('staff_paused');
    const v = cabinetView([pub(), pub({ id: 'old', status: 'rejected' })]);
    expect(v.view).toBe('approved');
    expect(v.pub.id).toBe('p1'); // ბაზა ცოცხალს პირველს აბრუნებს
  });
});

describe('პაუზა', () => {
  const today = '2026-12-11';
  it('pauseState: თარიღამდე, უვადოდ, ვადაგასული, არადამტკიცებული', () => {
    expect(pauseState(pub(), today)).toEqual({ paused: false, until: '' });
    expect(pauseState(pub({ paused: true, paused_until: '2027-02-01' }), today)).toEqual({ paused: true, until: '2027-02-01' });
    expect(pauseState(pub({ paused: true }), today)).toEqual({ paused: true, until: '' });
    expect(pauseState(pub({ paused: true, paused_until: '2026-12-11' }), today).paused).toBe(false); // თარიღი დადგა: ისევ იღებს
    expect(pauseState(pub({ status: 'pending', paused: true }), today).paused).toBe(false);
    expect(pauseLabel(pub({ paused: true, paused_until: '2027-02-01' }), 'ka', today)).toBe('დაპაუზებულია 2027-02-01-მდე');
    expect(pauseLabel(pub({ paused: true }), 'en', today)).toBe('Paused');
    expect(pauseLabel(pub(), 'ka', today)).toBe('');
  });
  it('pauseArgs: ცარიელი = უვადოდ; მხოლოდ ხვალიდან ერთ წლამდე, ნამდვილი თარიღი', () => {
    expect(pauseArgs('', today)).toEqual({ until: null });
    expect(pauseArgs('2026-12-12', today)).toEqual({ until: '2026-12-12' });
    expect(pauseArgs(addDays(today, 366), today)).toEqual({ until: '2027-12-12' });
    for (const bad of ['2026-12-11', '2026-12-01', '2027-12-13', '2027-02-30', '12/01/2027', 'x']) expect(pauseArgs(bad, today).error, bad).toBeTruthy();
    expect(pauseArgs('x', today, 'en').error).toMatch(/future/);
  });
  it('addDays თვესა და წელს გადადის', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2027-03-01', -1)).toBe('2027-02-28');
  });
});

describe('ჩანართები', () => {
  const d = (over = {}) => ({ id: 'd', status: 'sent', seen_at: null, ...over });
  it('ჩანართი ჩატვირთვის დროინდელი „ნანახით“: ეკრანზე ნანახი ბარათი „ახალიდან“ არ ქრება', () => {
    expect(tabOf(d())).toBe('new');
    expect(tabOf(d({ seen_at: '2026-12-10' }))).toBe('seen');
    expect(tabOf(d({ seen_at: '2026-12-11', seen0: null }))).toBe('new');
    expect(tabOf(d({ status: 'more_info', seen0: null }))).toBe('seen');
    expect(tabOf(d({ status: 'interested', seen0: null }))).toBe('interested');
    expect(tabOf(d({ status: 'declined' }))).toBe('declined');
  });
  it('რიცხვები და პირველი არაცარიელი ჩანართი', () => {
    const list = [d(), d({ seen_at: 'x' }), d({ status: 'interested' }), d({ status: 'more_info' })];
    expect(tabCounts(list)).toEqual({ new: 1, seen: 2, interested: 1, declined: 0 });
    expect(tabCounts(null)).toEqual({ new: 0, seen: 0, interested: 0, declined: 0 });
    expect(firstTab({ new: 0, seen: 0, interested: 2, declined: 1 })).toBe('interested');
    expect(firstTab({ new: 0, seen: 0, interested: 0, declined: 0 })).toBe('new');
    expect(tabLabel('seen', 'ka')).toBe('ნანახი');
    expect(tabLabel('declined', 'en')).toBe('Not a fit');
  });
});

describe('ბარათი', () => {
  it('ნიშანი და ღილაკები სტატუსის მიხედვით', () => {
    expect(cardState({ status: 'sent', seen_at: null })).toEqual({ key: 'new', text: 'ახალი' });
    expect(cardState({ status: 'sent', seen_at: 'x' }, 'en')).toEqual({ key: 'seen', text: 'Seen' });
    expect(cardState({ status: 'more_info' }).key).toBe('more_info');
    expect(cardState({ status: 'declined' }).text).toBe('არ მერგება');
    expect(answerButtons({ status: 'sent' })).toEqual(['interested', 'more_info', 'declined']);
    expect(answerButtons({ status: 'more_info' })).toEqual(['interested', 'declined']);
    expect(answerButtons({ status: 'interested' })).toEqual([]);
    expect(answerButtons({ status: 'declined' })).toEqual([]);
  });
  it('პასუხის შემდეგ ტექსტი', () => {
    expect(doneText('interested', 'ok')).toEqual({ ok: true, text: expect.stringMatching(/საკონტაქტო/) });
    expect(doneText('declined', 'ok', 'en').text).toMatch(/Thank you/);
    expect(doneText('more_info', 'already').text).toMatch(/უკვე უპასუხე/);
    expect(doneText('interested', 'invalid')).toEqual({ ok: false, text: expect.stringMatching(/ამოიღო/) });
  });
  it('მეტა: სტუდია, ჟანრები, პლატფორმები, სტადია; საჭიროებები ორ ენაზე', () => {
    const del = { genres: ['Puzzle', 'Simulation'], platforms: ['pc', 'mobile'], stage: 'demo', needs: ['funding', 'qa'] };
    expect(deliveryMeta(del, { studio: 'Studio X' })).toBe('Studio X · თავსატეხი, სიმულაცია · PC, Mobile · დემო');
    expect(deliveryMeta(del, { lang: 'en' })).toBe('Puzzle, Simulation · PC, Mobile · Demo');
    expect(deliveryMeta({})).toBe('');
    expect(needLabels(del)).toEqual(['დაფინანსება', 'QA']);
    expect(needLabels(del, 'en')).toEqual(['Funding', 'QA']);
  });
  it('safeUrl მხოლოდ https-ს უშვებს', () => {
    expect(safeUrl('https://youtu.be/x')).toBe('https://youtu.be/x');
    for (const bad of ['javascript:alert(1)', 'http://x.example', 'https://x y', 'https://"><img', '', null, ' data:text/html,1']) expect(safeUrl(bad), String(bad)).toBe('');
  });
  it('dayText: დღეს, გუშინ, თარიღი თბილისის დღით', () => {
    const now = Date.parse('2026-12-11T10:00:00Z'); // თბილისში 14:00
    expect(dayText('2026-12-11T01:00:00Z', now)).toBe('დღეს');
    expect(dayText('2026-12-10T20:30:00Z', now)).toBe('დღეს'); // თბილისში უკვე 11-ია
    expect(dayText('2026-12-10T10:00:00Z', now, 'en')).toBe('yesterday');
    expect(dayText('2026-12-03T10:00:00Z', now)).toBe('3 დეკემბერი');
    expect(dayText('2025-12-03T10:00:00Z', now, 'en')).toBe('December 3, 2025');
    expect(dayText('nope', now)).toBe('');
  });
});

describe('კრიტერიუმები', () => {
  it('შეჯამება: კოდები წარწერებად, ცარიელი ბიუჯეტი არ ჩანს', () => {
    expect(criteriaChips(pub())).toEqual(['Strategy', 'სიმულაცია', 'PC', 'Console', 'Vertical slice', 'დემო', 'დაფინანსება', 'მარკეტინგი', '$20k–$150k']);
    expect(criteriaChips(pub({ budget: '' }), 'en')).toContain('Funding');
    expect(criteriaChips(pub({ budget: '  ' }))).not.toContain('');
    expect(criteriaChips(null)).toEqual([]);
  });
  it('ფორმა ივსება ბაზის სტრიქონიდან და იმავე ფორმით ბრუნდება: სახელი, ქვეყანა და მიწოდება არ იგზავნება', () => {
    const f = criteriaForm(pub());
    expect(f).toMatchObject({ email: 'hi@quietfox.example', responseDays: '7', gamesPublished: '24', genres: ['Strategy', 'Simulation'] });
    const r = criteriaArgs({ ...f, genres: ['Puzzle'], name: 'Hacked', country: 'GE' }, pub());
    expect(r.error).toBeUndefined();
    expect(r.p).not.toHaveProperty('name');
    expect(r.p).not.toHaveProperty('country');
    expect(r.p).not.toHaveProperty('delivery');
    expect(r.p).not.toHaveProperty('consent');
    expect(r.p).toMatchObject({ genres: ['Puzzle'], platforms: ['pc', 'console'], response_days: 7, games_published: 24, lang: 'en' });
    expect(r.p).not.toHaveProperty('contact_email'); // მეილს მხოლოდ გუნდი ცვლის
    expect(criteriaArgs({ ...criteriaForm(pub()), email: 'other@x.example' }, pub()).p).not.toHaveProperty('contact_email');
    expect(criteriaForm(pub({ response_days: null })).responseDays).toBe('');
  });
  it('არასწორი ველი → შეცდომა (იგივე წესით, რაც განაცხადში)', () => {
    const f = criteriaForm(pub());
    expect(criteriaArgs({ ...f, genres: [] }, pub()).error).toMatch(/ჟანრ/);
    expect(criteriaArgs({ ...f, stages: [] }, pub(), 'en').error).toMatch(/stage/);
    expect(criteriaArgs({ ...f, site: 'http://x.example' }, pub()).error).toMatch(/https/);
    expect(criteriaArgs({ ...f, responseDays: '99' }, pub()).error).toBeTruthy();
  });
  it('არჩევანი და მეილის სიხშირე', () => {
    // იგივე კოდები, ეკრანზე ნაჩვენები სახელით დალაგებული: ქართულზე ჯერ ქართული სახელები, ინგლისურზე ანბანით.
    const ka = choices().genres;
    expect([...ka.map((g) => g.value)].sort()).toEqual([...GENRE_CODES].sort());
    expect(ka.slice(0, 3)).toEqual([{ value: 'Survival', label: 'გადარჩენა' }, { value: 'Puzzle', label: 'თავსატეხი' }, { value: 'Racing', label: 'რბოლა' }]);
    expect(ka.find((g) => g.value === 'Action').label).toBe('Action');
    const en = choices('en').genres;
    expect(en.map((g) => g.label)).toEqual(en.map((g) => g.value));
    expect(en.find((g) => g.value === 'Puzzle').label).toBe('Puzzle');
    expect(choices('en').stages.find((s) => s.value === 'nearly_done').label).toBe('Nearly done');
    expect(freqOptions().map((o) => o.value)).toEqual(Object.keys(EMAIL_FREQ));
    expect(freqOf(pub({ email_freq: 'never' }))).toBe('never');
    expect(freqOf(pub({ email_freq: 'bogus' }))).toBe('weekly');
    expect(reasonOptions().map((o) => o.value)).toEqual(Object.keys(DECLINE_REASONS));
  });
});
