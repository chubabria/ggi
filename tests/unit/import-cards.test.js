// დამტკიცებული ბარათების გადატანა რეპოში (scripts/lib/import-run.mjs): ნამდვილი ფაილები დროებით საქაღალდეში,
// ქსელის ნაცვლად ყალბი პასუხები. აქვეა სურათის ზომის წაკითხვა თავსართიდან (imageSize).
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import YAML from 'yaml';
import { imageSize, COVER_LIMITS } from '../../src/lib/cards.js';
import { checkCover, feedRequest } from '../../scripts/lib/cards.mjs';
import { importCards } from '../../scripts/lib/import-run.mjs';

const U1 = '11111111-1111-4111-8111-111111111111';
const S1 = 'aaaaaaaa-0000-4000-8000-00000000000a';
const S2 = 'bbbbbbbb-0000-4000-8000-00000000000b';
const S3 = 'cccccccc-0000-4000-8000-00000000000c';
const cover = (n, ext = 'png') => `${U1}/0000000${n}-0000-4000-8000-000000000000.${ext}`;
const u32 = (n) => [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255];
const ascii = (s) => [...s].map((c) => c.charCodeAt(0));

// სურათების თავსართები სასურველი ზომით (მხოლოდ თავსართი: სკრიპტი სურათს არ შლის).
const png = (w, h) => Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, ...u32(13), ...ascii('IHDR'), ...u32(w), ...u32(h), 8, 2, 0, 0, 0, 0, 0, 0, 0]);
const jpg = (w, h) => Uint8Array.from([0xff, 0xd8, 0xff, 0xe0, 0, 16, ...ascii('JFIF'), 0, 1, 1, 0, 0, 1, 0, 1, 0, 0, 0xff, 0xdb, 0, 4, 0, 0, 0xff, 0xc2, 0, 17, 8, h >> 8, h & 255, w >> 8, w & 255, 3, 1, 0x22, 0, 2, 0x11, 1, 3, 0x11, 1, 0xff, 0xd9]);
const riff = (kind, rest) => Uint8Array.from([...ascii('RIFF'), 0, 0, 0, 0, ...ascii('WEBP'), ...ascii(kind), 0, 0, 0, 0, ...rest, 0, 0, 0, 0]);
const webpX = (w, h) => riff('VP8X', [0, 0, 0, 0, (w - 1) & 255, ((w - 1) >> 8) & 255, ((w - 1) >> 16) & 255, (h - 1) & 255, ((h - 1) >> 8) & 255, ((h - 1) >> 16) & 255]);
const webpLossy = (w, h) => riff('VP8 ', [0, 0, 0, 0x9d, 0x01, 0x2a, w & 255, (w >> 8) & 0x3f, h & 255, (h >> 8) & 0x3f]);
const webpLossless = (w, h) => {
  const bits = (w - 1) | ((h - 1) << 14);
  return riff('VP8L', [0x2f, bits & 255, (bits >>> 8) & 255, (bits >>> 16) & 255, (bits >>> 24) & 255, 0]);
};

describe('სურათის ზომა თავსართიდან', () => {
  it('PNG, JPEG და WebP-ის სამივე სახე', () => {
    expect(imageSize(png(1280, 720))).toEqual({ width: 1280, height: 720 });
    expect(imageSize(jpg(1920, 1080))).toEqual({ width: 1920, height: 1080 });
    expect(imageSize(webpX(1280, 720))).toEqual({ width: 1280, height: 720 });
    expect(imageSize(webpLossy(640, 360))).toEqual({ width: 640, height: 360 });
    expect(imageSize(webpLossless(1280, 720))).toEqual({ width: 1280, height: 720 });
    expect(imageSize(webpLossless(16384, 16384))).toEqual({ width: 16384, height: 16384 });
    expect(imageSize(png(20000, 30000))).toEqual({ width: 20000, height: 30000 });
  });

  it('გაფუჭებულ ან უცნობ ფაილზე null', () => {
    expect(imageSize(png(0, 100))).toBeNull();
    expect(imageSize(png(1280, 720).slice(0, 20))).toBeNull();
    expect(imageSize(Uint8Array.from([0xff, 0xd8, 0xff, 0xd9]))).toBeNull();
    expect(imageSize(jpg(100, 100).slice(0, 30))).toBeNull();
    expect(imageSize(riff('VP8L', [0x00, 1, 2, 3, 4, 5]))).toBeNull();
    expect(imageSize(riff('ALPH', [0, 0, 0, 0, 0, 0, 0, 0, 0, 0]))).toBeNull();
    expect(imageSize(new TextEncoder().encode('<svg width="10" height="10"></svg>'))).toBeNull();
    expect(imageSize(null)).toBeNull();
  });

  it('რეპოს საკუთარი ყდები იკითხება', () => {
    const dir = new URL('../../public/img/games/', import.meta.url);
    const files = fs.readdirSync(dir).filter((f) => /[.](png|jpg|webp)$/.test(f));
    expect(files.length).toBeGreaterThan(3);
    for (const f of files) {
      const size = imageSize(fs.readFileSync(new URL(f, dir)));
      expect(size, f).not.toBeNull();
      expect(size.width, f).toBeGreaterThanOrEqual(200);
      expect(size.height, f).toBeGreaterThanOrEqual(100);
      expect(Math.max(size.width, size.height), f).toBeLessThanOrEqual(COVER_LIMITS.maxSide);
    }
  });

  it('ყდა: პიქსელებით უზარმაზარი ან გაურკვეველი ზომის ფაილი არ გადადის', () => {
    expect(checkCover(png(1280, 720))).toEqual({ ext: 'png' });
    expect(checkCover(jpg(COVER_LIMITS.maxSide, 100))).toEqual({ ext: 'jpg' });
    expect(checkCover(png(COVER_LIMITS.maxSide + 1, 100)).error).toContain('ყდა ძალიან დიდია');
    expect(checkCover(webpLossless(16384, 16384)).error).toContain('16384×16384');
    expect(checkCover(png(1280, 720).slice(0, 20)).error).toBe('ყდის ზომა ვერ დადგინდა');
  });
});

describe('გადატანა (importCards)', () => {
  let root;
  const req = feedRequest({ SUPABASE_URL: 'https://x.supabase.co', SUPABASE_ANON_KEY: 'k' });
  const card = (over = {}) => ({
    name: 'Night Shift', genre: 'Puzzle', platforms: ['Windows', 'Linux'], status: 'in-development', storeUrl: 'https://store.steampowered.com/app/123456/Night_Shift/',
    summary: 'ღამის ცვლაში მარტო რჩები საწყობში და უნდა გაარკვიო, რა ხდება.', summaryEn: '', free: false, priceUnknown: true, ai: '', aiNote: '', hideRevenue: false, ...over,
  });
  const row = (over = {}) => ({ id: S1, kind: 'new', game_slug: 'night-shift', studio_slug: 'anti-gaming', card: card(), cover: cover(1), decided_at: '2026-12-09T10:00:00Z', ...over });
  const at = (...p) => path.join(root, ...p);
  const text = (...p) => fs.readFileSync(at(...p), 'utf8');
  const front = (slug) => YAML.parse(text('src/content/games', `${slug}.md`).match(/^---\n([\s\S]*?)\n---/)[1]);
  const state = () => JSON.parse(text('scripts/cards-imported.json'));
  // ყალბი ქსელი: სიის მისამართზე feed (ან სტატუსი, ან შეცდომა), ყდებზე covers[ბილიკი] (ბაიტები ან შეცდომა).
  const net = (feed, covers = {}) => {
    const seen = [];
    const fake = async (url) => {
      seen.push(url);
      if (url === req.url) {
        if (feed instanceof Error) throw feed;
        return typeof feed === 'number' ? new Response('{}', { status: feed }) : Response.json(feed);
      }
      const hit = Object.entries(covers).find(([p]) => url === `https://x.supabase.co/storage/v1/object/public/game-covers/${p}`);
      if (!hit) return new Response('{"statusCode":"404"}', { status: 400 });
      if (hit[1] instanceof Error) throw hit[1];
      if (typeof hit[1] === 'number') return new Response('{}', { status: hit[1] });
      return new Response(hit[1], { headers: { 'content-length': String(hit[1].length) } });
    };
    fake.seen = seen;
    return fake;
  };
  const run = (fetchImpl, over = {}) => {
    const lines = [];
    return importCards({ root, req, fetchImpl, today: '2026-12-09', log: (l) => lines.push(l), ...over }).then((res) => ({ ...res, lines }));
  };

  beforeEach(() => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), 'ggi-cards-'));
    for (const d of ['src/content/games', 'src/content/studios', 'scripts', 'public/img/games']) fs.mkdirSync(at(d), { recursive: true });
    fs.writeFileSync(at('src/content/studios/anti-gaming.md'), '---\nname: "Anti-Gaming Studio"\norigin: "georgia"\nwebsite: "https://antigaming.example"\n---\n');
    fs.writeFileSync(at('src/content/games/hellven.md'), ['---', 'name: "Hellven"', 'developer: "Anti-Gaming"', 'genre: "Platformer"', 'platforms: ["Windows"]', 'status: "released"',
      'storeName: "itch.io"', 'storeUrl: "https://anti.itch.io/hellven"', 'image: "/img/games/hellven.png"', 'summary: "ძველი აღწერა, საკმარისად გრძელი ტექსტით."', 'free: false',
      'source: "https://source.example"', 'studio: "anti-gaming"', 'added: 2026-01-15', '---', '', 'ხელით დაწერილი ტექსტი.', ''].join('\r\n'));
    fs.writeFileSync(at('public/img/games/hellven.png'), png(640, 360));
  });
  afterEach(() => fs.rmSync(root, { recursive: true, force: true }));

  it('ახალი თამაში და შესწორება ერთ გაშვებაში: ფაილები, ყდები და მდგომარეობა; მეორე გაშვება არაფერს ცვლის', async () => {
    const feed = [
      row({ id: S2, kind: 'edit', game_slug: 'hellven', cover: cover(2, 'webp'), decided_at: '2026-12-09T11:00:00Z', card: card({ name: 'Hellven: Reborn', genre: 'Platformer', platforms: ['Windows'], status: 'released', storeUrl: 'https://anti.itch.io/hellven', priceUnknown: false }) }),
      row(),
    ];
    const web = net(feed, { [cover(1)]: png(1280, 720), [cover(2, 'webp')]: webpX(1280, 720) });
    const first = await run(web);
    expect(first).toMatchObject({ pending: 2, changed: true });
    expect(first.lines).toEqual(['დამტკიცებული: 2, გადასატანი: 2.', 'დაემატა: night-shift („Night Shift“, anti-gaming)', 'შესწორდა: hellven („Hellven: Reborn“, anti-gaming)']);

    expect(front('night-shift')).toEqual({ name: 'Night Shift', developer: 'Anti-Gaming Studio', developerUrl: 'https://antigaming.example', genre: 'Puzzle', platforms: ['Windows', 'Linux'],
      status: 'in-development', storeName: 'Steam', storeUrl: 'https://store.steampowered.com/app/123456/Night_Shift/', image: '/img/games/night-shift.png',
      summary: card().summary, free: false, priceUnknown: true, studio: 'anti-gaming', added: '2026-12-09' });
    expect(Buffer.from(fs.readFileSync(at('public/img/games/night-shift.png')))).toEqual(Buffer.from(png(1280, 720)));

    const edited = front('hellven');
    expect(edited).toMatchObject({ name: 'Hellven: Reborn', developer: 'Anti-Gaming', image: '/img/games/hellven.webp', added: '2026-01-15', studio: 'anti-gaming', storeName: 'itch.io' });
    expect(edited).not.toHaveProperty('source');
    expect(edited).not.toHaveProperty('priceUnknown');
    expect(text('src/content/games/hellven.md')).toMatch(/\n---\n\nხელით დაწერილი ტექსტი\.\n$/);
    // ძველი ყდა სხვა გაფართოებით იშლება.
    expect(fs.existsSync(at('public/img/games/hellven.png'))).toBe(false);
    expect(fs.existsSync(at('public/img/games/hellven.webp'))).toBe(true);
    expect(state()).toEqual({ done: [S1, S2], skipped: {} });

    const before = text('src/content/games/night-shift.md');
    const second = await run(net(feed, {}));
    expect(second).toMatchObject({ pending: 0, changed: false });
    expect(text('src/content/games/night-shift.md')).toBe(before);
  });

  it('--check მხოლოდ ითვლის: დისკზე არაფერი იცვლება და ყდა არ იწერება', async () => {
    const web = net([row()], { [cover(1)]: png(1280, 720) });
    expect(await run(web, { check: true })).toMatchObject({ pending: 1, changed: false });
    expect(web.seen).toEqual([req.url]);
    expect(fs.existsSync(at('src/content/games/night-shift.md'))).toBe(false);
    expect(fs.existsSync(at('scripts/cards-imported.json'))).toBe(false);
  });

  it('ბაზა გაუმართავია, ფუნქცია ჯერ არ არის ან არ პასუხობს: მშვიდად მთავრდება', async () => {
    expect(await run(net([]), { req: null })).toMatchObject({ pending: 0, changed: false, lines: ['Supabase გამართული არ არის: გადასატანი არაფერია.'] });
    expect((await run(net(404))).lines).toEqual(['ბაზაში ბარათების ფუნქცია ჯერ არ არის (მიგრაცია 015).']);
    expect((await run(net(500))).lines[0]).toContain('ბაზა არ პასუხობს (HTTP 500)');
    expect((await run(net(new Error('timeout')))).lines[0]).toContain('ბაზა არ პასუხობს (timeout)');
    expect(await run(net({ message: 'not a list' }))).toMatchObject({ pending: 0, changed: false });
    expect(fs.existsSync(at('scripts/cards-imported.json'))).toBe(false);
  });

  it('ყდის ფაილი საცავში აღარ არის: განაცხადი გამოტოვებულია და აღარ სცდება', async () => {
    const res = await run(net([row()], {}));
    expect(res).toMatchObject({ pending: 1, changed: true });
    expect(state()).toEqual({ done: [], skipped: { [S1]: 'ყდის ფაილი საცავში აღარ არის' } });
    expect(fs.existsSync(at('src/content/games/night-shift.md'))).toBe(false);
    expect(await run(net([row()], {}))).toMatchObject({ pending: 0, changed: false });
  });

  it('საცავი არ პასუხობს: ეს განაცხადი შემდეგ გაშვებაზე თავიდან სცდება, დანარჩენი გადადის', async () => {
    const feed = [row(), row({ id: S2, game_slug: 'second-game', cover: cover(2), decided_at: '2026-12-09T11:00:00Z' }), row({ id: S3, game_slug: 'third-game', cover: cover(3), decided_at: '2026-12-09T12:00:00Z' })];
    const first = await run(net(feed, { [cover(1)]: 503, [cover(2)]: png(800, 450), [cover(3)]: new Error('reset') }));
    expect(first).toMatchObject({ pending: 3, changed: true });
    expect(first.lines.filter((l) => l.startsWith('ყდა ვერ გადმოიწერა'))).toHaveLength(2);
    expect(state()).toEqual({ done: [S2], skipped: {} });
    expect(fs.existsSync(at('src/content/games/night-shift.md'))).toBe(false);
    const second = await run(net(feed, { [cover(1)]: png(800, 450), [cover(3)]: png(800, 450) }));
    expect(second).toMatchObject({ pending: 2, changed: true });
    expect(state().done.sort()).toEqual([S1, S2, S3].sort());
  });

  it('უვარგისი განაცხადი გამოტოვებულია მიზეზით და მეორედ აღარ მოწმდება', async () => {
    const feed = [
      row({ id: S1, cover: cover(1) }), // ყდა სურათი არ არის
      row({ id: S2, game_slug: 'huge', cover: cover(2), decided_at: '2026-12-09T11:00:00Z' }), // პიქსელებით უზარმაზარი
      row({ id: S3, game_slug: 'no-studio', studio_slug: 'ghost', cover: cover(3), decided_at: '2026-12-09T12:00:00Z' }),
    ];
    const web = net(feed, { [cover(1)]: new TextEncoder().encode('<html><script>alert(1)</script></html>'), [cover(2)]: png(30000, 30000), [cover(3)]: png(800, 450) });
    const res = await run(web);
    expect(res).toMatchObject({ pending: 3, changed: true });
    expect(state()).toEqual({ done: [], skipped: { [S1]: 'ყდა სურათი არ არის', [S2]: 'ყდა ძალიან დიდია (30000×30000)', [S3]: 'სტუდია კატალოგში არ არის: ghost' } });
    expect(fs.readdirSync(at('src/content/games'))).toEqual(['hellven.md']);
    expect(fs.readdirSync(at('public/img/games'))).toEqual(['hellven.png']);
    expect(await run(net(feed, {}))).toMatchObject({ pending: 0, changed: false });
  });

  it('სახიფათო მისამართი ან ბარათი დისკამდე არ აღწევს', async () => {
    const feed = [
      row({ id: S1, game_slug: '../../evil', cover: cover(1) }),
      row({ id: S2, game_slug: 'injected', cover: cover(2), decided_at: '2026-12-09T11:00:00Z', card: card({ summary: `${'ა'.repeat(30)}\n---\nimage: "https://evil.example/x.png"` }) }),
      row({ id: S3, game_slug: 'bad-cover', cover: '../../../etc/passwd', decided_at: '2026-12-09T12:00:00Z' }),
    ];
    const web = net(feed, { [cover(1)]: png(800, 450), [cover(2)]: png(800, 450) });
    await run(web);
    expect(state().skipped[S1]).toBe('არასწორი მისამართი');
    expect(state().skipped[S2]).toContain('ბარათი არასწორია');
    expect(state().skipped[S3]).toBe('ყდის მისამართი არასწორია');
    expect(fs.readdirSync(at('src/content/games'))).toEqual(['hellven.md']);
    expect(fs.readdirSync(at('public/img/games'))).toEqual(['hellven.png']);
    expect(fs.readdirSync(root).sort()).toEqual(['public', 'scripts', 'src']);
    expect(web.seen.some((u) => u.includes('passwd'))).toBe(false);
  });

  it('სხვა სტუდიის თამაშს ვერ გადაწერს; გაფუჭებული მდგომარეობის ფაილი ცარიელად ითვლება', async () => {
    fs.writeFileSync(at('src/content/studios/abelix.md'), '---\nname: "Abelix"\norigin: "georgia"\n---\n');
    fs.writeFileSync(at('scripts/cards-imported.json'), '{ not json');
    const before = text('src/content/games/hellven.md');
    const feed = [row({ kind: 'edit', game_slug: 'hellven', studio_slug: 'abelix', cover: null }), row({ id: S2, game_slug: 'hellven', studio_slug: 'abelix', decided_at: '2026-12-09T11:00:00Z' })];
    await run(net(feed, { [cover(1)]: png(800, 450) }));
    expect(text('src/content/games/hellven.md')).toBe(before);
    expect(Buffer.from(fs.readFileSync(at('public/img/games/hellven.png')))).toEqual(Buffer.from(png(640, 360)));
    expect(Object.values(state().skipped)).toEqual(['თამაში კატალოგში სხვა სტუდიისაა: anti-gaming', 'თამაში კატალოგში სხვა სტუდიისაა: anti-gaming']);
  });
});

describe('საათობრივი workflow (.github/workflows/cards.yml)', () => {
  const yml = fs.readFileSync(new URL('../../.github/workflows/cards.yml', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
  const deploy = fs.readFileSync(new URL('../../.github/workflows/deploy.yml', import.meta.url), 'utf8');

  it('ჯერ ითვლის; პაკეტებს, აწყობასა და ტესტებს მხოლოდ მაშინ უშვებს, როცა გადასატანი არის', () => {
    const order = ['node scripts/import-cards.mjs --check', 'npm ci', 'run: node scripts/import-cards.mjs\n', 'npx vitest run tests/data tests/unit && npm run build && npm run test:dist', 'git commit', 'gh workflow run deploy.yml'].map((s) => yml.indexOf(s));
    expect(order.every((i) => i > 0)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
    expect(yml.match(/if: steps\.check\.outputs\.pending != '0'/g)).toHaveLength(2);
    expect(yml.match(/if: steps\.import\.outputs\.changed == 'true'/g)).toHaveLength(2);
    expect(yml).toContain("if: steps.commit.outputs.pushed == 'true'");
  });

  it('წერს მხოლოდ კატალოგის ფაილებს, იყენებს საჯარო გასაღებს და თვითონ იძახებს გამოქვეყნებას', () => {
    expect(yml).toContain('git add src/content/games public/img/games scripts/cards-imported.json');
    expect(yml).toMatch(/cron: "\d+ \* \* \* \*"/);
    expect(yml).toContain('workflow_dispatch:');
    expect(yml).toContain('SUPABASE_URL: ${{ vars.PUBLIC_SUPABASE_URL }}');
    expect(yml).toContain('SUPABASE_ANON_KEY: ${{ vars.PUBLIC_SUPABASE_ANON_KEY }}');
    expect(yml).not.toMatch(/secrets\.|SERVICE_ROLE/);
    expect(yml).toMatch(/permissions:\n {2}contents: write\n {2}actions: write\n/);
    expect(yml).toContain('cancel-in-progress: false');
    expect(deploy).toContain('workflow_dispatch');
  });

  // QA 4.1: ბაზა დამტკიცებისას 2 წუთში ერთხელ უშვებს; ამ დროში დამტკიცებული ბოლო შემოწმებით გადადის, ერთი დამატებითი გაშვებით.
  it('ბაზის გაშვებისას ბოლოს ხელახლა ამოწმებს და თავის თავს მაქსიმუმ ერთხელ უშვებს', () => {
    expect(yml).toMatch(/workflow_dispatch:\n {4}inputs:\n {6}followup:\n(.*\n)* {8}type: boolean\n {8}default: false\n/);
    const start = yml.indexOf('id: start');
    expect(start).toBeGreaterThan(0);
    // ყოველი ნაწილი წინას შემდეგ: დაწყების დრო → ჩვეულებრივი გადატანა და გამოქვეყნება → ლოდინი → შემოწმება → კიდევ ერთი გაშვება.
    let at = start;
    for (const part of ['date +%s', 'actions/checkout', 'gh workflow run deploy.yml', 'id: recheck', '+ 150 -', 'sleep', 'node scripts/import-cards.mjs --check', 'gh workflow run cards.yml --ref main -f followup=true']) {
      at = yml.indexOf(part, at);
      expect(at, part).toBeGreaterThan(0);
    }
    expect(yml).toContain("if: github.event_name == 'workflow_dispatch' && !inputs.followup");
    expect(yml).toContain("if: steps.recheck.outputs.pending != '' && steps.recheck.outputs.pending != '0'");
    expect(yml.match(/gh workflow run cards\.yml/g)).toHaveLength(1);
  });
});
