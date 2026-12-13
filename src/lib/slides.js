// მთავარი გვერდის სლაიდები: რას აჩენს ადმინი ზედა ბანერში პირველი (მუდმივი) სლაიდის შემდეგ.
// წესებს ბაზა წყვეტს (supabase/migrations/017_home_slides.sql); აქ არის, როგორ იქცევა ბაზის სტრიქონი
// სლაიდად (სათაური, ტექსტი, სურათი, ღილაკები) და ადმინის ფორმის შემოწმება გაგზავნამდე.
import { KINDS as POST_KINDS, isPostId } from './posts.js';
import { genreLabel } from './genres.js';
import { dateRange, mediaUrl, ticketOf, isOver, todayTbilisi, fmtDay } from './events.js';

// გასაღებები იგივეა, რაც ბაზაში.
export const SLIDE_KINDS = { news: 'სიახლე', game: 'თამაში', event: 'ივენთი', post: 'პოსტი' };
// იგივე რიცხვია ბაზაში.
export const SLIDE_LIMIT = 8;
const SLUG = /^[a-z0-9][a-z0-9-]{0,119}$/;
const HTTPS = /^https:\/\/[^\s<>"']+$/;
// eslint-disable-next-line no-control-regex
const CONTROL = /[\u0000-\u001f\u007f-\u009f]/;

export const isSlideKind = (k) => Object.hasOwn(SLIDE_KINDS, k);
// სიახლე და თამაში მისამართით (ფაილის სახელი), პოსტი და ივენთი ბაზის ნომრით.
export const isSlideRef = (kind, ref) => typeof ref === 'string'
  && (kind === 'news' || kind === 'game' ? SLUG.test(ref) : kind === 'post' || kind === 'event' ? isPostId(ref) : false);

// ტექსტი ერთ აბზაცად, მაქსიმუმ max სიმბოლო; გრძელი სიტყვის ბოლოზე იჭრება და „…“ ემატება.
export function clip(value, max = 170) {
  const s = String(value ?? '').replace(/\s+/g, ' ').trim();
  const chars = [...s];
  if (chars.length <= max) return s;
  const cut = chars.slice(0, max).join('');
  const at = cut.lastIndexOf(' ');
  return `${(at > max * 0.6 ? cut.slice(0, at) : cut).replace(/[\s.,;:!?–—-]+$/, '')}…`;
}

const str = (v) => (typeof v === 'string' ? v.trim() : '');
const own = (map, key) => (map && typeof map === 'object' && Object.hasOwn(map, key) ? map[key] : null);

// ბაზის სტრიქონი (home_slide_list) → სლაიდი, ან null, თუ საჩვენებელი არაფერია.
// catalog = /news/slides.json-ის შიგთავსი; urls = { news, games, event, post }; today = დღეს თბილისის დროით.
export function slideView(row, { catalog = null, urls, supabaseUrl = '', today = todayTbilisi() }) {
  const kind = row?.kind;
  const ref = row?.ref;
  if (!isSlideKind(kind) || !isSlideRef(kind, ref)) return null;
  const base = { kind, ref, name: SLIDE_KINDS[kind], image: null };
  if (kind === 'news') {
    const n = own(catalog?.news, ref);
    if (!n || !str(n.title)) return null;
    return { ...base, meta: fmtDay(n.date), title: str(n.title), text: clip(n.summary), buttons: [{ label: 'წაიკითხე', href: `${urls.news}${ref}/` }] };
  }
  if (kind === 'game') {
    const g = own(catalog?.games, ref);
    if (!g || !str(g.name)) return null;
    const store = HTTPS.test(str(g.storeUrl)) ? { label: `${str(g.storeName) || 'მაღაზია'} ↗`, href: str(g.storeUrl), out: true } : null;
    return {
      ...base, meta: [genreLabel(str(g.genre)), str(g.developer)].filter(Boolean).join(' · '), title: str(g.name), text: clip(g.summary),
      image: str(g.image) || null, buttons: [{ label: 'თამაშის გვერდი', href: `${urls.games}${ref}/` }, store].filter(Boolean),
    };
  }
  const d = row.data;
  if (!d || typeof d !== 'object' || !str(d.title)) return null;
  if (kind === 'event') {
    const ticket = ticketOf(d);
    const buy = ticket?.url && !isOver(d, today) ? { label: ticket.price ? `ბილეთი · ${ticket.price} ↗` : 'ბილეთი ↗', href: ticket.url, out: true } : null;
    return {
      ...base, meta: [dateRange(d), str(d.place)].filter(Boolean).join(' · '), title: str(d.title), text: clip(d.text),
      image: supabaseUrl ? mediaUrl(supabaseUrl, d.cover) : null,
      buttons: [{ label: 'ივენთის გვერდი', href: `${urls.event}?id=${ref}` }, buy].filter(Boolean),
    };
  }
  const author = str(d.display_name) || (str(d.username) ? `@${str(d.username)}` : '');
  return {
    ...base, meta: [Object.hasOwn(POST_KINDS, d.kind) ? POST_KINDS[d.kind] : '', author].filter(Boolean).join(' · '), title: str(d.title), text: clip(d.text),
    buttons: [{ label: 'წაიკითხე', href: `${urls.post}?id=${ref}` }],
  };
}

// ადმინის ფორმა → add_slide-ის არგუმენტები ან შეცდომა. label საჭიროა მხოლოდ სიახლესა და თამაშზე.
export function slideArgs(kind, ref, label = '') {
  const k = str(kind);
  const r = str(ref);
  if (!isSlideKind(k)) return { error: 'აირჩიე, რა ემატება.' };
  if (!isSlideRef(k, r)) return { error: 'აირჩიე სიიდან.' };
  if (k === 'post' || k === 'event') return { args: { p_kind: k, p_ref: r, p_label: null } };
  const l = str(label);
  if (CONTROL.test(l) || [...l].length < 2 || [...l].length > 160) return { error: 'აირჩიე სიიდან.' };
  return { args: { p_kind: k, p_ref: r, p_label: l } };
}

// ბაზის შეცდომა → რა ვუთხრათ ადმინს.
const ERR = {
  'already added': 'ეს უკვე სლაიდებშია.',
  'too many slides': `მაქსიმუმ ${SLIDE_LIMIT} სლაიდია. ჯერ რომელიმე მოხსენი.`,
  'bad slide': 'ეს სლაიდად ვერ დაემატება. აირჩიე სიიდან.',
  'not found': 'ვერ მოიძებნა: შეიძლება დაიმალა ან წაიშალა. განაახლე გვერდი.',
  forbidden: 'ამის უფლება არ გაქვს.',
};
export function explain(error) {
  const msg = String(error?.message ?? '');
  for (const [key, said] of Object.entries(ERR)) if (msg.includes(key)) return said;
  return 'ვერ მოხერხდა. სცადე ცოტა ხანში.';
}
