// ბაზის „გაღვიძება“: Supabase-ის უფასო პროექტი ჩერდება, თუ დაახლოებით ერთი კვირა მოთხოვნა არ მისვლია.
// დღეში ერთი მსუბუქი წაკითხვა (ერთი რევიუს id, საჯარო გასაღებით) მას აქტიურს ტოვებს.
// აბრუნებს null-ს, თუ Supabase გამართული არ არის ან მისამართი არასწორია.
export function pingRequest(env = {}) {
  const base = String(env.SUPABASE_URL || '').trim().replace(/\/+$/, '');
  const key = String(env.SUPABASE_ANON_KEY || '').trim();
  if (!key || !/^https:\/\/[a-z0-9.-]+$/i.test(base)) return null;
  return { url: `${base}/rest/v1/review_feed?select=id&limit=1`, headers: { apikey: key, authorization: `Bearer ${key}` } };
}
