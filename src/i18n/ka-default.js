// ნაგულისხმევი ენა იმ ბიბლიოთეკებისთვის (src/lib/donation.js, stats.js…), რომლებსაც ძველი გამომძახებლები ენის
// გარეშე იძახებენ (ქართული გვერდები, ტესტები). ახალი კოდი ენას ყოველთვის გადასცემს: { lang, t }
// (სერვერზე locale(lang) src/i18n/index.js-დან, ბრაუზერში pageLocale() src/i18n/client.js-დან).
// როცა ყველა გვერდი ენას გადასცემს, ეს ფაილი წაიშლება (ბრაუზერის ფაილებში ქართული ლექსიკონი აღარ ჩავა).
import ka from './ka.js';
import { translate } from './core.js';

export const KA = { lang: 'ka', t: (key, vars) => translate(ka, 'ka', key, vars) };
