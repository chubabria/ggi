// ატვირთული ფოტოს ავტომატური შემოწმება (supabase/functions/check-media): true = აკრძალულია და ფაილი უკვე წაშლილია.
// ვერ შემოწმდა (ფუნქცია არ პასუხობს) = false: მაშინ ბაზა წყვეტს და ჩართულ ფილტრზე შეუმოწმებელ ფაილს არ იღებს („not checked“).
import { supabase } from './supabase.js';

export async function isBlocked(bucket, name) {
  try {
    const { data } = await supabase.functions.invoke('check-media', { body: { bucket, name } });
    return data?.result === 'blocked';
  } catch { return false; }
}
