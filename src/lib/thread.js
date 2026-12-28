// კომენტარების ხე პოსტის ან ივენთის ქვეშ: პასუხი, ხმა, შესწორება, წაშლა, „შეატყობინე“ და გუნდის დამალვა.
// წესებს ბაზა წყვეტს (supabase/migrations/008_posts.sql, 010_comment_threads.sql, 011_comment_media.sql); აქ მხოლოდ
// ღილაკები და ფორმებია. კომენტარს შეიძლება ერთი სურათი ან გიფი ჰქონდეს (src/lib/media.js).
// მომხმარებლის ტექსტი ყოველთვის textContent-ით ჩაიწერება (h), არასდროს innerHTML-ით.
import { supabase, supabaseUrl } from './supabase.js';
import { h } from './dom.js';
import { capture } from './analytics.js';
import { LIMITS, SORTS, MAX_INDENT, segments, flagArgs, flagAnswer, reasonText, explain, editCommentArgs, voteValue, buildTree, countLive, countReplies, isGone, isPostId } from './posts.js';
import { profileLink, when } from './post-card.js';
import { MEDIA_BUCKET, MEDIA_TYPES, EMOJI, mediaCheck, mediaPath, mediaUrl, isGif, prepare, explainUpload, insertAt } from './media.js';
import { isBlocked } from './media-check.js';
import { autoLocale } from '../i18n/page-locale.js';

// ტექსტი გვერდის ენაზე (th.*): ქართულ გვერდზე ქართული ლექსიკონი, სხვაზე გვერდის data-i18n ბლოკი (src/i18n/page-locale.js).
const loc = () => autoLocale();
const tt = (key, vars) => loc().t(key, vars);
const said0 = (error) => explain(error, loc());

export const tell = (el, text, kind = '') => { el.textContent = text; el.className = `msg ${kind}`; };

// ტექსტი ნაწილებად: ბმული მხოლოდ http(s), ახალ ჩანართში და საძიებო სისტემისთვის „არ მიჰყვე“.
export const rich = (body) => segments(body).map((s) =>
  (s.href ? h('a', { href: s.href, target: '_blank', rel: 'nofollow ugc noopener noreferrer' }, s.text) : s.text));

// შეუქცევადი მოქმედება ორი დაჭერით: პირველი ეკითხება, მეორე ასრულებს.
export function twice(btn, run, ask = tt('th.sure')) {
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
  const btn = h('button', { class: 'dots', type: 'button', 'data-menu': '', 'aria-haspopup': 'menu', 'aria-expanded': 'false', 'aria-label': tt('th.more'), title: tt('th.more') }, '⋯');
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
export function askReason(slot, { label, button, check, run, said = said0 }) {
  const input = h('input', { maxlength: '300', required: true, 'aria-label': label, placeholder: label });
  const note = h('p', { class: 'msg', role: 'status' });
  const send = h('button', { class: 'btn small gb gbp', type: 'submit' }, button);
  const form = h('form', { class: 'reason-form ph-no-capture', 'data-reason-form': '' }, input, send,
    h('button', { class: 'btn small ghost gb', type: 'button', onclick: () => slot.replaceChildren() }, tt('th.cancel')), note);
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
export function flagButton(target, already, slot, note, cls = 'btn ghost small gb') {
  const btn = h('button', { class: cls, type: 'button', 'data-flag': '', disabled: already }, tt(already ? 'th.flagged' : 'th.flag'));
  btn.addEventListener('click', () => {
    closeMenu();
    askReason(slot, {
      label: tt('th.flagAsk'), button: tt('th.send'),
      check: (v) => flagArgs(target, v, loc()),
      run: async (res) => {
        const { data, error } = await supabase.rpc('flag_content', res.args);
        if (error) return error;
        const said = flagAnswer(data, loc());
        slot.replaceChildren();
        tell(note, said.text, said.ok ? 'ok' : 'err');
        if (said.ok) { btn.disabled = true; btn.textContent = tt('th.flagged'); capture('content_flag', { target: target.post ? 'post' : 'comment' }); }
        return null;
      },
    });
  });
  return btn;
}

// გუნდის ღილაკი: დამალვა მიზეზით ან დაბრუნება. fn = 'moderate_post' | 'moderate_comment'.
export function modButton(fn, key, row, slot, note, after, cls = 'btn ghost small gb') {
  if (row.status === 'published') {
    return h('button', { class: cls, type: 'button', 'data-hide': '', onclick: () => {
      closeMenu();
      askReason(slot, {
        label: tt('th.hideAsk'), button: tt('th.hide'),
        check: (v) => reasonText(v, loc()),
        run: async (res) => {
          const { error } = await supabase.rpc(fn, { [key]: row.id, hide: true, reason: res.reason });
          if (error) return error;
          await after();
          return null;
        },
      });
    } }, tt('th.hide'));
  }
  // საკუთარ დამალულ ნაწერს გუნდის წევრიც ვერ აბრუნებს.
  if (row.mine) return null;
  return h('button', { class: cls, type: 'button', 'data-restore': '', onclick: async (e) => {
    const btn = e.currentTarget; // await-ის შემდეგ e.currentTarget ცარიელია
    btn.disabled = true;
    const { error } = await supabase.rpc(fn, { [key]: row.id, hide: false, reason: null });
    if (error) { btn.disabled = false; closeMenu(); tell(note, said0(error), 'err'); return; }
    closeMenu();
    await after();
  } }, tt('th.restore'));
}

// ── ტექსტის ველის ზოლი: ემოჯი და სურათი ─────────────────────────────────────
// ერთდროულად ერთი ემოჯის ფანჯარაა ღია; იხურება გარეთ დაჭერით ან Escape-ით.
let openPop = null;
function closePop() {
  if (!openPop) return;
  openPop.pop.hidden = true;
  openPop.btn.setAttribute('aria-expanded', 'false');
  openPop = null;
}
if (typeof document !== 'undefined') {
  document.addEventListener('click', (e) => { if (openPop && !openPop.wrap.contains(e.target)) closePop(); });
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || !openPop) return;
    const { btn } = openPop;
    closePop();
    btn.focus();
  });
}

// area = ტექსტის ველი. media = true: ველს შეიძლება ერთი სურათი ან გიფი მიება (ახალი კომენტარი და პასუხი).
// აბრუნებს { el, has(), upload(), clear() }: upload() ტვირთავს არჩეულ ფაილს → { path, gif } | { path: null } | { error }.
export function composer(area, { media = false } = {}) {
  let file = null;
  let shown = null; // წინასწარი ნახვის დროებითი მისამართი
  // ფაილის შეცდომა ზოლის ქვეშ; ფორმის საკუთარი შეტყობინება (.msg) ცალკეა.
  const note = h('p', { class: 'media-msg', role: 'status' });

  const put = (emoji) => {
    const next = insertAt(area.value, area.selectionStart, area.selectionEnd, emoji);
    if ([...next.value].length > LIMITS.comment[1]) return;
    area.value = next.value;
    area.focus();
    area.setSelectionRange(next.caret, next.caret);
  };
  const pop = h('div', { class: 'emoji-pop', 'data-emoji-pop': '', role: 'group', 'aria-label': tt('th.emoji'), hidden: true },
    ...EMOJI.map((g) => h('div', { class: 'emoji-group' },
      h('p', { class: 'small muted' }, tt(`th.emoji.${g.key}`)),
      h('div', { class: 'emoji-grid' }, ...g.list.map((e) => h('button', { class: 'emoji', type: 'button', 'data-emoji': e, onclick: () => put(e) }, e))))));
  const smile = h('button', { class: 'tool gb', type: 'button', 'data-emoji-open': '', 'aria-label': tt('th.emoji'), title: tt('th.emoji'), 'aria-expanded': 'false' }, '😊');

  const preview = h('div', { class: 'media-preview', 'data-media-preview': '', hidden: true });
  const input = !media ? null : h('input', { type: 'file', accept: Object.keys(MEDIA_TYPES).join(','), hidden: true, 'data-media-input': '', 'aria-label': tt('th.pic') });
  const pick = !media ? null : h('button', { class: 'tool gb', type: 'button', 'data-media-pick': '', title: tt('th.picTitle'), onclick: () => input.click() }, '🖼️ ', h('span', {}, tt('th.picButton')));
  const optional = !area.required;

  function clear() {
    file = null;
    if (shown) URL.revokeObjectURL(shown);
    shown = null;
    if (input) input.value = '';
    preview.replaceChildren();
    preview.hidden = true;
    area.required = !optional;
    note.textContent = '';
  }
  input?.addEventListener('change', () => {
    const picked = input.files[0];
    if (!picked) return;
    const checked = mediaCheck(picked, loc());
    clear();
    if (checked.error) { note.textContent = checked.error; return; }
    file = picked;
    shown = URL.createObjectURL(picked);
    // სურათიანი კომენტარი ტექსტის გარეშეც იგზავნება.
    area.required = false;
    preview.replaceChildren(
      h('img', { src: shown, alt: tt('th.picChosen') }),
      h('button', { class: 'btn small ghost gb', type: 'button', 'data-media-clear': '', onclick: clear }, tt('th.picRemove')));
    preview.hidden = false;
  });

  async function upload() {
    if (!file) return { path: null };
    const ready = await prepare(file, loc());
    if (ready.error) return ready;
    const path = mediaPath(crypto.randomUUID(), ready.ext);
    const { error } = await supabase.storage.from(MEDIA_BUCKET).upload(path, ready.blob, { contentType: ready.type, upsert: false });
    if (error) return { error: explainUpload(error, loc()) };
    // ავტომატური ფილტრი: აკრძალული სურათის ფაილი უკვე წაშლილია, ტექსტი ველში რჩება.
    if (await isBlocked(MEDIA_BUCKET, path)) { clear(); return { error: tt('th.media.blocked') }; }
    return { path, gif: ready.ext === 'gif' };
  }

  // ემოჯის ფანჯარა ზოლის ქვეშ იშლება და ფორმას ქვემოთ წევს: ღილაკებს არ ფარავს და ტელეფონზეც ეტევა.
  const el = h('div', { class: 'composer', 'data-composer': '' }, h('div', { class: 'composer-bar' }, smile, pick, input), pop, preview, note);
  smile.addEventListener('click', () => {
    const mine = openPop?.wrap === el;
    closePop();
    if (mine) return;
    pop.hidden = false;
    smile.setAttribute('aria-expanded', 'true');
    openPop = { wrap: el, pop, btn: smile };
  });
  return { el, has: () => Boolean(file), upload, clear };
}

// ატვირთული ფაილის წაშლა კალათიდან (როცა კომენტარი ვერ დაიწერა ან წაიშალა). შეცდომა წევრს არ აჩერებს.
const dropMedia = async (path) => { try { await supabase.storage.from(MEDIA_BUCKET).remove([path]); } catch { /* ფაილი რჩება; გუნდს შეუძლია წაშალოს */ } };

// ── ხე ──────────────────────────────────────────────────────────────────────
// root = სექცია (src/components/Thread.astro). opts:
//   list()            → supabase.rpc(...) კომენტარების სიისთვის
//   addRpc, addArgs   → დაწერის ფუნქცია და (ტექსტი, მშობელი, სურათი) → { args } ან { error }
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

  // ახალი კომენტარი ან პასუხი: ჯერ ტექსტი მოწმდება, მერე იტვირთება სურათი (თუ არის), მერე იწერება კომენტარი.
  // აბრუნებს შეცდომის ტექსტს ან null-ს.
  async function post(value, parent, comp) {
    const probe = opts.addArgs(value, parent, comp.has() ? true : null);
    if (probe.error) return probe.error;
    const up = await comp.upload();
    if (up.error) return up.error;
    const res = opts.addArgs(value, parent, up.path);
    const { data, error } = res.error ? { error: null } : await supabase.rpc(opts.addRpc, res.args);
    if (res.error || error) {
      // კომენტარი ვერ დაიწერა: ფაილი კალათაში უპატრონოდ არ უნდა დარჩეს.
      if (up.path) await dropMedia(up.path);
      return res.error || said0(error);
    }
    if (parent) folded.delete(parent);
    jump = isPostId(data) ? data : null;
    capture('comment_add', { ...track(), ...(parent ? { reply: true } : {}), ...(up.path ? { media: up.gif ? 'gif' : 'image' } : {}) });
    comp.clear();
    await load();
    return null;
  }

  // პასუხის ან შესწორების ფორმა კომენტარის ქვეშ. media = შეიძლება თუ არა სურათის მიმაგრება; optional = ტექსტი
  // სავალდებულო არ არის (შესწორებისას, თუ კომენტარს უკვე აქვს სურათი).
  function writeForm(slot, { label, button, value = '', attr, send, media = false, optional = false }) {
    const area = h('textarea', { maxlength: String(LIMITS.comment[1]), required: !optional, 'aria-label': label, placeholder: label });
    area.value = value;
    const comp = composer(area, { media });
    const note = h('p', { class: 'msg', role: 'status' });
    const go = h('button', { class: 'btn small gb gbp', type: 'submit' }, button);
    const el = h('form', { class: 'reply-form ph-no-capture', [attr]: '' }, area, comp.el,
      h('div', { class: 'acts' }, go, h('button', { class: 'btn small ghost gb', type: 'button', onclick: () => slot.replaceChildren() }, tt('th.cancel'))), note);
    el.addEventListener('submit', async (e) => {
      e.preventDefault();
      go.disabled = true;
      const failed = await send(area.value, comp);
      go.disabled = false;
      if (failed) tell(note, failed, 'err');
    });
    slot.replaceChildren(el);
    area.focus();
    area.setSelectionRange(area.value.length, area.value.length);
  }

  function votes(c, note) {
    const can = Boolean(user) && !c.mine && open && c.status === 'published';
    const why = !user ? tt('th.voteGuest') : c.mine ? tt('th.voteOwn') : null;
    const up = h('button', { class: 'vote up', type: 'button', 'data-up': '', 'aria-label': tt('th.like'), 'aria-pressed': String(c.my_vote === 1), disabled: !can, title: why || tt('th.like') }, '▲');
    const down = h('button', { class: 'vote down', type: 'button', 'data-down': '', 'aria-label': tt('th.dislike'), 'aria-pressed': String(c.my_vote === -1), disabled: !can, title: why || tt('th.dislike') }, '▼');
    const score = h('span', { class: 'score', 'data-score': '', title: tt('th.score') }, String(Number(c.score) || 0));
    const cast = (dir) => async () => {
      const value = voteValue(c.my_vote, dir);
      up.disabled = true; down.disabled = true;
      const { data, error } = await supabase.rpc('vote_comment', { cid: c.id, p_value: value });
      up.disabled = false; down.disabled = false;
      if (error) { tell(note, said0(error), 'err'); return; }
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
      btn.setAttribute('aria-label', tt(shut ? 'th.unfold' : 'th.fold'));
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
        h('span', { class: 'small muted' }, tt(c.status === 'deleted' ? 'th.deleted' : 'th.hiddenByTeam')))), ...[kids].filter(Boolean));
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
      const pictured = Boolean(c.media || c.media_removed);
      writeForm(slot, { label: tt('th.yourComment'), button: tt('th.save'), value: c.body, attr: 'data-edit-form', optional: pictured, send: async (value) => {
        const res = editCommentArgs(c.id, value, pictured, loc());
        if (res.error) return res.error;
        const { error } = await supabase.rpc('edit_comment', res.args);
        if (error) return said0(error);
        jump = c.id;
        await load();
        return null;
      } });
    } }, tt('th.edit'));
    const del = c.mine && twice(h('button', { class: item, type: 'button', 'data-delete': '' }, tt('th.delete')), async () => {
      const { data, error } = await supabase.rpc('delete_comment', { cid: c.id });
      closeMenu();
      if (error || data !== true) { tell(note, error ? said0(error) : tt('th.notDeleted'), 'err'); return; }
      // კომენტართან ერთად მისი სურათიც იშლება კალათიდან.
      if (c.media) await dropMedia(c.media);
      await load();
    });
    // გუნდი ხსნის სურათს, რომელიც წესებს არღვევს: ფაილი იშლება, კომენტარზე რჩება ტექსტი და მიზეზი.
    const unpic = rank >= 1 && c.media && h('button', { class: item, type: 'button', 'data-media-remove': '', onclick: () => {
      closeMenu();
      askReason(slot, {
        label: tt('th.picWhy'), button: tt('th.picRemove'),
        check: (value) => { const res = reasonText(value, loc()); return res.error ? { error: said0({ message: 'reason required' }) } : res; },
        run: async (res) => {
          // ჯერ ფაილი იშლება: ბაზა უარს ამბობს, სანამ ფაილი ადგილზეა.
          const gone = await supabase.storage.from(MEDIA_BUCKET).remove([c.media]);
          if (gone.error) return { message: 'file not removed' };
          const { error } = await supabase.rpc('remove_comment_media', { cid: c.id, reason: res.reason });
          if (error) return error;
          await load();
          return null;
        },
      });
    } }, tt('th.picRemove'));
    const copy = h('button', { class: item, type: 'button', 'data-link': '', onclick: async () => {
      closeMenu();
      try { await navigator.clipboard.writeText(linkTo(c.id)); tell(note, tt('th.copied'), 'ok'); }
      catch { tell(note, linkTo(c.id)); }
    } }, tt('th.copy'));
    const menu = dotsMenu([
      edit, del,
      user && !c.mine && !hidden && open && flagButton({ comment: c.id }, c.flagged, slot, note, item),
      rank >= 1 && modButton('moderate_comment', 'cid', c, slot, note, load, item),
      unpic,
      !hidden && copy,
    ]);

    const reply = user && !hidden && open && h('button', { class: 'reply', type: 'button', 'data-reply': '', onclick: () => {
      writeForm(slot, { label: tt('th.yourReply'), button: tt('th.reply'), attr: 'data-reply-form', media: true, send: (value, comp) => post(value, c.id, comp) });
    } }, tt('th.reply'));

    // სურათი მხოლოდ ჩვენი კალათიდან იტვირთება; დაჭერით სრული ზომა იხსნება. თუ ფაილი აღარ არსებობს, ადგილი ქრება.
    const src = mediaUrl(supabaseUrl, c.media);
    const pic = src && h('a', { class: 'comment-media', href: src, target: '_blank', rel: 'noopener noreferrer', 'data-media': isGif(c.media) ? 'gif' : 'image' },
      h('img', { src, alt: tt(isGif(c.media) ? 'th.gifAlt' : 'th.picAlt'), loading: 'lazy', decoding: 'async', onerror: (e) => e.currentTarget.closest('a')?.remove() }));

    // append null-ს ტექსტად ჩაწერდა („null“), ამიტომ ცარიელი ნაწილები იფილტრება.
    article.append(...[
      h('div', { class: 'comment-head' },
        h('div', { class: 'comment-who' },
          f.btn,
          c.username ? profileLink(urls, c) : h('span', { class: 'muted' }, tt('th.deletedAccount')),
          h('time', { class: 'small muted', datetime: c.created_at }, when(c.created_at, loc())),
          c.edited_at && h('span', { class: 'small muted', 'data-edited': '' }, tt('th.edited')),
          hidden && h('span', { class: 'tag', 'data-hidden': '' }, tt('th.hiddenTag', { reason: c.hidden_reason || tt('th.noReason') }))),
        menu),
      c.body && h('p', { class: 'comment-body', 'data-content': '' }, ...rich(c.body)),
      pic,
      c.media_removed && h('p', { class: 'small muted media-gone', 'data-media-removed': '' }, tt('th.picRemoved', { reason: c.media_removed })),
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
    box.replaceChildren(...(tree.length ? tree.map((c) => node(c, 0)) : [h('p', { class: 'muted', 'data-empty': '' }, tt('th.none'))]));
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
    if (error || !Array.isArray(data)) { box.replaceChildren(h('p', { class: 'msg err' }, tt('th.loadError'))); return; }
    rows = data.filter((c) => isPostId(c?.id));
    render();
  }

  select?.addEventListener('change', () => { if (Object.hasOwn(SORTS, select.value)) { sort = select.value; render(); } });

  // მთავარი ფორმა: ტექსტის ველის ქვეშ ემოჯის და სურათის ზოლი.
  const mainComp = form ? composer(form.elements.body, { media: true }) : null;
  if (mainComp) (form.elements.body.closest('.field') || form.elements.body).after(mainComp.el);
  form?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const btn = form.querySelector('button[type="submit"]');
    btn.disabled = true;
    tell(formNote, mainComp.has() ? tt('th.loading') : '');
    const failed = await post(form.elements.body.value, null, mainComp);
    btn.disabled = false;
    if (failed) { tell(formNote, failed, 'err'); return; }
    form.reset();
    tell(formNote, '');
  });

  function setOpen(on) {
    open = Boolean(on);
    $('[data-comment-box]').hidden = !open;
    $('[data-guest]').hidden = Boolean(user);
    if (form) form.hidden = !user;
  }

  return { load, setOpen };
}
