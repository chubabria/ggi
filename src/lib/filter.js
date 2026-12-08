// კატალოგების ფილტრი (თამაშები, სტუდიები, ვაკანსიები). სუფთა ფუნქციები: ბრაუზერშიც მუშაობს და ტესტებშიც.
// facets: { price: ['free'], platform: ['Windows', 'Linux'] } — რა თვისებები აქვს ჩანაწერს.
// state:  { price: ['free'], platform: ['Windows'] }          — რა აირჩია მომხმარებელმა.
// ჯგუფის შიგნით „ან“ (Windows ან Linux), ჯგუფებს შორის „და“ (უფასო და Windows).
export function matches(facets, state) {
  return Object.entries(state).every(([key, wanted]) => {
    if (!wanted || !wanted.length) return true;
    const have = facets[key] || [];
    return wanted.some((v) => have.includes(v));
  });
}

// მისამართის ?price=free&platform=Windows,Linux → state. უცნობ ჯგუფებსა და მნიშვნელობებს აგდებს.
export function parseState(search, groups) {
  const params = new URLSearchParams(search);
  const state = {};
  for (const g of groups) {
    const allowed = new Set(g.options.map((o) => o.value));
    const picked = (params.get(g.key) || '').split(',').filter((v) => allowed.has(v));
    if (picked.length) state[g.key] = [...new Set(picked)];
  }
  return state;
}

export function toSearch(state) {
  const params = new URLSearchParams();
  for (const [key, values] of Object.entries(state)) if (values?.length) params.set(key, values.join(','));
  const s = params.toString().replace(/%2C/g, ',');
  return s ? `?${s}` : '';
}

export function toggle(state, key, value) {
  const cur = state[key] || [];
  const next = cur.includes(value) ? cur.filter((v) => v !== value) : [...cur, value];
  const out = { ...state, [key]: next };
  if (!next.length) delete out[key];
  return out;
}

export const activeCount = (state) => Object.values(state).reduce((n, v) => n + (v?.length || 0), 0);

// ჯგუფის ვარიანტები რეალური მონაცემებიდან: მხოლოდ ის, რაც ერთ ჩანაწერს მაინც აქვს, რაოდენობით.
export function optionsFrom(items, key, labels = {}) {
  const counts = new Map();
  for (const it of items) for (const v of it.facets[key] || []) counts.set(v, (counts.get(v) || 0) + 1);
  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1] || String(a[0]).localeCompare(String(b[0])))
    .map(([value, count]) => ({ value, label: labels[value] || value, count }));
}
