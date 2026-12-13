import { createClient } from '@supabase/supabase-js';
import { parseProviders } from './providers.js';

const u = import.meta.env.PUBLIC_SUPABASE_URL;
const k = import.meta.env.PUBLIC_SUPABASE_ANON_KEY;

// null, სანამ .env-ში Supabase-ის მონაცემები არ არის: საიტი მაინც მუშაობს, ოღონდ ანგარიშების გარეშე.
export const supabase = u && k ? createClient(u, k) : null;
// საჯარო ფაილების ბმულებისთვის (Storage).
export const supabaseUrl = u || '';

export const providers = parseProviders(import.meta.env.PUBLIC_AUTH_PROVIDERS);

export async function currentUser() {
  if (!supabase) return null;
  const { data } = await supabase.auth.getSession();
  return data.session?.user || null;
}
