// სიახლეები და თამაშები მოკლე ფორმით მთავარი გვერდის სლაიდებისთვის: { news: { მისამართი: … }, games: { მისამართი: … } }.
// სლაიდი ბაზაში მხოლოდ მისამართს ინახავს; სათაური, ტექსტი და სურათი ყოველთვის აქედან მოდის, ამიტომ
// სიახლის ან თამაშის შესწორება სლაიდშიც მაშინვე ჩანს. გუნდის გვერდი ამავე სიიდან ირჩევს, რა დაამატოს.
import { publishedNews, allGames } from '../../lib/content.js';
import { asset } from '../../lib/url.js';

export async function GET() {
  const news = {};
  for (const n of await publishedNews()) {
    news[n.id] = {
      title: n.data.title, summary: n.data.summary ?? '', titleEn: n.data.titleEn ?? '', summaryEn: n.data.summaryEn ?? '',
      date: n.data.date.toISOString().slice(0, 10),
    };
  }
  const games = {};
  for (const g of await allGames()) {
    games[g.id] = {
      name: g.data.name, developer: g.data.developer, genre: g.data.genre, summary: g.data.summary, summaryEn: g.data.summaryEn ?? '',
      image: asset(g.data.image), storeName: g.data.storeName, storeUrl: g.data.storeUrl,
    };
  }
  return new Response(JSON.stringify({ news, games }), { headers: { 'content-type': 'application/json; charset=utf-8' } });
}
