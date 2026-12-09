// ივენთის გვერდის ლოგიკა: ბილეთი, დამატებითი ბმულები, ყდისა და ფოტოების მისამართები, კალენდრის ფაილი.
// რიცხვები და შეცდომების სახელები იგივე უნდა იყოს, რაც ბაზაში (supabase/migrations/016_event_page.sql).
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import {
  LIMITS, MEDIA_BUCKET, mediaPath, isMediaPath, mediaUrl, safeLinks, ticketOf, hostOf, extrasArgs, icsFile, isOver, explain, explainMediaUpload,
} from '../../src/lib/events.js';
import { coverCheck } from '../../src/lib/cards.js';
import { ACTION_NAMES, describeLog, logSubject } from '../../src/lib/roles.js';

const SQL = fs.readFileSync(new URL('../../supabase/migrations/016_event_page.sql', import.meta.url), 'utf8');
const EID = 'aaaaaaaa-0000-4000-8000-0000000000a1';
const FID = 'bbbbbbbb-0000-4000-8000-0000000000b2';
const PATH = `${EID}/${FID}.webp`;
const TICKET = 'https://tkt.ge/event/12345';

describe('რიცხვები იგივეა, რაც ბაზაში', () => {
  it('ბმულები, ფოტოები, ფასის სიგრძე და დღიური ზღვარი', () => {
    expect(SQL).toContain(`jsonb_array_length(p) > ${LIMITS.links}`);
    expect(SQL).toContain(`>= ${LIMITS.photos} then raise exception 'too many photos'`);
    expect(SQL).toContain(`char_length(price) > ${LIMITS.price}`);
    expect(SQL).toContain(`char_length(lbl) not between ${LIMITS.linkLabel[0]} and ${LIMITS.linkLabel[1]}`);
    expect(SQL).toContain(`interval '24 hours') < ${LIMITS.mediaPerDay}`);
    expect(SQL).toContain(`values ('${MEDIA_BUCKET}', '${MEDIA_BUCKET}', true, 1048576, array['image/jpeg', 'image/png', 'image/webp'])`);
  });

  it('ბაზის ყველა ახალ შეცდომას აქვს გასაგები ტექსტი', () => {
    const raised = new Set([...SQL.matchAll(/raise exception '([^']+)'/g)].map((m) => m[1]));
    expect([...raised].sort()).toEqual(['bad links', 'bad media', 'bad ticket', 'forbidden', 'not found', 'not signed in', 'reason required', 'too many photos']);
    const generic = explain({ message: 'something else' });
    for (const code of raised) expect(explain({ message: code }), code).not.toBe(generic);
    expect(explain({ message: 'too many photos' })).toContain(String(LIMITS.photos));
  });

  it('სურათის მოხსნა ჟურნალში იკითხება', () => {
    expect(SQL).toContain("'event_media_remove'");
    expect(ACTION_NAMES.event_media_remove).toBeTruthy();
    expect(logSubject({ action: 'event_media_remove', detail: { title: 'GGI ზამთრის ჯემი' } })).toBe('GGI ზამთრის ჯემი');
    expect(describeLog({ action: 'event_media_remove', detail: { what: 'cover', reason: 'სხვისი სურათია' } })).toBe(' — ყდა — მიზეზი: სხვისი სურათია');
    expect(describeLog({ action: 'event_media_remove', detail: { what: 'photo' } })).toBe(' — ფოტო');
  });
});

describe('ყდა და ფოტოები', () => {
  it('ფაილის ადგილი: ივენთის ნომერი, შემთხვევითი ნომერი და სურათის გაფართოება', () => {
    expect(mediaPath(EID, FID, 'webp')).toBe(PATH);
    for (const ok of [PATH, `${EID}/${FID}.jpg`, `${EID}/${FID}.png`]) expect(isMediaPath(ok), ok).toBe(true);
    for (const bad of [`${EID}/${FID}.pdf`, `${EID}/${FID}.gif`, `${EID}/${FID}.svg`, `${EID}/cover.webp`, `${FID}.webp`, `${EID}/../${FID}.webp`, `${EID}/${FID}.webp?x=1`,
      `https://evil.example/${PATH}`, '', null, undefined, 5, {}]) expect(isMediaPath(bad), String(bad)).toBe(false);
  });

  it('საჯარო ბმული მხოლოდ ჩვენს ყუთზე მიდის', () => {
    expect(mediaUrl('https://abc.supabase.co/', PATH)).toBe(`https://abc.supabase.co/storage/v1/object/public/event-media/${PATH}`);
    expect(mediaUrl('https://abc.supabase.co', PATH)).toBe(`https://abc.supabase.co/storage/v1/object/public/event-media/${PATH}`);
    for (const bad of ['https://evil.example/x.png', `javascript:alert(1)//${PATH}`, `../${PATH}`, null, undefined]) expect(mediaUrl('https://abc.supabase.co', bad)).toBeNull();
  });

  it('სურათის შემოწმება ამბობს, რომელ სურათზეა ლაპარაკი', () => {
    expect(coverCheck({ type: 'image/gif', size: 10 }, 'ფოტო').error).toBe('ფოტო უნდა იყოს სურათი: JPG, PNG ან WebP.');
    expect(coverCheck({ type: 'image/gif', size: 10 }).error).toBe('ყდა უნდა იყოს სურათი: JPG, PNG ან WebP.');
    expect(coverCheck({ type: 'image/webp', size: 10 }, 'ფოტო')).toEqual({ type: 'image/webp' });
  });

  it('ატვირთვის შეცდომა გასაგებად', () => {
    expect(explainMediaUpload({ message: 'The object exceeded the maximum allowed size' })).toMatch(/ძალიან დიდია/);
    expect(explainMediaUpload({ message: 'mime type text/html is not supported' })).toMatch(/JPG, PNG ან WebP/);
    expect(explainMediaUpload({ message: 'new row violates row-level security policy' })).toMatch(/დღეში მაქსიმუმ 60 სურათია/);
    for (const odd of [null, {}, { message: 'boom' }]) expect(explainMediaUpload(odd)).toBe('სურათი ვერ აიტვირთა. სცადე ცოტა ხანში.');
  });
});

describe('ბილეთი და ბმულები', () => {
  it('ფორმა → set_event_extras-ის არგუმენტები; ცარიელი სტრიქონი გამოტოვებულია', () => {
    expect(extrasArgs(EID, { ticketUrl: ` ${TICKET} `, ticketPrice: ' 25 ₾-დან ', links: [{ label: '', url: ' ' }, { label: ' Discord ', url: ' https://discord.gg/abcdefg ' }] })).toEqual({
      args: { eid: EID, p_ticket_url: TICKET, p_ticket_price: '25 ₾-დან', p_links: [{ label: 'Discord', url: 'https://discord.gg/abcdefg' }] },
    });
    expect(extrasArgs(EID, {})).toEqual({ args: { eid: EID, p_ticket_url: null, p_ticket_price: null, p_links: [] } });
    expect(extrasArgs(EID, { ticketPrice: 'უფასო' }).args).toMatchObject({ p_ticket_url: null, p_ticket_price: 'უფასო' });
    expect(extrasArgs(EID, null).args.p_links).toEqual([]);
  });

  it.each([
    ['არასწორი ივენთი', 'x', {}, 'ივენთი ვერ მოიძებნა.'],
    ['http ბილეთი', EID, { ticketUrl: 'http://tkt.ge/event/12345' }, /https:\/\//],
    ['javascript ბილეთი', EID, { ticketUrl: 'javascript:alert(1)' }, /https:\/\//],
    ['ბილეთის ბმული შუალედით', EID, { ticketUrl: 'https://tkt.ge/a b' }, /https:\/\//],
    ['ძალიან გრძელი ფასი', EID, { ticketPrice: 'ა'.repeat(41) }, /მაქსიმუმ 40/],
    ['ფასი ხაზის გადატანით', EID, { ticketPrice: '25\n₾' }, /ერთ ხაზზე/],
    ['ბმული სახელის გარეშე', EID, { links: [{ label: '', url: 'https://example.com/abc' }] }, /სახელი დაარქვი/],
    ['სახელი ბმულის გარეშე', EID, { links: [{ label: 'საიტი', url: '' }] }, /„საიტი“/],
    ['http დამატებით ბმულში', EID, { links: [{ label: 'საიტი', url: 'http://example.com/abc' }] }, /https:\/\//],
    ['ძალიან გრძელი სახელი', EID, { links: [{ label: 'ა'.repeat(41), url: 'https://example.com/abc' }] }, /სახელი დაარქვი/],
    ['7 ბმული', EID, { links: Array.from({ length: 7 }, (_, i) => ({ label: `ბმული ${i}`, url: `https://example.com/page/${i}` })) }, /მაქსიმუმ 6/],
  ])('არასწორი ფორმა ბაზამდე არ მიდის: %s', (_n, eid, f, error) => {
    const res = extrasArgs(eid, f);
    expect(res.args).toBeUndefined();
    expect(res.error).toMatch(error);
  });

  it('ბაზიდან მოსული ბმულებიდან მხოლოდ სწორი წყვილები რჩება', () => {
    const good = { label: 'Discord', url: 'https://discord.gg/abcdefg' };
    expect(safeLinks([good, { label: 'x', url: 'javascript:alert(1)' }, { label: '', url: 'https://example.com/abc' }, { url: 'https://example.com/abc' }, null, 'https://example.com/abc',
      { label: 'საიტი', url: 'https://example.com/abc', onclick: 'x' }])).toEqual([good, { label: 'საიტი', url: 'https://example.com/abc' }]);
    for (const odd of [null, undefined, 'x', {}, 5]) expect(safeLinks(odd)).toEqual([]);
    expect(safeLinks(Array.from({ length: 9 }, () => good))).toHaveLength(LIMITS.links);
  });

  it('ბილეთი: ფასი, ბმული ან ორივე; არასწორი ბმული არ ჩანს', () => {
    expect(ticketOf({ ticket_price: ' 25 ₾-დან ', ticket_url: TICKET })).toEqual({ price: '25 ₾-დან', url: TICKET });
    expect(ticketOf({ ticket_price: 'უფასო', ticket_url: null })).toEqual({ price: 'უფასო', url: null });
    expect(ticketOf({ ticket_price: null, ticket_url: TICKET })).toEqual({ price: null, url: TICKET });
    expect(ticketOf({ ticket_price: '25', ticket_url: 'javascript:alert(1)' })).toEqual({ price: '25', url: null });
    for (const none of [{}, null, undefined, { ticket_price: ' ', ticket_url: 'http://tkt.ge/x' }, { ticket_price: 5 }]) expect(ticketOf(none)).toBeNull();
  });

  it('გამყიდველის საიტის სახელი', () => {
    expect(hostOf('https://www.tkt.ge/event/12345')).toBe('tkt.ge');
    expect(hostOf('https://biletebi.ge/events/abc')).toBe('biletebi.ge');
    for (const odd of ['http://tkt.ge/event/12345', 'javascript:alert(1)', '', null, undefined]) expect(hostOf(odd)).toBe('');
  });
});

describe('კალენდარი და დასრულება', () => {
  const e = { id: EID, title: 'GGI ჯემი, 2026; ზამთარი', place: 'თბილისი\nTerminal', starts_on: '2026-12-20', ends_on: '2026-12-21' };

  it('კალენდრის ფაილი მთელი დღის ივენთია; დასრულების დღე შედის', () => {
    const ics = icsFile(e, 'https://ggi.ge/events/view/?id=1');
    expect(ics.split('\r\n')).toEqual([
      'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//GGI//Events//KA', 'BEGIN:VEVENT', `UID:${EID}@ggi`, 'DTSTAMP:20261220T000000Z',
      'DTSTART;VALUE=DATE:20261220', 'DTEND;VALUE=DATE:20261222', 'SUMMARY:GGI ჯემი\\, 2026\\; ზამთარი', 'LOCATION:თბილისი\\nTerminal',
      'URL:https://ggi.ge/events/view/?id=1', 'END:VEVENT', 'END:VCALENDAR', '',
    ]);
  });

  it('ერთდღიანი ივენთი მეორე დღეს მთავრდება; თვის ბოლო სწორად გადადის', () => {
    expect(icsFile({ ...e, starts_on: '2026-12-31', ends_on: null })).toContain('DTSTART;VALUE=DATE:20261231\r\nDTEND;VALUE=DATE:20270101');
    expect(icsFile({ ...e, ends_on: null })).not.toContain('URL:');
  });

  it('ტექსტი ფაილის სტრუქტურას ვერ არღვევს', () => {
    const ics = icsFile({ ...e, title: 'x\r\nEND:VEVENT\r\nBEGIN:VEVENT', place: 'a\\b' });
    expect(ics.match(/BEGIN:VEVENT/g)).toHaveLength(2); // ერთი ნამდვილი, მეორე სათაურის ტექსტში, იმავე სტრიქონზე
    expect(ics).toContain('SUMMARY:x\\nEND:VEVENT\\nBEGIN:VEVENT\r\n');
    expect(ics).toContain('LOCATION:a\\\\b');
  });

  it('არასწორ ივენთზე ფაილი არ იქმნება', () => {
    for (const bad of [null, {}, { ...e, id: 'x' }, { ...e, starts_on: '20 დეკემბერი' }]) expect(icsFile(bad)).toBeNull();
  });

  it('დასრულებულია, როცა ბოლო დღე გასულია', () => {
    expect(isOver(e, '2026-12-21')).toBe(false);
    expect(isOver(e, '2026-12-22')).toBe(true);
    expect(isOver({ starts_on: '2026-12-20', ends_on: null }, '2026-12-20')).toBe(false);
    expect(isOver({ starts_on: '2026-12-20', ends_on: null }, '2026-12-21')).toBe(true);
    expect(isOver({}, '2026-12-21')).toBe(false);
  });
});
