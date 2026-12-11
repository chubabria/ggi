// კატალოგის სიების ვარიანტები (თამაშების გვერდის პლატფორმა, ჟანრი, დეველოპერი). სუფთა ფუნქცია: ბრაუზერის გარეშე იტესტება.
// facets: { price: ['free'], platform: ['Windows', 'Linux'] } — რა თვისებები აქვს ჩანაწერს (src/lib/facets.js).
// ფილტრის ლოგიკა გვერდების მიხედვითაა: src/lib/catalog.js (თამაშები), src/lib/job-board.js (ვაკანსიები).

// ჯგუფის ვარიანტები რეალური მონაცემებიდან: მხოლოდ ის, რაც ერთ ჩანაწერს მაინც აქვს, რაოდენობით.
export function optionsFrom(items, key, labels = {}) {
  const counts = new Map();
  for (const it of items) for (const v of it.facets[key] || []) counts.set(v, (counts.get(v) || 0) + 1);
  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1] || String(a[0]).localeCompare(String(b[0])))
    .map(([value, count]) => ({ value, label: labels[value] || value, count }));
}
