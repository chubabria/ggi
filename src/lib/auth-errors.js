// შესვლის შეცდომები, რომლებსაც მომხმარებელი ხედავს: ბმულის გაგზავნა და მეილიდან დაბრუნება.
import { KA } from '../i18n/ka-default.js';

// მეილის ბმული ვერ გამოდგა: Supabase უკან აბრუნებს მისამართით …#error=access_denied&error_code=otp_expired&…
// (ზოგ ნაკადში იგივე ?-ის შემდეგაა). საიტის შიგნით გადამისამართებისას ამას ?e=link-ით ვატარებთ.
export function authError(loc) {
  return authErrorKind(loc) !== null;
}

// რა ტიპის შეცდომაა: 'link' (მეილის ბმული ვადაგასული ან გამოყენებული), 'provider' (Google/Discord-მა შესვლა ვერ
// დაასრულა: მაგ. Discord-ის ანგარიშს დადასტურებული ელფოსტა არ აქვს, ან ადამიანმა ნებართვა არ მისცა) ან null.
// საიტის შიგნით გადამისამართებისას იგივე ?e=link / ?e=provider-ით გადადის.
export function authErrorKind(loc) {
  const read = (text) => new URLSearchParams(String(text || '').replace(/^[#?]/, ''));
  const hash = read(loc?.hash); const search = read(loc?.search);
  const e = search.get('e');
  if (e === 'link') return 'link';
  if (e === 'provider') return 'provider';
  const code = hash.get('error_code') || search.get('error_code') || '';
  const error = hash.get('error') || search.get('error') || '';
  if (!code && !error) return null;
  // მეილის ბმული: otp_expired, ან access_denied კოდის გარეშე. დანარჩენი (server_error, provider_email_needs_verification,
  // unexpected_failure, bad_oauth_callback…) გარე სერვისის შესვლაა.
  if (/^otp_/.test(code) || (error === 'access_denied' && !code)) return 'link';
  return 'provider';
}

// ბმულის გაგზავნის შეცდომა. 429 = ლიმიტი (იმავე მისამართზე წუთში ერთი ბმული, ან ბევრი მოთხოვნა ერთად):
// აქ „შეამოწმე მისამართი“ შეცდომაში შეიყვანდა, რადგან მისამართი სწორია.
// loc = { lang, t } (src/i18n); მის გარეშე ქართულია.
export function otpErrorText(error, loc = KA) {
  if (!error) return '';
  return error.status === 429 ? loc.t('otp.limit') : loc.t('otp.fail');
}

// გაგზავნის შედეგი: შეცდომა ან „ბმული გამოგზავნილია“. loc = { lang, t }; მის გარეშე ქართულია.
export const otpMessage = (error, loc = KA) => otpErrorText(error, loc) || loc.t('login.sent');
