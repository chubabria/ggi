// გამომცემლების საჯარო გვერდების DOM ნაწილები: ბარათი, ჩიპები, ენის გადამრთველი.
// ბაზის ტექსტი მხოლოდ textContent-ით იწერება (h), innerHTML არსად.
import { h } from './dom.js';

// cardView(...) → <a> ბარათი კატალოგისთვის. paused (საკუთარი პაუზა) მკრთალია.
export function publisherCard(v, href) {
  return h('a', { class: `pub-card gx${v.open ? '' : ' paused'}`, href, 'data-card': '', 'data-slug': v.slug, style: `--lb:${v.tone[0]};--lf:${v.tone[1]}` },
    h('span', { class: 'pub-card-top' },
      h('span', { class: 'pub-logo', 'aria-hidden': 'true' }, v.initials),
      h('span', { class: 'pub-card-id' },
        h('span', { class: 'pub-card-name' }, h('span', { class: 'pub-ttl' }, v.name), v.demo && h('span', { class: 'pub-demo' }, 'დემო')),
        h('span', { class: 'pub-card-place' }, v.place, h('span', { class: `pub-geo ${v.geo ? 'geo' : 'intl'}` }, v.geoTag)))),
    v.offers.length > 0 && h('span', { class: 'pub-chips' }, v.offers.map((o) => h('span', { class: 'pub-chip' }, o))),
    h('span', { class: 'pub-crit' },
      h('span', {}, h('b', {}, 'ჟანრი:'), ` ${v.genres}`),
      h('span', {}, h('b', {}, 'პლატფორმა:'), ` ${v.platforms}`),
      h('span', {}, h('b', {}, 'სტადია:'), ` ${v.stages}`)),
    h('span', { class: `pub-budget${v.hasBudget ? '' : ' none'}` }, v.budget),
    h('span', { class: 'pub-card-foot' },
      h('span', { class: `pub-status ${v.open ? 'open' : 'paused'}` }, v.status),
      h('span', { class: 'pub-how', title: v.howAria }, v.how),
      v.nums && h('span', { class: 'pub-nums' }, v.nums)));
}

// ორენოვანი გვერდები (მეილის ბმულები, განაცხადი): [data-t="key"] → ტექსტი, [data-t-ph] → placeholder,
// [data-t-aria] → aria-label. dict: { key: [ka, en] }. root-ს lang ატრიბუტიც იცვლება (ეკრანის მკითხველისთვის).
export function translate(root, dict, lang) {
  const i = lang === 'en' ? 1 : 0;
  const t = (k) => (Object.hasOwn(dict, k) ? dict[k][i] || dict[k][0] : null);
  for (const el of root.querySelectorAll('[data-t]')) { const v = t(el.dataset.t); if (v != null) el.textContent = v; }
  for (const el of root.querySelectorAll('[data-t-ph]')) { const v = t(el.dataset.tPh); if (v != null) el.setAttribute('placeholder', v); }
  for (const el of root.querySelectorAll('[data-t-aria]')) { const v = t(el.dataset.tAria); if (v != null) el.setAttribute('aria-label', v); }
  root.setAttribute('lang', lang === 'en' ? 'en' : 'ka');
}

// KA / EN ღილაკები (aria-pressed). onPick(lang) იძახება დაჭერისას; არჩევანი ბრაუზერში ინახება.
export const LANG_KEY = 'ggi:pub-lang';
export function storedLang() { try { return localStorage.getItem(LANG_KEY) || ''; } catch { return ''; } }
export function bindLangSwitch(group, current, onPick) {
  const buttons = [...group.querySelectorAll('[data-lang]')];
  const mark = (lang) => { for (const b of buttons) b.setAttribute('aria-pressed', String(b.dataset.lang === lang)); };
  mark(current);
  for (const b of buttons) b.addEventListener('click', () => {
    const lang = b.dataset.lang === 'en' ? 'en' : 'ka';
    try { localStorage.setItem(LANG_KEY, lang); } catch { /* პირადი რეჟიმი: არჩევანი ამ გვერდზე რჩება */ }
    mark(lang);
    onPick(lang);
  });
}
