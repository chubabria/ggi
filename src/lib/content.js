import { getCollection } from 'astro:content';

// გამოქვეყნებული სიახლეები, ახლიდან ძველისკენ. დრაფტი (დაუმტკიცებელი AI მასალა) არ ჩანს.
export async function publishedNews() {
  const all = await getCollection('news', (p) => !p.data.draft);
  return all.sort((a, b) => b.data.date - a.data.date);
}

export async function allGames() {
  const order = { released: 0, 'in-development': 1, prototype: 2 };
  const all = await getCollection('games');
  return all.sort((a, b) => order[a.data.status] - order[b.data.status] || a.data.name.localeCompare(b.data.name));
}

export async function allStudios() {
  const all = await getCollection('studios');
  return all.sort((a, b) => a.data.name.localeCompare(b.data.name));
}
