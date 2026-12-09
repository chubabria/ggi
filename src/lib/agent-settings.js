// მონაცემების აგენტების პარამეტრები: რა არსებობს, რა ზღვრებში და როგორ ჰქვია გუნდის გვერდზე.
// ამავე ფაილს იყენებს scripts/agent-settings.mjs, როცა ბაზიდან წამოღებულს agents/config.json-ში წერს.
// სია და ზღვრები იგივეა, რაც ბაზაში (supabase/migrations/014_agent_settings_news.sql, agent_settings_spec):
// ერთის შეცვლისას მეორეც შეცვალე. ბოლო სიტყვა ბაზისაა.
// აქ მხოლოდ ძებნის პარამეტრებია. მტკიცებულების წესები და რევიუს ჭიშკარი პარამეტრი არ არის.

const b = (path, label, help = '') => ({ path, kind: 'b', label, help });
const i = (path, lo, hi, label, help = '') => ({ path, kind: 'i', lo, hi, label, help });

export const GROUPS = [
  {
    id: 'studios', title: 'სტუდიების მძებნელი', about: 'ეძებს ქართულ და საქართველოში მომუშავე სტუდიებს, რომლებიც კატალოგში ჯერ არ არის.',
    fields: [
      b('studios.enabled', 'ჩართულია'),
      i('studios.maxPerRun', 1, 30, 'მაქსიმუმ რამდენი სტუდია ერთ გაშვებაზე'),
      i('studios.activeWithinYears', 1, 10, 'ბოლო რამდენ წელიწადში უნდა ჩანდეს აქტიურობა', 'თამაშის გამოსვლა, განახლება, ამბავი ან ვაკანსია ამ ვადაში.'),
      b('studios.retryPending', 'თავიდან სცადოს ისინი, ვისაც მტკიცებულება დააკლდა'),
      b('studios.include.solo', 'სოლო დეველოპერებიც'),
      b('studios.include.foreign', 'უცხოური სტუდიები საქართველოში ოფისით'),
    ],
  },
  {
    id: 'sources', title: 'სად ეძებს სტუდიებს', about: 'Facebook-ს, LinkedIn-ს და დახურულ ჯგუფებს აგენტი არ კითხულობს.',
    fields: [
      b('studios.sources.steam', 'Steam'),
      b('studios.sources.itch', 'itch.io'),
      b('studios.sources.mobileStores', 'Google Play და App Store'),
      b('studios.sources.georgianMedia', 'ქართული მედია'),
      b('studios.sources.gameJams', 'გეიმ ჯემები'),
      b('studios.sources.foreignStudioOffices', 'უცხოური სტუდიების ოფისები თბილისში'),
    ],
  },
  {
    id: 'jobs', title: 'ვაკანსიების აგენტი', about: 'პოულობს სტუდიის საკუთარ კარიერის გვერდს; ვაკანსიებს იქიდან ყოველდღე კოდი კითხულობს.',
    fields: [
      b('jobs.enabled', 'ჩართულია'),
      i('jobs.maxPerRun', 1, 50, 'მაქსიმუმ რამდენი სტუდია ერთ გაშვებაზე'),
      i('jobs.recheckDays', 7, 365, 'რამდენ დღეში შემოწმდეს თავიდან', 'სტუდია, რომელსაც კარიერის გვერდი ვერ ვუპოვეთ.'),
    ],
  },
  {
    id: 'watch', title: 'კვირეული მეთვალყურე', about: 'ამოწმებს უკვე დამატებულ სტუდიებს და თამაშებს Steam-ზე.',
    fields: [
      b('watch.enabled', 'ჩართულია'),
      b('watch.newGames', 'ახალი თამაშები კატალოგის სტუდიებისგან'),
      b('watch.statusChanges', 'გამოსვლა: „მუშავდება“ → „გამოვიდა“'),
      b('watch.news', 'დეველოპერის განცხადებები სიახლის დრაფტად'),
      i('watch.newsDays', 1, 60, 'რამდენი დღის განცხადებებს უყურებს'),
      i('watch.maxNewsPerRun', 1, 20, 'მაქსიმუმ რამდენი სიახლე ერთ გაშვებაზე'),
    ],
  },
  {
    id: 'news', title: 'სიახლეების აგენტი', about: 'კოდი არჩევს ამბებს გეიმინგის გამოცემებიდან და Steam-იდან; აგენტი წერს მოკლე ქართულ გადმოცემას წყაროს ბმულით. საიტზე ხვდება მხოლოდ გადამმოწმებლის და PR-ის მერჯის შემდეგ.',
    fields: [
      b('news.enabled', 'ჩართულია'),
      b('news.world', 'მსოფლიო ამბები', 'ჯერ ის, რაზეც რამდენიმე გამოცემა წერს.'),
      b('news.releases', 'თამაშების გამოსვლები', 'Steam-ის ახალი და პოპულარული გამოსვლები.'),
      b('news.piracy', 'პირატობა', 'დაცვის გატეხვა და მოხსნა, ემულაცია, სასამართლო დავები. მხოლოდ ამბავი: ჩამოსატვირთი ბმულები და ინსტრუქციები არ იწერება.'),
      i('news.days', 1, 14, 'რამდენი დღის ამბებს უყურებს'),
      i('news.maxWorld', 1, 20, 'მაქსიმუმ რამდენი მსოფლიო ამბავი ერთ გაშვებაზე'),
      i('news.maxReleases', 1, 20, 'მაქსიმუმ რამდენი გამოსვლა ერთ გაშვებაზე'),
      i('news.maxPiracy', 1, 20, 'მაქსიმუმ რამდენი პირატობის ამბავი ერთ გაშვებაზე'),
    ],
  },
  {
    id: 'review', title: 'გადამმოწმებელი', about: 'ცალკე ამოწმებს ყველაფერს, რაც სხვებმა იპოვეს. მის გარეშე საიტზე არაფერი იწერება.',
    fields: [
      b('review.enabled', 'ჩართულია', 'გამორთულზე ძებნა შეიძლება გაეშვას, მაგრამ არაფერი დაემატება და PR არ გაიხსნება.'),
      b('review.auditPublished', 'თავიდან შეამოწმოს უკვე დამატებული სტუდიების წყაროები'),
    ],
  },
];

export const SPEC = GROUPS.flatMap((g) => g.fields);
export const ALIAS_LIMITS = { studios: 100, names: 10, length: 60 };
const SLUG = /^[a-z0-9-]{1,80}$/;
const BAD_NAME = /[\u0000-\u001f\u007f<>]/;

const get = (obj, path) => path.split('.').reduce((o, k) => (o && typeof o === 'object' ? o[k] : undefined), obj);
function set(obj, path, value) {
  const keys = path.split('.');
  let o = obj;
  for (const k of keys.slice(0, -1)) o = o[k] ??= {};
  o[keys.at(-1)] = value;
}

// „slug: სახელი, სახელი“ თითო სტრიქონზე → { slug: [სახელები] }. known = კატალოგის სტუდიების slug-ები (არასავალდებულო).
export function parseAliases(text, known = null) {
  const out = {};
  for (const raw of String(text ?? '').split('\n')) {
    const line = raw.trim();
    if (!line) continue;
    const at = line.indexOf(':');
    const slug = at < 0 ? '' : line.slice(0, at).trim();
    const names = at < 0 ? [] : [...new Set(line.slice(at + 1).split(',').map((s) => s.trim()).filter(Boolean))];
    if (!SLUG.test(slug)) return { error: `სტრიქონი „${line.slice(0, 40)}“: დასაწყისში უნდა იყოს სტუდიის მისამართი (მაგ. abelix-games), მერე ორწერტილი.` };
    if (known && !known.includes(slug)) return { error: `სტუდია „${slug}“ კატალოგში არ არის.` };
    if (!names.length) return { error: `სტუდია „${slug}“: ორწერტილის შემდეგ ჩაწერე ერთი სახელი მაინც.` };
    if (slug in out) return { error: `სტუდია „${slug}“ ორჯერ წერია.` };
    if (names.length > ALIAS_LIMITS.names) return { error: `სტუდია „${slug}“: მაქსიმუმ ${ALIAS_LIMITS.names} სახელი.` };
    if (names.some((n) => n.length > ALIAS_LIMITS.length || BAD_NAME.test(n))) return { error: `სტუდია „${slug}“: სახელი ძალიან გრძელია ან აკრძალულ სიმბოლოს შეიცავს.` };
    out[slug] = names;
  }
  if (Object.keys(out).length > ALIAS_LIMITS.studios) return { error: `მაქსიმუმ ${ALIAS_LIMITS.studios} სტუდია.` };
  return { aliases: out };
}

export const aliasesText = (aliases) =>
  Object.entries(aliases || {}).map(([slug, names]) => `${slug}: ${(names || []).join(', ')}`).join('\n');

// ნებისმიერი ობიექტიდან იღებს მხოლოდ ნაცნობ პარამეტრებს და ამოწმებს მათ. უცნობი გასაღები იკარგება.
// აბრუნებს { settings } ან { error }. ასე მოწმდება ბაზიდან წამოღებულიც, სანამ ფაილში ჩაიწერება.
export function clean(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return { error: 'პარამეტრები ობიექტი უნდა იყოს.' };
  const settings = {};
  for (const f of SPEC) {
    const v = get(input, f.path);
    if (f.kind === 'b' ? typeof v !== 'boolean' : !Number.isInteger(v) || v < f.lo || v > f.hi) {
      return { error: f.kind === 'b' ? `„${f.label}“ ჩართული ან გამორთული უნდა იყოს.` : `„${f.label}“: მთელი რიცხვი ${f.lo}-დან ${f.hi}-მდე.` };
    }
    set(settings, f.path, v);
  }
  const al = get(input, 'watch.developerAliases') ?? {};
  if (typeof al !== 'object' || Array.isArray(al)) return { error: 'დეველოპერის სახელები არასწორია.' };
  const res = parseAliases(Object.entries(al).map(([k, v]) => `${k}: ${Array.isArray(v) && v.every((n) => typeof n === 'string' && !n.includes(',') && !n.includes('\n')) ? v.join(', ') : ''}`).join('\n'));
  if (res.error) return res;
  set(settings, 'watch.developerAliases', res.aliases);
  return { settings };
}

// ფორმის მნიშვნელობები ({ 'studios.enabled': true, 'studios.maxPerRun': '8', … }) და სახელების ტექსტი → პარამეტრები.
export function fromForm(values, aliasText = '', known = null) {
  const al = parseAliases(aliasText, known);
  if (al.error) return al;
  const raw = { watch: { developerAliases: al.aliases } };
  for (const f of SPEC) {
    const v = values?.[f.path];
    set(raw, f.path, f.kind === 'b' ? v === true || v === 'on' : /^\d+$/.test(String(v ?? '').trim()) ? Number(v) : NaN);
  }
  return clean(raw);
}

// რა განსხვავდება ორ პარამეტრების ობიექტს შორის: [{ path, label, from, to }].
export function changes(before, after) {
  const out = SPEC.filter((f) => get(before, f.path) !== get(after, f.path))
    .map((f) => ({ path: f.path, label: f.label, from: get(before, f.path), to: get(after, f.path) }));
  const a = JSON.stringify(get(before, 'watch.developerAliases') ?? {});
  const z = JSON.stringify(get(after, 'watch.developerAliases') ?? {});
  if (a !== z) out.push({ path: 'watch.developerAliases', label: 'დეველოპერის სახელები', from: a, to: z });
  return out;
}

// ფაილის პარამეტრებს ადებს ბაზიდან წამოღებულს. ფაილში მეტი თუ რამე წერია (ახალი პარამეტრი, რომელიც გვერდზე ჯერ არ არის), რჩება.
export function mergeConfig(file, settings) {
  const out = structuredClone(file ?? {});
  for (const f of SPEC) set(out, f.path, get(settings, f.path));
  set(out, 'watch.developerAliases', structuredClone(get(settings, 'watch.developerAliases') ?? {}));
  return out;
}

const GROUP_OF = Object.fromEntries(GROUPS.flatMap((g) => g.fields.map((f) => [f.path, g.title])));
const shown = (v) => (v === true ? 'ჩართო' : v === false ? 'გამორთო' : String(v));
// ჟურნალის ჩანაწერის დეტალი: რომელი პარამეტრი შეიცვალა (ბაზის detail.changed: { 'studios.enabled': false, … }).
export function describeSettingsLog(detail) {
  const changed = detail?.changed || {};
  const keys = Object.keys(changed);
  if (detail?.first) return ' — პირველად შეინახა';
  if (!keys.length) return '';
  const parts = keys.slice(0, 3).map((k) => {
    if (k === 'watch.developerAliases') return 'დეველოპერის სახელები';
    const f = SPEC.find((x) => x.path === k);
    return f ? `${GROUP_OF[k]}, „${f.label}“: ${shown(changed[k])}` : k;
  });
  return ` — ${parts.join('; ')}${keys.length > 3 ? ` და კიდევ ${keys.length - 3}` : ''}`;
}
