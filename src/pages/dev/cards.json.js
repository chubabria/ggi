// კატალოგის ბარათები მოკლე ფორმით ({ მისამართი: ბარათის ველები + სტუდია + ყდა }): დეველოპერის კაბინეტი ამით ავსებს
// შესწორების ფორმას, ადმინის გვერდი კი ამას ადარებს გაგზავნილ შესწორებას. საჯარო მონაცემია, იგივე რაც თამაშის გვერდებზე.
import { allGames } from '../../lib/content.js';
import { asset } from '../../lib/url.js';
import { cardOf } from '../../lib/cards.js';

export async function GET() {
  const out = {};
  for (const g of await allGames()) out[g.id] = { ...cardOf(g.data), studio: g.data.studio ?? null, image: asset(g.data.image) };
  return new Response(JSON.stringify(out), { headers: { 'content-type': 'application/json; charset=utf-8' } });
}
