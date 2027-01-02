// პირადი ბმულის ფორმა და სია გუნდის გვერდზე (src/lib/team-publishers.js).
import { describe, it, expect } from 'vitest';
import { inviteArgs, inviteLink, inviteRow } from '../../src/lib/team-publishers.js';

const day = (v) => `<${v}>`;
describe('პირადი ბმული', () => {
  it('ფორმა: სახელი სავალდებულოა, მეილი და ქვეყანა არა', () => {
    expect(inviteArgs({ name: ' Realfox ', email: '', country: '', lang: 'en', days: '30' })).toEqual({ p: { name: 'Realfox', email: '', country: '', lang: 'en', days: 30 } });
    expect(inviteArgs({ name: 'Realfox', email: 'A@B.example', country: 'PL', lang: 'ka', days: '7' }).p).toEqual({ name: 'Realfox', email: 'a@b.example', country: 'PL', lang: 'ka', days: 7 });
    expect(inviteArgs({ name: 'R' }).field).toBe('name');
    expect(inviteArgs({ name: 'Realfox', email: 'nope' }).field).toBe('email');
  });
  it('ბმული ენის მიხედვით', () => {
    expect(inviteLink('https://ggi.ge/', 'x', 'en')).toBe('https://ggi.ge/en/publishers/join/?t=x');
    expect(inviteLink('https://ggi.ge', 'x', 'ka')).toBe('https://ggi.ge/publishers/join/?t=x');
  });
  it('სიის სტრიქონი: მდგომარეობა, ვადა ან შემოსვლის დღე, სხვა სახელი', () => {
    expect(inviteRow({ id: '1', name: 'A1', email: 'a@b.example', lang: 'en', state: 'open', by: 'davit', expires_at: 'X' }, day)).toEqual({ id: '1', name: 'A1', state: 'open', stateText: 'მოქმედებს', meta: 'a@b.example · ინგლისურად · შექმნა @davit · ვადა: <X>' });
    expect(inviteRow({ id: '2', name: 'A1', lang: 'ka', state: 'used', used_at: 'Y', publisher: 'B1' }, day).meta).toBe('ქართულად · შემოვიდა <Y> · დარეგისტრირდა როგორც B1');
    expect(inviteRow({ name: 'A1', state: 'weird' }, day).state).toBe('cancelled');
  });
});
