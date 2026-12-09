// აგენტების პარამეტრების წამოღება ბაზიდან (გუნდის გვერდზე შენახული) და ფაილთან შერწყმა. სუფთა ფუნქციები.
// წესები და ზღვრები ერთ ადგილასაა: src/lib/agent-settings.js.
import { clean, changes, mergeConfig } from '../../src/lib/agent-settings.js';

// .env ფაილის ტექსტი → { სახელი: მნიშვნელობა }. კომენტარები და ცარიელი სტრიქონები იკარგება.
export function parseEnv(text) {
  const out = {};
  for (const raw of String(text ?? '').split(/\r?\n/)) {
    const m = raw.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/);
    if (m && !raw.trim().startsWith('#')) out[m[1]] = m[2].replace(/^(['"])(.*)\1$/, '$2');
  }
  return out;
}

// მოთხოვნა საჯარო გასაღებით. null, თუ Supabase გამართული არ არის ან მისამართი არასწორია.
export function settingsRequest(env = {}) {
  const base = String(env.SUPABASE_URL || env.PUBLIC_SUPABASE_URL || '').trim().replace(/\/+$/, '');
  const key = String(env.SUPABASE_ANON_KEY || env.PUBLIC_SUPABASE_ANON_KEY || '').trim();
  if (!key || !/^https:\/\/[a-z0-9.-]+$/i.test(base)) return null;
  return {
    url: `${base}/rest/v1/rpc/agent_settings`,
    init: { method: 'POST', headers: { apikey: key, authorization: `Bearer ${key}`, 'content-type': 'application/json' }, body: '{}' },
  };
}

// ბაზის პასუხი ({ settings, updated_at } ან null) ფაილის პარამეტრებზე.
// აბრუნებს { config, changed, note }. ბაზიდან მოსული მონაცემია და არა ბრძანება: გადის იმავე შემოწმებას, რასაც ფორმა.
// თუ რამე არ ემთხვევა წესებს, ფაილი უცვლელი რჩება.
export function applyRemote(fileConfig, response) {
  if (response == null || response.settings == null) return { config: fileConfig, changed: [], note: 'საიტიდან პარამეტრები ჯერ არავის შეუნახავს: რჩება ფაილი.' };
  const res = clean(response.settings);
  if (res.error) return { config: fileConfig, changed: [], note: `ბაზის პარამეტრები წესებს არ ემთხვევა (${res.error}): რჩება ფაილი.`, bad: true };
  const config = mergeConfig(fileConfig, res.settings);
  return { config, changed: changes(fileConfig, config), note: `საიტზე შენახულია ${String(response.updated_at || '').slice(0, 10)}.` };
}
