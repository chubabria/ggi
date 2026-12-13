// მხარდაჭერის ზოლის ლოგიკა: ფერის ზონა, თანხის მოკლე ჩანაწერი, ვადა და ზოლის მთლიანი შიგთავსი.
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import { ZONE_MARKS, zone, shortMoney, tbilisiDay, monthEnd, daysBetween, untilLabel, leftLabel, deadlineOf, donationView, ariaOf, goalWhen } from '../../src/lib/donation.js';
import { activeGoals, goalProgress } from '../../src/lib/finance.js';

const monthly = { id: 'site-upkeep', type: 'recurring', title: 'საიტის შენახვა', target: 20, currency: 'USD' };
const once = { id: 'meetup', type: 'one-off', title: 'შეხვედრა', target: 500, currency: 'GEL', deadline: '2026-12-20' };

describe('ფერის ზონა', () => {
  it('30%-მდე წითელი, 70%-მდე ყვითელი, მერე მწვანე', () => {
    expect(ZONE_MARKS).toEqual([30, 70]);
    expect(zone(0)).toEqual({ key: 'low', status: 'სჭირდება მხარდაჭერა' });
    expect(zone(29).key).toBe('low');
    expect(zone(30)).toEqual({ key: 'mid', status: 'შეგროვება მიმდინარეობს' });
    expect(zone(69).key).toBe('mid');
    expect(zone(70)).toEqual({ key: 'high', status: 'თითქმის შევსებულია' });
    expect(zone(100)).toEqual({ key: 'high', status: 'შეგროვდა, მადლობა!' });
  });
  it('უაზრო მნიშვნელობა ნულად ითვლება', () => {
    for (const bad of [undefined, null, NaN, 'abc']) expect(zone(bad).key).toBe('low');
  });
});

describe('თანხა', () => {
  it('დოლარი და ევრო წინ, ლარი უკან; თეთრები მხოლოდ მაშინ, როცა არის', () => {
    expect(shortMoney(9, 'USD')).toBe('$9');
    expect(shortMoney(9.5, 'USD')).toBe('$9.5');
    expect(shortMoney(15, 'EUR')).toBe('€15');
    expect(shortMoney(120, 'GEL')).toBe('120 ₾');
    expect(shortMoney(1234.567, 'GEL')).toBe('1 234.57 ₾');
    expect(shortMoney(5, 'CHF')).toBe('5 CHF');
    expect(shortMoney(undefined, 'USD')).toBe('$0');
    expect(shortMoney('x')).toBe('0');
  });
});

describe('თარიღები', () => {
  it('დღე თბილისის დროით ითვლება', () => {
    expect(tbilisiDay(new Date('2026-12-09T10:00:00Z'))).toBe('2026-12-09');
    expect(tbilisiDay(new Date('2026-12-31T21:00:00Z'))).toBe('2027-01-01'); // თბილისში უკვე 01:00-ია
  });
  it('თვის ბოლო', () => {
    expect(monthEnd('2026-12-09')).toBe('2026-12-31');
    expect(monthEnd('2026-02-10')).toBe('2026-02-28');
    expect(monthEnd('2028-02-10')).toBe('2028-02-29');
    expect(monthEnd('2026-04-30')).toBe('2026-04-30');
    for (const bad of ['', '2026-13-01x', 'abc', null, 20261209]) expect(monthEnd(bad)).toBeNull();
  });
  it('დღეების სხვაობა', () => {
    expect(daysBetween('2026-12-09', '2026-12-31')).toBe(22);
    expect(daysBetween('2026-12-31', '2026-12-31')).toBe(0);
    expect(daysBetween('2026-12-31', '2026-12-30')).toBe(-1);
    expect(daysBetween('2026-03-28', '2026-03-30')).toBe(2);
    expect(daysBetween('x', '2026-12-31')).toBeNull();
  });
  it('წარწერები', () => {
    expect(untilLabel('2026-12-31')).toBe('31 დეკემბრამდე');
    expect(untilLabel('2026-08-05')).toBe('5 აგვისტომდე');
    expect(untilLabel('ხვალ')).toBe('');
    expect(leftLabel(22)).toBe('დარჩა 22 დღე');
    expect(leftLabel(0)).toBe('ბოლო დღეა');
    expect(leftLabel(-1)).toBe('');
    expect(leftLabel(null)).toBe('');
  });
  it('ვადა: ყოველთვიურს თვის ბოლო, ერთჯერადს თავისი თარიღი; გასული არ ჩანს', () => {
    expect(deadlineOf(monthly, '2026-12-09')).toEqual({ day: '2026-12-31', until: '31 დეკემბრამდე', left: 'დარჩა 22 დღე' });
    expect(deadlineOf(monthly, '2026-12-31').left).toBe('ბოლო დღეა');
    expect(deadlineOf(once, '2026-12-09')).toEqual({ day: '2026-12-20', until: '20 დეკემბრამდე', left: 'დარჩა 11 დღე' });
    expect(deadlineOf(once, '2026-12-21')).toBeNull();
    expect(deadlineOf({ ...once, deadline: undefined }, '2026-12-09')).toBeNull();
    expect(deadlineOf({ ...once, deadline: 'მალე' }, '2026-12-09')).toBeNull();
    expect(deadlineOf(null, '2026-12-09')).toBeNull();
    expect(deadlineOf(monthly, 'x')).toBeNull();
  });
});

describe('მიზნის ბარათის ვადა', () => {
  it('ვადა და დარჩენილი დღეები', () => {
    expect(goalWhen(deadlineOf({ type: 'recurring' }, '2026-12-10'))).toBe('31 დეკემბრამდე · დარჩა 21 დღე');
    expect(goalWhen(deadlineOf({ deadline: '2026-12-10' }, '2026-12-10'))).toBe('10 დეკემბრამდე · ბოლო დღეა');
  });
  it('ვადის გარეშე ან გასული ვადით', () => {
    expect(goalWhen(null)).toBe('ვადა ჯერ არ არის დანიშნული');
    expect(goalWhen(deadlineOf({ type: 'one-time' }, '2026-12-10'))).toBe('ვადა ჯერ არ არის დანიშნული');
    expect(goalWhen(deadlineOf({ deadline: '2026-12-01' }, '2026-12-10'))).toBe('ვადა ჯერ არ არის დანიშნული');
    expect(goalWhen({})).toBe('ვადა ჯერ არ არის დანიშნული');
  });
  it('შესრულებულ მიზანზე ვადა აღარ ჩანს', () => {
    expect(goalWhen(deadlineOf({ type: 'recurring' }, '2026-12-10'), true)).toBe('მიზანი შესრულდა');
  });
});

describe('ზოლის შიგთავსი', () => {
  it('ცარიელი ანგარიში: 0%, წითელი ზონა, თვის ბოლომდე', () => {
    expect(donationView(monthly, { raised: 0, pct: 0 }, '2026-12-09')).toEqual({
      title: 'საიტის შენახვა', raised: '$0', target: '$20', pct: 0, zone: 'low', status: 'სჭირდება მხარდაჭერა', done: false,
      recurring: true, deadline: '2026-12-31', until: '31 დეკემბრამდე', left: 'დარჩა 22 დღე',
      ariaBase: 'მხარდაჭერა: საიტის შენახვა, შეგროვდა $0 / $20 (0%)',
      aria: 'მხარდაჭერა: საიტის შენახვა, შეგროვდა $0 / $20 (0%), ვადა 31 დეკემბრამდე, დარჩა 22 დღე. შემოწირე',
    });
    expect(ariaOf('ა', null)).toBe('ა. შემოწირე');
    expect(ariaOf('ა', { until: '5 მაისამდე', left: 'ბოლო დღეა' })).toBe('ა, ვადა 5 მაისამდე, ბოლო დღეა. შემოწირე');
  });
  it('შუა გზა და თითქმის შევსებული', () => {
    expect(donationView(monthly, { raised: 9, pct: 45 }, '2026-12-09')).toMatchObject({ raised: '$9', pct: 45, zone: 'mid', status: 'შეგროვება მიმდინარეობს' });
    expect(donationView(once, { raised: 400, pct: 80 }, '2026-12-09')).toMatchObject({ raised: '400 ₾', target: '500 ₾', zone: 'high', recurring: false, deadline: '2026-12-20' });
  });
  it('შესრულებული მიზანი: ვადა აღარ ჩანს', () => {
    const v = donationView(monthly, { raised: 25, pct: 125 }, '2026-12-09');
    expect(v).toMatchObject({ pct: 100, done: true, zone: 'high', status: 'შეგროვდა, მადლობა!', deadline: null, until: 'მიზანი შესრულდა', left: '' });
    expect(v.aria).toBe('მხარდაჭერა: საიტის შენახვა, შეგროვდა $25 / $20 (100%). შემოწირე');
  });
  it('პროცენტი 0-სა და 100-ს შორის რჩება და მრგვალდება', () => {
    expect(donationView(monthly, { raised: -5, pct: -20 }, '2026-12-09').pct).toBe(0);
    expect(donationView(monthly, { raised: 6.6, pct: 33.4 }, '2026-12-09').pct).toBe(33);
    expect(donationView(monthly, undefined, '2026-12-09')).toMatchObject({ raised: '$0', pct: 0 });
  });
  it('ვადის გარეშე მიზანს თარიღი არ აქვს; მიზნის გარეშე ზოლი არ ჩანს', () => {
    expect(donationView({ ...once, deadline: undefined }, { raised: 10, pct: 2 }, '2026-12-09')).toMatchObject({ deadline: null, until: '', left: '' });
    expect(donationView(null, { raised: 1, pct: 1 })).toBeNull();
    expect(donationView({ ...monthly, target: 0 }, { raised: 1, pct: 1 })).toBeNull();
  });
  it('საიტის ნამდვილი პირველი მიზანი ზოლად იწყობა', () => {
    const goal = activeGoals[0];
    expect(goal).toBeTruthy();
    const v = donationView(goal, goalProgress(goal), '2026-12-09');
    expect(v.title).toBe(goal.title);
    expect(v.pct).toBeGreaterThanOrEqual(0);
    expect(v.pct).toBeLessThanOrEqual(100);
  });
});

describe('კომპონენტი', () => {
  const src = fs.readFileSync(new URL('../../src/components/DonationBar.astro', import.meta.url), 'utf8');
  it('ზოლი მხარდაჭერის გვერდზე გადადის და სახელი აქვს', () => {
    expect(src).toContain("linkTo(lang, '/support/')");
    expect(src).toContain('href={url(to.href)}');
    expect(src).toContain('aria-label={v.aria}');
    expect(src).toContain("bar.setAttribute('aria-label', ariaOf(bar.dataset.aria, when, loc))"); // ვადა სახელშიც ახლდება (გვერდის ენაზე)
  });
  it('ფერი მხოლოდ ერთადერთი ნიშანი არ არის: სტატუსი და პროცენტი ტექსტადაც წერია', () => {
    expect(src).toContain('data-don-status');
    expect(src).toContain('data-don-pct');
  });
});
