// მკვლევარი: რა უნდა ეწეროს დასკვნას (agents/research/dossiers.json) და როგორ მოწმდება. სუფთა ფუნქციები.
import { hasQuote, isUrl } from './candidates.mjs';
import { groupRejected } from '../../src/lib/game-rules.js';
import { channelOk, letterProblems, CHANNELS } from '../../src/lib/studio-letters.js';
import { rejectedForGood } from './watch.mjs';

export const VERDICTS = ['no', 'likely_no', 'unclear', 'likely_yes', 'yes'];

// რაზე არის კვლევა საჭირო: საბოლოოდ უარყოფილი, დაუბრუნებელი თამაშების ჯგუფები.
export function blockedGroups(rejected, returned = []) {
  const final = new Set(rejectedForGood(rejected, returned));
  return groupRejected(rejected.filter((r) => final.has(r.key)));
}
// დასკვნა ძველდება, თუ ჯგუფს თამაში დაემატა: წერილში რიცხვი და სია აღარ ემთხვევა.
export function researchTodo(groups, dossiers) {
  return groups.filter((g) => {
    const d = dossiers.find((x) => x.id === g.id);
    return !d || g.games.some((x) => !d.games.includes(x.key));
  });
}

// დასკვნის ფორმა. group: groupRejected-ის ჩანაწერი.
export function draftProblems(d, group) {
  if (!d || typeof d !== 'object') return ['ფაილი JSON ობიექტი არ არის'];
  const p = [];
  const text = (k, min, max) => { const v = String(d[k] ?? '').trim(); if (v.length < min || v.length > max) p.push(`${k}: ${min}-${max} სიმბოლო`); if (/!/.test(v)) p.push(`${k}: ძახილის ნიშნის გარეშე`); };
  if (!VERDICTS.includes(d.verdict)) p.push(`verdict: ${VERDICTS.join(' | ')}`);
  text('title', 10, 90);
  text('finding', 40, 600);
  const sources = Array.isArray(d.sources) ? d.sources : [];
  if (sources.length < 2 || sources.length > 8) p.push('sources: 2-დან 8-მდე გვერდი');
  for (const s of sources) if (!isUrl(s?.url) || !String(s?.label ?? '').trim() || String(s?.quote ?? '').trim().length < 6) p.push(`source: სჭირდება label, url და quote (გვერდიდან ამოღებული ტექსტი): ${s?.url ?? '?'}`);
  const channels = Array.isArray(d.channels) ? d.channels : [];
  if (!channels.length) p.push('channels: მინიმუმ ერთი არხი, სადაც სტუდიას მიეწერება');
  for (const c of channels) {
    if (!channelOk(c)) p.push(`channel: ${c?.kind ?? '?'} → ${c?.value ?? '?'} (ტიპები: ${Object.keys(CHANNELS).join(', ')}; ბმული https და იმავე საიტზე)`);
    if (!isUrl(c?.source)) p.push(`channel ${c?.kind ?? '?'}: source, ანუ გვერდი, სადაც სტუდიამ ეს საკონტაქტო თვითონ დაწერა`);
  }
  if (new Set(channels.map((c) => c?.kind)).size !== channels.length) p.push('channels: თითო ტიპი ერთხელ');
  p.push(...letterProblems(d.letter));
  const body = String(d.letter?.body ?? '');
  if (group && !body.includes(group.developer)) p.push(`წერილში უნდა ეწეროს სახელი, რომლითაც თამაშები მაღაზიაშია: ${group.developer}`);
  if (/https?:\/\/|www\.|@/.test(body)) p.push('წერილში სხვა ბმული ან მისამართი არ უნდა იყოს, მხოლოდ {link}');
  if (/დიდი ალბათობით|ვეჭვობთ|suspect/i.test(body)) p.push('წერილი კითხვაა: ჩვენს ვარაუდს სტუდიას არ ვწერთ');
  return p;
}

// მტკიცებულება. pages: Map(url → ტექსტი; Steam-ის თამაშზე appdetails). studioLinks: სტუდიის ფაილის ბმულები.
const bare = (u) => String(u).toLowerCase().replace(/^https?:\/\/(www\.)?/, '').replace(/[/?#]+$/, '');
export function evidenceProblems(d, pages, studioLinks = []) {
  const p = [];
  for (const s of d.sources ?? []) {
    const t = pages.get(s.url);
    if (!t) p.push(`წყარო არ იხსნება: ${s.url}`);
    else if (!hasQuote(t, s.quote)) p.push(`ციტატა გვერდზე არ არის: „${s.quote}“ ← ${s.url}`);
  }
  for (const c of d.channels ?? []) {
    if (c.kind !== 'email' && studioLinks.some((l) => bare(l) === bare(c.value))) continue; // უკვე გადამოწმებულია სტუდიის ფაილში
    const t = pages.get(c.source);
    if (!t) p.push(`არხის წყარო არ იხსნება: ${c.source}`);
    else if (!(c.kind === 'email' ? t.toLowerCase().includes(c.value.toLowerCase()) : t.toLowerCase().includes(bare(c.value)))) p.push(`${c.kind}: „${c.value}“ ამ გვერდზე არ წერია: ${c.source}`);
  }
  return p;
}

// შესანახი ჩანაწერი: მხოლოდ ნაცნობი ველები.
export function toDossier(d, group, date) {
  return {
    id: group.id, studio: group.studio, developer: group.developer, date, verdict: d.verdict, title: d.title.trim(), finding: d.finding.trim(),
    sources: d.sources.map(({ label, url, quote }) => ({ label, url, quote })),
    channels: Object.keys(CHANNELS).flatMap((k) => d.channels.filter((c) => c.kind === k)).map(({ kind, value, source }) => ({ kind, value, source })),
    letter: { lang: d.letter.lang, subject: d.letter.subject.trim(), body: d.letter.body.trim() },
    games: group.games.map((g) => g.key),
  };
}
