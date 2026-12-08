import ledger from '../data/ledger.json';
import goals from '../data/goals.json';
import { sortEntries, computeBalances, computeGoalProgress, openGoals } from './finance-core.js';

export const entries = sortEntries(ledger);
export const balances = () => computeBalances(ledger);
export const goalProgress = (goal, now = new Date()) => computeGoalProgress(ledger, goal, now);
export const activeGoals = openGoals(goals);
export { goals };
