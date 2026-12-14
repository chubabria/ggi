// პოსტის ბარათი ლენტისთვის, პროფილისთვის და თამაშის გვერდისთვის. ტექსტი მხოლოდ textContent-ით ჩაიწერება (h).
import { h, fmtDate } from './dom.js';
import { KINDS, kindName, isPostId, ago } from './posts.js';
import { KA } from '../i18n/ka-default.js';
import { formatDay } from '../i18n/format.js';
import { hrefLang } from '../i18n/client.js';

// ახალს სიტყვებით („3 საათის წინ“), ძველს თარიღით. loc = { lang, t }; მის გარეშე ქართულია.
export const when = (ts, loc = KA) => ago(ts, Date.now(), loc) || (loc.lang === 'ka' ? fmtDate(ts) : formatDay(ts, loc.lang));

// სახელი მომხმარებლისაა (data-content: ინგლისურ გვერდზე ქართული სახელი დასაშვებია).
// ინგლისურ გვერდზე პროფილი (ჯერ მხოლოდ ქართული) hreflang="ka"-ით ინიშნება.
export const profileLink = (urls, p) =>
  h('a', { href: `${urls.profile}?u=${encodeURIComponent(p.username)}`, hreflang: hrefLang(urls.profile), 'data-content': '' }, p.display_name || p.username);

// კატეგორიისა და თამაშის ნიშნები. games = { slug: სახელი } (კატალოგიდან); უცნობი თამაში არ ჩანს.
export function postTags(p, { urls, games = {} }) {
  const game = p.game_slug && Object.hasOwn(games, p.game_slug) ? games[p.game_slug] : null;
  return h('div', { class: 'tags' },
    Object.hasOwn(KINDS, p.kind)
      ? h('a', { class: 'tag', href: `${urls.feed}?kind=${p.kind}`, 'data-kind': p.kind }, kindName(p.kind))
      : h('span', { class: 'tag' }, kindName(p.kind)),
    game && h('a', { class: 'tag', href: `${urls.games}${encodeURIComponent(p.game_slug)}/`, 'data-game': p.game_slug }, game));
}

// p = post_feed-ის სტრიქონი. urls = { feed, view, profile, games }.
export function postCard(p, { urls, games = {}, level = 'h2' }) {
  if (!isPostId(p?.id)) return null;
  const excerpt = String(p.excerpt ?? '');
  return h('article', { class: 'panel post-card', 'data-post-id': p.id },
    postTags(p, { urls, games }),
    h(level, { class: 'post-title' }, h('a', { href: `${urls.view}?id=${p.id}` }, p.title)),
    h('p', { class: 'post-excerpt' }, [...excerpt].length >= 300 ? `${excerpt}…` : excerpt),
    h('p', { class: 'small muted post-meta' },
      profileLink(urls, p), ' · ',
      h('time', { datetime: p.created_at }, when(p.created_at)), ' · ',
      h('span', { 'data-comments': '' }, `კომენტარი: ${Number(p.comments) || 0}`), ' · ',
      h('span', { 'data-likes': '' }, `მომწონს: ${Number(p.likes) || 0}`)));
}
