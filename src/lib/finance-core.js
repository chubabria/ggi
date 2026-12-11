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

// ფინანსების გვერდის ჯამები: ვალუტების მიხედვით შემოსული, დახარჯული და ნაშთი; რამდენი ჩანაწერია შემოწირულობა
// (შემოსავალი, რომელიც მიზანს ეკუთვნის; რეკლამის თანხას მიზანი არ აქვს) და რამდენს ახლავს დოკუმენტი.
const CURRENCY_ORDER = ['GEL', 'USD', 'EUR'];
export function computeSummary(ledger) {
  const cents = {};
  for (const e of ledger) {
    const c = (cents[e.currency] ||= { income: 0, expense: 0 });
    c[e.type === 'income' ? 'income' : 'expense'] += Math.round(e.amount * 100);
  }
  const rank = (cur) => (CURRENCY_ORDER.indexOf(cur) + 1) || CURRENCY_ORDER.length + 1;
  const currencies = Object.keys(cents)
    .sort((a, b) => rank(a) - rank(b) || (a < b ? -1 : 1))
    .map((currency) => ({ currency, income: cents[currency].income / 100, expense: cents[currency].expense / 100, balance: (cents[currency].income - cents[currency].expense) / 100 }));
  return {
    currencies,
    entries: ledger.length,
    donations: ledger.filter((e) => e.type === 'income' && e.goal).length,
    withDoc: ledger.filter((e) => e.doc).length,
  };
}

// ფილები გვერდისთვის. fmt(amount, currency) თანხას ტექსტად აქცევს (donation.js-ის shortMoney).
const CURRENCY_NAMES = { GEL: 'ლარი', USD: 'დოლარი', EUR: 'ევრო' };
export function sumTiles(summary, fmt) {
  if (!summary.entries) return [{ key: 'balance', tone: 'plain', label: 'ნაშთი', value: fmt(0, 'GEL'), sub: 'ჩანაწერი ჯერ არ არის' }];
  const signed = (n, cur) => (n < 0 ? `−${fmt(-n, cur)}` : fmt(n, cur));
  return [
    ...summary.currencies.map((c) => ({
      key: c.currency, tone: c.balance < 0 ? 'bad' : 'good',
      label: `ნაშთი, ${CURRENCY_NAMES[c.currency] || c.currency}`,
      value: signed(c.balance, c.currency),
      sub: `შემოვიდა ${fmt(c.income, c.currency)} · დაიხარჯა ${fmt(c.expense, c.currency)}`,
    })),
    { key: 'donations', tone: 'plain', label: 'შემოწირულობა', value: String(summary.donations), sub: 'ჩანაწერი ჟურნალში' },
    { key: 'docs', tone: 'plain', label: 'დოკუმენტი', value: `${summary.withDoc} / ${summary.entries}`, sub: 'ჩანაწერს ახლავს დოკუმენტი' },
  ];
}

// ჟურნალის რიგები გვერდისთვის: თანხა ნიშნით („+$5“, „−35 ₾“), მიზნის სახელი და შენიშვნები.
// entries უკვე დალაგებულია (sortEntries). goalTitles: { id: სახელი }; უცნობ მიზანზე id ჩანს, რომ ჩანაწერი არ დაიმალოს.
export function journalRows(entries, goalTitles, fmt) {
  return entries.map((e) => {
    const income = e.type === 'income';
    return {
      id: e.id, date: e.date, party: e.party, purpose: e.purpose,
      corrects: e.corrects || null, note: e.note || null,
      goal: e.goal ? goalTitles[e.goal] || e.goal : null,
      income, amount: `${income ? '+' : '−'}${fmt(e.amount, e.currency)}`,
      doc: e.doc || null,
    };
  });
}

export const openGoals = (goals) => goals.filter((g) => !g.closed);
