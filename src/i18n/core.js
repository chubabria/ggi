// ლექსიკონიდან ტექსტის აღება: ერთი ფუნქცია სერვერზეც (აწყობა) და ბრაუზერშიც. ლექსიკონს აქ არ ვტვირთავთ:
// გამომძახებელი აწვდის (სერვერზე src/i18n/index.js, ბრაუზერში გვერდში ჩადებული ნაწილი, src/i18n/client.js).
//
// ლექსიკონის მნიშვნელობა:
//   'მთლიანი წინადადება {name}-ით'          ცვლადები ფიგურულ ფრჩხილებში
//   { one: '{n} point', other: '{n} points' } მრავლობითი ფორმები Intl.PluralRules-ის სახელებით (zero/one/two/few/many/other)
// ქართულს მრავლობითი არ სჭირდება (რიცხვის შემდეგ არსებითი სახელი მხოლობითშია), ამიტომ ქართულში უბრალო ტექსტია.

const plural = (lang, n) => {
  if (lang === 'ka') return 'other';
  try { return new Intl.PluralRules(lang).select(n); } catch { return n === 1 ? 'one' : 'other'; }
};

export function format(value, lang, vars = {}) {
  let text = value;
  if (text && typeof text === 'object') {
    const n = Number(vars.n);
    text = text[plural(lang, Number.isFinite(n) ? n : 0)] ?? text.other;
  }
  if (typeof text !== 'string') return null;
  return text.replace(/\{(\w+)\}/g, (m, k) => (Object.hasOwn(vars, k) && vars[k] != null ? String(vars[k]) : m));
}

// მონაცემის ველი ენის მიხედვით: ქართული ძირითადი ველია (summary), სხვა ენა სუფიქსით (summaryEn).
// თარგმანი თუ არ არის, ძირითადი ველი რჩება (ის ორიგინალის ენაზეა და ასე უნდა ჩანდეს).
export function localized(obj, field, lang) {
  if (!obj) return undefined;
  if (lang && lang !== 'ka') {
    const v = obj[`${field}${lang[0].toUpperCase()}${lang.slice(1)}`];
    if (typeof v === 'string' && v.trim()) return v;
  }
  return obj[field];
}

// dict = { key: value }. აკლია → თვითონ გასაღები (ეკრანზე შესამჩნევია; ტესტები ორივე ლექსიკონის სისრულეს ამოწმებს).
export function translate(dict, lang, key, vars) {
  const v = dict && Object.hasOwn(dict, key) ? format(dict[key], lang, vars) : null;
  return v ?? key;
}
