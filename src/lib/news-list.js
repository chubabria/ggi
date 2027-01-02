// გუნდის გვერდი → „გამოწერები“: ბმულები მისამართების სიაზე და ვინ გამოიწერა (მიგრაცია 030). სუფთა ფუნქციები.
export const LIST_MAX = 200;
export const LINK_STATE = {
  new: 'ბმული მზადაა', subscribed: 'უკვე გამოწერილია', left: 'გააუქმა, აღარ მისწერო', bad: 'მისამართი არასწორია', repeat: 'სიაში მეორდება',
};
const LANG = { ka: 'ქართული', en: 'ინგლისური' };

// ჩასმული ტექსტი → მისამართები: ხაზით, მძიმით, წერტილ-მძიმით ან გამოტოვებით გაყოფილი; „სახელი <მისამართი>“-დან მხოლოდ მისამართი.
export function parseEmails(text) {
  return String(text || '').split(/[\s,;]+/).map((s) => s.replace(/^[<("']+|[>)"'.]+$/g, '').replace(/^mailto:/i, '').toLowerCase()).filter((s) => s.includes('@'));
}

// გასაღები #-ის მერეა: მისამართი ბმულშია და # ნაწილი სერვერამდე და ანალიტიკამდე არ მიდის.
export const newsLink = (origin, token, lang) => `${String(origin).replace(/\/+$/, '')}${lang === 'ka' ? '' : '/en'}/subscribe/#t=${token}`;
export const readToken = (hash) => /^#t=([A-Za-z0-9_-]{12,}[.][0-9a-f]{32})$/.exec(String(hash || ''))?.[1] || '';

export const linkRows = (links, origin, lang) => links.map((l) => ({ email: l.email, state: l.state, stateText: LINK_STATE[l.state] || l.state, link: l.token ? newsLink(origin, l.token, lang) : '' }));
export function linkSummary(rows) {
  const n = (s) => rows.filter((r) => r.state === s).length;
  return [`ბმული: ${n('new')}`, ...['subscribed', 'left', 'repeat', 'bad'].filter(n).map((s) => `${LINK_STATE[s].toLowerCase()}: ${n(s)}`)].join(' · ');
}

// ცხრილში ფორმულად რომ არ გაეშვას: = + - @ ტაბი და ახალი ხაზი დასაწყისში.
const cell = (v) => { const s = String(v ?? ''); return `"${(/^[=+\-@\t\r]/.test(s) ? `'${s}` : s).replace(/"/g, '""')}"`; };
// BOM: Excel-მა ქართული სწორად რომ წაიკითხოს.
export const toCsv = (head, rows) => `\ufeff${[head, ...rows].map((r) => r.map(cell).join(',')).join('\r\n')}\r\n`;
export const linksCsv = (rows) => toCsv(['email', 'state', 'link'], rows.map((r) => [r.email, r.state, r.link]));
export const linksText = (rows) => rows.filter((r) => r.link).map((r) => `${r.email}\t${r.link}`).join('\n');
export const consentsCsv = (list) => toCsv(['email', 'topic', 'language', 'subscribed_at', 'unsubscribed_at', 'sentence'],
  list.map((c) => [c.email, c.topic, c.lang, c.consented_at, c.withdrawn_at || '', c.sentence]));

export const activeEmails = (list, topic = 'news') => list.filter((c) => c.topic === topic && !c.withdrawn_at).map((c) => c.email);
export function consentRow(c, day) {
  return {
    email: c.email, active: !c.withdrawn_at, stateText: c.withdrawn_at ? 'გააუქმა' : 'გამოწერილია',
    meta: [c.title, LANG[c.lang] || c.lang, `გამოიწერა ${day(c.consented_at)}`, c.withdrawn_at && `გააუქმა ${day(c.withdrawn_at)}`].filter(Boolean).join(' · '),
    sentence: c.sentence,
  };
}
