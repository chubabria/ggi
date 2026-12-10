import { kaDate } from './ka.js';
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
export const fmtDate = (d) => kaDate(d);

// ტექსტის კოპირება. ბრაუზერის ახალი გზა ზოგან არ მუშაობს (ფოკუსის გარეშე ჩანართი, აპში ჩაშენებული ბრაუზერი):
// მაშინ ძველი გზით ვცდით. აბრუნებს true-ს მხოლოდ მაშინ, როცა ნამდვილად დაკოპირდა.
export async function copyText(text) {
  try { await navigator.clipboard.writeText(text); return true; } catch { /* ქვემოთ ძველი გზა */ }
  const ta = document.createElement('textarea');
  ta.value = text;
  ta.setAttribute('readonly', '');
  ta.style.cssText = 'position:fixed;top:0;left:0;opacity:0';
  document.body.append(ta);
  ta.select();
  let ok = false;
  try { ok = document.execCommand('copy'); } catch { ok = false; }
  ta.remove();
  return ok;
}
