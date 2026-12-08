import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import { REPORT_STATUS, REPORT_MIN, LIMITS, phase, testFor, openSlugs, isBuildUrl, minutesText, dayOf, reportArgs, answer, openArgs, editArgs, digest } from '../../src/lib/playtests.js';
import { POINTS, BADGES } from '../../src/lib/levels.js';
import { ACTION_NAMES, describeLog, logSubject } from '../../src/lib/roles.js';
import { closesAt } from '../../src/lib/rewards.js';

const NOW = Date.parse('2026-12-08T12:00:00Z');
const SQL = fs.readFileSync(new URL('../../supabase/migrations/007_playtests.sql', import.meta.url), 'utf8');
const PID = '99999999-9999-4999-8999-999999999999';
const test = (over = {}) => ({ id: PID, game_slug: 'hellven', focus: 'შეამოწმე პირველი დონე და მართვა.', platforms: 'Windows', status: 'open', closes_at: null, closed_at: null, reports: 0, ...over });
const LONG = 'პირველ დონეზე კარი არ იღება, თუ გასაღებს ზურგიდან მიუახლოვდები.';
const form = (over = {}) => ({ device: 'Windows 11, GTX 1060', minutes: '45', liked: 'ატმოსფერო', problems: LONG, ideas: '', ...over });
const admin = (over = {}) => ({ game: 'hellven', url: 'https://example.itch.io/hellven-demo', focus: 'შეამოწმე პირველი დონე და მართვა.', platforms: 'Windows', closes: '', ...over });

describe('მდგომარეობა', () => {
  it('ღიაა, სანამ არ დაიხურა და ვადა არ გასულა', () => {
    expect(phase(test(), NOW)).toBe('open');
    expect(phase(test({ closes_at: '2026-12-09T00:00:00Z' }), NOW)).toBe('open');
    expect(phase(test({ closes_at: '2026-12-08T12:00:00Z' }), NOW)).toBe('closed');
    expect(phase(test({ status: 'closed' }), NOW)).toBe('closed');
    for (const odd of [null, undefined, {}, { status: 'future' }]) expect(phase(odd, NOW)).toBe('closed');
  });

  it('თამაშის გვერდი ირჩევს ღია ტესტს, თუ არა და ბოლოს დახურულს', () => {
    const old = test({ id: 'a', status: 'closed', closed_at: '2026-10-01T00:00:00Z' });
    const newer = test({ id: 'b', status: 'closed', closed_at: '2026-11-20T00:00:00Z' });
    const open = test({ id: 'c' });
    const other = test({ id: 'd', game_slug: 'they' });
    expect(testFor([old, newer, open, other], 'hellven', NOW).id).toBe('c');
    expect(testFor([old, newer, other], 'hellven', NOW).id).toBe('b');
    expect(testFor([newer, old], 'hellven', NOW).id).toBe('b');
    expect(testFor([other], 'hellven', NOW)).toBeNull();
    for (const odd of [null, undefined, 'x', {}]) expect(testFor(odd, 'hellven', NOW)).toBeNull();
  });

  it('ვადაგასული ტესტი ღიად არ ითვლება, თუნდაც ბაზამ ასე დააბრუნოს', () => {
    const stale = test({ closes_at: '2026-12-01T00:00:00Z' });
    expect(testFor([stale], 'hellven', NOW)).toBe(stale);
    expect(phase(testFor([stale], 'hellven', NOW), NOW)).toBe('closed');
    expect([...openSlugs([stale, test({ game_slug: 'they' }), test({ game_slug: 'sunrise', status: 'closed' })], NOW)]).toEqual(['they']);
    expect(openSlugs(null).size).toBe(0);
  });
});

describe('სატესტო ვერსიის ბმული', () => {
  it('მხოლოდ https, ჰარებისა და ბრჭყალების გარეშე', () => {
    for (const ok of ['https://example.itch.io/demo', 'https://store.steampowered.com/app/123/?a=1&b=2', 'https://play.google.com/apps/testing/ge.ggi.game'])
      expect(isBuildUrl(ok), ok).toBe(true);
    for (const bad of ['http://example.com/demo', 'javascript:alert(1)//https://', 'https://a b.com/demo', 'https://example.com/"onmouseover="x', "https://example.com/'x", 'https://example.com/<script>',
      'https://a.b', ' https://example.com/demo', 'https://example.com/demo\n', 'data:text/html,https://example.com', '//example.com/demo', '', null, undefined, 42, `https://example.com/${'a'.repeat(300)}`])
      expect(isBuildUrl(bad), String(bad)).toBe(false);
  });

  it('წესი იგივეა, რაც ბაზაში', () => {
    expect(SQL).toContain(`'^https://[^[:space:]<>"'']+$'`);
    expect(SQL).toContain(`char_length(build_url) between ${LIMITS.url[0]} and ${LIMITS.url[1]}`);
  });
});

describe('დრო', () => {
  it('წუთები იკითხება ადამიანურად', () => {
    expect(minutesText(45)).toBe('45 წთ');
    expect(minutesText(60)).toBe('1 სთ');
    expect(minutesText(135)).toBe('2 სთ 15 წთ');
    for (const none of [null, undefined, 0]) expect(minutesText(none)).toBe('');
  });

  it('დღე თბილისის დროით და closesAt-ის შებრუნებულია', () => {
    expect(dayOf('2026-12-31T19:59:59Z')).toBe('2026-12-31');
    expect(dayOf('2026-12-31T20:00:00Z')).toBe('2027-01-01');
    expect(dayOf(closesAt('2027-02-14'))).toBe('2027-02-14');
    for (const none of [null, undefined, '', 'not a date']) expect(dayOf(none)).toBe('');
  });
});

describe('წევრის ანგარიში', () => {
  it('სწორი ფორმა იძლევა ბაზის არგუმენტებს, მოჭრილი ჰარებით', () => {
    expect(reportArgs(PID, form({ device: '  Pixel 7  ', ideas: '  ' }))).toEqual({
      args: { pid: PID, p_device: 'Pixel 7', p_minutes: 45, p_liked: 'ატმოსფერო', p_problems: LONG, p_ideas: '' },
    });
    expect(reportArgs(PID, form({ minutes: '' })).args.p_minutes).toBeNull();
    expect(reportArgs(PID, form({ minutes: undefined })).args.p_minutes).toBeNull();
  });

  it('არგუმენტების სახელები იგივეა, რაც ბაზის ფუნქციაში', () => {
    for (const name of Object.keys(reportArgs(PID, form()).args)) expect(SQL).toMatch(new RegExp(`function public\\.submit_report\\([^)]*\\b${name} `));
  });

  it('მოწყობილობა სავალდებულოა', () => {
    for (const device of ['', ' ', 'x', 'a'.repeat(81), undefined]) expect(reportArgs(PID, form({ device })).error).toMatch(/რაზე ითამაშე/);
    expect(reportArgs(PID, form({ device: 'PC' })).args).toBeTruthy();
    expect(reportArgs(PID, form({ device: 'a'.repeat(80) })).args).toBeTruthy();
  });

  it('წუთები მთელი რიცხვია ზღვრებში ან ცარიელი', () => {
    for (const minutes of ['0', '-5', '1.5', '6001', 'ბევრი']) expect(reportArgs(PID, form({ minutes })).error, minutes).toMatch(/წუთები/);
    for (const minutes of ['1', '6000', 90]) expect(reportArgs(PID, form({ minutes })).args.p_minutes).toBe(Number(minutes));
  });

  it('ძალიან მოკლე ანგარიში არ იგზავნება, სიგრძე ჯამში ითვლება', () => {
    expect(reportArgs(PID, form({ liked: 'კარგია', problems: '', ideas: '' })).error).toMatch(new RegExp(`მინიმუმ ${REPORT_MIN} სიმბოლო`));
    expect(reportArgs(PID, form({ liked: 'ა'.repeat(10), problems: 'ბ'.repeat(10), ideas: 'გ'.repeat(9) })).error).toBeTruthy();
    expect(reportArgs(PID, form({ liked: 'ა'.repeat(10), problems: 'ბ'.repeat(10), ideas: 'გ'.repeat(10) })).args).toBeTruthy();
    expect(reportArgs(PID, form({ liked: ' '.repeat(40), problems: '', ideas: '' })).error).toBeTruthy();
  });

  it('სიმბოლოებს ბაზასავით ითვლის: ემოჯი ერთია', () => {
    expect(reportArgs(PID, form({ liked: '🎮'.repeat(29), problems: '', ideas: '' })).error).toBeTruthy();
    expect(reportArgs(PID, form({ liked: '🎮'.repeat(30), problems: '', ideas: '' })).args).toBeTruthy();
    expect(reportArgs(PID, form({ liked: '🎮'.repeat(1000) })).args).toBeTruthy();
  });

  it('ზედა ზღვრები იგივეა, რაც ბაზაში', () => {
    expect(reportArgs(PID, form({ liked: 'ა'.repeat(LIMITS.liked + 1) })).error).toMatch(/მოგეწონა/);
    expect(reportArgs(PID, form({ problems: 'ა'.repeat(LIMITS.problems + 1) })).error).toMatch(/გაფუჭდა/);
    expect(reportArgs(PID, form({ ideas: 'ა'.repeat(LIMITS.ideas + 1) })).error).toMatch(/შეცვლიდი/);
    expect(reportArgs(PID, form({ problems: 'ა'.repeat(LIMITS.problems) })).args).toBeTruthy();
    expect(SQL).toContain(`char_length(l) > ${LIMITS.liked} or char_length(p) > ${LIMITS.problems} or char_length(i) > ${LIMITS.ideas}`);
    expect(SQL).toContain(`char_length(l) + char_length(p) + char_length(i) < ${REPORT_MIN}`);
    expect(SQL).toContain(`char_length(btrim(p_device)) not between ${LIMITS.device[0]} and ${LIMITS.device[1]}`);
    expect(SQL).toContain(`p_minutes not between ${LIMITS.minutes[0]} and ${LIMITS.minutes[1]}`);
  });

  it('ბაზის ყველა პასუხს აქვს ტექსტი', () => {
    const returned = new Set([...SQL.matchAll(/return '([a-z]+)'/g)].map((m) => m[1]));
    expect([...returned].sort()).toEqual(['closed', 'locked', 'ok', 'unknown', 'updated']);
    for (const code of returned) {
      const a = answer(code);
      expect(a.ok, code).toBe(code === 'ok' || code === 'updated');
      expect(a.text, code).not.toBe('ვერ მოხერხდა. სცადე ცოტა ხანში.');
    }
    for (const odd of ['toString', 'constructor', '', null, undefined, 42]) expect(answer(odd)).toEqual({ ok: false, text: 'ვერ მოხერხდა. სცადე ცოტა ხანში.' });
  });

  it('ანგარიშის ყველა მდგომარეობას აქვს სახელი', () => {
    expect(Object.keys(REPORT_STATUS)).toEqual(['new', 'useful', 'rejected']);
    expect(SQL).toContain("check (status in ('new', 'useful', 'rejected'))");
  });
});

describe('გუნდის ფორმა', () => {
  it('სწორი ფორმა იძლევა open_playtest-ის არგუმენტებს', () => {
    expect(openArgs(admin(), NOW)).toEqual({ args: { p_game: 'hellven', p_url: 'https://example.itch.io/hellven-demo', p_focus: 'შეამოწმე პირველი დონე და მართვა.', p_platforms: 'Windows', p_closes_at: null } });
    expect(openArgs(admin({ closes: '2026-12-20' }), NOW).args.p_closes_at).toBe('2026-12-20T23:59:59+04:00');
    for (const name of Object.keys(openArgs(admin(), NOW).args)) expect(SQL).toMatch(new RegExp(`function public\\.open_playtest\\([^)]*\\b${name} `));
  });

  it('შესწორებას თამაში არ სჭირდება, მაგრამ ტესტის id კი', () => {
    expect(editArgs(PID, admin({ game: undefined, url: ' https://example.itch.io/v2 ' }), NOW)).toEqual({
      args: { pid: PID, p_url: 'https://example.itch.io/v2', p_focus: 'შეამოწმე პირველი დონე და მართვა.', p_platforms: 'Windows', p_closes_at: null },
    });
    for (const name of Object.keys(editArgs(PID, admin(), NOW).args)) expect(SQL).toMatch(new RegExp(`function public\\.edit_playtest\\([^)]*\\b${name} `));
  });

  it('თამაში უნდა იყოს არჩეული', () => {
    for (const game of ['', undefined, 'Hellven', 'a b', '../x', 'a'.repeat(81)]) expect(openArgs(admin({ game }), NOW).error).toBe('აირჩიე თამაში.');
  });

  it('ბმული, აღწერა, პლატფორმა და ვადა მოწმდება', () => {
    for (const url of ['', 'http://example.com/demo', 'example.com/demo', 'javascript:alert(1)']) expect(openArgs(admin({ url }), NOW).error, url).toMatch(/https/);
    for (const focus of ['', 'მოკლე', 'ა'.repeat(601)]) expect(openArgs(admin({ focus }), NOW).error).toMatch(/რა უნდა შემოწმდეს/);
    expect(openArgs(admin({ focus: 'ა'.repeat(600) }), NOW).args).toBeTruthy();
    expect(openArgs(admin({ platforms: 'ა'.repeat(81) }), NOW).error).toMatch(/პლატფორმა/);
    expect(openArgs(admin({ platforms: '' }), NOW).args.p_platforms).toBe('');
    expect(openArgs(admin({ closes: '2026-12-07' }), NOW).error).toBe('ვადა მომავალში უნდა იყოს.');
    expect(openArgs(admin({ closes: '2026-12-08' }), NOW).args).toBeTruthy(); // დღეს, დღის ბოლომდე
    expect(editArgs(PID, admin({ closes: '2020-01-01' }), NOW).error).toBe('ვადა მომავალში უნდა იყოს.');
    expect(editArgs(PID, admin({ url: 'ftp://x' }), NOW).error).toMatch(/https/);
  });
});

describe('შეჯამება დეველოპერისთვის', () => {
  const reports = [
    { username: 'gamer_one', display_name: 'გეიმერი', device: 'Windows 11', minutes: 90, liked: 'ხმა', problems: 'კარი არ იღება', ideas: 'რუკა', status: 'useful' },
    { username: 'spam', display_name: null, device: 'PC', minutes: null, liked: '', problems: 'aaaa', ideas: '', status: 'rejected' },
    { username: 'second', display_name: null, device: 'Pixel 7', minutes: null, liked: '', problems: 'ჭედავს მენიუში', ideas: '', status: 'new' },
  ];

  it('უბრალო ტექსტია: თამაში, რა მოწმდებოდა და ანგარიშები რიგით', () => {
    expect(digest(test(), reports, 'Hellven')).toBe([
      'Hellven: ტესტის ანგარიშები (GGI)',
      'რა მოწმდებოდა: შეამოწმე პირველი დონე და მართვა.',
      'ანგარიში: 2',
      '',
      '1. გეიმერი (@gamer_one) · Windows 11 · 1 სთ 30 წთ',
      'მოეწონა: ხმა',
      'პრობლემები: კარი არ იღება',
      'რას შეცვლიდა: რუკა',
      '',
      '2. second (@second) · Pixel 7',
      'პრობლემები: ჭედავს მენიუში',
    ].join('\n'));
  });

  it('უარყოფილი ანგარიში არ შედის; ცარიელი სია არ ტეხს', () => {
    expect(digest(test(), reports, 'Hellven')).not.toContain('spam');
    expect(digest(test(), [], '')).toBe('hellven: ტესტის ანგარიშები (GGI)\nრა მოწმდებოდა: შეამოწმე პირველი დონე და მართვა.\nანგარიში: 0');
    for (const odd of [null, undefined, 'x']) expect(digest(null, odd)).toBe('თამაში: ტესტის ანგარიშები (GGI)\nანგარიში: 0');
  });
});

describe('ქულა, ბეჯი და ჟურნალი', () => {
  it('ქულა იგივეა, რაც ბაზაში (პროფილი და ლიდერბორდი)', () => {
    expect(POINTS.test).toBe(15);
    expect(SQL).toContain(`+ ${POINTS.test} * (select count(*) from public.playtest_reports t where t.user_id = uid and t.status = 'useful')`);
    expect(SQL).toContain(`select t.user_id, ${POINTS.test} * count(*) from public.playtest_reports t`);
  });

  it('ბეჯი, რომელსაც ბაზა აძლევს, საიტმა იცის', () => {
    expect(SQL).toMatch(/'tester'/);
    expect(BADGES.tester.name).toBe('ტესტერი');
  });

  it('ბაზის ყველა ჩანაწერს ჟურნალში აქვს სახელი და საგანი', () => {
    const logged = new Set([...SQL.matchAll(/'((?:playtest|report)_[a-z]+)'/g)].map((m) => m[1]));
    expect([...logged].sort()).toEqual(['playtest_close', 'playtest_edit', 'playtest_open', 'report_reject', 'report_useful']);
    for (const a of logged) expect(ACTION_NAMES[a], a).toBeTruthy();
    expect(logSubject({ action: 'playtest_open', detail: { game: 'hellven' } })).toBe('hellven');
    expect(logSubject({ action: 'playtest_close', detail: {} })).toBe('ტესტი');
    expect(logSubject({ action: 'reward_draw', detail: { reward: 'გასაღები' } })).toBe('გასაღები');
    expect(logSubject({ action: 'reward_end' })).toBe('ჯილდო');
    for (const person of [{ action: 'report_useful', detail: { game: 'hellven' } }, { action: 'points' }, {}, null, undefined]) expect(logSubject(person)).toBeNull();
    expect(describeLog({ action: 'report_useful', detail: { game: 'hellven' } })).toBe(' — hellven');
    expect(describeLog({ action: 'report_reject', detail: {} })).toBe('');
    expect(describeLog({ action: 'playtest_open', detail: { game: 'hellven' } })).toBe('');
  });
});
