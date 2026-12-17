// გამომცემლების მეილები: მეილის შიგთავსი (PubEmail, NotifyEmail), ვის რა მიდის და რომ გასაღებების გარეშე არაფერი იგზავნება.
import { describe, it, expect } from 'vitest';
import { composeDigest, planDigest, planNotices, composeNotice, sampleDigest, answerUrl, manageUrl, itemMeta, missing, NEEDS, runDigest } from '../../scripts/lib/publisher-digest.mjs';

const SITE = 'https://ggi.ge/';
const TOK = 'a'.repeat(64);
const MAN = 'b'.repeat(64);
const ITEM = (over = {}) => ({ delivery: 'd1', game: 'hellven', studio: 'anti-gaming', genres: ['Puzzle'], platforms: ['pc', 'mobile'], stage: 'demo',
  needs: ['funding', 'marketing'], trailer: 'https://youtu.be/trailer1', build: 'https://x.itch.io/demo', note: 'მოკლე <b>თავსატეხი</b>', deck: 'u/d.pdf', token: TOK, ...over });
const ROW = (over = {}) => ({ publisher_id: 'p1', name: 'Realfox', email: 'pitch@realfox.example', lang: 'en', delivery: 'email', has_owner: false, manage_token: MAN, items: [ITEM()], ...over });
const GAMES = { hellven: { name: 'Hellven' } };

describe('კვირის მეილი გამომცემელს', () => {
  it('ინგლისურად: სათაური, თამაშის სტრიქონი, სამი ღილაკი გასაღებით, გამოწერის გაუქმება', () => {
    const m = composeDigest(ROW(), [{ ...ITEM(), deckUrl: 'https://db.example/storage/v1/object/sign/pitch-decks/u/d.pdf?token=x' }], { siteUrl: SITE, games: GAMES });
    expect(m.subject).toBe('GGI: This week: 1 game that matches your criteria');
    expect(m.html).toContain('<h2 style="margin:0 0 4px;color:#ECEDF0;font-size:18px">Hellven</h2>');
    expect(m.html).toContain('Puzzle · PC, Mobile · Demo · needs: Funding, Marketing');
    for (const a of ['interested', 'more_info', 'declined']) expect(m.html).toContain(`https://ggi.ge/en/publishers/answer/?t=${TOK}&amp;a=${a}`);
    for (const label of ['Interested', 'Need more info', 'Not a fit', 'Watch trailer', 'Unsubscribe', 'Edit criteria', 'Pause']) expect(m.html).toContain(label);
    expect(m.unsubscribeUrl).toBe(`https://ggi.ge/en/publishers/manage/?t=${MAN}&a=unsubscribe`);
    expect(m.html).toContain('Every game is checked by the GGI team');
    // დეველოპერის ტექსტი ესკეიპდება.
    expect(m.html).toContain('მოკლე &lt;b&gt;თავსატეხი&lt;/b&gt;');
    expect(m.html).not.toContain('<b>თავსატეხი');
    expect(m.text).toContain(`Interested: https://ggi.ge/en/publishers/answer/?t=${TOK}&a=interested`);
    expect(m.text).toContain('Pitch deck (PDF, link valid for 72 hours): https://db.example/');
  });

  it('ქართულად; ანგარიშით მიმღებს კაბინეტის ბმულიც აქვს; არა-https ბმული არ ჩანს', () => {
    const m = composeDigest(ROW({ lang: 'ka', has_owner: true }), [ITEM({ trailer: 'javascript:alert(1)', build: '' }), ITEM({ delivery: 'd2', game: 'other' })], { siteUrl: SITE, games: GAMES });
    expect(m.subject).toBe('GGI: ამ კვირის 2 თამაში შენი კრიტერიუმებით');
    expect(m.html).toContain('მაინტერესებს');
    expect(m.html).toContain('https://ggi.ge/publishers/cabinet/');
    expect(m.html).not.toContain('javascript:');
    expect(m.html).toContain('>other</h2>'); // კატალოგში უცნობი თამაში მისამართით ჩანს
    expect(itemMeta(ITEM(), 'ka')).toBe('Puzzle · PC, Mobile · დემო · ეძებს: დაფინანსება, მარკეტინგი');
  });

  it('planDigest: უვარგისი მისამართი ან გასაღები გამოტოვდება; deck-ის ბმული თავის თამაშს ებმება', () => {
    const mails = planDigest([ROW(), ROW({ email: 'bad' }), ROW({ manage_token: null }), ROW({ publisher_id: 'p4', items: [ITEM({ token: null })] }),
      ROW({ publisher_id: 'p5', email: 'x@y.example', items: [ITEM({ delivery: 'd5' }), ITEM({ delivery: 'd6', token: 'zz' })] })],
    { siteUrl: SITE, games: GAMES, deckUrls: { d1: 'https://db.example/sign/1' } });
    expect(mails.map((m) => [m.to, m.publisherId, m.deliveries])).toEqual([['pitch@realfox.example', 'p1', ['d1']], ['x@y.example', 'p5', ['d5']]]);
    expect(mails.dropped).toEqual(['p1', 'p1', 'p4']); // ROW-ის ნაგულისხმევი id p1-ია
    expect(mails[0].html).toContain('https://db.example/sign/1');
    expect(mails[1].html).not.toContain('https://db.example/sign/1');
  });

  it('ბმულები: საიტი ქვე-მისამართზეც', () => {
    expect(answerUrl('https://chubabria.github.io/ggi/', TOK, 'declined')).toBe(`https://chubabria.github.io/ggi/publishers/answer/?t=${TOK}&a=declined`);
    expect(manageUrl(SITE, MAN)).toBe(`https://ggi.ge/publishers/manage/?t=${MAN}`);
    // ინგლისურენოვანი გამომცემელი ინგლისურ გვერდზე მიდის
    expect(answerUrl(SITE, TOK, 'interested', 'en')).toBe(`https://ggi.ge/en/publishers/answer/?t=${TOK}&a=interested`);
    expect(manageUrl(SITE, MAN, 'pause', 'en')).toBe(`https://ggi.ge/en/publishers/manage/?t=${MAN}&a=pause`);
  });

  it('საცდელი მეილი ნულოვანი გასაღებებით და გამოგონილი თამაშით', () => {
    const m = sampleDigest(SITE);
    expect(m.subject.startsWith('[test] ')).toBe(true);
    expect(m.html).toContain('Demo Game 1');
    expect(m.html).toContain(`?t=${'0'.repeat(64)}&amp;a=interested`);
  });
});

describe('შეტყობინება დეველოპერს', () => {
  const N = (id, kind, data, email = 'dev@studio.example') => ({ id, email, kind, data, created_at: '2026-12-11T10:00:00Z' });

  it('„დაინტერესდა“: სათაური და „ნახე საკონტაქტო“ (NotifyEmail)', () => {
    const [m] = planNotices([N(1, 'pitch_answer', { game: 'hellven', publisher: 'Demo Quietfox Publishing', answer: 'interested' })], { siteUrl: SITE, games: GAMES });
    expect(m).toMatchObject({ to: 'dev@studio.example', ids: [1], subject: 'GGI: Demo Quietfox Publishing დაინტერესდა „Hellven“-ით' });
    expect(m.html).toContain('ნახე საკონტაქტო');
    expect(m.html).toContain('href="https://ggi.ge/dev/"');
    expect(m.html).toContain('/// კარგი ამბავი');
    expect(m.text).toContain('გამომცემლის საკონტაქტო მხოლოდ შენ გიჩანს');
  });

  it('ერთ მისამართზე ერთი მეილი; უვარგისი მისამართი გამოტოვდება; ტექსტი ესკეიპდება', () => {
    const mails = planNotices([N(1, 'pitch_approved', { game: 'hellven', count: 2 }), N(2, 'pitch_returned', { game: 'hellven', note: '<script>x</script>' }, 'DEV@studio.example'),
      N(3, 'pitch_sent', { game: 'x', count: 1 }, 'nope')], { siteUrl: SITE, games: GAMES });
    expect(mails.map((m) => [m.ids, m.subject])).toEqual([[[1, 2], 'GGI: 2 ახალი ამბავი შენს pitch-ზე']]);
    expect(mails[0].html).toContain('ნახე კაბინეტში');
    expect(mails[0].html).toContain('&lt;script&gt;');
    expect(mails[0].html).not.toContain('<script>');
    expect(composeNotice([N(4, 'pitch_sent', { game: 'hellven', count: 3 })], { siteUrl: SITE, names: { hellven: 'Hellven' } }).subject).toBe('GGI: „Hellven“ გაეგზავნა ახალ გამომცემელს');
  });
});

describe('გაშვება', () => {
  // ბაზის და მეილის სერვისის ნაცვლად: ჩაწერს, რა მოთხოვნა წავიდა, და აბრუნებს მზა პასუხებს.
  function fake(answers = {}) {
    const calls = [];
    const fetch = async (url, init) => {
      calls.push({ url, body: init?.body ? JSON.parse(init.body) : null });
      const fn = /\/rpc\/([a-z_]+)$/.exec(url)?.[1];
      const body = url.includes('/object/sign/') ? { signedURL: '/object/sign/pitch-decks/u/d.pdf?token=s' } : fn ? (answers[fn] ?? null) : { id: 'mail' };
      return { ok: true, status: 200, json: async () => body, text: async () => JSON.stringify(body) };
    };
    return { calls, fetch };
  }
  const DB = { SUPABASE_URL: 'https://db.example', SUPABASE_SERVICE_ROLE_KEY: 'service' };
  const MAIL = { SITE_URL: 'https://ggi.ge', RESEND_API_KEY: 're_x', MAIL_FROM: 'GGI <news@ggi.ge>' };
  const NOTES = [{ id: 7, email: 'dev@studio.example', kind: 'pitch_approved', data: { game: 'hellven', count: 1 } }];

  it('რა აკლია', () => {
    expect(missing({}, NEEDS.send)).toEqual(['SITE_URL', 'RESEND_API_KEY', 'MAIL_FROM']);
    expect(missing(MAIL, NEEDS.send)).toEqual([]);
  });

  it('ბაზის გასაღების გარეშე არაფერს აკეთებს', async () => {
    const f = fake();
    const logs = [];
    expect(await runDigest({ env: {}, fetch: f.fetch, log: (s) => logs.push(s), wait: 0 })).toMatchObject({ sent: 0 });
    expect(f.calls).toEqual([]);
    expect(logs[0]).toContain('SUPABASE_URL');
  });

  it('მეილის გასაღებების გარეშე: არაფერი იგზავნება, ბმულები არ იქმნება, შეტყობინებები ინიშნება skipped', async () => {
    const f = fake({ publisher_sweep: 0, digest_due: [ROW({ manage_token: null, items: [ITEM({ token: null })] })], digest_notifications: NOTES, digest_notifications_mark: 1 });
    const logs = [];
    const stats = await runDigest({ env: DB, fetch: f.fetch, log: (s) => logs.push(s), wait: 0 });
    expect(stats).toEqual({ sent: 0, failed: 0, skipped: 1, publishers: 1, notices: 1 });
    expect(f.calls.some((c) => c.url.includes('resend.com'))).toBe(false);
    expect(f.calls.some((c) => c.url.includes('/object/sign/'))).toBe(false);
    expect(f.calls.find((c) => c.url.endsWith('/rpc/digest_due')).body).toEqual({ p_issue: false });
    expect(f.calls.some((c) => c.url.endsWith('/rpc/digest_mark'))).toBe(false);
    expect(f.calls.find((c) => c.url.endsWith('/rpc/digest_notifications_mark')).body).toEqual({ p_ids: [7], p_state: 'skipped' });
    expect(logs.join('\n')).toContain('მეილი არ იგზავნება, აკლია: SITE_URL, RESEND_API_KEY, MAIL_FROM');
    expect(logs.join('\n')).not.toContain('@'); // მისამართები ლოგში არ იწერება
  });

  it('--dry: ბაზაში არაფერს წერს, თუნდაც გასაღებები იყოს', async () => {
    const f = fake({ digest_due: [], digest_notifications: NOTES });
    await runDigest({ env: { ...DB, ...MAIL }, fetch: f.fetch, log: () => {}, dry: true, wait: 0 });
    expect(f.calls.map((c) => c.url.replace('https://db.example/rest/v1/rpc/', ''))).toEqual(['digest_due', 'digest_notifications']);
    expect(f.calls[0].body).toEqual({ p_issue: false });
  });

  it('ყველა გასაღებით: deck-ის ბმული, გაგზავნა და მონიშვნა', async () => {
    const f = fake({ publisher_sweep: 0, digest_due: [ROW()], digest_mark: 1, digest_notifications: NOTES, digest_notifications_mark: 1 });
    const stats = await runDigest({ env: { ...DB, ...MAIL }, fetch: f.fetch, log: () => {}, games: GAMES, wait: 0 });
    expect(stats).toMatchObject({ sent: 2, failed: 0, skipped: 0 });
    const mails = f.calls.filter((c) => c.url === 'https://api.resend.com/emails').map((c) => c.body);
    expect(mails.map((m) => m.to)).toEqual([['pitch@realfox.example'], ['dev@studio.example']]);
    expect(mails[0].html).toContain('https://db.example/storage/v1/object/sign/pitch-decks/u/d.pdf?token=s');
    expect(mails[0].headers).toEqual({ 'List-Unsubscribe': `<https://ggi.ge/en/publishers/manage/?t=${MAN}&a=unsubscribe>` });
    expect(f.calls.find((c) => c.url.endsWith('/rpc/digest_due')).body).toEqual({ p_issue: true });
    expect(f.calls.find((c) => c.url.endsWith('/rpc/digest_mark')).body).toEqual({ p_publisher: 'p1', p_deliveries: ['d1'] });
    expect(f.calls.find((c) => c.url.endsWith('/rpc/digest_notifications_mark')).body).toEqual({ p_ids: [7], p_state: 'sent' });
  });

  it('deck-ის ბმული 72 საათით; გამოტოვებული გამომცემელი digest_drop-ით ინიშნება', async () => {
    const f = fake({ digest_due: [ROW(), ROW({ publisher_id: 'p9', email: 'bad' })], digest_notifications: [] });
    await runDigest({ env: { ...DB, ...MAIL }, fetch: f.fetch, log: () => {}, wait: 0 });
    expect(f.calls.find((c) => c.url.includes('/object/sign/')).body).toEqual({ expiresIn: 72 * 3600 });
    expect(f.calls.filter((c) => c.url.endsWith('/rpc/digest_drop')).map((c) => c.body)).toEqual([{ p_publisher: 'p9' }]);
    expect(f.calls.filter((c) => c.url === 'https://api.resend.com/emails')).toHaveLength(1);
  });

  it('გაიგზავნა, მაგრამ digest_mark ჩავარდა: ერთხელ თავიდან; ლოგში მხოლოდ id', async () => {
    for (const failures of [1, 2]) {
      const f = fake({ digest_due: [ROW()], digest_notifications: [] });
      let left = failures;
      const fetch = async (url, init) => (url.endsWith('/rpc/digest_mark') && left-- > 0 ? { ok: false, status: 503 } : f.fetch(url, init));
      const logs = [];
      const stats = await runDigest({ env: { ...DB, ...MAIL }, fetch, log: (s) => logs.push(s), wait: 0 });
      expect(stats).toMatchObject({ sent: 1, failed: 0 });
      expect(f.calls.filter((c) => c.url.endsWith('/rpc/digest_mark'))).toHaveLength(failures === 1 ? 1 : 0);
      const warn = logs.filter((l) => l.includes('ვერ მოინიშნა'));
      expect(warn).toHaveLength(failures === 1 ? 0 : 1);
      if (warn[0]) { expect(warn[0]).toContain('p1'); expect(warn[0]).not.toContain('@'); }
    }
  });

  it('გაგზავნა ვერ მოხერხდა: მონიშვნა არ ხდება (შემდეგ გაშვებაზე ხელახლა)', async () => {
    const f = fake({ digest_due: [ROW()], digest_notifications: [] });
    const fetch = async (url, init) => (url.includes('resend.com') ? { ok: false, status: 500 } : f.fetch(url, init));
    const stats = await runDigest({ env: { ...DB, ...MAIL }, fetch, log: () => {}, wait: 0 });
    expect(stats).toMatchObject({ sent: 0, failed: 1 });
    expect(f.calls.some((c) => c.url.endsWith('/rpc/digest_mark'))).toBe(false);
  });
});
