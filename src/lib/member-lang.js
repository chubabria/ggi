// წევრის ენა (profiles.lang, 023): ამ ენაზე მოდის მეილები და შეტყობინებები. ორ ადგილას ინახება:
//   - profiles.lang — საიტის მეილის სკრიპტები კითხულობს (scripts/notify-subscribers.mjs, scripts/publisher-digest.mjs);
//   - auth-ის user_metadata.lang — Supabase-ის შესვლის მეილები (supabase/templates/*.html, .Data.lang).
// რეგისტრაცია მეილით: signInWithOtp-ის options.data = signUpData(გვერდის ენა) — ორივე ერთად იწერება (ბაზის ტრიგერი
// handle_new_user ენას user_metadata-დან იღებს). Google/Discord-ი მონაცემს ვერ ატარებს: ახალი ანგარიში, რომელიც
// ინგლისური გვერდიდან შევიდა, ენას შესვლისთანავე იღებს (adoptPageLang). პროფილზე არჩევა ორივეს ცვლის (saveMemberLang).
import { DEFAULT_LOCALE, isLocale } from '../i18n/routes.js';

// signInWithOtp-ის options.data: მხოლოდ ახალ ანგარიშზე იწერება (არსებულის user_metadata Supabase-ში არ იცვლება).
export const signUpData = (lang) => ({ lang: isLocale(lang) ? lang : DEFAULT_LOCALE });

// პროფილის არჩევანი: ჯერ ბაზა (მეილები), მერე auth-ის user_metadata (შესვლის მეილები). აბრუნებს { error }.
export async function saveMemberLang(supabase, lang) {
  if (!supabase || !isLocale(lang)) return { error: new Error('bad_lang') };
  const db = await supabase.rpc('set_my_lang', { p_lang: lang });
  if (db.error) return { error: db.error };
  const auth = await supabase.auth.updateUser({ data: { lang } });
  return { error: auth.error || null };
}

// რამდენ ხანს ითვლება ანგარიში „ახლად შექმნილად“ (Google/Discord-ის პირველი შესვლა).
export const FRESH_MS = 10 * 60 * 1000;

// რა ენა უნდა მიიღოს ამ წევრმა შესვლისთანავე, ან null. მხოლოდ ახალი ანგარიში, რომელსაც ენა ჯერ არ აქვს
// (user_metadata.lang ცარიელია: Google/Discord), და მხოლოდ არა-ნაგულისხმევ (ინგლისურ) გვერდზე: ქართული ისედაც ნაგულისხმევია.
export function adoptLang(user, pageLang, now = Date.now()) {
  if (!user || !isLocale(pageLang) || pageLang === DEFAULT_LOCALE) return null;
  if (user.user_metadata?.lang) return null;
  const made = Date.parse(user.created_at);
  if (!Number.isFinite(made) || now - made > FRESH_MS || made - now > 60 * 1000) return null;
  return pageLang;
}

// შესვლის გვერდზე და პროფილზე, სესიის აღმოჩენისას. აბრუნებს ენას, თუ შეინახა, თორემ null.
export async function adoptPageLang(supabase, user, pageLang, now = Date.now()) {
  const lang = adoptLang(user, pageLang, now);
  if (!lang) return null;
  const { error } = await saveMemberLang(supabase, lang);
  return error ? null : lang;
}
