// დეველოპერის pitch-ის გვერდების სუფთა ლოგიკა (src/lib/dev-pitch.js).
import { describe, it, expect } from 'vitest';
import { fileSize, noteCount, gameGate, editablePitch, prefill, errorField, matchRow, matchSummary, replyView, sentCount, pitchTotals,
  pitchStatusText, emptyReplies, pickPitch } from '../../src/lib/dev-pitch.js';
import { pitchArgs, deckCheck, LIMITS } from '../../src/lib/publishers.js';

const DECK = '11111111-1111-4111-8111-111111111111/22222222-2222-4222-8222-222222222222.pdf';

describe('ფაილი და მთვლელი', () => {
  it('ზომა MB-ში და KB-ში', () => {
    expect(fileSize(2.1 * 1024 * 1024)).toBe('2.1 MB');
    expect(fileSize(10485760)).toBe('10.0 MB');
    expect(fileSize(340 * 1024)).toBe('340 KB');
    expect(fileSize(12)).toBe('1 KB');
    expect(fileSize(-1)).toBe('');
    expect(fileSize('x')).toBe('');
  });
  it('მთვლელი ასოებს ითვლის, არა ბაიტებს', () => {
    expect(noteCount('')).toBe(`0 / ${LIMITS.note}`);
    expect(noteCount('თამაში')).toBe(`6 / ${LIMITS.note}`);
    expect(noteCount(null)).toBe(`0 / ${LIMITS.note}`);
  });
  it('deckCheck: მხოლოდ PDF, 10 MB-მდე', () => {
    expect(deckCheck({ name: 'a.pdf', type: 'application/pdf', size: 100 })).toBeNull();
    expect(deckCheck({ name: 'a.png', type: 'image/png', size: 100 })).toMatch('PDF');
    expect(deckCheck({ name: 'a.pdf', type: 'application/pdf', size: 10485761 })).toMatch('10 MB');
  });
});

describe('თამაშის მდგომარეობა ფორმაში', () => {
  const g = (over = {}) => ({ game_slug: 'hellven', studio_slug: 's', genres: ['Puzzle'], platforms: ['pc'], pitch_id: null, pitch_status: null, ...over });
  it('ახალი, შესწორება, ჩაკეტილი, ჟანრის გარეშე', () => {
    expect(gameGate(null)).toBe('none');
    expect(gameGate(g())).toBe('new');
    expect(gameGate(g({ pitch_status: 'pending' }))).toBe('edit');
    expect(gameGate(g({ pitch_status: 'returned' }))).toBe('edit');
    expect(gameGate(g({ pitch_status: 'live' }))).toBe('locked');
    expect(gameGate(g({ pitch_status: 'paused' }))).toBe('locked');
    expect(gameGate(g({ genres: [] }))).toBe('meta');
    expect(gameGate(g({ platforms: null }))).toBe('meta');
    // ცოცხალი pitch ჟანრის გარეშეც ჩაკეტილია: ჯერ ამოღებაა საჭირო.
    expect(gameGate(g({ genres: [], pitch_status: 'live' }))).toBe('locked');
  });
  it('შესასწორებელი pitch და ფორმის შევსება', () => {
    const rows = [{ game_slug: 'hellven', status: 'withdrawn' }, { game_slug: 'hellven', status: 'returned', stage: 'demo', needs: ['funding', 'bogus'],
      trailer_url: 'https://youtu.be/x', build_url: '', note: 'ტექსტი', deck_path: DECK }];
    const p = editablePitch(rows, 'hellven');
    expect(p.status).toBe('returned');
    expect(editablePitch(rows, 'other')).toBeNull();
    expect(prefill(p)).toEqual({ stage: 'demo', needs: ['funding'], trailer: 'https://youtu.be/x', build: '', note: 'ტექსტი', deck: DECK });
    expect(prefill(null)).toEqual({ stage: '', needs: [], trailer: '', build: '', note: '', deck: null });
    expect(prefill({ stage: 'nope' }).stage).toBe('');
  });
});

describe('შეცდომა → ველი', () => {
  const base = { game: 'hellven', stage: 'demo', needs: ['funding'], trailer: 'https://www.youtube.com/watch?v=1', build: '', note: '', deck: DECK };
  const fieldOf = (over) => errorField(pitchArgs({ ...base, ...over }).error);
  it('pitchArgs-ის ყველა შეცდომას თავისი ველი აქვს', () => {
    expect(pitchArgs(base).args).toBeTruthy();
    expect(fieldOf({ game: '' })).toBe('game');
    expect(fieldOf({ stage: '' })).toBe('stage');
    expect(fieldOf({ needs: [] })).toBe('needs');
    expect(fieldOf({ trailer: '' })).toBe('trailer');
    expect(fieldOf({ trailer: 'http://youtube.com/watch' })).toBe('trailer');
    expect(fieldOf({ build: 'ftp://x.example/build' })).toBe('build');
    expect(fieldOf({ deck: 'bad/path.pdf' })).toBe('deck');
    expect(fieldOf({ deck: null, build: '' })).toBe('deck');
    expect(fieldOf({ note: 'ა'.repeat(LIMITS.note + 1) })).toBe('note');
    expect(errorField('რაღაც სხვა')).toBeNull();
  });
});

describe('ვის მიუვა', () => {
  const m = (over = {}) => ({ publisher_id: 'p1', slug: 'demo-quietfox', name: 'Demo Quietfox Publishing', country: 'PL', is_demo: false, delivery: 'account',
    genre_hits: ['Puzzle'], platform_hits: ['pc', 'mobile'], offer_hits: ['marketing'], already_sent: false, will_receive: true, ...over });
  it('სტრიქონი: ინიციალები, რატომ, რას სთავაზობს, დემო და გაგზავნილი', () => {
    expect(matchRow(m(), 'demo')).toEqual({ id: 'p1', name: 'Demo Quietfox Publishing', initials: 'QP', why: 'თავსატეხი · PC, Mobile · დემო',
      offers: 'გთავაზობს: მარკეტინგი', demo: false, sent: false, willReceive: true });
    expect(matchRow(m({ offer_hits: [], is_demo: true, will_receive: false }), 'demo')).toMatchObject({ offers: '', demo: true, willReceive: false });
    expect(matchRow(m({ already_sent: true, will_receive: false }), '')).toMatchObject({ sent: true, why: 'თავსატეხი · PC, Mobile' });
  });
  it('ზედა ტექსტი: რამდენს ემთხვევა და რამდენი მიიღებს', () => {
    expect(matchSummary([], 'Hellven')).toEqual({ text: '„Hellven“ ჯერ არავის კრიტერიუმებს არ ემთხვევა. pitch-ი შეინახება და პირველივე დამთხვევაზე გაიგზავნება.', warn: true });
    expect(matchSummary([m(), m()], 'Hellven')).toEqual({ text: 'ახლა „Hellven“ ემთხვევა 2 გამომცემელს:', warn: false });
    expect(matchSummary([m(), m({ is_demo: true, will_receive: false })], 'Hellven').text).toBe('ახლა „Hellven“ ემთხვევა 2 გამომცემელს: მიიღებს 1 (დემო და უკვე გაგზავნილი არ ითვლება).');
    expect(matchSummary([m({ is_demo: true, will_receive: false })], 'X').warn).toBe(true);
  });
});

describe('პასუხები', () => {
  const pitch = { id: 'x', status: 'live' };
  const r = (over = {}) => ({ delivery_id: 'd1', publisher_slug: 'q', publisher_name: 'Demo Quietfox Publishing', country: 'PL', site: '', status: 'sent', reason: '', note: '',
    seen: false, created_at: '2026-12-01T10:00:00Z', answered_at: null, contact_email: null, contact_phone: null, ...over });
  it('სტატუსი, ფერი, დრო', () => {
    expect(replyView(pitch, r())).toMatchObject({ status: 'sent', label: 'გაიგზავნა', tone: 'plain', when: 'გაიგზავნა 2026-12-01', contact: null, initials: 'QP' });
    expect(replyView(pitch, r({ seen: true }))).toMatchObject({ status: 'seen', label: 'ნანახია' });
    expect(replyView({ status: 'pending' }, r())).toMatchObject({ status: 'ggi', tone: 'warn' });
    expect(replyView(pitch, r({ status: 'interested', answered_at: '2026-12-03T10:00:00Z' }))).toMatchObject({ status: 'interested', tone: 'good', when: 'უპასუხა 2026-12-03' });
  });
  it('შენიშვნა: მიზეზი, „ითხოვს“, ცარიელი', () => {
    expect(replyView(pitch, r({ status: 'declined', reason: 'genre', note: 'მობილურს ველოდით.' })).note).toBe('მიზეზი: ჟანრი არ გვერგება. მობილურს ველოდით.');
    expect(replyView(pitch, r({ status: 'declined', reason: 'bogus' })).note).toBe('');
    expect(replyView(pitch, r({ status: 'more_info', note: 'ბილდის ბმული' })).note).toBe('ითხოვს: ბილდის ბმული');
    expect(replyView(pitch, r({ status: 'more_info' })).note).toMatch('მეტი ინფორმაცია');
    expect(replyView(pitch, r({ status: 'weird' })).status).toBe('sent');
  });
  it('საკონტაქტო მხოლოდ მაშინ, როცა ბაზამ დააბრუნა', () => {
    expect(replyView(pitch, r({ status: 'interested', contact_email: 'a@b.example', contact_phone: '' })).contact).toEqual({ email: 'a@b.example', phone: '' });
    expect(replyView(pitch, r({ status: 'interested' })).contact).toBeNull();
  });
  it('ჯამები, სტატუსის ტექსტი, ცარიელი სია, არჩევა', () => {
    expect(sentCount({ sent: 3 })).toBe(3);
    expect(sentCount({})).toBe(0);
    expect(pitchTotals({ sent: 4, seen: 3, interested: 1, more_info: 0, declined: 0 })).toBe('გაეგზავნა 4 · ნანახია 3 · მაინტერესებს 1');
    expect(pitchTotals({ sent: 0, seen: 0 })).toBe('გაეგზავნა 0');
    expect(pitchStatusText('returned')).toBe('დაბრუნდა შენიშვნით');
    expect(pitchStatusText('x')).toBe('x');
    for (const s of ['pending', 'returned', 'live', 'paused', 'withdrawn']) expect(emptyReplies({ status: s }, 'G').text.length).toBeGreaterThan(10);
    expect(emptyReplies({ status: 'live' }, 'Demo Game 3').text).toBe('„Demo Game 3“ ჯერ არც ერთ კრიტერიუმს არ ემთხვევა: დამთხვევისთანავე აქ გამოჩნდება.');
    const list = [{ id: 1, game_slug: 'a' }, { id: 2, game_slug: 'b' }];
    expect(pickPitch(list, 'b').id).toBe(2);
    expect(pickPitch(list, 'zzz').id).toBe(1);
    expect(pickPitch([], 'a')).toBeNull();
  });
});
