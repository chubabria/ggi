// როლები საიტზე. წესები იგივეა, რაც ბაზაში (supabase/migrations/002_roles.sql); ბოლო სიტყვა ბაზისაა,
// აქ მხოლოდ იმას ვწყვეტთ, რომელი ღილაკი ჩანდეს.
export const ROLE_RANK = { user: 0, moderator: 1, admin: 2, super_admin: 3 };
export const ROLE_NAMES = { user: 'მომხმარებელი', moderator: 'მოდერატორი', admin: 'ადმინი', super_admin: 'სუპერ ადმინი' };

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
};
const REWARD_KINDS = { claim: 'ვინც მოასწრებს', raffle: 'გათამაშება' }; // იგივეა, რაც src/lib/rewards.js-ში

// ჟურნალის ჩანაწერის დეტალი ერთ სტრიქონად. უცნობ მნიშვნელობას ისე აჩვენებს, როგორც არის.
export function describeLog(entry, { roles = ROLE_NAMES, badges = {} } = {}) {
  const d = entry?.detail || {};
  switch (entry?.action) {
    case 'review_hide': return d.reason ? ` — მიზეზი: ${d.reason}` : '';
    case 'points': return ` — ${d.points > 0 ? '+' : ''}${d.points}${d.reason ? ` (${d.reason})` : ''}`;
    case 'badge_give': case 'badge_take': return ` — ${badges[d.badge]?.name || d.badge}`;
    case 'claim_approve': case 'claim_reject': return d.game ? ` — ${d.game}` : '';
    case 'role': return ` — ${roles[d.from] || d.from} → ${roles[d.to] || d.to}`;
    case 'reward_create': return ` — ${REWARD_KINDS[d.kind] || d.kind}, ${d.quantity} ცალი`;
    case 'reward_codes': return ` — ${d.added} გასაღები`;
    case 'reward_draw': return ` — მონაწილე: ${d.entrants}, გამარჯვებული: ${d.winners}`;
    case 'reward_end': return ` — ${d.status === 'cancelled' ? 'გაუქმდა' : 'დასრულდა'}`;
    default: return '';
  }
}
