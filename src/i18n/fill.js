// ლექსიკონის წინადადება ბრაუზერის DOM-ში, როცა მის შიგნით ბმული ან მუქი ტექსტია: 'Sign in {link} to…'
// → ['Sign in ', <a>, ' to…']. ტექსტი რჩება ტექსტად (h()-ს გადაეცემა და textContent-ით იწერება).
//   me.replaceChildren(...fill(t('board.guest'), { link: h('a', { href }, t('board.signIn')) }))
export function fill(text, nodes = {}) {
  const out = [];
  let last = 0;
  const s = String(text ?? '');
  for (const m of s.matchAll(/\{(\w+)\}/g)) {
    if (!Object.hasOwn(nodes, m[1])) continue;
    if (m.index > last) out.push(s.slice(last, m.index));
    if (nodes[m[1]] != null && nodes[m[1]] !== false) out.push(nodes[m[1]]);
    last = m.index + m[0].length;
  }
  if (last < s.length) out.push(s.slice(last));
  return out;
}
