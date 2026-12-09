// ივენთების ლოგიკა: ფორმების შემოწმება, თანხის წაკითხვა, ჯამები, ანგარიშის ვადა. რიცხვები იგივე უნდა იყოს, რაც ბაზაში.
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import {
  KINDS, LINE_TYPES, CURRENCIES, STATUS_NAMES, LIMITS, BUCKET, DOC_TYPES, isEventId, kindName, todayTbilisi, isDay, addDays, lastDay, fmtDay, shortDay, dateRange,
  eventArgs, editEventArgs, parseAmount, lineArgs, reasonText, noteText, docCheck, docPath, isDocPath, docArgs, docUrl, isPdf,
  reportState, reportDeadline, reportName, REPORT_NAMES, totals, splitEvents, queueParts, explain, explainUpload,
} from '../../src/lib/events.js';
import { ACTION_NAMES, describeLog, logSubject } from '../../src/lib/roles.js';

const SQL = fs.readFileSync(new URL('../../supabase/migrations/009_events.sql', import.meta.url), 'utf8');
const EID = 'aaaaaaaa-0000-4000-8000-0000000000a1';
const FID = 'bbbbbbbb-0000-4000-8000-0000000000b2';
const TODAY = '2026-12-09';
const ABOUT = 'ორდღიანი ჯემი თბილისში: თემა ცხადდება დაწყებისას, გუნდები იქვე იკრიბება.';
const form = (over = {}) => ({ kind: 'jam', title: 'GGI ზამთრის ჯემი', organizer: 'GGI', starts: '2026-12-20', ends: '2026-12-21', place: 'თბილისი', about: ABOUT, link: '', openBooks: false, ...over });
const line = (over = {}) => ({ type: 'expense', amount: '250,50', currency: 'GEL', party: 'დარბაზი „ფაბრიკა“', purpose: 'დარბაზის ქირა', date: '2026-12-01', ...over });

describe('ტიპები და ლიმიტები იგივეა, რაც ბაზაში', () => {
  it('ივენთის ტიპები, სტრიქონის ტიპები, ვალუტები და სტატუსები', () => {
    expect(SQL).toContain(`kind in (${Object.keys(KINDS).map((k) => `'${k}'`).join(', ')})`);
    expect(SQL).toContain(`type in (${Object.keys(LINE_TYPES).map((k) => `'${k}'`).join(', ')})`);
    expect(SQL).toContain(`currency in (${CURRENCIES.map((k) => `'${k}'`).join(', ')})`);
    expect(SQL).toContain(`status in (${Object.keys(STATUS_NAMES).map((k) => `'${k}'`).join(', ')})`);
    for (const k of Object.keys(KINDS)) expect(kindName(k)).toBe(KINDS[k]);
    for (const odd of ['toString', '', null, undefined, 'party']) expect(kindName(odd)).toBe('ივენთი');
  });

  it('სიგრძეები და რაოდენობები', () => {
    const range = (name, [min, max]) => expect(SQL, name).toContain(`char_length(${name}) between ${min} and ${max}`);
    range('title', LIMITS.title);
    range('organizer', LIMITS.organizer);
    range('place', LIMITS.place);
    range('about', LIMITS.about);
    range('link', LIMITS.link);
    range('party', LIMITS.party);
    range('purpose', LIMITS.purpose);
    range('label', LIMITS.label);
    expect(SQL).toContain(`char_length(report_note) <= ${LIMITS.note}`);
    expect(SQL).toContain(`char_length(why) not between ${LIMITS.reason[0]} and ${LIMITS.reason[1]}`);
    expect(SQL).toContain(`amount <= ${LIMITS.amountMax}`);
    expect(SQL).toContain(`>= ${LIMITS.pending} then`);
    expect(SQL).toContain(`>= ${LIMITS.lines} then raise exception 'too many lines'`);
    expect(SQL).toContain(`>= ${LIMITS.docs} then raise exception 'too many docs'`);
    expect(SQL).toContain(`interval '24 hours') < ${LIMITS.uploadsPerDay}`);
    expect(SQL).toContain(`date '${LIMITS.firstDay}' and public.today_tbilisi() + ${LIMITS.aheadDays}`);
    expect(SQL).toContain(`e <= s + ${LIMITS.spanDays}`);
  });

  it('ფაილების ყუთი: სახელი, ზომა და ტიპები', () => {
    expect(SQL).toContain(`values ('${BUCKET}', '${BUCKET}', true, ${LIMITS.fileBytes}, array[${Object.keys(DOC_TYPES).map((t) => `'${t}'`).join(', ')}])`);
    expect(SQL).toContain(`[.](${Object.values(DOC_TYPES).join('|')})$`);
    expect(LIMITS.fileBytes).toBe(5 * 1024 * 1024);
  });
});

describe('თარიღები', () => {
  it('დღე არის ნამდვილი თარიღი yyyy-mm-dd ფორმით', () => {
    for (const ok of ['2026-12-09', '2024-02-29', '2010-01-01']) expect(isDay(ok), ok).toBe(true);
    for (const bad of ['2026-02-30', '2025-02-29', '2026-13-01', '09.12.2026', '2026-12-9', '', null, undefined, 20261209, '2026-12-09T10:00:00Z']) expect(isDay(bad), String(bad)).toBe(false);
  });

  it('დღეების დამატება თვისა და წლის საზღვარზე', () => {
    expect(addDays('2026-12-09', 30)).toBe('2027-01-08');
    expect(addDays('2024-02-28', 1)).toBe('2024-02-29');
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28');
    expect(addDays('2026-12-09', 0)).toBe('2026-12-09');
  });

  it('„დღეს“ თბილისის დროით ითვლება: შუაღამემდე ოთხი საათით ადრე იცვლება, ვიდრე UTC', () => {
    expect(todayTbilisi(new Date('2026-12-09T19:59:00Z'))).toBe('2026-12-09');
    expect(todayTbilisi(new Date('2026-12-09T20:00:00Z'))).toBe('2026-12-10');
    expect(isDay(todayTbilisi())).toBe(true);
  });

  it('დღე სიტყვებით: სასაათო სარტყელი დღეს არ ცვლის; შუალედი ერთ დღეზე ერთხელ იწერება', () => {
    expect(fmtDay('2026-12-20')).toBe(new Date('2026-12-20T12:00:00Z').toLocaleDateString('ka-GE', { year: 'numeric', month: 'long', day: 'numeric', timeZone: 'UTC' }));
    expect(fmtDay('2026-12-20')).toMatch(/2026/);
    expect(fmtDay('2026-12-20')).toMatch(/20/);
    for (const bad of ['', null, 'ხვალ', '2026-02-30']) expect(fmtDay(bad)).toBe('');
    expect(shortDay('2026-11-04')).toBe('04.11.2026');
    for (const bad of ['', null, 'ხვალ', '2026-02-30']) expect(shortDay(bad)).toBe('');
    expect(dateRange({ starts_on: '2026-12-20', ends_on: '2026-12-21' })).toBe(`${fmtDay('2026-12-20')} – ${fmtDay('2026-12-21')}`);
    expect(dateRange({ starts_on: '2026-12-20', ends_on: null })).toBe(fmtDay('2026-12-20'));
    expect(dateRange({ starts_on: '2026-12-20', ends_on: '2026-12-20' })).toBe(fmtDay('2026-12-20'));
    expect(dateRange(null)).toBe('');
  });

  it('ბოლო დღე: ერთდღიან ივენთზე დაწყების დღეა', () => {
    expect(lastDay({ starts_on: '2026-12-20', ends_on: '2026-12-21' })).toBe('2026-12-21');
    expect(lastDay({ starts_on: '2026-12-20', ends_on: null })).toBe('2026-12-20');
    expect(lastDay(null)).toBeUndefined();
  });
});

describe('ივენთის ფორმა', () => {
  it('სწორი ფორმა → ბაზის არგუმენტები; ტექსტი იჭრება; ცარიელი ბმული null-ია', () => {
    expect(eventArgs(form({ title: '  GGI ზამთრის ჯემი  ', link: ' https://example.com/jam ', openBooks: true }), TODAY)).toEqual({ args: {
      p_kind: 'jam', p_title: 'GGI ზამთრის ჯემი', p_organizer: 'GGI', p_starts: '2026-12-20', p_ends: '2026-12-21', p_place: 'თბილისი', p_about: ABOUT,
      p_link: 'https://example.com/jam', p_open_books: true,
    } });
    expect(eventArgs(form(), TODAY).args).toMatchObject({ p_link: null, p_open_books: false });
  });

  it('ერთდღიანი ივენთი: ცარიელი ან იგივე დასრულება null-ია', () => {
    expect(eventArgs(form({ ends: '' }), TODAY).args.p_ends).toBeNull();
    expect(eventArgs(form({ ends: '2026-12-20' }), TODAY).args.p_ends).toBeNull();
  });

  it('არასწორ ფორმას ბაზაში არ ვაგზავნით', () => {
    const bad = (over, re) => expect(eventArgs(form(over), TODAY).error, JSON.stringify(over)).toMatch(re);
    bad({ kind: 'party' }, /ტიპი/);
    bad({ kind: 'toString' }, /ტიპი/);
    bad({ title: 'აბგ' }, /სათაური უნდა იყოს 5-დან 120/);
    bad({ title: 'ა'.repeat(121) }, /სათაური/);
    bad({ title: 'ორი\nხაზი აქ' }, /სათაური ერთ ხაზზე/);
    bad({ organizer: 'ა' }, /ორგანიზატორი/);
    bad({ place: '' }, /ადგილი/);
    bad({ place: 'თბილისი\tფაბრიკა' }, /ადგილი ერთ ხაზზე/);
    bad({ starts: '' }, /დაწყების თარიღი/);
    bad({ starts: '2026-02-30' }, /დაწყების თარიღი/);
    bad({ starts: '2009-12-31' }, /დაწყების თარიღი არასწორია/);
    bad({ starts: addDays(TODAY, 1101), ends: '' }, /დაწყების თარიღი არასწორია/);
    bad({ ends: '2026-12-19' }, /დაწყებამდე/);
    bad({ ends: 'ხვალ' }, /დასრულების თარიღი/);
    bad({ ends: addDays('2026-12-20', 61) }, /მაქსიმუმ 60 დღე/);
    bad({ about: 'მოკლე აღწერა' }, /აღწერა ძალიან მოკლეა/);
    bad({ about: 'ა'.repeat(4001) }, /აღწერა ძალიან გრძელია/);
    for (const link of ['http://example.com/jam', 'example.com/jam', 'javascript:alert(1)', 'https://a.b', 'https://example.com/a b', 'https://example.com/"x', `https://example.com/${'a'.repeat(300)}`]) bad({ link }, /https/);
    for (const odd of [null, undefined, {}, 'x']) expect(eventArgs(odd, TODAY).error).toBeTruthy();
  });

  it('საზღვრები გადის: 1100 დღე წინ, 60-დღიანი ივენთი, ძველი ივენთი', () => {
    expect(eventArgs(form({ starts: addDays(TODAY, 1100), ends: '' }), TODAY).args).toBeTruthy();
    expect(eventArgs(form({ ends: addDays('2026-12-20', 60) }), TODAY).args).toBeTruthy();
    expect(eventArgs(form({ starts: '2010-01-01', ends: '' }), TODAY).args).toBeTruthy();
    expect(eventArgs(form({ about: 'ა'.repeat(30) }), TODAY).args).toBeTruthy();
    expect(eventArgs(form({ title: '🎮'.repeat(5) }), TODAY).args).toBeTruthy(); // ემოჯი ერთი სიმბოლოა, როგორც ბაზაში
  });

  it('შესწორებას ივენთის ნომერი სჭირდება', () => {
    expect(editEventArgs(EID, form(), TODAY).args).toMatchObject({ eid: EID, p_kind: 'jam', p_title: 'GGI ზამთრის ჯემი' });
    expect(editEventArgs(EID, form({ title: '' }), TODAY).error).toMatch(/სათაური/);
    for (const odd of ['', 'abc', null, `${EID}x`]) expect(editEventArgs(odd, form(), TODAY).error).toMatch(/ვერ მოიძებნა/);
    expect(isEventId(EID)).toBe(true);
  });
});

describe('თანხა', () => {
  it('კითხულობს ქართულ და ინგლისურ ჩანაწერს', () => {
    expect(parseAmount('250')).toBe(250);
    expect(parseAmount('250,5')).toBe(250.5);
    expect(parseAmount('250.50')).toBe(250.5);
    expect(parseAmount(' 1 250,50 ')).toBe(1250.5);
    expect(parseAmount('1 250')).toBe(1250);
    expect(parseAmount(0.01)).toBe(0.01);
    expect(parseAmount('100000000')).toBe(100000000);
  });

  it('უარს ამბობს ყველაფერზე, რასაც ბაზა არ მიიღებს', () => {
    for (const bad of ['', '0', '0,00', '-5', '1,234.50', '12,345', '1e3', 'ასი', '100000000,01', '1000000000', '5 ლარი', '.5', '5.', null, undefined, NaN, Infinity]) expect(parseAmount(bad), String(bad)).toBeNull();
  });
});

describe('ანგარიშის სტრიქონი', () => {
  it('სწორი სტრიქონი → ბაზის არგუმენტები; ცარიელი „ვისგან“ null-ია', () => {
    expect(lineArgs(EID, line(), TODAY)).toEqual({ args: { eid: EID, p_type: 'expense', p_amount: 250.5, p_currency: 'GEL', p_party: 'დარბაზი „ფაბრიკა“', p_purpose: 'დარბაზის ქირა', p_date: '2026-12-01' } });
    expect(lineArgs(EID, line({ type: 'income', party: '  ', amount: '1 000', currency: 'USD' }), TODAY).args).toMatchObject({ p_type: 'income', p_party: null, p_amount: 1000, p_currency: 'USD' });
    expect(lineArgs(EID, line({ date: addDays(TODAY, 1) }), TODAY).args).toBeTruthy(); // ბაზა ერთ დღეს პატიობს (სასაათო სარტყელი)
  });

  it('არასწორი სტრიქონი ბაზამდე არ მიდის', () => {
    const bad = (over, re) => expect(lineArgs(EID, line(over), TODAY).error, JSON.stringify(over)).toMatch(re);
    bad({ type: 'gift' }, /შემოსავალი თუ ხარჯი/);
    bad({ amount: '0' }, /თანხა/);
    bad({ amount: '12,345' }, /თანხა/);
    bad({ currency: 'RUB' }, /ვალუტა/);
    bad({ party: 'ა' }, /ვისგან ან ვისთვის/);
    bad({ party: 'ორი\nხაზი' }, /ვისგან ან ვისთვის/);
    bad({ purpose: 'აბ' }, /რისთვის/);
    bad({ purpose: 'ა'.repeat(201) }, /რისთვის/);
    bad({ date: '' }, /მიუთითე თარიღი/);
    bad({ date: addDays(TODAY, 2) }, /მომავალში/);
    bad({ date: '2009-12-31' }, /თარიღი/);
    expect(lineArgs('x', line(), TODAY).error).toMatch(/ვერ მოიძებნა/);
    for (const odd of [null, undefined, {}]) expect(lineArgs(EID, odd, TODAY).error).toBeTruthy();
  });

  it('მიზეზი და შენიშვნა', () => {
    expect(reasonText('  თანხა შეცდომით ჩავწერე  ')).toEqual({ reason: 'თანხა შეცდომით ჩავწერე' });
    for (const why of ['', 'ა', null, 'ა'.repeat(301)]) expect(reasonText(why).error).toMatch(/მიზეზი/);
    expect(noteText('  ნაშთი გადავიდა შემდეგ ჯემზე.  ')).toEqual({ note: 'ნაშთი გადავიდა შემდეგ ჯემზე.' });
    for (const empty of ['', '   ', null, undefined]) expect(noteText(empty)).toEqual({ note: null });
    expect(noteText('ა'.repeat(1000)).note).toHaveLength(1000);
    expect(noteText('ა'.repeat(1001)).error).toMatch(/გრძელია/);
  });
});

describe('დოკუმენტები', () => {
  it('ფაილი: მხოლოდ ფოტო ან PDF, 5 MB-მდე', () => {
    expect(docCheck({ type: 'image/jpeg', size: 1000 })).toEqual({ ext: 'jpg', type: 'image/jpeg' });
    expect(docCheck({ type: 'application/pdf', size: LIMITS.fileBytes }).ext).toBe('pdf');
    expect(docCheck({ type: 'image/webp', size: 1 }).ext).toBe('webp');
    for (const type of ['image/gif', 'image/svg+xml', 'text/html', 'application/zip', '', 'toString', undefined]) expect(docCheck({ type, size: 10 }).error, String(type)).toMatch(/JPG, PNG, WebP/);
    expect(docCheck({ type: 'image/png', size: 0 }).error).toMatch(/ცარიელია/);
    expect(docCheck({ type: 'image/png', size: LIMITS.fileBytes + 1 }).error).toMatch(/მაქსიმუმ 5 MB/);
    for (const odd of [null, undefined, {}]) expect(docCheck(odd).error).toBeTruthy();
  });

  it('ფაილის ადგილი: ივენთის ნომერი, შემთხვევითი ნომერი და გაფართოება; ორიგინალი სახელი არ ინახება', () => {
    const path = docPath(EID, FID, 'pdf');
    expect(path).toBe(`${EID}/${FID}.pdf`);
    expect(isDocPath(path)).toBe(true);
    for (const bad of [`${EID}/${FID}.exe`, `${EID}/${FID}`, `${EID}/../${FID}.pdf`, `${EID}/ჩეკი.pdf`, `x/${FID}.pdf`, `${EID}/${FID}.pdf?x=1`, `/${EID}/${FID}.pdf`, '', null]) expect(isDocPath(bad), String(bad)).toBe(false);
  });

  it('დოკუმენტის ჩანაწერი: სახელი სავალდებულოა, სტრიქონი არა', () => {
    const path = docPath(EID, FID, 'jpg');
    expect(docArgs(EID, '', path, '  დარბაზის ინვოისი  ')).toEqual({ args: { eid: EID, p_line: null, p_path: path, p_label: 'დარბაზის ინვოისი' } });
    expect(docArgs(EID, '12', path, 'ჩეკი').args.p_line).toBe(12);
    expect(docArgs(EID, null, path, 'ჩეკი').args.p_line).toBeNull();
    for (const lbl of ['', 'ა', 'ა'.repeat(121), 'ორი\nხაზი']) expect(docArgs(EID, '', path, lbl).error).toMatch(/რა დოკუმენტია/);
    for (const lineId of ['x', '0', '-1', '1.5']) expect(docArgs(EID, lineId, path, 'ჩეკი').error, lineId).toMatch(/სტრიქონი/);
    // ფაილი სხვა ივენთის საქაღალდეშია
    expect(docArgs(FID, '', path, 'ჩეკი').error).toMatch(/ფაილი ვერ მოიძებნა/);
    expect(docArgs(EID, '', 'x.pdf', 'ჩეკი').error).toMatch(/ფაილი ვერ მოიძებნა/);
  });

  it('საჯარო ბმული მხოლოდ ჩვენს ყუთზე მიდის', () => {
    const path = docPath(EID, FID, 'png');
    expect(docUrl('https://x.supabase.co/', path)).toBe(`https://x.supabase.co/storage/v1/object/public/event-docs/${path}`);
    expect(docUrl('https://x.supabase.co', path)).toBe(`https://x.supabase.co/storage/v1/object/public/event-docs/${path}`);
    for (const bad of [null, '', '../../auth/v1/logout', 'https://evil.example/x.pdf', `${path}?download=1`]) expect(docUrl('https://x.supabase.co', bad)).toBeNull();
    expect(isPdf(docPath(EID, FID, 'pdf'))).toBe(true);
    expect(isPdf(path)).toBe(false);
    expect(isPdf(null)).toBe(false);
  });
});

describe('ანგარიშის მდგომარეობა', () => {
  const ev = (over = {}) => ({ starts_on: '2026-11-01', ends_on: '2026-11-02', open_books: true, report_at: null, ...over });

  it('გამოქვეყნებული ანგარიში ყოველთვის „ღია ანგარიშია“', () => {
    expect(reportState(ev({ report_at: '2026-11-10T10:00:00Z' }), TODAY)).toBe('open');
    expect(reportState(ev({ report_at: '2026-11-10T10:00:00Z', open_books: false }), '2030-01-01')).toBe('open');
    expect(reportName('open')).toBe('ღია ანგარიში');
  });

  it('ვინც ანგარიშს არ დაჰპირდა, მასზე არაფერი ჩანს', () => {
    expect(reportState(ev({ open_books: false }), TODAY)).toBe('none');
    expect(reportState(ev({ open_books: false }), '2030-01-01')).toBe('none');
    expect(reportName('none')).toBeNull();
    for (const odd of [null, undefined, {}, { open_books: true }]) expect(reportState(odd, TODAY)).toBe('none');
  });

  it('დაპირებული ანგარიში: ივენთამდე, 30-დღიან ვადაში და ვადის შემდეგ', () => {
    const e = ev();
    expect(reportDeadline(e)).toBe('2026-12-02');
    expect(reportState(e, '2026-10-20')).toBe('promised');
    expect(reportState(e, '2026-11-02')).toBe('promised'); // ბოლო დღე ჯერ ივენთია
    expect(reportState(e, '2026-11-03')).toBe('due');
    expect(reportState(e, '2026-12-02')).toBe('due'); // ვადის ბოლო დღე
    expect(reportState(e, '2026-12-03')).toBe('overdue');
    expect(reportName('overdue')).toBe('ანგარიში მოლოდინში');
  });

  it('ერთდღიანი ივენთის ვადა დაწყების დღიდან ითვლება', () => {
    const e = ev({ ends_on: null });
    expect(reportDeadline(e)).toBe('2026-12-01');
    expect(reportState(e, '2026-12-01')).toBe('due');
    expect(reportState(e, '2026-12-02')).toBe('overdue');
  });

  it('ყველა მდგომარეობას, გარდა „არა“-სი, აქვს წარწერა', () => {
    expect(Object.keys(REPORT_NAMES).sort()).toEqual(['due', 'open', 'overdue', 'promised']);
    expect(reportName('toString')).toBeNull();
    expect(LIMITS.reportDays).toBe(30);
  });
});

describe('ჯამები', () => {
  const l = (type, amount, currency = 'GEL', over = {}) => ({ type, amount, currency, voided_at: null, ...over });

  it('შემოსავალი, ხარჯი და ნაშთი ვალუტების მიხედვით', () => {
    expect(totals([l('income', '1000.00'), l('expense', '250.50'), l('expense', 99.5), l('income', '300', 'USD')])).toEqual([
      { currency: 'GEL', income: 1000, expense: 350, balance: 650 },
      { currency: 'USD', income: 300, expense: 0, balance: 300 },
    ]);
  });

  it('თეთრებს ზუსტად ითვლის', () => {
    expect(totals([l('income', '0.10'), l('income', '0.20'), l('expense', '0.30')])).toEqual([{ currency: 'GEL', income: 0.3, expense: 0.3, balance: 0 }]);
    expect(totals([l('expense', '19.99'), l('expense', '0.01')])[0]).toMatchObject({ expense: 20, balance: -20 });
  });

  it('გაუქმებული და გატეხილი სტრიქონი არ ითვლება; ვალუტების რიგი მუდმივია', () => {
    expect(totals([l('income', '100', 'EUR'), l('income', '50', 'GEL'), l('expense', '70', 'GEL', { voided_at: '2026-12-01T10:00:00Z' }), l('gift', '5'), l('income', 'x'), l('income', '5', 'RUB'), null]))
      .toEqual([{ currency: 'GEL', income: 50, expense: 0, balance: 50 }, { currency: 'EUR', income: 100, expense: 0, balance: 100 }]);
    for (const odd of [null, undefined, 'x', {}, []]) expect(totals(odd)).toEqual([]);
  });
});

describe('სიები', () => {
  const id = (n) => `${String(n).padStart(8, '0')}-0000-4000-8000-000000000000`;
  const e = (n, starts_on, ends_on = null, over = {}) => ({ id: id(n), starts_on, ends_on, ...over });

  it('მომავალი: უახლოესი პირველი; ჩატარებული: ბოლო პირველი; დღევანდელი და მიმდინარე მომავალშია', () => {
    const { upcoming, past } = splitEvents([e(1, '2026-10-01'), e(2, '2027-03-01'), e(3, TODAY), e(4, '2026-12-08'), e(5, '2026-12-07', '2026-12-10'), e(6, '2026-12-20')], TODAY);
    expect(upcoming.map((x) => x.id)).toEqual([id(5), id(3), id(6), id(2)]);
    expect(past.map((x) => x.id)).toEqual([id(4), id(1)]);
  });

  it('გატეხილ სტრიქონს ტოვებს', () => {
    expect(splitEvents([{ id: 'x', starts_on: TODAY }, { id: id(1), starts_on: 'ხვალ' }, null, e(2, TODAY)], TODAY)).toEqual({ upcoming: [e(2, TODAY)], past: [] });
    for (const odd of [null, undefined, 'x']) expect(splitEvents(odd, TODAY)).toEqual({ upcoming: [], past: [] });
  });

  it('გუნდის რიგი იყოფა: გადასაწყვეტი და დამალული', () => {
    const rows = [e(1, TODAY, null, { status: 'pending' }), e(2, TODAY, null, { status: 'hidden' }), e(3, TODAY, null, { status: 'pending' }), { id: 'x', status: 'pending' }];
    expect(queueParts(rows)).toEqual({ pending: [rows[0], rows[2]], hidden: [rows[1]] });
    expect(queueParts(null)).toEqual({ pending: [], hidden: [] });
  });
});

describe('ბაზის შეცდომები და ჟურნალი', () => {
  it('ბაზის ყველა შეცდომას აქვს გასაგები ტექსტი', () => {
    const raised = new Set([...SQL.matchAll(/raise exception '([^']+)'/g)].map((m) => m[1]));
    const generic = explain({ message: 'something else' });
    // ეს მხოლოდ გატეხილი მოთხოვნისას ჩნდება ან კომენტარებს ეკუთვნის (მათ src/lib/posts.js თარგმნის).
    const elsewhere = new Set(['bad flag', 'bad request', 'bad comment', 'too many comments', 'too many flags', 'not yourself']);
    for (const code of raised) if (!elsewhere.has(code)) expect(explain({ message: code }), code).not.toBe(generic);
    expect([...raised].filter((c) => !elsewhere.has(c)).sort()).toEqual([
      'already voided', 'bad decision', 'bad doc', 'bad event', 'bad line', 'bad report', 'empty report', 'file not removed', 'forbidden', 'has docs',
      'no file', 'not approved', 'not found', 'not signed in', 'reason required', 'report published', 'too early', 'too many docs', 'too many events', 'too many lines',
    ]);
    expect(explain({ message: 'too many events' })).toContain(String(LIMITS.pending));
    for (const odd of [null, undefined, {}, 'x']) expect(explain(odd)).toBe(generic);
  });

  it('ატვირთვის შეცდომა გასაგებად', () => {
    expect(explainUpload({ message: 'The object exceeded the maximum allowed size' })).toMatch(/მაქსიმუმ 5 MB/);
    expect(explainUpload({ message: 'mime type text/html is not supported' })).toMatch(/JPG, PNG, WebP/);
    expect(explainUpload({ message: 'new row violates row-level security policy' })).toMatch(/დღეში მაქსიმუმ 40 ფაილი/);
    for (const odd of [null, {}, { message: 'boom' }]) expect(explainUpload(odd)).toBe('ფაილი ვერ აიტვირთა. სცადე ცოტა ხანში.');
  });

  it('ბაზის ყველა ჩანაწერს ჟურნალში აქვს სახელი და იკითხება', () => {
    const logged = new Set([...SQL.matchAll(/'((?:event|doc)_[a-z]+)'/g)].map((m) => m[1]).filter((a) => /^(event_(approve|reject|hide|restore)|doc_remove)$/.test(a)));
    expect([...logged].sort()).toEqual(['doc_remove', 'event_approve', 'event_hide', 'event_reject', 'event_restore']);
    for (const action of logged) expect(ACTION_NAMES[action], action).toBeTruthy();
    expect(logSubject({ action: 'event_approve', detail: { title: 'GGI ზამთრის ჯემი' } })).toBe('GGI ზამთრის ჯემი');
    expect(logSubject({ action: 'doc_remove', detail: { title: 'GGI ზამთრის ჯემი' } })).toBe('GGI ზამთრის ჯემი');
    expect(logSubject({ action: 'event_hide', detail: {} })).toBe('ივენთი');
    expect(describeLog({ action: 'event_approve', detail: { title: 'ჯემი' } })).toBe('');
    expect(describeLog({ action: 'event_reject', detail: { title: 'ჯემი', reason: 'რეკლამაა' } })).toBe(' — მიზეზი: რეკლამაა');
    expect(describeLog({ action: 'event_hide', detail: { reason: 'ყალბი ივენთია' } })).toBe(' — მიზეზი: ყალბი ივენთია');
    expect(describeLog({ action: 'doc_remove', detail: { label: 'ამონაწერი', reason: 'პირადი ნომერი ჩანს' } })).toBe(' — „ამონაწერი“ — მიზეზი: პირადი ნომერი ჩანს');
  });
});
