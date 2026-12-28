// პოსტის ბარათი ლენტისთვის, პროფილისთვის და თამაშის გვერდისთვის. ტექსტი მხოლოდ textContent-ით ჩაიწერება (h).
import { h, fmtDate } from './dom.js';
import { KINDS, kindName, isPostId, ago } from './posts.js';
import { photoUrl } from './media.js';
import { supabaseUrl } from './supabase.js';
import { KA } from '../i18n/ka-default.js';
import { formatDay } from '../i18n/format.js';
import { hrefLang } from '../i18n/client.js';

// ახალს სიტყვებით („3 საათის წინ“), ძველს თარიღით. loc = { lang, t }; მის გარეშე ქართულია.
export const when = (ts, loc = KA) => ago(ts, Date.now(), loc) || (loc.lang === 'ka' ? fmtDate(ts) : formatDay(ts, loc.lang));

// სახელი მომხმარებლისაა (data-content: ინგლისურ გვერდზე ქართული სახელი დასაშვებია).
// hreflang="ka" მხოლოდ მაშინ, როცა პროფილის ბმული ქართულ (ჯერ უთარგმნელ) გვერდზე მიდის.
export const profileLink = (urls, p) =>
  h('a', { href: `${urls.profile}?u=${encodeURIComponent(p.username)}`, hreflang: hrefLang(urls.profile), 'data-content': '' }, p.display_name || p.username);

// კატეგორიისა და თამაშის ნიშნები. games = { slug: სახელი } (კატალოგიდან); უცნობი თამაში არ ჩანს.
export function postTags(p, { urls, games = {}, loc = KA }) {
  const kindText = kindName(p.kind, loc);
  const game = p.game_slug && Object.hasOwn(games, p.game_slug) ? games[p.game_slug] : null;
  return h('div', { class: 'tags' },
    Object.hasOwn(KINDS, p.kind)
      ? h('a', { class: 'tag', href: `${urls.feed}?kind=${p.kind}`, hreflang: hrefLang(urls.feed), 'data-kind': p.kind }, kindText)
      : h('span', { class: 'tag' }, kindText),
    game && h('a', { class: 'tag', href: `${urls.games}${encodeURIComponent(p.game_slug)}/`, hreflang: hrefLang(urls.games), 'data-game': p.game_slug }, h('span', { 'data-content': '' }, game)));
}

// cover = ფოტოს მზა მისამართი (წინასწარი ხედი, სანამ ფოტო ატვირთულია); მის გარეშე p.cover-იდან იწყობა.
// p = post_feed-ის სტრიქონი. urls = { feed, view, profile, games }. სათაური და ტექსტი წევრისაა (data-content): არ ითარგმნება.
export function postCard(p, { urls, games = {}, level = 'h2', loc = KA, cover = photoUrl(supabaseUrl, p?.cover) }) {
  if (!isPostId(p?.id)) return null;
  const excerpt = String(p.excerpt ?? '');
  return h('article', { class: 'panel post-card', 'data-post-id': p.id },
    cover && h('a', { class: 'post-cover', href: `${urls.view}?id=${p.id}`, tabindex: '-1', 'aria-hidden': 'true' },
      h('img', { src: cover, alt: '', loading: 'lazy', decoding: 'async', onerror: (e) => e.currentTarget.closest('.post-cover')?.remove() })),
    postTags(p, { urls, games, loc }),
    h(level, { class: 'post-title' }, h('a', { href: `${urls.view}?id=${p.id}`, hreflang: hrefLang(urls.view) }, h('span', { 'data-content': '' }, p.title))),
    h('p', { class: 'post-excerpt', 'data-content': '' }, [...excerpt].length >= 300 ? `${excerpt}…` : excerpt),
    h('p', { class: 'small muted post-meta' },
      profileLink(urls, p), ' · ',
      h('time', { datetime: p.created_at }, when(p.created_at, loc)), ' · ',
      h('span', { 'data-comments': '' }, loc.t('pcard.comments', { n: Number(p.comments) || 0 })), ' · ',
      h('span', { 'data-likes': '' }, loc.t('pcard.likes', { n: Number(p.likes) || 0 }))));
}
