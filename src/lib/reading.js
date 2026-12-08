// რამდენი წამი უნდა გაატაროს მკითხველმა სტატიაზე, რომ „წაკითხულად“ ჩაითვალოს:
// ნორმალური კითხვის დროის დაახლოებით მესამედი (წუთში 200 სიტყვა), არანაკლებ 8 და არაუმეტეს 45 წამისა.
export function readSeconds(text) {
  const words = String(text || '').trim().split(/\s+/).filter(Boolean).length;
  return Math.round(Math.min(45, Math.max(8, (words / 200) * 60 / 3)));
}
