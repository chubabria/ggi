// ბმულები BASE_PATH-ის გათვალისწინებით (GitHub Pages-ის ქვესაქაღალდე ან საკუთარი დომენი).
export const base = import.meta.env.BASE_URL.replace(/\/$/, '');
export const url = (p) => base + p;
// სურათი: საიტის საკუთარი ფაილი (/img/...) ან გარე მისამართი (მაღაზიის ყდა).
export const asset = (p) => (/^https?:\/\//.test(p) ? p : base + p);
