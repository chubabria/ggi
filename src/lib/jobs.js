import jobs from '../data/jobs.json';

// ვაკანსიები ავტომატურად გროვდება სტუდიების საკუთარი საიტებიდან (scripts/fetch-jobs.mjs). ახლიდან ძველისკენ.
export const allJobs = [...jobs].sort((a, b) => (a.firstSeen < b.firstSeen ? 1 : a.firstSeen > b.firstSeen ? -1 : a.title.localeCompare(b.title)));
export const jobsOf = (studioId) => allJobs.filter((j) => j.studio === studioId);
