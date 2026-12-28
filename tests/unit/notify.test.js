// სტუდიის სიახლეების მეილები: რა ითვლება ახლად, ვის რა მიდის და როგორ გამოიყურება მეილი.
import { describe, it, expect } from 'vitest';
import { snapshot, diff, composeEmail, plan, sampleEmail } from '../../scripts/lib/notify.mjs';

const SITE = 'https://ggi.ge/';
const T1 = '11111111-1111-4111-8111-111111111111';
const T2 = '22222222-2222-4222-8222-222222222222';
const data = () => ({
  studios: [
    { slug: 'anti', name: 'Anti-Gaming Studio', videos: [
      { kind: 'interview', title: 'სტუმრად', url: 'https://youtu.be/a' },
      { kind: 'review', title: 'Hellven მიმოხილვა', url: 'https://youtu.be/b' },
      { kind: 'interview', title: 'ცუდი ბმული', url: 'javascript:alert(1)' },
    ] },
    { slug: 'storm', name: 'Storm' },
  ],
  games: [{ slug: 'hellven', name: 'Hellven', studio: 'anti' }, { slug: 'orphan', name: 'Orphan' }],
  jobs: [{ id: 'j1', studio: 'storm', title: 'Unity Developer', url: 'https://storm.example/jobs/1' }, { id: 'j2', studio: 'storm', title: 'x', url: 'mailto:a@b.c' }],
});

describe('დაბლოკილი თამაში', () => {
  it('გამომწერს არ ეგზავნება და ნანახად ითვლება: დაბრუნებისას მეილი აღარ მიდის', () => {
    const was = snapshot({ ...data(), games: [] }, SITE);
    const blocked = snapshot({ ...data(), games: [{ slug: 'hellven', name: 'Hellven', studio: 'anti', blocked: true }] }, SITE);
    const seen = (s) => ({ studios: Object.fromEntries(Object.entries(s).map(([k, v]) => [k, v.items.map((i) => i.key)])) });
    const first = diff(seen(was), blocked);
    expect(first.news).toEqual({});
    expect(first.next.studios.anti).toContain('game:hellven');
    expect(diff(first.next, snapshot(data(), SITE)).news).toEqual({});
    expect(diff(seen(was), snapshot(data(), SITE)).news.anti.items.map((i) => i.key)).toEqual(['game:hellven']);
  });
});

describe('snapshot', () => {
  it('აგროვებს სტუდიის თამაშებს, ვაკანსიებს და ვიდეოებს მუდმივი გასაღებებით', () => {
    const s = snapshot(data(), SITE);
    expect(s.anti.url).toBe('https://ggi.ge/studios/anti/');
    expect(s.anti.items.map((i) => [i.key, i.type])).toEqual([
      ['game:hellven', 'game'], ['video:https://youtu.be/a', 'interview'], ['video:https://youtu.be/b', 'review'],
    ]);
    expect(s.anti.items[0].url).toBe('https://ggi.ge/games/hellven/');
    expect(s.storm.items).toEqual([{ key: 'job:j1', type: 'job', title: 'Unity Developer', url: 'https://storm.example/jobs/1' }]);
  });

  it('არა-http ბმული (javascript:, mailto:) მეილში ვერ ხვდება', () => {
    const all = Object.values(snapshot(data(), SITE)).flatMap((s) => s.items.map((i) => i.url));
    expect(all.every((u) => /^https?:\/\//.test(u))).toBe(true);
  });

  it('საიტი ქვე-მისამართზე: ბმულები მასაც შეიცავს', () => {
    expect(snapshot(data(), 'https://chubabria.github.io/ggi').anti.items[0].url).toBe('https://chubabria.github.io/ggi/games/hellven/');
  });
});

describe('diff', () => {
  it('პირველ გაშვებაზე არაფერია ახალი: ძველ კატალოგზე მეილი არ მიდის', () => {
    const { news, next } = diff({ studios: {} }, snapshot(data(), SITE));
    expect(news).toEqual({});
    expect(next.studios.anti).toEqual(['game:hellven', 'video:https://youtu.be/a', 'video:https://youtu.be/b']);
    expect(next.studios.storm).toEqual(['job:j1']);
  });

  it('გაფუჭებული ან ცარიელი მდგომარეობა არ ტეხს', () => {
    for (const bad of [null, undefined, {}, { studios: null }]) expect(diff(bad, snapshot(data(), SITE)).news).toEqual({});
  });

  it('ახალი თამაში და ვიდეო ჩანს მხოლოდ იმ სტუდიაზე, სადაც დაემატა; თამაში პირველია', () => {
    const { next } = diff(null, snapshot(data(), SITE));
    const d = data();
    d.studios[0].videos.push({ kind: 'review', title: 'ახალი რევიუ', url: 'https://youtu.be/c' });
    d.games.push({ slug: 'they', name: 'They', studio: 'anti' });
    const r = diff(next, snapshot(d, SITE));
    expect(Object.keys(r.news)).toEqual(['anti']);
    expect(r.news.anti.items.map((i) => i.key)).toEqual(['game:they', 'video:https://youtu.be/c']);
    expect(diff(r.next, snapshot(d, SITE)).news).toEqual({}); // მეორედ იგივე აღარ იგზავნება
  });

  it('ახალი სტუდია მთელი კატალოგით მეილს არ იწვევს', () => {
    const { next } = diff(null, snapshot(data(), SITE));
    const d = data();
    d.studios.push({ slug: 'fresh', name: 'Fresh' });
    d.games.push({ slug: 'g', name: 'G', studio: 'fresh' });
    expect(diff(next, snapshot(d, SITE)).news).toEqual({});
  });

  it('გამქრალი და დაბრუნებული ვაკანსია ხელახლა ახალი არ ხდება', () => {
    const { next } = diff(null, snapshot(data(), SITE));
    const gone = data(); gone.jobs = [];
    const mid = diff(next, snapshot(gone, SITE));
    expect(mid.news).toEqual({});
    expect(diff(mid.next, snapshot(data(), SITE)).news).toEqual({});
  });
});

describe('composeEmail', () => {
  const studio = (items) => ({ name: 'Anti-Gaming Studio', url: 'https://ggi.ge/studios/anti/', items });
  const game = { key: 'game:they', type: 'game', title: 'They', url: 'https://ggi.ge/games/they/' };
  const unsub = `https://ggi.ge/unsubscribe/?t=${T1}`;

  it('ერთი სიახლე: სათაურში ჩანს, რა არის', () => {
    const m = composeEmail(studio([game]), unsub);
    expect(m.subject).toBe('Anti-Gaming Studio: ახალი თამაში — They');
    expect(m.text).toContain('https://ggi.ge/games/they/');
  });

  it('რამდენიმე სიახლე: სათაურში რაოდენობა, ტექსტში ყველა', () => {
    const m = composeEmail(studio([game, { key: 'job:j', type: 'job', title: 'Artist', url: 'https://x.example/j' }]), unsub);
    expect(m.subject).toBe('Anti-Gaming Studio: 2 სიახლე');
    expect(m.text).toContain('ახალი ვაკანსია: Artist');
    expect(m.html).toContain('https://x.example/j');
  });

  it('ყველა მეილში არის გაუქმების ბმული და ახსნა, რატომ მოვიდა', () => {
    const m = composeEmail(studio([game]), unsub);
    for (const body of [m.text, m.html]) {
      expect(body).toContain(unsub);
      expect(body).toContain('გამოწერის გაუქმება');
      expect(body).toContain('სიახლეები გამოიწერე');
    }
  });

  it('სათაურში ჩაწერილი HTML მეილში კოდად არ სრულდება', () => {
    const m = composeEmail(studio([{ ...game, title: '<script>x</script>"&', url: 'https://x.example/?a=1&b="2"' }]), unsub);
    expect(m.html).not.toContain('<script>');
    expect(m.html).toContain('&lt;script&gt;x&lt;/script&gt;&quot;&amp;');
    expect(m.html).toContain('href="https://x.example/?a=1&amp;b=&quot;2&quot;"');
  });
});

describe('plan', () => {
  const news = () => {
    const { next } = diff(null, snapshot(data(), SITE));
    const d = data();
    d.games.push({ slug: 'they', name: 'They', studio: 'anti' });
    return diff(next, snapshot(d, SITE)).news;
  };

  it('მეილი მიდის მხოლოდ იმ სტუდიის გამომწერებს, თითოს საკუთარი გაუქმების ბმულით', () => {
    const mails = plan(news(), [
      { studio_slug: 'anti', email: 'a@example.test', token: T1 },
      { studio_slug: 'anti', email: 'b@example.test', token: T2 },
      { studio_slug: 'storm', email: 'c@example.test', token: T1 },
    ], SITE);
    expect(mails.map((m) => m.to)).toEqual(['a@example.test', 'b@example.test']);
    expect(mails[0].unsubscribeUrl).toBe(`https://ggi.ge/unsubscribe/?t=${T1}`);
    expect(mails[1].html).toContain(T2);
    expect(mails[1].html).not.toContain(T1);
    expect(mails[0].html).not.toContain('b@example.test');
  });

  it('ერთ მისამართს ერთ სტუდიაზე ერთი მეილი მისდის; არასწორი მისამართი ან გასაღები გამოტოვებულია', () => {
    const mails = plan(news(), [
      { studio_slug: 'anti', email: 'a@example.test', token: T1 },
      { studio_slug: 'anti', email: 'A@Example.test', token: T2 },
      { studio_slug: 'anti', email: 'arasworia', token: T1 },
      { studio_slug: 'anti', email: 'x@example.test, y@example.test', token: T1 },
      { studio_slug: 'anti', email: 'z@example.test', token: 'not-a-token' },
      { studio_slug: 'anti', email: null, token: T1 },
    ], SITE);
    expect(mails.map((m) => m.to)).toEqual(['a@example.test']);
  });

  it('სიახლის ან გამომწერების გარეშე არაფერი იგზავნება', () => {
    expect(plan({}, [{ studio_slug: 'anti', email: 'a@example.test', token: T1 }], SITE)).toEqual([]);
    expect(plan(news(), [], SITE)).toEqual([]);
    expect(plan(news(), null, SITE)).toEqual([]);
  });
});

describe('sampleEmail', () => {
  it('ნიმუში ნამდვილი კატალოგიდანაა, მონიშნულია საცდელად და ნამდვილ გამოწერას ვერ გააუქმებს', () => {
    const m = sampleEmail(snapshot(data(), SITE), SITE);
    expect(m.subject).toBe('[საცდელი] Anti-Gaming Studio: 3 სიახლე');
    expect(m.html).toContain('https://ggi.ge/games/hellven/');
    expect(m.unsubscribeUrl).toBe('https://ggi.ge/unsubscribe/?t=00000000-0000-4000-8000-000000000000');
    expect(m.text).toContain(m.unsubscribeUrl);
  });

  it('ცარიელ კატალოგზე ნიმუში არ არის', () => {
    expect(sampleEmail(snapshot({ studios: [{ slug: 'x', name: 'X' }] }, SITE), SITE)).toBeNull();
    expect(sampleEmail({}, SITE)).toBeNull();
  });
});
