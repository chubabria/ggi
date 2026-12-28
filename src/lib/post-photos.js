// ფოტოების არჩევა პოსტის ფორმაში და მათი ფაილები კალათაში. შეკუმშვა და ზღვრები: src/lib/media.js;
// წესები ბაზაში: supabase/migrations/026_post_photos.sql.
import { supabase, supabaseUrl } from './supabase.js';
import { h } from './dom.js';
import { isBlocked } from './media-check.js';
import { PHOTO_BUCKET, PHOTO_LIMITS, PHOTO_SOURCES, mediaPath, photoList, photoUrl, shrinkPhoto, explainPhotoUpload } from './media.js';

// ფაილების წაშლა კალათიდან. აბრუნებს true-ს, თუ წაიშალა.
export async function dropPhotos(paths) {
  if (!paths.length) return true;
  try { return !(await supabase.storage.from(PHOTO_BUCKET).remove(paths)).error; } catch { return false; }
}

// root = ველი ფორმაში (data-photos). onchange იძახება, როცა სია იცვლება.
// ფოტო არჩევისთანავე იკუმშება, ატვირთვა კი მხოლოდ გამოქვეყნებისას ხდება: გადაფიქრებული ფოტო კალათაში არ ხვდება.
//   set(media)  ბაზიდან მოსული ფოტოები (შესწორება)     cover()   პირველი ფოტოს მისამართი ან null
//   upload()    → { paths, changed } ან { error }       undo()    ამ ცდაზე ატვირთულის წაშლა (პოსტი ვერ შეინახა)
//   cleanup()   მოხსნილი ძველი ფოტოების წაშლა (პოსტი შეინახა)
export function photoPicker(root, { loc, onchange = () => {} }) {
  const $ = (s) => root.querySelector(s);
  const t = loc.t;
  const input = $('[data-photo-input]');
  const pick = $('[data-photo-pick]');
  const list = $('[data-photo-list]');
  const note = $('[data-photo-msg]');
  let items = []; // { src, path } უკვე ატვირთული ან { src, blob, ext, type, path: null } ახალი
  let saved = [];
  let work = Promise.resolve();
  let locked = false;

  function paint() {
    list.replaceChildren(...items.map((it, i) => h('li', { 'data-photo': '' },
      h('img', { src: it.src, alt: t('photo.alt', { n: i + 1 }) }),
      it.blob && h('span', { class: 'small muted', 'data-photo-size': '' }, t('photo.size', { n: Math.max(1, Math.round(it.blob.size / 1024)) })),
      h('button', { class: 'btn small ghost gb', type: 'button', 'data-photo-remove': '', 'aria-label': t('photo.removeN', { n: i + 1 }), onclick: () => {
        if (locked) return;
        items = items.filter((x) => x !== it);
        if (it.blob) URL.revokeObjectURL(it.src);
        note.textContent = '';
        paint();
        pick.focus();
      } }, t('photo.remove')))));
    list.hidden = !items.length;
    pick.disabled = items.length >= PHOTO_LIMITS.count;
    onchange();
  }

  async function add(files) {
    let problem = '';
    note.classList.add('muted');
    note.textContent = t('photo.working');
    for (const file of files) {
      if (items.length >= PHOTO_LIMITS.count) { problem = t('photo.max', { n: PHOTO_LIMITS.count }); break; }
      const ready = await shrinkPhoto(file, loc);
      if (ready.error) { problem = ready.error; continue; }
      items.push({ ...ready, src: URL.createObjectURL(ready.blob), path: null });
      paint();
    }
    note.classList.remove('muted');
    note.textContent = problem;
  }

  input.accept = PHOTO_SOURCES.join(',');
  pick.addEventListener('click', () => input.click());
  input.addEventListener('change', () => {
    const files = [...input.files];
    input.value = '';
    if (files.length) work = work.then(() => add(files));
  });

  return {
    set(media) {
      saved = photoList(media);
      items = saved.map((path) => ({ path, src: photoUrl(supabaseUrl, path) }));
      paint();
    },
    cover: () => items[0]?.src ?? null,
    async upload() {
      await work;
      locked = true;
      for (const it of items) {
        if (it.path) continue;
        const path = mediaPath(crypto.randomUUID(), it.ext);
        // სახელი შემთხვევითია და ფაილი არასდროს იცვლება: ბრაუზერს შეუძლია ერთი წლით შეინახოს.
        const { error } = await supabase.storage.from(PHOTO_BUCKET).upload(path, it.blob, { contentType: it.type, cacheControl: '31536000', upsert: false });
        if (error) { await this.undo(); return { error: explainPhotoUpload(error, loc) }; }
        it.path = path;
      }
      // ავტომატური ფილტრი: აკრძალული ფოტო სიიდანაც იხსნება (მისი ფაილი უკვე წაშლილია), დანარჩენი ფორმაში რჩება.
      const fresh = items.filter((it) => it.blob);
      const bad = await Promise.all(fresh.map((it) => isBlocked(PHOTO_BUCKET, it.path)));
      if (bad.includes(true)) {
        const gone = fresh.filter((_, i) => bad[i]);
        items = items.filter((it) => !gone.includes(it));
        for (const it of gone) URL.revokeObjectURL(it.src);
        await this.undo();
        paint();
        return { error: t('photo.blocked') };
      }
      const paths = items.map((it) => it.path);
      return { paths, changed: paths.join() !== saved.join() };
    },
    async undo() {
      const fresh = items.filter((it) => it.blob && it.path);
      await dropPhotos(fresh.map((it) => it.path));
      for (const it of fresh) it.path = null;
      locked = false;
    },
    cleanup: () => dropPhotos(saved.filter((p) => !items.some((it) => it.path === p))),
  };
}
