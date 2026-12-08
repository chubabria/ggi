// ვიდეოები: YouTube-ის ბმულიდან id-ის ამოღება, სიის შეკრება და წესი, რამდენი უნდა ნახო, რომ „ნანახად“ ჩაითვალოს.
export const VIDEO_KINDS = { podcast: 'პოდკასტი', interview: 'ინტერვიუ', review: 'რევიუ', devlog: 'დევლოგი', trailer: 'ტრეილერი', talk: 'მოხსენება' };

// აბრუნებს 11-სიმბოლოიან id-ს ან null-ს. იღებს მხოლოდ YouTube-ის მისამართებს.
export function youtubeId(link) {
  let u;
  try { u = new URL(String(link)); } catch { return null; }
  if (u.protocol !== 'https:') return null;
  const host = u.hostname.replace(/^(www|m)\./, '');
  let id = null;
  if (host === 'youtu.be') id = u.pathname.slice(1).split('/')[0];
  else if (host === 'youtube.com' || host === 'youtube-nocookie.com') {
    if (u.pathname === '/watch') id = u.searchParams.get('v');
    else { const m = /^\/(embed|shorts|live)\/([^/]+)/.exec(u.pathname); id = m ? m[2] : null; }
  }
  return id && /^[A-Za-z0-9_-]{11}$/.test(id) ? id : null;
}

// რამდენი წამი უნდა იყოს რეალურად ნაყურები: ვიდეოს 60%, მაგრამ არანაკლებ 20 წამისა (ან მთელი ვიდეო, თუ უფრო მოკლეა)
// და არაუმეტეს 10 წუთისა (საათიანი პოდკასტი 10 წუთის ყურებით ითვლება).
export function watchGoal(duration) {
  const d = Number(duration);
  if (!Number.isFinite(d) || d <= 0) return 600;
  return Math.min(600, Math.max(Math.min(20, d), d * 0.6));
}

// საერთო სია: src/data/videos.json + სტუდიების გვერდებზე ჩაწერილი ვიდეოები. ერთი ვიდეო ერთხელ, ახლიდან ძველისკენ.
// extra: [{ url, title, channel?, date?, kind?, studio?, game? }], studios: [{ slug, name, videos }]
export function mergeVideos(extra = [], studios = []) {
  const out = new Map();
  const add = (v, studio) => {
    const id = youtubeId(v.url);
    if (!id || !v.title || out.has(id)) return;
    out.set(id, {
      id, url: `https://www.youtube.com/watch?v=${id}`, title: String(v.title), channel: v.channel || '',
      date: v.date ? new Date(v.date).toISOString().slice(0, 10) : '', kind: v.kind in VIDEO_KINDS ? v.kind : 'podcast',
      studio: v.studio || studio?.slug || '', studioName: studio?.name || '', game: v.game || '', guest: v.guest || '',
    });
  };
  for (const v of extra) add(v, studios.find((s) => s.slug === v.studio));
  for (const s of studios) for (const v of s.videos || []) add(v, s);
  return [...out.values()].sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : a.title.localeCompare(b.title)));
}
