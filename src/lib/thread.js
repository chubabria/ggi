// კომენტარების ხე პოსტის ან ივენთის ქვეშ: პასუხი, ხმა, შესწორება, წაშლა, „შეატყობინე“ და გუნდის დამალვა.
// წესებს ბაზა წყვეტს (supabase/migrations/008_posts.sql, 010_comment_threads.sql); აქ მხოლოდ ღილაკები და ფორმებია.
// მომხმარებლის ტექსტი ყოველთვის textContent-ით ჩაიწერება (h), არასდროს innerHTML-ით.
import { supabase } from './supabase.js';
import { h } from './dom.js';
import { capture } from './analytics.js';
import { LIMITS, SORTS, MAX_INDENT, segments, flagArgs, flagAnswer, reasonText, explain, editCommentArgs, voteValue, buildTree, countLive, countReplies, isGone, isPostId } from './posts.js';
import { profileLink, when } from './post-card.js';

export const tell = (el, text, kind = '') => { el.textContent = text; el.className = `msg ${kind}`; };

// ტექსტი ნაწილებად: ბმული მხოლოდ http(s), ახალ ჩანართში და საძიებო სისტემისთვის „არ მიჰყვე“.
export const rich = (body) => segments(body).map((s) =>
  (s.href ? h('a', { href: s.href, target: '_blank', rel: 'nofollow ugc noopener noreferrer' }, s.text) : s.text));

// შეუქცევადი მოქმედება ორი დაჭერით: პირველი ეკითხება, მეორე ასრულებს.
export function twice(btn, run, ask = 'ნამდვილად წაიშალოს?') {
  const label = btn.textContent;
  let timer = null;
  btn.addEventListener('click', async () => {
    if (!btn.dataset.armed) {
      btn.dataset.armed = '1';
      btn.textContent = ask;
      timer = setTimeout(() => { delete btn.dataset.armed; btn.textContent = label; }, 5000);
      return;
    }
    clearTimeout(timer);
    btn.disabled = true;
    await run();
    btn.disabled = false;
    delete btn.dataset.armed;
    btn.textContent = label;
  });
  return btn;
}

// ── „⋯“ მენიუ ───────────────────────────────────────────────────────────────
// ერთდროულად ერთი მენიუა ღია; იხურება გარეთ დაჭერით, Escape-ით ან მოქმედების არჩევით.
let openMenu = null;
export function closeMenu() {
  if (!openMenu) return;
  openMenu.list.hidden = true;
  openMenu.btn.setAttribute('aria-expanded', 'false');
  openMenu = null;
}
if (typeof document !== 'undefined') {
  document.addEventListener('click', (e) => { if (openMenu && !openMenu.wrap.contains(e.target)) closeMenu(); });
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || !openMenu) return;
    const { btn } = openMenu;
    closeMenu();
    btn.focus();
  });
}
// items = ღილაკები ან ბმულები; ცარიელი სიისთვის მენიუ არ იქმნება.
export function dotsMenu(items) {
  const list = items.filter(Boolean);
  if (!list.length) return null;
  for (const it of list) { it.setAttribute('role', 'menuitem'); it.classList.add('menu-item'); }
  const box = h('div', { class: 'menu', role: 'menu', hidden: true }, ...list);
  const btn = h('button', { class: 'dots', type: 'button', 'data-menu': '', 'aria-haspopup': 'menu', 'aria-expanded': 'false', 'aria-label': 'მეტი მოქმედება', title: 'მეტი მოქმედება' }, '⋯');
  const wrap = h('div', { class: 'menu-wrap' }, btn, box);
  btn.addEventListener('click', () => {
    const mine = openMenu?.wrap === wrap;
    closeMenu();
    if (mine) return;
    box.hidden = false;
    btn.setAttribute('aria-expanded', 'true');
    openMenu = { wrap, list: box, btn };
  });
  return wrap;
}

// ── მიზეზის ფორმა, „შეატყობინე“, გუნდის დამალვა ─────────────────────────────
// მიზეზის პატარა ფორმა ნაწერის ქვეშ: „შეატყობინე“ (წევრი) და „დამალვა“ (გუნდი). said = ბაზის შეცდომის თარგმანი
// (ივენთებს საკუთარი აქვს: src/lib/events.js).
export function askReason(slot, { label, button, check, run, said = explain }) {
  const input = h('input', { maxlength: '300', required: true, 'aria-label': label, placeholder: label });
  const note = h('p', { class: 'msg', role: 'status' });
  const send = h('button', { class: 'btn small', type: 'submit' }, button);
  const form = h('form', { class: 'reason-form ph-no-capture', 'data-reason-form': '' }, input, send,
    h('button', { class: 'btn small ghost', type: 'button', onclick: () => slot.replaceChildren() }, 'გაუქმება'), note);
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const res = check(input.value);
    if (res.error) { tell(note, res.error, 'err'); return; }
    send.disabled = true;
    const error = await run(res);
    send.disabled = false;
    if (error) tell(note, said(error), 'err');
  });
  slot.replaceChildren(form);
  input.focus();
}

// „შეატყობინე“ ღილაკი პოსტზე ან კომენტარზე. target = { post } ან { comment }.
export function flagButton(target, already, slot, note, cls = 'btn ghost small') {
  const btn = h('button', { class: cls, type: 'button', 'data-flag': '', disabled: already }, already ? 'შეტყობინებულია' : 'შეატყობინე');
  btn.addEventListener('click', () => {
    closeMenu();
    askReason(slot, {
      label: 'რა წესს არღვევს?', button: 'გაგზავნა',
      check: (v) => flagArgs(target, v),
      run: async (res) => {
        const { data, error } = await supabase.rpc('flag_content', res.args);
        if (error) return error;
        const said = flagAnswer(data);
        slot.replaceChildren();
        tell(note, said.text, said.ok ? 'ok' : 'err');
        if (said.ok) { btn.disabled = true; btn.textContent = 'შეტყობინებულია'; capture('content_flag', { target: target.post ? 'post' : 'comment' }); }
        return null;
      },
    });
  });
  return btn;
}

// გუნდის ღილაკი: დამალვა მიზეზით ან დაბრუნება. fn = 'moderate_post' | 'moderate_comment'.
export function modButton(fn, key, row, slot, note, after, cls = 'btn ghost small') {
  if (row.status === 'published') {
    return h('button', { class: cls, type: 'button', 'data-hide': '', onclick: () => {
      closeMenu();
      askReason(slot, {
        label: 'დამალვის მიზეზი (ავტორი დაინახავს)', button: 'დამალვა',
        check: reasonText,
        run: async (res) => {
          const { error } = await supabase.rpc(fn, { [key]: row.id, hide: true, reason: res.reason });
          if (error) return error;
          await after();
          return null;
        },
      });
    } }, 'დამალვა');
  }
  // საკუთარ დამალულ ნაწერს გუნდის წევრიც ვერ აბრუნებს.
  if (row.mine) return null;
  return h('button', { class: cls, type: 'button', 'data-restore': '', onclick: async (e) => {
    const btn = e.currentTarget; // await-ის შემდეგ e.currentTarget ცარიელია
    btn.disabled = true;
    const { error } = await supabase.rpc(fn, { [key]: row.id, hide: false, reason: null });
    if (error) { btn.disabled = false; closeMenu(); tell(note, explain(error), 'err'); return; }
    closeMenu();
    await after();
  } }, 'დაბრუნება');
}

// ── ხე ──────────────────────────────────────────────────────────────────────
// root = სექცია (src/components/Thread.astro). opts:
//   list()            → supabase.rpc(...) კომენტარების სიისთვის
//   addRpc, addArgs   → დაწერის ფუნქცია და (ტექსტი, მშობელი) → { args } ან { error }
//   user, rank, urls  → შესული წევრი (ან null), მისი საფეხური, { profile }
//   track             → ანალიტიკის თვისებები (მაგ. { kind }) ან ფუნქცია, რომელიც მათ აბრუნებს
// აბრუნებს { load, setOpen }: setOpen(false) კრძალავს წერას და ხმას (მაგ. დამალული პოსტი).
export function mountThread(root, opts) {
  const $ = (s) => root.querySelector(s);
  const { user, rank = 0, urls } = opts;
  const box = $('[data-comment-list]');
  const tools = $('[data-tools]');
  const select = $('[data-sort]');
  const form = $('[data-comment-form]');
  const formNote = $('[data-comment-msg]');
  const folded = new Set();
  let rows = [];
  let open = true;
  let sort = Object.hasOwn(SORTS, select?.value) ? select.value : 'best';
  let jump = null; // რომელ კომენტარზე გადავიდეთ ჩატვირთვის შემდეგ
  const track = () => (typeof opts.track === 'function' ? opts.track() : opts.track) || {};

  const anchor = (id) => `c-${id}`;
  const linkTo = (id) => `${location.origin}${location.pathname}${location.search}#${anchor(id)}`;

  // პასუხის ან შესწორების ფორმა კომენტარის ქვეშ.
  function writeForm(slot, { label, button, value = '', attr, send }) {
    const area = h('textarea', { maxlength: String(LIMITS.comment[1]), required: true, 'aria-label': label, placeholder: label });
    area.value = value;
    const note = h('p', { class: 'msg', role: 'status' });
    const go = h('button', { class: 'btn small', type: 'submit' }, button);
    const el = h('form', { class: 'reply-form ph-no-capture', [attr]: '' }, area,
      h('div', { class: 'acts' }, go, h('button', { class: 'btn small ghost', type: 'button', onclick: () => slot.replaceChildren() }, 'გაუქმება')), note);
    el.addEventListener('submit', async (e) => {
      e.preventDefault();
      go.disabled = true;
      const failed = await send(area.value);
      go.disabled = false;
      if (failed) tell(note, failed, 'err');
    });
    slot.replaceChildren(el);
    area.focus();
    area.setSelectionRange(area.value.length, area.value.length);
  }

  function votes(c, note) {
    const can = Boolean(user) && !c.mine && open && c.status === 'published';
    const why = !user ? 'ხმის მისაცემად შედი ანგარიშში' : c.mine ? 'საკუთარ კომენტარს ხმას ვერ მისცემ' : null;
    const up = h('button', { class: 'vote up', type: 'button', 'data-up': '', 'aria-label': 'მომწონს', 'aria-pressed': String(c.my_vote === 1), disabled: !can, title: why || 'მომწონს' }, '▲');
    const down = h('button', { class: 'vote down', type: 'button', 'data-down': '', 'aria-label': 'არ მომწონს', 'aria-pressed': String(c.my_vote === -1), disabled: !can, title: why || 'არ მომწონს' }, '▼');
    const score = h('span', { class: 'score', 'data-score': '', title: 'მოწონებებს მინუს არმოწონებები' }, String(Number(c.score) || 0));
    const cast = (dir) => async () => {
      const value = voteValue(c.my_vote, dir);
      up.disabled = true; down.disabled = true;
      const { data, error } = await supabase.rpc('vote_comment', { cid: c.id, p_value: value });
      up.disabled = false; down.disabled = false;
      if (error) { tell(note, explain(error), 'err'); return; }
      c.my_vote = value;
      c.score = Number(data) || 0;
      up.setAttribute('aria-pressed', String(value === 1));
      down.setAttribute('aria-pressed', String(value === -1));
      score.textContent = String(c.score);
      tell(note, '');
      if (value) capture('comment_vote', { ...track(), value: value > 0 ? 'up' : 'down' });
    };
    up.addEventListener('click', cast(1));
    down.addEventListener('click', cast(-1));
    return h('span', { class: 'votes' }, up, score, down);
  }

  function fold(c, article) {
    const n = countReplies(c);
    const btn = h('button', { class: 'fold', type: 'button', 'data-fold': '' });
    const paint = () => {
      const shut = folded.has(c.id);
      article.classList.toggle('is-folded', shut);
      btn.setAttribute('aria-expanded', String(!shut));
      btn.setAttribute('aria-label', shut ? 'გაშლა' : 'ჩაკეცვა');
      btn.textContent = shut ? (n ? `[+${n}]` : '[+]') : '[–]';
    };
    btn.addEventListener('click', () => { if (folded.has(c.id)) folded.delete(c.id); else folded.add(c.id); paint(); });
    return { btn, paint };
  }

  function node(c, depth) {
    const kids = c.replies.length
      ? h('div', { class: depth >= MAX_INDENT ? 'replies flat' : 'replies', 'data-replies': '' }, ...c.replies.map((r) => node(r, depth + 1)))
      : null;

    // ცარიელი ადგილი: ტექსტი და ავტორი აღარ ჩანს, პასუხები რჩება.
    if (isGone(c)) {
      const article = h('article', { class: 'comment is-gone', 'data-comment': c.id, 'data-gone': c.status, id: anchor(c.id) });
      const f = fold(c, article);
      article.append(h('div', { class: 'comment-head' }, h('div', { class: 'comment-who' }, f.btn,
        h('span', { class: 'small muted' }, c.status === 'deleted' ? 'კომენტარი წაშლილია' : 'კომენტარი დამალა გუნდმა'))), ...[kids].filter(Boolean));
      f.paint();
      return article;
    }

    const hidden = c.status !== 'published';
    const slot = h('div', { 'data-slot': '' });
    const note = h('p', { class: 'msg', role: 'status' });
    const article = h('article', { class: hidden ? 'comment is-hidden' : 'comment', 'data-comment': c.id, id: anchor(c.id) });
    const f = fold(c, article);
    const item = 'menu-btn';

    const edit = c.mine && !hidden && open && h('button', { class: item, type: 'button', 'data-edit': '', onclick: () => {
      closeMenu();
      writeForm(slot, { label: 'შენი კომენტარი', button: 'შენახვა', value: c.body, attr: 'data-edit-form', send: async (value) => {
        const res = editCommentArgs(c.id, value);
        if (res.error) return res.error;
        const { error } = await supabase.rpc('edit_comment', res.args);
        if (error) return explain(error);
        jump = c.id;
        await load();
        return null;
      } });
    } }, 'შესწორება');
    const del = c.mine && twice(h('button', { class: item, type: 'button', 'data-delete': '' }, 'წაშლა'), async () => {
      const { data, error } = await supabase.rpc('delete_comment', { cid: c.id });
      closeMenu();
      if (error || data !== true) { tell(note, error ? explain(error) : 'ვერ წაიშალა. განაახლე გვერდი.', 'err'); return; }
      await load();
    });
    const copy = h('button', { class: item, type: 'button', 'data-link': '', onclick: async () => {
      closeMenu();
      try { await navigator.clipboard.writeText(linkTo(c.id)); tell(note, 'ბმული დაკოპირდა.', 'ok'); }
      catch { tell(note, linkTo(c.id)); }
    } }, 'ბმულის კოპირება');
    const menu = dotsMenu([
      edit, del,
      user && !c.mine && !hidden && open && flagButton({ comment: c.id }, c.flagged, slot, note, item),
      rank >= 1 && modButton('moderate_comment', 'cid', c, slot, note, load, item),
      !hidden && copy,
    ]);

    const reply = user && !hidden && open && h('button', { class: 'reply', type: 'button', 'data-reply': '', onclick: () => {
      writeForm(slot, { label: 'შენი პასუხი', button: 'პასუხი', attr: 'data-reply-form', send: async (value) => {
        const res = opts.addArgs(value, c.id);
        if (res.error) return res.error;
        const { data, error } = await supabase.rpc(opts.addRpc, res.args);
        if (error) return explain(error);
        folded.delete(c.id);
        jump = isPostId(data) ? data : null;
        capture('comment_add', { ...track(), reply: true });
        await load();
        return null;
      } });
    } }, 'პასუხი');

    // append null-ს ტექსტად ჩაწერდა („null“), ამიტომ ცარიელი ნაწილები იფილტრება.
    article.append(...[
      h('div', { class: 'comment-head' },
        h('div', { class: 'comment-who' },
          f.btn,
          c.username ? profileLink(urls, c) : h('span', { class: 'muted' }, 'წაშლილი ანგარიში'),
          h('time', { class: 'small muted', datetime: c.created_at }, when(c.created_at)),
          c.edited_at && h('span', { class: 'small muted', 'data-edited': '' }, 'შესწორებულია'),
          hidden && h('span', { class: 'tag', 'data-hidden': '' }, `დამალულია: ${c.hidden_reason || 'მიზეზი მითითებული არ არის'}`)),
        menu),
      h('p', { class: 'comment-body' }, ...rich(c.body)),
      !hidden && h('div', { class: 'comment-acts' }, votes(c, note), reply),
      slot, note, kids,
    ].filter(Boolean));
    f.paint();
    return article;
  }

  function render() {
    const tree = buildTree(rows, sort);
    const live = countLive(rows);
    $('[data-count]').textContent = live ? String(live) : '';
    if (tools) tools.hidden = live < 2;
    box.replaceChildren(...(tree.length ? tree.map((c) => node(c, 0)) : [h('p', { class: 'muted', 'data-empty': '' }, 'კომენტარი ჯერ არ არის.')]));
    const target = jump || (location.hash.startsWith('#c-') ? location.hash.slice(3) : null);
    jump = null;
    const el = target && isPostId(target) ? root.querySelector(`[data-comment="${target}"]`) : null;
    if (el) {
      for (const marked of root.querySelectorAll('.is-target')) marked.classList.remove('is-target');
      el.classList.add('is-target');
      el.scrollIntoView({ block: 'center' });
    }
  }

  async function load() {
    const { data, error } = await opts.list();
    if (error || !Array.isArray(data)) { box.replaceChildren(h('p', { class: 'msg err' }, 'კომენტარები ვერ ჩაიტვირთა.')); return; }
    rows = data.filter((c) => isPostId(c?.id));
    render();
  }

  select?.addEventListener('change', () => { if (Object.hasOwn(SORTS, select.value)) { sort = select.value; render(); } });

  form?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const res = opts.addArgs(form.elements.body.value, null);
    if (res.error) { tell(formNote, res.error, 'err'); return; }
    const btn = form.querySelector('button[type="submit"]');
    btn.disabled = true;
    const { data, error } = await supabase.rpc(opts.addRpc, res.args);
    btn.disabled = false;
    if (error) { tell(formNote, explain(error), 'err'); return; }
    form.reset();
    tell(formNote, '');
    jump = isPostId(data) ? data : null;
    capture('comment_add', { ...track() });
    await load();
  });

  function setOpen(on) {
    open = Boolean(on);
    $('[data-comment-box]').hidden = !open;
    $('[data-guest]').hidden = Boolean(user);
    if (form) form.hidden = !user;
  }

  return { load, setOpen };
}
