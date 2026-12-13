// შეტყობინებების გვერდი და ზედა ზოლის ნიშანი: დრო, ფერი, ბმული, წაუკითხავის დათვლა.
import { describe, it, expect, vi } from 'vitest';
import { whenText, noticeTone, noticeView, hasContacts, unreadIds } from '../../src/lib/notices.js';
import { unreadCount, badgeText, badgeLabel, UNREAD_EVENT } from '../../src/lib/notify-badge.js';

const now = Date.parse('2026-12-11T10:00:00Z'); // თბილისში 14:00

describe('whenText', () => {
  it('ახლახან, წუთები, დღეს, გუშინ, თარიღი, სხვა წელი', () => {
    expect(whenText('2026-12-11T09:59:40Z', now)).toBe('ახლახან');
    expect(whenText('2026-12-11T09:55:00Z', now)).toBe('5 წუთის წინ');
    expect(whenText('2026-12-11T07:40:00Z', now)).toBe('დღეს, 11:40');
    expect(whenText('2026-12-10T14:05:00Z', now)).toBe('გუშინ, 18:05');
    expect(whenText('2026-12-10T20:30:00Z', now)).toBe('დღეს, 00:30'); // თბილისის შუაღამის შემდეგ
    expect(whenText('2026-12-03T08:00:00Z', now)).toBe('3 დეკემბერი');
    expect(whenText('2025-12-03T08:00:00Z', now)).toBe('3 დეკემბერი, 2025');
    expect(whenText('bad', now)).toBe('');
  });
});

describe('noticeView', () => {
  const games = { 'demo-game': 'Demo Game 1' };
  const opts = { games, devUrl: '/dev/', repliesUrl: '/dev/replies/', now };
  it('გამომცემლის პასუხი პასუხების გვერდზე მიდის, დანარჩენი კაბინეტში', () => {
    const a = noticeView({ id: 1, kind: 'pitch_answer', data: { game: 'demo-game', publisher: 'Quietfox', answer: 'interested' }, created_at: '2026-12-11T07:40:00Z', read_at: null }, opts);
    expect(a).toEqual({ id: 1, title: 'Quietfox დაინტერესდა „Demo Game 1“-ით', text: 'საკონტაქტო ახლა ჩანს შენს კაბინეტში.', href: '/dev/replies/', when: 'დღეს, 11:40', unread: true, tone: 'good' });
    const b = noticeView({ id: 2, kind: 'pitch_approved', data: { game: 'other', count: 3 }, created_at: '2026-12-11T07:40:00Z', read_at: '2026-12-11T08:00:00Z' }, opts);
    expect(b).toMatchObject({ title: '„other“: pitch დამტკიცდა', href: '/dev/', unread: false, tone: 'read' });
  });
  it('რევიუ დაიმალა / ისევ ჩანს: თამაშის გვერდზე მიდის, მიზეზით', () => {
    const hid = noticeView({ id: 5, kind: 'review_hidden', data: { review: 'r1', game: 'demo-game', reason: 'სპამი' }, created_at: '2026-12-11T07:40:00Z', read_at: null }, { ...opts, gamesUrl: '/ggi/games/' });
    expect(hid).toEqual({ id: 5, title: '„Demo Game 1“: შენი რევიუ გუნდმა დამალა', text: 'მიზეზი: სპამი', href: '/ggi/games/demo-game/#reviews', when: 'დღეს, 11:40', unread: true, tone: 'warn' });
    expect(noticeView({ id: 6, kind: 'review_hidden', data: { game: 'other' } }, opts)).toMatchObject({ text: 'რევიუ სხვებს აღარ უჩანს.', href: '/games/other/#reviews' });
    const back = noticeView({ id: 7, kind: 'review_restored', data: { game: 'demo-game' }, created_at: '2026-12-11T07:40:00Z', read_at: null }, opts);
    expect(back).toMatchObject({ title: '„Demo Game 1“: შენი რევიუ ისევ ჩანს', text: 'გუნდმა დამალვა მოხსნა.', href: '/games/demo-game/#reviews', tone: 'good' });
    // უცნაური მისამართი ბმულში არ ჩადის
    expect(noticeView({ id: 8, kind: 'review_hidden', data: { game: 'javascript:alert(1)' } }, opts).href).toBe('/games/');
    expect(noticeView({ id: 9, kind: 'review_restored', data: {} }, opts)).toMatchObject({ title: '„თამაში“: შენი რევიუ ისევ ჩანს', href: '/games/' });
  });
  it('ფერი სახეობით', () => {
    expect(noticeTone({ kind: 'pitch_answer', data: { answer: 'more_info' } })).toBe('info');
    expect(noticeTone({ kind: 'pitch_answer', data: { answer: 'declined' } })).toBe('bad');
    expect(noticeTone({ kind: 'pitch_returned', data: {} })).toBe('warn');
    expect(noticeTone({ kind: 'pitch_sent', data: {} })).toBe('info');
    expect(noticeTone({ kind: 'pitch_approved', data: {} })).toBe('good');
    expect(noticeTone({ kind: 'pitch_answer', data: { answer: 'interested' }, read_at: 'x' })).toBe('read');
  });
  it('საკონტაქტოს ღილაკი და წაუკითხავები', () => {
    const list = [{ id: 1, kind: 'pitch_answer', data: { answer: 'more_info' } }, { id: 2, kind: 'pitch_sent', data: {}, read_at: 'x' }];
    expect(hasContacts(list)).toBe(false);
    expect(hasContacts([...list, { id: 3, kind: 'pitch_answer', data: { answer: 'interested' } }])).toBe(true);
    expect(unreadIds(list)).toEqual([1]);
    expect(unreadIds(null)).toEqual([]);
  });
});

describe('notify-badge', () => {
  it('unreadCount: რიცხვი, შეცდომაზე და კლიენტის გარეშე 0', async () => {
    const client = (res) => ({ rpc: vi.fn(async () => res) });
    const ok = client({ data: 4, error: null });
    expect(await unreadCount(ok)).toBe(4);
    expect(ok.rpc).toHaveBeenCalledWith('unread_notifications');
    expect(await unreadCount(client({ data: null, error: { message: 'x' } }))).toBe(0);
    expect(await unreadCount(client({ data: 'abc', error: null }))).toBe(0);
    expect(await unreadCount({ rpc: async () => { throw new Error('net'); } })).toBe(0);
    expect(await unreadCount(null)).toBe(0);
  });
  it('ნიშნის ტექსტი და წარწერა', () => {
    expect(badgeText(0)).toBe('');
    expect(badgeText(7)).toBe('7');
    expect(badgeText(120)).toBe('99+');
    expect(badgeText('x')).toBe('');
    expect(badgeLabel(3)).toBe('შეტყობინებები, 3 წაუკითხავი');
    expect(badgeLabel(0)).toBe('შეტყობინებები');
    expect(UNREAD_EVENT).toBe('ggi:unread');
  });
});
