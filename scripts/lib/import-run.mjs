// დამტკიცებული ბარათების გადატანა: კითხულობს ბაზის სიას, წერს თამაშის ფაილებს, ყდებს და მდგომარეობის ფაილს.
// ქსელი (fetchImpl) და საქაღალდე (root) გარედან მოდის, რომ ტესტმა ნამდვილი ბაზისა და რეპოს გარეშე გაუშვას.
// აბრუნებს { pending, changed }: რამდენი იყო გადასატანი და შეიცვალა თუ არა რამე დისკზე.
import fs from 'node:fs';
import path from 'node:path';
import { coverRequest, readState, pendingOf, applyCard, gameFile, checkCover, coverFile } from './cards.mjs';
import { COVER_LIMITS } from '../../src/lib/cards.js';

const SLUG = /^[a-z0-9-]{1,80}$/;

export async function importCards({ root, req, fetchImpl = fetch, today, check = false, log = console.log }) {
  const GAMES = path.join(root, 'src/content/games');
  const STUDIOS = path.join(root, 'src/content/studios');
  const IMAGES = path.join(root, 'public/img/games');
  const STATE = path.join(root, 'scripts/cards-imported.json');

  if (!req) { log('Supabase გამართული არ არის: გადასატანი არაფერია.'); return { pending: 0, changed: false }; }
  let state;
  try { state = readState(fs.existsSync(STATE) ? JSON.parse(fs.readFileSync(STATE, 'utf8')) : {}); } catch { state = readState(null); }

  let feed;
  try {
    const res = await fetchImpl(req.url, { ...req.init, signal: AbortSignal.timeout(20000) });
    // 404 = ფუნქცია ბაზაში ჯერ არ არის (მიგრაცია 015 გასაშვებია): ეს შეცდომა არ არის.
    if (res.status === 404) { log('ბაზაში ბარათების ფუნქცია ჯერ არ არის (მიგრაცია 015).'); return { pending: 0, changed: false }; }
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    feed = await res.json();
  } catch (e) {
    log(`ბაზა არ პასუხობს (${e.message}): ამ გაშვებაზე არაფერი გადავა.`);
    return { pending: 0, changed: false };
  }
  const todo = pendingOf(feed, state);
  log(`დამტკიცებული: ${Array.isArray(feed) ? feed.length : 0}, გადასატანი: ${todo.length}.`);
  if (check || !todo.length) return { pending: todo.length, changed: false };

  // yaml მხოლოდ აქ იტვირთება: --check ეშვება npm ci-მდე, როცა პაკეტები ჯერ არ დგას.
  const { default: YAML } = await import('yaml');
  const readMd = (file) => {
    if (!fs.existsSync(file)) return null;
    const m = fs.readFileSync(file, 'utf8').replace(/\r\n/g, '\n').match(/^---\n([\s\S]*?)\n---\n?([\s\S]*)$/);
    return m ? { data: YAML.parse(m[1]) || {}, body: m[2].trim() } : null;
  };
  let changed = false;
  const skip = (sub, why) => { state.skipped[sub.id] = why; changed = true; log(`გამოტოვებულია: ${sub.kind} ${sub.game_slug} (${sub.id}): ${why}`); };

  for (const sub of todo) {
    const slug = String(sub.game_slug ?? '');
    const safe = SLUG.test(slug) && SLUG.test(String(sub.studio_slug ?? ''));
    const existing = safe ? readMd(path.join(GAMES, `${slug}.md`)) : null;
    const studioMd = safe ? readMd(path.join(STUDIOS, `${sub.studio_slug}.md`)) : null;
    const studio = studioMd ? { name: studioMd.data.name, website: studioMd.data.website } : null;

    // ყდა: ჯერ გადმოვწეროთ და შევამოწმოთ. თუ საცავი არ პასუხობს, ეს განაცხადი შემდეგ გაშვებაზე თავიდან სცდება.
    let cover = null;
    if (sub.cover != null) {
      const from = coverRequest(req.base, sub.cover);
      if (!from) { skip(sub, 'ყდის მისამართი არასწორია'); continue; }
      try {
        const res = await fetchImpl(from, { signal: AbortSignal.timeout(30000) });
        // 400/404 = ფაილი საცავში აღარ არის (Supabase ამაზე 400-ს აბრუნებს): ლოდინს აზრი არ აქვს.
        if (res.status === 400 || res.status === 404) { skip(sub, 'ყდის ფაილი საცავში აღარ არის'); continue; }
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        if (Number(res.headers.get('content-length')) > COVER_LIMITS.bytes) { skip(sub, 'ყდა ზღვარზე დიდია'); continue; }
        const bytes = new Uint8Array(await res.arrayBuffer());
        const checked = checkCover(bytes);
        if (checked.error) { skip(sub, checked.error); continue; }
        cover = { bytes, ext: checked.ext };
      } catch (e) {
        log(`ყდა ვერ გადმოიწერა, შემდეგ გაშვებაზე ვცდი: ${sub.kind} ${slug} (${sub.id}): ${e.message}`);
        continue;
      }
    }

    const res = applyCard(sub, { existing, studio, image: cover ? coverFile(slug, cover.ext) : null, today });
    if (res.skip) { skip(sub, res.skip); continue; }
    if (cover) {
      fs.mkdirSync(IMAGES, { recursive: true });
      // ძველი ყდა სხვა გაფართოებით აღარ გვჭირდება.
      for (const ext of ['jpg', 'png', 'webp']) if (ext !== cover.ext) fs.rmSync(path.join(IMAGES, `${slug}.${ext}`), { force: true });
      fs.writeFileSync(path.join(IMAGES, `${slug}.${cover.ext}`), cover.bytes);
    }
    fs.writeFileSync(path.join(GAMES, `${res.slug}.md`), gameFile(res.data, res.body));
    state.done.push(sub.id);
    changed = true;
    log(`${res.isNew ? 'დაემატა' : 'შესწორდა'}: ${res.slug} („${res.data.name}“, ${sub.studio_slug})`);
  }
  if (changed) fs.writeFileSync(STATE, `${JSON.stringify(state, null, 2)}\n`);
  return { pending: todo.length, changed };
}
