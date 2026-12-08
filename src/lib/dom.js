// მომხმარებლის ტექსტი ყოველთვის textContent-ით ჩაიწერება და არასდროს innerHTML-ით.
export function h(tag, props = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const c of children.flat()) {
    if (c == null || c === false) continue;
    el.append(c.nodeType ? c : document.createTextNode(String(c)));
  }
  return el;
}
export const fmtDate = (d) =>
  new Date(d).toLocaleDateString('ka-GE', { year: 'numeric', month: 'long', day: 'numeric' });
