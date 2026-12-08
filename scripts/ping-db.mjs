// დღეში ერთხელ ეშვება (.github/workflows/notify.yml), რომ Supabase-ის უფასო პროექტი უმოქმედობით არ გაჩერდეს.
// სჭირდება SUPABASE_URL და SUPABASE_ANON_KEY (ორივე საჯარო მნიშვნელობაა). მათ გარეშე უბრალოდ გამოტოვებს.
// თუ ბაზა არ პასუხობს (მაგ. უკვე გაჩერებულია), სამუშაო წითლდება და GitHub შეტყობინებას გიგზავნის.
import { pingRequest } from './lib/ping.mjs';

const req = pingRequest(process.env);
if (!req) {
  console.log('Supabase გამართული არ არის: გამოტოვებულია.');
} else {
  try {
    const res = await fetch(req.url, { headers: req.headers, signal: AbortSignal.timeout(20000) });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    console.log('ბაზა პასუხობს.');
  } catch (e) {
    console.error(`::error::ბაზა არ პასუხობს (${e.message}). შეამოწმე Supabase-ის პანელში, ხომ არ გაჩერდა პროექტი.`);
    process.exit(1);
  }
}
