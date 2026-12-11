// როლების წესები საიტის მხარეს: რომელი ღილაკი ვის უჩანს და როგორ იკითხება ჟურნალი.
import { describe, it, expect } from 'vitest';
import { ROLE_RANK, ROLE_NAMES, assignableRoles, ACTION_NAMES, describeLog, canDecideOwn, SELF_NOTE } from '../../src/lib/roles.js';

describe('assignableRoles', () => {
  it('მოდერატორი და წევრი როლებს ვერ ცვლის', () => {
    for (const rank of [0, 1, undefined, NaN]) expect(assignableRoles(rank, 'user')).toEqual([]);
  });
  it('ადმინი: მომხმარებელი ↔ მოდერატორი; ადმინსა და სუპერ ადმინს ვერ ეხება', () => {
    expect(assignableRoles(2, 'user')).toEqual(['user', 'moderator']);
    expect(assignableRoles(2, 'moderator')).toEqual(['user', 'moderator']);
    expect(assignableRoles(2, 'admin')).toEqual([]);
    expect(assignableRoles(2, 'super_admin')).toEqual([]);
  });
  it('სუპერ ადმინი: ადმინამდე; სხვა სუპერ ადმინს ვერ ეხება და სუპერ ადმინობას ვერ იძლევა', () => {
    expect(assignableRoles(3, 'user')).toEqual(['user', 'moderator', 'admin']);
    expect(assignableRoles(3, 'admin')).toEqual(['user', 'moderator', 'admin']);
    expect(assignableRoles(3, 'super_admin')).toEqual([]);
  });
  it('უცნობი როლი = არაფერი', () => {
    expect(assignableRoles(3, 'god')).toEqual([]);
    expect(assignableRoles(3, undefined)).toEqual([]);
  });
  it('ყველა როლს აქვს სახელი და საფეხური', () => {
    expect(Object.keys(ROLE_NAMES).sort()).toEqual(Object.keys(ROLE_RANK).sort());
  });
});

describe('describeLog', () => {
  it('ყველა მოქმედებას აქვს სახელი და გასაგები დეტალი', () => {
    expect(describeLog({ action: 'review_hide', detail: { reason: 'სპამი' } })).toBe(' — მიზეზი: სპამი');
    expect(describeLog({ action: 'review_restore', detail: {} })).toBe('');
    expect(describeLog({ action: 'points', detail: { points: 40, reason: 'ტურნირი' } })).toBe(' — +40 (ტურნირი)');
    expect(describeLog({ action: 'points', detail: { points: -10 } })).toBe(' — -10');
    expect(describeLog({ action: 'badge_give', detail: { badge: 'tester' } }, { badges: { tester: { name: 'ტესტერი' } } })).toBe(' — ტესტერი');
    expect(describeLog({ action: 'badge_take', detail: { badge: 'future' } })).toBe(' — future');
    expect(describeLog({ action: 'role', detail: { from: 'user', to: 'moderator' } })).toBe(' — მომხმარებელი → მოდერატორი');
    expect(describeLog({ action: 'claim_approve', detail: { game: 'hellven' } })).toBe(' — hellven');
    expect(describeLog({ action: 'claim_reject', detail: {} })).toBe('');
    for (const a of ['review_hide', 'review_restore', 'points', 'badge_give', 'badge_take', 'role', 'claim_approve', 'claim_reject']) expect(ACTION_NAMES[a]).toBeTruthy();
  });
  it('სუპერ ადმინის საკუთარი გადაწყვეტილება ჟურნალში ცალკე ჩანს (detail.self)', () => {
    expect(describeLog({ action: 'card_approve', detail: { game: 'hellven', name: 'Hellven', kind: 'edit', self: true } })).toBe(` — Hellven (შესწორება)${SELF_NOTE}`);
    expect(describeLog({ action: 'studio_approve', detail: { studio: 'anti-gaming', self: true } })).toBe(` — anti-gaming${SELF_NOTE}`);
    expect(describeLog({ action: 'pitch_return', detail: { game: 'hellven', reason: 'ტრეილერი', self: true } })).toBe(` — hellven — მიზეზი: ტრეილერი${SELF_NOTE}`);
    expect(describeLog({ action: 'studio_approve', detail: { studio: 'anti-gaming', self: 'yes' } })).toBe(' — anti-gaming');
    expect(SELF_NOTE).toBe(' — საკუთარი განაცხადი');
  });
  it('საკუთარ განაცხადს წყვეტს მხოლოდ სუპერ ადმინი', () => {
    expect([0, 1, 2, 3].map(canDecideOwn)).toEqual([false, false, false, true]);
    expect(canDecideOwn(undefined)).toBe(false);
  });
  it('უცნობი ან გაფუჭებული ჩანაწერი არ ტეხს', () => {
    for (const bad of [null, undefined, {}, { action: 'future_thing' }, { action: 'role' }]) expect(typeof describeLog(bad)).toBe('string');
  });
});
