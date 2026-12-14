// ივენთის ბარათი და ნიშნები სიისთვის და ივენთის გვერდისთვის. ტექსტი მხოლოდ textContent-ით ჩაიწერება (h).
import { h } from './dom.js';
// loc = { lang, t } (src/i18n; ბრაუზერში pageLocale()); მის გარეშე ქართულია. სათაური, ადგილი და ორგანიზატორი
// მომხმარებლის ტექსტია: არ ითარგმნება და data-content-ით არის მონიშნული.
import { kindName, isEventId, reportState, reportName, dateRange, mediaUrl, ticketOf } from './events.js';
import { KA } from '../i18n/ka-default.js';

// ანგარიშის ნიშანი: „ღია ანგარიში“, „ანგარიშს დადებს“, „ანგარიში მზადდება“ ან „ანგარიში მოლოდინში“. ვინც არ დაჰპირდა, ნიშანი არ აქვს.
export function reportBadge(e, today, loc = KA) {
  const state = reportState(e, today);
  const name = reportName(state, loc);
  return name ? h('span', { class: `tag report-${state}`, 'data-report': state }, name) : null;
}

export const eventTags = (e, today, loc = KA) =>
  h('div', { class: 'tags' }, h('span', { class: 'tag', 'data-kind': e.kind }, kindName(e.kind, loc)), reportBadge(e, today, loc));

// e = event_list-ის სტრიქონი. urls = { view }. supabaseUrl საჭიროა ყდისთვის; მის გარეშე ბარათი ყდის გარეშეა.
export function eventCard(e, { urls, today, level = 'h3', supabaseUrl = '', loc = KA }) {
  if (!isEventId(e?.id)) return null;
  const cover = supabaseUrl ? mediaUrl(supabaseUrl, e.cover) : null;
  const ticket = ticketOf(e);
  return h('article', { class: `panel post-card event-card${cover ? ' has-cover' : ''}`, 'data-event-id': e.id },
    cover && h('a', { class: 'event-cover', href: `${urls.view}?id=${e.id}`, tabindex: '-1', 'aria-hidden': 'true' }, h('img', { src: cover, alt: '', loading: 'lazy', decoding: 'async' })),
    h('div', { class: 'tags' }, h('span', { class: 'tag', 'data-kind': e.kind }, kindName(e.kind, loc)), reportBadge(e, today, loc),
      ticket?.price && h('span', { class: 'tag accent', 'data-ticket': '' }, loc.t('ev.ticketTag', { price: ticket.price }))),
    h(level, { class: 'post-title' }, h('a', { href: `${urls.view}?id=${e.id}`, 'data-content': '' }, e.title)),
    h('p', { class: 'small muted post-meta' },
      h('span', { 'data-when': '' }, dateRange(e, loc.lang)), ' · ',
      h('span', { 'data-place': '', 'data-content': '' }, e.place), ' · ',
      h('span', { 'data-organizer': '', 'data-content': '' }, e.organizer)));
}
