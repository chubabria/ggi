import { getCollection, getEntry } from 'astro:content';

// გამოქვეყნებული სიახლეები, ახლიდან ძველისკენ. დრაფტი (დაუმტკიცებელი AI მასალა) არ ჩანს.
export async function publishedNews() {
  const all = await getCollection('news', (p) => !p.data.draft);
  return all.sort((a, b) => b.data.date - a.data.date);
}

// სიახლის ტექსტი ამ ენაზე: ქართულზე თვითონ ამბავი, სხვა ენაზე სარკისებრი ფაილი (src/content/en/news/<id>.md).
// თარგმანი თუ არ არის, null (გვერდი ორიგინალს აჩვენებს lang="ka"-თი).
export async function newsBody(post, lang) {
  if (!lang || lang === 'ka') return post;
  if (lang !== 'en') return null;
  return (await getEntry('newsEn', post.id)) ?? null;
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
