// შემთხვევითი საჩვენებელი სახელი (პროფილის ფორმის 🎲 ღილაკი). სახელს ბაზა არჩევს (roll_name,
// supabase/migrations/019_random_names.sql, 025_name_lang.sql): სიტყვების სია, დეველოპერის სტატუსი და სახელის
// ენა (წევრის profiles.lang: „Brave Gamer“ ან „მამაცი მოთამაშე“) იქ არის. აქ მხოლოდ პასუხის შემოწმებაა.
// ბაზა არაფერს ინახავს: სახელი ველში ჩაჯდება და ინახება ჩვეულებრივი „შენახვა“-თი.

// პასუხი გამოსადეგია, თუ ცარიელი არ არის და საჩვენებელი სახელის ზღვარში (40 სიმბოლო) ეტევა.
export function cleanName(v) {
  if (typeof v !== 'string') return null;
  const s = v.trim().replace(/\s+/g, ' ');
  return s && [...s].length <= 40 ? s : null;
}

// აბრუნებს { name } ან { error: true }. client = supabase (ან ტესტში ყალბი, rpc მეთოდით).
export async function rollName(client) {
  try {
    const { data, error } = await client.rpc('roll_name');
    const name = error ? null : cleanName(data);
    return name ? { name } : { error: true };
  } catch {
    return { error: true };
  }
}
