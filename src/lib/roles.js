// როლები საიტზე. წესები იგივეა, რაც ბაზაში (supabase/migrations/002_roles.sql); ბოლო სიტყვა ბაზისაა,
// აქ მხოლოდ იმას ვწყვეტთ, რომელი ღილაკი ჩანდეს.
import { describeSettingsLog } from './agent-settings.js';
import { reasonText } from './game-rules.js';

export const ROLE_RANK = { user: 0, moderator: 1, admin: 2, super_admin: 3 };
export const ROLE_NAMES = { user: 'მომხმარებელი', moderator: 'მოდერატორი', admin: 'ადმინი', super_admin: 'სუპერ ადმინი' };

// საკუთარ განაცხადს (დეველოპერის მოთხოვნა, ბარათი, გამომცემელი, pitch) წყვეტს მხოლოდ სუპერ ადმინი; დანარჩენ გუნდს
// ის სხვასთან მიდის (020_admin_self_approve.sql). საკუთარი როლი, ქულა და ბეჯი ყველასთვის აკრძალულია.
export const canDecideOwn = (rank) => rank >= ROLE_RANK.super_admin;
export const SELF_OK = 'საკუთარი განაცხადია. სუპერ ადმინი თვითონ წყვეტს; ჟურნალში ცალკე აღინიშნება.';

// რომელ როლებზე შეუძლია გადაყვანა myRank საფეხურის მქონეს იმ ადამიანისა, ვისი როლიცაა targetRole.
// ადმინი (2): მომხმარებელი ↔ მოდერატორი. სუპერ ადმინი (3): პლუს ადმინი. შენს ტოლს ან ზემდგომს ვერ ეხები.
export function assignableRoles(myRank, targetRole) {
  if (!(myRank >= 2) || !(targetRole in ROLE_RANK) || ROLE_RANK[targetRole] >= myRank) return [];
  return ['user', 'moderator', 'admin'].filter((r) => ROLE_RANK[r] < myRank);
}

export const ACTION_NAMES = {
  review_hide: 'დამალა რევიუ', review_restore: 'დააბრუნა რევიუ', points: 'ქულა', badge_give: 'მისცა ბეჯი', badge_take: 'წაართვა ბეჯი', role: 'შეცვალა როლი',
  claim_approve: 'დაუდასტურა თამაში', claim_reject: 'უარყო თამაშის განაცხადი',
  reward_create: 'დაამატა ჯილდო', reward_codes: 'დაამატა გასაღებები', reward_draw: 'ჩაატარა გათამაშება', reward_end: 'დახურა ჯილდო',
  playtest_open: 'გახსნა ტესტი', playtest_edit: 'შეასწორა ტესტი', playtest_close: 'დახურა ტესტი',
  report_useful: 'ჩათვალა სასარგებლოდ ანგარიში', report_reject: 'უარყო ანგარიში',
  post_hide: 'დამალა პოსტი', post_restore: 'დააბრუნა პოსტი', comment_hide: 'დამალა კომენტარი', comment_restore: 'დააბრუნა კომენტარი',
  flags_dismiss: 'დახურა შეტყობინებები',
  event_approve: 'გამოაქვეყნა ივენთი', event_reject: 'უარყო ივენთი', event_hide: 'დამალა ივენთი', event_restore: 'დააბრუნა ივენთი',
  doc_remove: 'მოხსნა დოკუმენტი', media_remove: 'მოხსნა სურათი კომენტარიდან', post_media_remove: 'მოხსნა ფოტოები პოსტიდან',
  agents_settings: 'შეცვალა პარამეტრები',
  studio_approve: 'დაუმტკიცა სტუდია', studio_reject: 'უარყო სტუდიის მოთხოვნა', studio_revoke: 'გაუუქმა სტუდიის მართვა', catalog_sync: 'განაახლა ბაზაში',
  card_approve: 'დაუმტკიცა თამაშის ბარათი', card_reject: 'უარყო თამაშის ბარათი',
  event_media_remove: 'მოხსნა ივენთის სურათი', slide_add: 'დაამატა სლაიდი მთავარ გვერდზე', slide_remove: 'მოხსნა სლაიდი მთავარი გვერდიდან',
  publisher_approve: 'დაამტკიცა გამომცემელი', publisher_reject: 'უარყო გამომცემლის განაცხადი', publisher_suspend: 'შეაჩერა გამომცემელი',
  publisher_invite: 'შექმნა პირადი ბმული', publisher_invite_cancel: 'გააუქმა პირადი ბმული', publisher_join: 'გამომცემელი ბმულით შემოვიდა', publisher_invite_mode: 'შეცვალა, როგორ შემოდიან გამომცემლები',
  publisher_edit: 'შეცვალა გამომცემლის მონაცემები', publisher_pause: 'დააპაუზა გამომცემელი', publisher_resume: 'გააგრძელა გამომცემელი',
  publisher_unsubscribe: 'გამომცემელმა გააუქმა მეილი', publisher_subscribe: 'გამომცემელმა ჩართო მეილი',
  game_block: 'დაბლოკა თამაში', game_unblock: 'დააბრუნა კატალოგში', game_return: 'დააბრუნა აგენტთან', game_return_undo: 'გააუქმა დაბრუნება',
  letter_send: 'გაუგზავნა კითხვა სტუდიას',
  pitch_approve: 'დაამტკიცა pitch', pitch_return: 'დააბრუნა pitch', pitch_withdraw: 'ამოიღო pitch',
};
const SLIDE_KINDS = { news: 'სიახლე', game: 'თამაში', event: 'ივენთი', post: 'პოსტი' }; // იგივეა, რაც src/lib/slides.js-ში
const REWARD_KINDS = { claim: 'ვინც მოასწრებს', raffle: 'გათამაშება' }; // იგივეა, რაც src/lib/rewards.js-ში

// ვისზე ან რაზეა ჩანაწერი, როცა ის წევრს არ ეხება (ჯილდო, ტესტი). null = ეხება წევრს (target_user).
export function logSubject(entry) {
  const a = String(entry?.action ?? '');
  if (a.startsWith('reward_')) return entry.detail?.reward || 'ჯილდო';
  if (a.startsWith('playtest_')) return entry.detail?.game || 'ტესტი';
  if (a === 'flags_dismiss') return entry.detail?.comment ? 'კომენტარზე' : 'პოსტზე';
  if (a === 'agents_settings') return 'აგენტები';
  if (a === 'catalog_sync') return 'თამაშების სია';
  if (a.startsWith('event_') || a === 'doc_remove') return entry.detail?.title || 'ივენთი';
  if (a.startsWith('game_')) return entry.detail?.game || (entry.detail?.n > 1 ? `${entry.detail.n} თამაში` : 'თამაში');
  if (a === 'letter_send') return entry.detail?.game || 'სტუდია';
  if (a.startsWith('slide_')) return entry.detail?.label || 'სლაიდი';
  if (a.startsWith('publisher_') && entry.target_user == null) return entry.detail?.name || 'გამომცემელი';
  if (a.startsWith('pitch_') && entry.target_user == null) return entry.detail?.game || 'pitch';
  return null;
}

// ჟურნალის ჩანაწერის დეტალი ერთ სტრიქონად. უცნობ მნიშვნელობას ისე აჩვენებს, როგორც არის.
// detail.self: სუპერ ადმინმა საკუთარი განაცხადი გადაწყვიტა (020_admin_self_approve.sql) — ჟურნალში ცალკე ჩანს.
export function describeLog(entry, opts = {}) {
  return describeDetail(entry, opts) + (entry?.detail?.self === true ? SELF_NOTE : '');
}
export const SELF_NOTE = ' — საკუთარი განაცხადი';
function describeDetail(entry, { roles = ROLE_NAMES, badges = {}, studios = {} } = {}) {
  const d = entry?.detail || {};
  switch (entry?.action) {
    case 'review_hide': return d.reason ? ` — მიზეზი: ${d.reason}` : '';
    case 'points': return ` — ${d.points > 0 ? '+' : ''}${d.points}${d.reason ? ` (${d.reason})` : ''}`;
    case 'badge_give': case 'badge_take': return ` — ${badges[d.badge]?.name || d.badge}`;
    case 'claim_approve': case 'claim_reject': case 'report_useful': case 'report_reject': return d.game ? ` — ${d.game}` : '';
    case 'role': return ` — ${roles[d.from] || d.from} → ${roles[d.to] || d.to}`;
    case 'reward_create': return ` — ${REWARD_KINDS[d.kind] || d.kind}, ${d.quantity} ცალი`;
    case 'reward_codes': return ` — ${d.added} გასაღები`;
    case 'reward_draw': return ` — მონაწილე: ${d.entrants}, გამარჯვებული: ${d.winners}`;
    case 'reward_end': return ` — ${d.status === 'cancelled' ? 'გაუქმდა' : 'დასრულდა'}`;
    case 'post_hide': case 'post_restore': case 'post_media_remove': return `${d.title ? ` — „${d.title}“` : ''}${d.reason ? ` — მიზეზი: ${d.reason}` : ''}`;
    case 'comment_hide': case 'media_remove': return d.reason ? ` — მიზეზი: ${d.reason}` : '';
    case 'flags_dismiss': return d.count ? ` — ${d.count} შეტყობინება, ნაწერი რჩება` : '';
    case 'event_reject': case 'event_hide': return d.reason ? ` — მიზეზი: ${d.reason}` : '';
    case 'event_media_remove': return ` — ${d.what === 'cover' ? 'ყდა' : 'ფოტო'}${d.reason ? ` — მიზეზი: ${d.reason}` : ''}`;
    case 'slide_add': case 'slide_remove': return d.kind ? ` — ${SLIDE_KINDS[d.kind] || d.kind}` : '';
    case 'doc_remove': return `${d.label ? ` — „${d.label}“` : ''}${d.reason ? ` — მიზეზი: ${d.reason}` : ''}`;
    case 'agents_settings': return describeSettingsLog(d);
    // ტესტი დეველოპერმა მართა და არა გუნდმა.
    case 'playtest_open': case 'playtest_edit': case 'playtest_close': return d.by === 'dev' ? ' — თამაშის დეველოპერი' : '';
    case 'studio_approve': case 'studio_reject': case 'studio_revoke':
      return `${d.studio ? ` — ${(Object.hasOwn(studios, d.studio) && studios[d.studio]) || d.studio}` : ''}${d.reason ? ` — მიზეზი: ${d.reason}` : ''}`;
    case 'catalog_sync': return d.changed ? ` — ${d.changed} ცვლილება` : '';
    case 'card_approve': case 'card_reject':
      return `${d.name || d.game ? ` — ${d.name || d.game}` : ''}${d.kind === 'edit' ? ' (შესწორება)' : d.kind === 'new' ? ' (ახალი თამაში)' : ''}${d.reason ? ` — მიზეზი: ${d.reason}` : ''}`;
    case 'publisher_invite_mode': return d.auto ? ' — ბმულით შემოსული მაშინვე კატალოგშია' : ' — ბმულით შემოსულს გუნდი ამტკიცებს';
    case 'publisher_invite': case 'publisher_invite_cancel': return d.name ? ` — ${d.name}` : '';
    case 'publisher_join': return `${d.name ? ` — ${d.name}` : ''}${d.status === 'pending' ? ' — ელოდება დამტკიცებას' : ''}`;
    case 'publisher_approve': case 'publisher_reject': case 'publisher_suspend': case 'publisher_pause': case 'publisher_resume':
    case 'publisher_unsubscribe': case 'publisher_subscribe': case 'publisher_edit':
      return `${d.name ? ` — ${d.name}` : ''}${Array.isArray(d.fields) && d.fields.length ? ` (${d.fields.join(', ')})` : ''}`
        + `${d.until ? ` — ${d.until}-მდე` : ''}${d.by === 'email' ? ' — მეილის ბმულით' : d.by === 'owner' ? ' — თვითონ' : ''}${d.reason ? ` — მიზეზი: ${d.reason}` : ''}`;
    case 'game_block': return Array.isArray(d.reasons) && d.reasons.length ? ` — ${d.reasons.map(reasonText).join('; ')}` : '';
    case 'game_return': return d.developer ? ` — „${d.developer}“ სტუდიის სახელად დადასტურდა` : '';
    case 'letter_send': return `${d.developer ? ` — „${d.developer}“` : ''}${d.kind === 'reminder' ? ' (შეხსენება)' : ''}`;
    case 'pitch_approve': return `${d.game ? ` — ${d.game}` : ''}${Number.isInteger(d.count) ? `, გაეგზავნა ${d.count}` : ''}`;
    case 'pitch_return': case 'pitch_withdraw': return `${d.game ? ` — ${d.game}` : ''}${d.reason ? ` — მიზეზი: ${d.reason}` : ''}`;
    default: return '';
  }
}
