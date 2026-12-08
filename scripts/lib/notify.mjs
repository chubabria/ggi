// სტუდიის სიახლეების შეტყობინებები: რა არის ახალი და როგორი მეილი მიდის. სუფთა ფუნქციები, ქსელის გარეშე
// (ქსელი scripts/notify-subscribers.mjs-შია), რომ ტესტებმა სრულად შეამოწმოს.

const LABEL = { game: 'ახალი თამაში', job: 'ახალი ვაკანსია', interview: 'ახალი ინტერვიუ', review: 'ახალი ვიდეო რევიუ' };
const ORDER = ['game', 'job', 'interview', 'review'];
const isHttp = (u) => typeof u === 'string' && /^https?:\/\/\S+$/.test(u);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// ყველაფერი, რაზეც სტუდიის გამომწერს ვატყობინებთ. გასაღები (key) მუდმივია: იგივე რამ ორჯერ არ გაიგზავნება.
// studios: [{ slug, name, videos }], games: [{ slug, name, studio }], jobs: [{ id, studio, title, url }]
export function snapshot({ studios, games = [], jobs = [] }, siteUrl) {
  const root = String(siteUrl || '').replace(/\/+$/, '');
  const out = {};
  for (const s of studios) {
    const items = [];
    for (const g of games) if (g.studio === s.slug) items.push({ key: `game:${g.slug}`, type: 'game', title: g.name, url: `${root}/games/${g.slug}/` });
    for (const j of jobs) if (j.studio === s.slug && isHttp(j.url)) items.push({ key: `job:${j.id}`, type: 'job', title: j.title, url: j.url });
    for (const v of s.videos || []) if (isHttp(v.url)) items.push({ key: `video:${v.url}`, type: v.kind === 'review' ? 'review' : 'interview', title: v.title, url: v.url });
    out[s.slug] = { name: s.name, url: `${root}/studios/${s.slug}/`, items };
  }
  return out;
}

// state: { studios: { <slug>: [key, …] } } — რა გვინახავს ბოლო გაშვებაზე.
// სტუდია, რომელიც state-ში საერთოდ არ არის (პირველი გაშვება ან ახალი სტუდია), მხოლოდ ინიშნება: ძველ კატალოგზე მეილი არ მიდის.
export function diff(state, snap) {
  const seen = state?.studios || {};
  const news = {};
  const next = { studios: {} };
  for (const [slug, s] of Object.entries(snap)) {
    const keys = s.items.map((i) => i.key);
    const old = seen[slug];
    if (old) {
      const fresh = s.items.filter((i) => !old.includes(i.key));
      if (fresh.length) news[slug] = { name: s.name, url: s.url, items: fresh.sort((a, b) => ORDER.indexOf(a.type) - ORDER.indexOf(b.type)) };
    }
    // ძველი გასაღებებიც რჩება: დროებით გამქრალი და დაბრუნებული ვაკანსია ხელახლა „ახალი“ არ ხდება.
    next.studios[slug] = [...new Set([...(old || []), ...keys])].sort();
  }
  return { news, next };
}

// ერთი მეილი ერთ გამომწერს ერთ სტუდიაზე. unsubscribeUrl-ში მხოლოდ ამ გამოწერის გასაღებია.
export function composeEmail(studio, unsubscribeUrl) {
  const n = studio.items.length;
  const subject = n === 1 ? `${studio.name}: ${LABEL[studio.items[0].type]} — ${studio.items[0].title}` : `${studio.name}: ${n} სიახლე`;
  const text = [
    `${studio.name} — სიახლეები GGI-ზე`, '',
    ...studio.items.map((i) => `• ${LABEL[i.type]}: ${i.title}\n  ${i.url}`), '',
    `სტუდიის გვერდი: ${studio.url}`, '',
    'ამ მეილს იღებ, რადგან GGI-ზე ამ სტუდიის სიახლეები გამოიწერე.',
    `გამოწერის გაუქმება: ${unsubscribeUrl}`,
  ].join('\n');
  const html = `<!doctype html><html lang="ka"><body style="margin:0;padding:24px;background:#0D0E12;color:#C9CCD4;font-family:Arial,Helvetica,sans-serif;font-size:16px;line-height:1.5">
<div style="max-width:560px;margin:0 auto;background:#14161C;border:1px solid #262A35;border-radius:14px;padding:24px">
<p style="margin:0 0 4px;color:#9AA0AC;font-size:13px">GGI — Georgian Game Industry</p>
<h1 style="margin:0 0 16px;color:#ECEDF0;font-size:22px">${esc(studio.name)}</h1>
<ul style="margin:0 0 20px;padding:0;list-style:none">
${studio.items.map((i) => `<li style="margin:0 0 12px"><span style="color:#9AA0AC;font-size:13px">${esc(LABEL[i.type])}</span><br><a href="${esc(i.url)}" style="color:#FF6B73;font-weight:bold;text-decoration:none">${esc(i.title)}</a></li>`).join('\n')}
</ul>
<p style="margin:0 0 20px"><a href="${esc(studio.url)}" style="display:inline-block;background:#E5202E;color:#FFFFFF;text-decoration:none;font-weight:bold;padding:10px 18px;border-radius:10px">სტუდიის გვერდი</a></p>
<p style="margin:0;color:#9AA0AC;font-size:13px">ამ მეილს იღებ, რადგან GGI-ზე ამ სტუდიის სიახლეები გამოიწერე. <a href="${esc(unsubscribeUrl)}" style="color:#9AA0AC">გამოწერის გაუქმება</a></p>
</div></body></html>`;
  return { subject, text, html };
}

// ვის რა მიდის. subscribers: [{ studio_slug, email, token }] (ბაზის studio_subscribers() ფუნქციიდან).
export function plan(news, subscribers, siteUrl) {
  const root = String(siteUrl || '').replace(/\/+$/, '');
  const out = [];
  const done = new Set();
  for (const s of subscribers || []) {
    const studio = news[s.studio_slug];
    const id = `${s.studio_slug}\n${String(s.email).toLowerCase()}`;
    if (!studio || done.has(id)) continue;
    if (!/^[^\s@<>,;]+@[^\s@<>,;]+\.[^\s@<>,;]+$/.test(s.email || '') || !/^[0-9a-f-]{36}$/i.test(s.token || '')) continue;
    done.add(id);
    const unsubscribeUrl = `${root}/unsubscribe/?t=${s.token}`;
    out.push({ to: s.email, studio: s.studio_slug, unsubscribeUrl, ...composeEmail(studio, unsubscribeUrl) });
  }
  return out;
}

// საცდელი მეილი: ნამდვილი კატალოგიდან აღებული ნიმუში, რომ ნახო, როგორ გამოიყურება. გამომწერებს არ ეხება.
// გაუქმების ბმული ნულოვანი გასაღებითაა: გვერდი იხსნება, მაგრამ არაფერს აუქმებს.
export function sampleEmail(snap, siteUrl) {
  const root = String(siteUrl || '').replace(/\/+$/, '');
  const found = Object.values(snap).find((s) => s.items.length > 0);
  if (!found) return null;
  const unsubscribeUrl = `${root}/unsubscribe/?t=00000000-0000-4000-8000-000000000000`;
  const mail = composeEmail({ ...found, items: found.items.slice(0, 3) }, unsubscribeUrl);
  return { unsubscribeUrl, ...mail, subject: `[საცდელი] ${mail.subject}` };
}
