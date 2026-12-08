// აქტიური რეკლამის არჩევა პოზიციისთვის. თარიღები ჩათვლით: from ≤ დღეს ≤ until.
export function pickAd(ads, position, today = new Date().toISOString().slice(0, 10)) {
  return ads.find((a) => a.position === position && (!a.from || a.from <= today) && (!a.until || a.until >= today)) || null;
}
