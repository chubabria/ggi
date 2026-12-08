// ფინანსების სუფთა გამოთვლები: ჟურნალი პარამეტრად გადაეცემა, ამიტომ ტესტებში ნებისმიერ მონაცემზე მოწმდება.
const byDateDesc = (a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0);

export const sortEntries = (ledger) => [...ledger].sort(byDateDesc);

// ნაშთი ვალუტების მიხედვით: შემოსავალს მინუს ხარჯი. თეთრებში ვითვლით, რომ 0.1 + 0.2 არ აცდეს.
export function computeBalances(ledger) {
  const cents = {};
  for (const e of ledger) {
    const c = Math.round(e.amount * 100);
    cents[e.currency] = (cents[e.currency] || 0) + (e.type === 'income' ? c : -c);
  }
  return Object.fromEntries(Object.entries(cents).map(([k, v]) => [k, v / 100]));
}

// მიზნის შევსება ჟურნალიდან ითვლება. განმეორებად მიზანზე მხოლოდ მიმდინარე თვის შემოსავალი ითვლება.
export function computeGoalProgress(ledger, goal, now = new Date()) {
  const month = now.toISOString().slice(0, 7);
  const cents = ledger
    .filter((e) => e.goal === goal.id && e.type === 'income' && e.currency === goal.currency)
    .filter((e) => goal.type !== 'recurring' || e.date.startsWith(month))
    .reduce((s, e) => s + Math.round(e.amount * 100), 0);
  const raised = cents / 100;
  const pct = goal.target > 0 ? Math.max(0, Math.min(100, Math.round((raised / goal.target) * 100))) : 0;
  return { raised, pct };
}

export const openGoals = (goals) => goals.filter((g) => !g.closed);
