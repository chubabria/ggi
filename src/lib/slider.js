// მთავარი გვერდის სლაიდერი (მხოლოდ ბრაუზერში). პირველი სლაიდი გვერდში უკვე დევს (მუდმივი ბანერი);
// აქ ემატება დანარჩენი და ჩნდება ისრები, მთვლელი, ზოლები და პაუზა. ტექსტი მხოლოდ textContent-ით იწერება (h).
import { h } from './dom.js';

export const SLIDE_MS = 7000;
const pad = (n) => String(n).padStart(2, '0');

// views = slideView-ის შედეგები (src/lib/slides.js). root = <section data-slider>, რომელშიც არის [data-slides] და [data-slider-nav].
// აბრუნებს { go, next, prev, stop } ან null, თუ დასამატებელი არაფერია.
export function mountSlider(root, views, { interval = SLIDE_MS } = {}) {
  const track = root?.querySelector('[data-slides]');
  const nav = root?.querySelector('[data-slider-nav]');
  if (!track || !nav || !Array.isArray(views) || !views.length) return null;

  for (const v of views) {
    track.append(h('div', { class: `slide${v.image ? ' has-shot' : ''}`, 'data-slide': v.kind, 'data-ref': v.ref },
      h('div', { class: 'hero-art', 'aria-hidden': 'true' },
        v.image ? h('div', { class: 'shot' }, h('img', { src: v.image, alt: '', decoding: 'async' })) : [h('span', { class: 'stripe s1' }), h('span', { class: 'dots' })],
        h('span', { class: 'stripe s2' }), h('span', { class: 'stripe s3' })),
      h('div', { class: 'wrap hero-in' },
        h('p', { class: 'label slashes hero-kicker' }, h('b', {}, v.name), v.meta ? ` · ${v.meta}` : ''),
        h('h2', { class: 'slide-title' }, v.title),
        v.text && h('p', { class: 'lead' }, v.text),
        h('div', { class: 'hero-cta' }, ...v.buttons.map((b, i) => h('a', {
          class: i ? 'btn ghost' : 'btn', href: b.href, 'data-slide-link': '',
          ...(b.out ? { target: '_blank', rel: 'nofollow ugc noopener noreferrer' } : {}),
        }, b.label))))));
  }

  const slides = [...track.children];
  const total = slides.length;
  let at = 0;
  let timer = null;
  let paused = false; // მომხმარებელმა თვითონ გააჩერა
  let held = false; // მაუსი ან ფოკუსი სლაიდერზეა
  const calm = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

  const count = h('span', { class: 'count', 'data-slider-count': '', 'aria-live': 'off' });
  const bars = slides.map((_, i) => h('button', { class: 'bar', type: 'button', 'aria-label': `სლაიდი ${i + 1} / ${total}`, 'data-slider-bar': '', onclick: () => { go(i); restart(); } }));
  const toggle = h('button', { class: 'arrow pause', type: 'button', 'data-slider-pause': '', onclick: () => { paused = !paused; sync(); restart(); } });
  nav.replaceChildren(
    h('button', { class: 'arrow', type: 'button', 'aria-label': 'წინა სლაიდი', 'data-slider-prev': '', onclick: () => { go(at - 1); restart(); } }, '←'),
    count,
    h('span', { class: 'bars' }, ...bars),
    h('button', { class: 'arrow', type: 'button', 'aria-label': 'შემდეგი სლაიდი', 'data-slider-next': '', onclick: () => { go(at + 1); restart(); } }, '→'),
    calm ? null : toggle);

  function sync() {
    slides.forEach((s, i) => {
      const on = i === at;
      s.classList.toggle('is-on', on);
      s.inert = !on;
      s.setAttribute('role', 'group');
      s.setAttribute('aria-roledescription', 'სლაიდი');
      s.setAttribute('aria-label', `${i + 1} / ${total}`);
      if (on) s.removeAttribute('aria-hidden');
      else s.setAttribute('aria-hidden', 'true');
    });
    bars.forEach((b, i) => {
      b.classList.toggle('on', i === at);
      if (i === at) b.setAttribute('aria-current', 'true');
      else b.removeAttribute('aria-current');
    });
    count.replaceChildren(h('b', {}, pad(at + 1)), ` / ${pad(total)}`);
    toggle.textContent = paused ? '▶' : '❚❚';
    toggle.setAttribute('aria-label', paused ? 'სლაიდების გაშვება' : 'სლაიდების გაჩერება');
    root.dataset.sliderAt = String(at);
  }
  function go(i) {
    at = ((i % total) + total) % total;
    sync();
  }
  const stop = () => { if (timer) clearInterval(timer); timer = null; };
  function restart() {
    stop();
    if (calm || paused || held || document.hidden || !(interval > 0)) return;
    timer = setInterval(() => go(at + 1), interval);
  }

  // მაუსის ან ფოკუსის დროს სლაიდი არ იცვლება: ადამიანი კითხულობს ან ღილაკზე აპირებს დაჭერას.
  const hold = (on) => () => { held = on; restart(); };
  root.addEventListener('mouseenter', hold(true));
  root.addEventListener('mouseleave', hold(false));
  root.addEventListener('focusin', hold(true));
  root.addEventListener('focusout', (ev) => { if (!root.contains(ev.relatedTarget)) hold(false)(); });
  document.addEventListener('visibilitychange', restart);
  nav.addEventListener('keydown', (ev) => {
    if (ev.key === 'ArrowLeft') { go(at - 1); restart(); } else if (ev.key === 'ArrowRight') { go(at + 1); restart(); }
  });
  // თითით გადაფურცვლა ტელეფონზე.
  let startX = null;
  let startY = 0;
  track.addEventListener('touchstart', (ev) => { startX = ev.touches[0].clientX; startY = ev.touches[0].clientY; }, { passive: true });
  track.addEventListener('touchend', (ev) => {
    if (startX === null) return;
    const dx = ev.changedTouches[0].clientX - startX;
    const dy = ev.changedTouches[0].clientY - startY;
    startX = null;
    if (Math.abs(dx) > 48 && Math.abs(dx) > Math.abs(dy) * 1.5) { go(at + (dx < 0 ? 1 : -1)); restart(); }
  }, { passive: true });

  root.setAttribute('role', 'region');
  root.setAttribute('aria-roledescription', 'კარუსელი');
  root.setAttribute('aria-label', 'მთავარი ამბები');
  root.classList.add('has-nav');
  nav.hidden = false;
  sync();
  restart();
  return { go, next: () => go(at + 1), prev: () => go(at - 1), stop };
}
