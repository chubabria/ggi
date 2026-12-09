// ივენთის ბარათი და ნიშნები სიისთვის და ივენთის გვერდისთვის. ტექსტი მხოლოდ textContent-ით ჩაიწერება (h).
import { h } from './dom.js';
import { kindName, isEventId, reportState, reportName, dateRange } from './events.js';

// ანგარიშის ნიშანი: „ღია ანგარიში“, „ანგარიშს დადებს“, „ანგარიში მზადდება“ ან „ანგარიში მოლოდინში“. ვინც არ დაჰპირდა, ნიშანი არ აქვს.
export function reportBadge(e, today) {
  const state = reportState(e, today);
  const name = reportName(state);
  return name ? h('span', { class: `tag report-${state}`, 'data-report': state }, name) : null;
}

export const eventTags = (e, today) =>
  h('div', { class: 'tags' }, h('span', { class: 'tag', 'data-kind': e.kind }, kindName(e.kind)), reportBadge(e, today));

// e = event_list-ის სტრიქონი. urls = { view }.
export function eventCard(e, { urls, today, level = 'h3' }) {
  if (!isEventId(e?.id)) return null;
  return h('article', { class: 'panel post-card event-card', 'data-event-id': e.id },
    eventTags(e, today),
    h(level, { class: 'post-title' }, h('a', { href: `${urls.view}?id=${e.id}` }, e.title)),
    h('p', { class: 'small muted post-meta' },
      h('span', { 'data-when': '' }, dateRange(e)), ' · ',
      h('span', { 'data-place': '' }, e.place), ' · ',
      h('span', { 'data-organizer': '' }, e.organizer)));
}
