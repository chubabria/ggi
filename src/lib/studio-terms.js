// სტუდიის ჩანაწერის ქართული მნიშვნელობები (თემა, ქალაქი, ქვეყანა, წყარო) სხვა ენაზე. მონაცემში ქართულად რჩება
// (src/content/studios/*.md, ?focus=… მისამართი ქართულ გვერდზე); აქ მხოლოდ ის იცვლება, რასაც მკითხველი ხედავს.
// თარგმანი ლექსიკონშია (studio.focus.*, studio.city.*, studio.country.*, studio.src.*); აქ მხოლოდ ქართული → გასაღები.
// ახალი მნიშვნელობა = ერთი ხაზი აქ და ერთი ორივე ლექსიკონში. რაც აქ არ არის, ორიგინალად ჩანს (lang="ka").
// კვირის აგენტიც ამ სიას კითხულობს (scripts/lib/candidates.mjs): სტუდია, რომლის ქვეყანა, ქალაქი ან თემა აქ არ არის, კატალოგში არ ემატება.
import { KA } from '../i18n/ka-default.js';

export const STUDIO_TERMS = {
  focus: {
    'დეველოპმენტი': 'development',
    'PC თამაშები': 'pc',
    'მობილური': 'mobile',
    'გამომცემლობა': 'publishing',
    'პორტირება': 'porting',
    'აუთსორსი': 'outsourcing',
    'თანადეველოპმენტი': 'codev',
    'არტი': 'art',
    'აუდიო': 'audio',
    'ინდი': 'indie',
  },
  city: {
    'თბილისი': 'tbilisi',
    'ბათუმი': 'batumi',
    'ქუთაისი': 'kutaisi',
    'რუსთავი': 'rustavi',
    'ზუგდიდი': 'zugdidi',
    'გორი': 'gori',
    'ფოთი': 'poti',
    'თელავი': 'telavi',
    'ქობულეთი': 'kobuleti',
    'ახალციხე': 'akhaltsikhe',
    'ოზურგეთი': 'ozurgeti',
    'ზესტაფონი': 'zestafoni',
    'მარნეული': 'marneuli',
    'საზღვარგარეთ': 'abroad',
  },
  country: {
    'შვედეთი': 'sweden',
    'დიდი ბრიტანეთი': 'uk',
    'კვიპროსი': 'cyprus',
    // დანარჩენი ქვეყნები იგივეა და ისევე იწერება, როგორც გამომცემლის ფორმაში (src/lib/publishers.js, COUNTRY_KA).
    'თურქეთი': 'turkey',
    'სომხეთი': 'armenia',
    'აზერბაიჯანი': 'azerbaijan',
    'უკრაინა': 'ukraine',
    'პოლონეთი': 'poland',
    'გერმანია': 'germany',
    'ნიდერლანდები': 'netherlands',
    'საფრანგეთი': 'france',
    'ესპანეთი': 'spain',
    'იტალია': 'italy',
    'პორტუგალია': 'portugal',
    'ირლანდია': 'ireland',
    'ბელგია': 'belgium',
    'ავსტრია': 'austria',
    'შვეიცარია': 'switzerland',
    'ჩეხეთი': 'czechia',
    'უნგრეთი': 'hungary',
    'რუმინეთი': 'romania',
    'ბულგარეთი': 'bulgaria',
    'საბერძნეთი': 'greece',
    'ესტონეთი': 'estonia',
    'ლატვია': 'latvia',
    'ლიტვა': 'lithuania',
    'ფინეთი': 'finland',
    'დანია': 'denmark',
    'ნორვეგია': 'norway',
    'აშშ': 'usa',
    'კანადა': 'canada',
    'ბრაზილია': 'brazil',
    'ისრაელი': 'israel',
    'არაბთა გაერთიანებული საამიროები': 'uae',
    'ყაზახეთი': 'kazakhstan',
    'იაპონია': 'japan',
    'სამხრეთ კორეა': 'southkorea',
    'ჩინეთი': 'china',
    'სინგაპური': 'singapore',
    'ავსტრალია': 'australia',
  },
};

const GEO = /[Ⴀ-ჿᲐ-Ჿⴀ-⴯]/;

// თემის, ქალაქის ან ქვეყნის სახელი ამ ენაზე. kind: 'focus' | 'city' | 'country'. ქართულზე ან უცნობზე: ორიგინალი.
export function studioTerm(kind, value, loc = KA) {
  const v = String(value ?? '');
  if (loc.lang === 'ka') return v;
  const map = STUDIO_TERMS[kind] || {};
  return Object.hasOwn(map, v) ? loc.t(`studio.${kind}.${map[v]}`) : v;
}
// თარგმნილია თუ არა (თუ არა, გვერდი ორიგინალს lang="ka"-თი ნიშნავს).
export const hasTerm = (kind, value) => Object.hasOwn(STUDIO_TERMS[kind] || {}, String(value ?? ''));

// „წყარო“ სტუდიის გვერდის ბოლოს: რამდენიმე ცნობილი ფრაზა + საიტების სახელები. თუ ქართული რამე დარჩა, null
// (გვერდი მაშინ ორიგინალს აჩვენებს, ენის ნიშნით).
const SOURCE_PHRASES = [
  ['GGC-ის საჯარო ბაზა', 'ggc'],
  ['დამატებით საჯარო წყაროები', 'extra'],
  ['ავტომატური ძიება, შემოწმებული წყაროები', 'auto'],
  ['სტუდიამ თვითონ მოგვაწოდა', 'self'],
  ['ავტომატური შემოწმება', 'check'],
  ['(ზომა)', 'size'],
  ['(ლოგო)', 'logo'],
];
export function sourceText(src, loc = KA) {
  let s = String(src ?? '');
  if (loc.lang === 'ka') return s;
  for (const [ka, key] of SOURCE_PHRASES) s = s.split(ka).join(loc.t(`studio.src.${key}`));
  return GEO.test(s) ? null : s;
}
