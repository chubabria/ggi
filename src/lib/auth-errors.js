// შესვლის შეცდომები, რომლებსაც მომხმარებელი ხედავს: ბმულის გაგზავნა და მეილიდან დაბრუნება.

// მეილის ბმული ვერ გამოდგა: Supabase უკან აბრუნებს მისამართით …#error=access_denied&error_code=otp_expired&…
// (ზოგ ნაკადში იგივე ?-ის შემდეგაა). საიტის შიგნით გადამისამართებისას ამას ?e=link-ით ვატარებთ.
export function authError(loc) {
  const read = (text) => new URLSearchParams(String(text || '').replace(/^[#?]/, ''));
  const hash = read(loc?.hash); const search = read(loc?.search);
  return Boolean(hash.get('error_code') || hash.get('error') || search.get('error_code') || search.get('error') || search.get('e') === 'link');
}

// ბმულის გაგზავნის შეცდომა. 429 = ლიმიტი (იმავე მისამართზე წუთში ერთი ბმული, ან ბევრი მოთხოვნა ერთად):
// აქ „შეამოწმე მისამართი“ შეცდომაში შეიყვანდა, რადგან მისამართი სწორია.
export function otpErrorText(error) {
  if (!error) return '';
  return error.status === 429
    ? 'ბმული ვერ გაიგზავნა: ცოტა ხნის წინ უკვე გამოგიგზავნეთ ან ბევრი მოთხოვნაა. დაელოდე ერთი წუთი და სცადე თავიდან.'
    : 'ბმული ვერ გაიგზავნა. შეამოწმე მისამართი და სცადე ცოტა ხანში.';
}

export const otpMessage = (error) => otpErrorText(error) || 'ბმული გამოგზავნილია. შეამოწმე ელფოსტა. თუ არ ჩანს, ნახე სპამის საქაღალდეც.';
