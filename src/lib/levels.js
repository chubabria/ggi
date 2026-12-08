// ქულები, დონეები და ბეჯები. ქულების ფორმულა იგივეა, რაც supabase/schema.sql-ის profile_stats ხედში.
export const POINTS = {
  review: 5, helpful: 3,
  // დადასტურებული „მაქვს ეს თამაში“ (ამტკიცებს მოდერატორი).
  claim: 15,
  // მოწვეული მეგობარი, რომელიც ჩაერთო (გამოაქვეყნა რევიუ ან დაუდასტურდა თამაში). იგივეა supabase/migrations/005_invites.sql-ში.
  invite: 10,
  // ტესტის ანგარიში, რომელიც გუნდმა სასარგებლოდ მონიშნა. იგივეა supabase/migrations/007_playtests.sql-ში.
  test: 15,
  // პოსტი: გამოქვეყნებაზე ქულა არ არის; ავტორს like ქულა ყოველ „მომწონს“-ზე, ერთ პოსტზე მაქსიმუმ likeCap.
  // იგივეა supabase/migrations/008_posts.sql-ში.
  like: 1, likeCap: 20,
  // აქტივობა: ერთი რამ ერთხელ ითვლება, დღეში ჯამში მაქსიმუმ dailyCap. იგივეა supabase/migrations/003_activity.sql-ში.
  watch: 2, read: 1, store: 1, visit: 1, dailyCap: 6,
};

export const LEVELS = [
  { min: 0, name: 'ახალბედა' },
  { min: 25, name: 'მოთამაშე' },
  { min: 75, name: 'მიმომხილველი' },
  { min: 150, name: 'მცოდნე' },
  { min: 300, name: 'ვეტერანი' },
  { min: 600, name: 'ოსტატი' },
  { min: 1200, name: 'ლეგენდა' },
];

export function levelFor(points) {
  let i = 0;
  LEVELS.forEach((l, idx) => { if (points >= l.min) i = idx; });
  const next = LEVELS[i + 1] || null;
  return { index: i + 1, name: LEVELS[i].name, next, toNext: next ? next.min - points : 0 };
}

export const BADGES = {
  first_review: { name: 'პირველი რევიუ', text: 'დაწერა პირველი რევიუ' },
  tester: { name: 'ტესტერი', text: 'გატესტა ქართული თამაში და სასარგებლო ანგარიში დაწერა' },
  contributor: { name: 'კონტრიბუტორი', text: 'დაამატა ან გაასწორა კატალოგის ჩანაწერი' },
  guide: { name: 'მეგზური', text: 'დაწერა გზამკვლევი' },
  donor: { name: 'მხარდამჭერი', text: 'მხარი დაუჭირა GGI-ს მიზანს' },
  founder: { name: 'დამფუძნებელი წევრი', text: 'შემოუერთდა გაშვების პირველ დღეებში' },
};
