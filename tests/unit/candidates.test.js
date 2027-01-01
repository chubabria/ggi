import { describe, it, expect } from 'vitest';
import { pageText, hasQuote, hasName, sameText, site, urlKey, checkShape, checkEvidence, toStudioFile, isNameForm, nameCore, siteTerms } from '../../scripts/lib/candidates.mjs';
import { STUDIO_TERMS, studioTerm } from '../../src/lib/studio-terms.js';
import { locale } from '../../src/i18n/index.js';

const STEAM = 'https://store.steampowered.com/developer/kolkhi';
const SITE = 'https://kolkhi.example/';
const NEWS = 'https://news.example.ge/kolkhi-games';
const good = () => ({
  name: 'Kolkhi Games',
  found: '2026-12-09',
  fields: {
    origin: 'georgian', city: 'თბილისი', founded: 2021, website: SITE,
    links: { Steam: STEAM, Facebook: 'https://www.facebook.com/kolkhigames' },
    summary: 'თბილისური ინდი სტუდია, დაარსდა 2021 წელს.',
    summaryEn: 'Tbilisi indie studio, founded in 2021.',
  },
  evidence: [
    { supports: ['georgia', 'games', 'city', 'founded'], url: SITE, quote: 'Kolkhi Games is an indie game studio founded in 2021 in Tbilisi, Georgia.' },
    { supports: ['georgia'], url: NEWS, quote: 'ქართული სტუდია Kolkhi Games ახალ თამაშს აანონსებს' },
  ],
});
const pages = () => new Map([
  [SITE, { html: '<html><title>Kolkhi Games</title><script>var x = "Atlanta"</script><p>Kolkhi&nbsp;Games is an <b>indie game studio</b> founded in 2021 in Tbilisi, Georgia.</p><a href="https://facebook.com/kolkhigames/">FB</a></html>' }],
  [NEWS, { html: '<h1>ქართული სტუდია Kolkhi Games ახალ თამაშს აანონსებს</h1>' }],
  [STEAM, { html: '<h2>Kolkhi Games</h2>' }],
  ['https://www.facebook.com/kolkhigames', { error: 'HTTP 400' }],
]);

describe('გვერდის ტექსტი და ციტატა', () => {
  it('სკრიპტს და ტეგებს აშორებს, ნიშნებს შლის', () => {
    expect(pageText('<p>a&amp;b</p><script>hidden()</script><style>.x{}</style> c&#39;d')).toBe("a&b c'd");
  });
  it('ციტატა ემთხვევა ჰარების და სასვენი ნიშნების სხვაობის მიუხედავად, სიტყვის სხვაობაზე არა', () => {
    expect(hasQuote('Founded in 2021 — in Tbilisi,  Georgia.', 'founded in 2021 in Tbilisi, Georgia')).toBe(true);
    expect(hasQuote('Founded in 2021 in Tbilisi, Georgia.', 'Founded in 2020 in Tbilisi, Georgia')).toBe(false);
    expect(hasQuote('anything', ' . ')).toBe(false);
  });
  it('სახელი მთლიანი სიტყვებით ემთხვევა', () => {
    expect(hasName('Made by Error-Games, LLC', 'Error Games')).toBe(true);
    expect(hasName('Made by Terror Games', 'Error Games')).toBe(false);
  });
  it('ერთი და იგივე ტექსტი ორ საიტზე', () => {
    expect(sameText('ქართული გეიმ-დეველოპერული სტუდია Error Games LLC-მ ინვესტიცია მოიზიდა', 'ცნობისთვის: ქართული გეიმ-დეველოპერული სტუდია Error Games LLC ახალ თამაშზე მუშაობს')).toBe(true);
    expect(sameText('an indie game studio from scenic Georgia in the Caucasus', 'a three-person studio based in Tbilisi')).toBe(false);
  });
  it('საიტი და ბმულის გასაღები', () => {
    expect(site('https://store.steampowered.com/app/1')).toBe('steampowered.com');
    expect(site('https://kolkhi.itch.io/game')).toBe('itch.io');
    expect(site('https://www.studio.com.ge/about')).toBe('studio.com.ge');
    expect(urlKey('https://WWW.Facebook.com/Kolkhi/?ref=1')).toBe('facebook.com/kolkhi');
  });
  it('Google Play-ის ორი აპი ერთი ბმული არ არის; ერთი აპი სხვა პარამეტრებით იგივეა', () => {
    const app = (q) => urlKey(`https://play.google.com/store/apps/details?${q}`);
    expect(app('id=com.a.one')).not.toBe(app('id=com.b.two'));
    expect(app('id=com.a.one&hl=en')).toBe(app('hl=ka&id=com.a.one'));
    const mine = good(); mine.fields.links = { 'Google Play': 'https://play.google.com/store/apps/details?id=com.a.one' };
    const other = (id) => ({ existing: [{ slug: 'other', name: 'Other', urls: [`https://play.google.com/store/apps/details?id=${id}`] }] });
    expect(checkShape('kolkhi-games', mine, other('com.b.two')).join()).not.toMatch(/იგივე ბმული/);
    expect(checkShape('kolkhi-games', mine, other('com.a.one')).join()).toMatch(/იგივე ბმული/);
  });
});

describe('ფორმის შემოწმება', () => {
  it('სწორი კანდიდატი გადის', () => expect(checkShape('kolkhi-games', good())).toEqual([]));
  it('საქართველოსთან კავშირს ორი სხვადასხვა საიტი სჭირდება', () => {
    const c = good(); c.evidence[1].url = SITE + 'about';
    expect(checkShape('kolkhi-games', c).join()).toMatch(/ორი დამოუკიდებელი მტკიცებულება/);
  });
  it('აგრეგატორი და გადაბეჭდილი ტექსტი მეორე წყაროდ არ ითვლება', () => {
    const a = good(); a.evidence[1].url = 'https://rawg.io/games/kolkhi';
    expect(checkShape('kolkhi-games', a).join()).toMatch(/ორი დამოუკიდებელი მტკიცებულება/);
    const b = good(); b.evidence[1].quote = 'პრესრელიზი: Kolkhi Games is an indie game studio founded in 2021 in Tbilisi, Georgia.';
    expect(checkShape('kolkhi-games', b).join()).toMatch(/ორი დამოუკიდებელი მტკიცებულება/);
  });
  it('წელი და ქალაქი თვითონ ციტატაში უნდა ეწეროს', () => {
    const a = good(); a.fields.founded = 2019; a.fields.summary = 'თბილისური ინდი სტუდია.';
    expect(checkShape('kolkhi-games', a).join()).toMatch(/წელი 2019 არცერთ founded-ციტატაში/);
    const b = good(); b.fields.city = 'ბათუმი';
    expect(checkShape('kolkhi-games', b).join()).toMatch(/„ბათუმი“ არცერთ city-ციტატაში/);
  });
  it('აღწერაში რიცხვი დასაშვებია, თუ ციტატაში წერია (მაგ. თამაშის სახელი)', () => {
    const c = good(); c.evidence[1].quote = 'ქართული სტუდია Kolkhi Games თამაშ Alchemist 404-ს აანონსებს'; c.fields.summary = 'სტუდია, რომელიც Alchemist 404-ზე მუშაობს.';
    expect(checkShape('kolkhi-games', c)).toEqual([]);
  });
  it('ველი მტკიცებულების გარეშე არ გადის', () => {
    const c = good(); c.fields.size = '6-20';
    expect(checkShape('kolkhi-games', c).join()).toMatch(/fields\.size: მტკიცებულება არ აქვს/);
  });
  it('georgia-ს ციტატაში საქართველო უნდა ეწეროს', () => {
    const c = good(); c.evidence[1].quote = 'Kolkhi Games announces a brand new game today';
    expect(checkShape('kolkhi-games', c).join()).toMatch(/საქართველო, ქალაქი/);
  });
  it('აღწერაში დაუდასტურებელი რიცხვი არ გადის', () => {
    const c = good(); c.fields.summary = 'სტუდია 15 თანამშრომლით, დაარსდა 2021 წელს.';
    expect(checkShape('kolkhi-games', c).join()).toMatch(/რიცხვი 15/);
    const d = good(); d.fields.summaryEn = 'Studio with 15 people, founded in 2021.';
    expect(checkShape('kolkhi-games', d).join()).toMatch(/fields\.summaryEn: რიცხვი 15/);
  });
  it('ინგლისური აღწერა (summaryEn) სავალდებულოა და ინგლისურია', () => {
    const a = good(); delete a.fields.summaryEn;
    expect(checkShape('kolkhi-games', a).join()).toMatch(/fields\.summaryEn აკლია/);
    const b = good(); b.fields.summaryEn = 'თბილისური ინდი სტუდია.';
    expect(checkShape('kolkhi-games', b).join()).toMatch(/fields\.summaryEn: ინგლისურად/);
    const c = good(); c.fields.summaryEn = 'x'.repeat(241);
    expect(checkShape('kolkhi-games', c).join()).toMatch(/fields\.summaryEn: 240/);
  });
  it('თამაშების მტკიცებულება სავალდებულოა', () => {
    const c = good(); c.evidence[0].supports = ['georgia', 'city', 'founded'];
    expect(checkShape('kolkhi-games', c).join()).toMatch(/supports: games/);
  });
  it('უცნობი ველი და მოკლე ციტატა', () => {
    const c = good(); c.fields.ceo = 'ვიღაც'; c.evidence[0].quote = 'Tbilisi';
    const p = checkShape('kolkhi-games', c).join();
    expect(p).toMatch(/fields\.ceo/); expect(p).toMatch(/მოკლეა/);
  });
  it('პარამეტრებით გამორთული ტიპები არ გადის', () => {
    const c = good(); c.fields.kind = 'solo'; c.evidence[0].supports.push('kind');
    expect(checkShape('kolkhi-games', c)).toEqual([]);
    expect(checkShape('kolkhi-games', c, { include: { solo: false } }).join()).toMatch(/სოლო დეველოპერები პარამეტრებში გამორთულია/);
  });
  it('დუბლიკატი: სახელით, ბმულით, უარყოფილით', () => {
    expect(checkShape('kolkhi-games', good(), { existing: [{ slug: 'kolkhi', name: 'KOLKHI games', urls: [] }] }).join()).toMatch(/უკვე საიტზეა: kolkhi/);
    expect(checkShape('kolkhi-games', good(), { existing: [{ slug: 'other', name: 'Other', urls: ['http://store.steampowered.com/developer/kolkhi/'] }] }).join()).toMatch(/იგივე ბმული/);
    expect(checkShape('kolkhi-games', good(), { rejected: [{ name: 'Kolkhi Games', reason: 'x' }] }).join()).toMatch(/ადრე უარყოფილია/);
  });
});

describe('მტკიცებულებების შემოწმება გვერდებზე', () => {
  it('სწორი კანდიდატი გადის; Facebook-ის ბმულს სტუდიის საიტი ადასტურებს', () => expect(checkEvidence(good(), pages())).toEqual([]));
  it('გამოგონილი ციტატა ვარდება', () => {
    const c = good(); c.evidence[0].quote = 'Kolkhi Games is an indie game studio founded in 2019 in Tbilisi, Georgia.';
    expect(checkEvidence(c, pages()).join()).toMatch(/ციტატა გვერდზე არ არის/);
  });
  it('გვერდი, რომელიც ვერ გაიხსნა, მტკიცებულებად არ ითვლება', () => {
    const p = pages(); p.set(NEWS, { error: 'HTTP 404' });
    expect(checkEvidence(good(), p).join()).toMatch(/ვერ წაიკითხა \(HTTP 404\)/);
  });
  it('ციტატა სხვა სტუდიის გვერდიდან ვარდება', () => {
    const p = pages(); p.set(NEWS, { html: '<h1>ქართული სტუდია Sxva Games ახალ თამაშს აანონსებს</h1>' });
    const c = good(); c.evidence[1].quote = 'ქართული სტუდია Sxva Games ახალ თამაშს აანონსებს';
    expect(checkEvidence(c, p).join()).toMatch(/სტუდიის სახელი „Kolkhi Games“ არ წერია/);
  });
  it('აშშ-ის შტატი ჯორჯია ვარდება', () => {
    const p = pages(); p.set(NEWS, { html: '<p>ქართული სტუდია Kolkhi Games ახალ თამაშს აანონსებს. Based in Atlanta.</p>' });
    expect(checkEvidence(good(), p).join()).toMatch(/შტატ ჯორჯიას/);
  });
  it('ბმული, რომელსაც არაფერი ადასტურებს, ვარდება', () => {
    const c = good(); c.fields.links.Instagram = 'https://www.instagram.com/someoneelse';
    const p = pages(); p.set('https://www.instagram.com/someoneelse', { error: 'HTTP 403' });
    expect(checkEvidence(c, p).join()).toMatch(/links\.Instagram: ვერ დადასტურდა/);
  });
  it('საიტი, რომელზეც სტუდიის სახელი არ წერია, ვარდება', () => {
    const c = good(); c.fields.website = 'https://other.example/';
    const p = pages(); p.set('https://other.example/', { html: '<title>Other</title>' });
    expect(checkEvidence(c, p).join()).toMatch(/website: საიტზე სტუდიის სახელი/);
  });
});

describe('საიტის ფაილი', () => {
  it('წერს მხოლოდ მოცემულ ველებს და წყაროებს', () => {
    const md = toStudioFile(good(), '2026-12-09');
    expect(md).toContain('name: "Kolkhi Games"');
    expect(md).toContain('founded: 2021');
    expect(md).toContain('  "Steam": "https://store.steampowered.com/developer/kolkhi"');
    expect(md).toContain('source: "ავტომატური ძიება, შემოწმებული წყაროები: kolkhi.example, example.ge"');
    expect(md).toContain('summaryEn: "Tbilisi indie studio, founded in 2021."');
    expect(md).toContain('sourceEn: "automated search, verified sources: kolkhi.example, example.ge"');
    expect(md).toContain('added: 2026-12-09');
    expect(md).not.toContain('size:');
  });
});

describe('სახელის სხვა ფორმა (aliases)', () => {
  it('ფორმა მხოლოდ ზოგადი დაბოლოებით შეიძლება განსხვავდებოდეს', () => {
    expect(isNameForm('Shotx', 'Shotx Studio')).toBe(true);
    expect(isNameForm('Human Qube', 'Human Qube Games')).toBe(true);
    expect(isNameForm('reroDev', 'Rero')).toBe(true);
    expect(isNameForm('Kolkhi Games', 'Kolkhi')).toBe(true);
    expect(isNameForm('Kolkhi Games', 'Kolkhi Games')).toBe(false); // იგივეა
    expect(isNameForm('Kolkhi Games', 'Colchis Games')).toBe(false); // სხვა სახელია
    expect(isNameForm('Kolkhi Games', 'Kolkhida Studio')).toBe(false);
    expect(isNameForm('Dev Team', 'Dev')).toBe(false); // ბირთვი ძალიან მოკლეა
    expect(nameCore('Tripledot Studios Ltd')).toBe('tripledot');
  });
  it('checkShape: სხვა სახელს არ ატარებს; სამზე მეტს არა', () => {
    const c = good(); c.aliases = ['Kolkhi'];
    expect(checkShape('kolkhi-games', c)).toEqual([]);
    c.aliases = ['Colchis Games'];
    expect(checkShape('kolkhi-games', c).join()).toMatch(/არ არის „Kolkhi Games“-ის ფორმა/);
    c.aliases = 'Kolkhi';
    expect(checkShape('kolkhi-games', c).join()).toMatch(/aliases/);
  });
  it('გვერდი, სადაც მხოლოდ მეორე ფორმა წერია, მხოლოდ aliases-ით გადის', () => {
    const p = pages(); p.set(NEWS, { html: '<h1>ქართული სტუდია Kolkhi ახალ თამაშს აანონსებს</h1>' });
    const c = good(); c.evidence[1].quote = 'ქართული სტუდია Kolkhi ახალ თამაშს აანონსებს';
    expect(checkEvidence(c, p).join()).toMatch(/სტუდიის სახელი „Kolkhi Games“ არ წერია/);
    c.aliases = ['Kolkhi'];
    expect(checkEvidence(c, p)).toEqual([]);
  });
  it('ზუსტი სახელი ერთ გვერდზე მაინც უნდა ეწეროს', () => {
    const p = new Map([[SITE, { html: '<title>Kolkhi</title><p>Kolkhi is an indie game studio founded in 2021 in Tbilisi, Georgia.</p>' }], [NEWS, { html: '<h1>ქართული სტუდია Kolkhi ახალ თამაშს აანონსებს</h1>' }]]);
    const c = good(); c.aliases = ['Kolkhi']; delete c.fields.links;
    c.evidence[0].quote = 'Kolkhi is an indie game studio founded in 2021 in Tbilisi, Georgia.';
    c.evidence[1].quote = 'ქართული სტუდია Kolkhi ახალ თამაშს აანონსებს';
    expect(checkEvidence(c, p).join()).toMatch(/არცერთ გვერდზე არ წერია ზუსტად/);
  });
});

describe('თემა, ქალაქი და ქვეყანა საიტის სიიდან', () => {
  const foreign = (hqCountry, quote) => {
    const c = good(); Object.assign(c.fields, { origin: 'foreign', hqCountry });
    c.evidence.push({ supports: ['hqCountry'], url: NEWS, quote }); return c;
  };
  it('სიაში არსებული სიტყვები გადის', () => {
    const c = good(); c.fields.focus = ['დეველოპმენტი', 'PC თამაშები']; c.evidence[0].supports.push('focus');
    expect(checkShape('kolkhi-games', c)).toEqual([]);
    expect(checkShape('kolkhi-games', foreign('პოლონეთი', 'The head office of Kolkhi Games is in Warsaw, Poland'))).toEqual([]);
  });
  it('უცნობი სიტყვა სახელდება და მხოლოდ თავის სტუდიას აჩერებს', () => {
    const c = foreign('ატლანტიდა', 'The head office of Kolkhi Games is in Atlantis'); c.fields.focus = ['დეველოპმენტი', 'რობოტები']; c.evidence[0].supports.push('focus');
    expect(checkShape('kolkhi-games', c)).toEqual(['fields.focus: „რობოტები“ საიტის სიაში არ არის (known → terms.focus)', 'fields.hqCountry: „ატლანტიდა“ საიტის სიაში არ არის (known → terms.hqCountry)']);
    const city = good(); city.fields.city = 'მთვარე';
    expect(checkShape('kolkhi-games', city).join()).toMatch(/fields\.city: „მთვარე“ საიტის სიაში არ არის/);
    expect(checkShape('kolkhi-games', good())).toEqual([]);
  });
  it('აგენტის სია იგივეა, რაც საიტის; ყოველ ქართულ ქალაქს ციტატაში ლათინურადაც ვცნობთ', () => {
    expect(siteTerms()).toEqual({ focus: Object.keys(STUDIO_TERMS.focus), city: Object.keys(STUDIO_TERMS.city), hqCountry: Object.keys(STUDIO_TERMS.country) });
    for (const city of siteTerms().city.filter((x) => x !== 'საზღვარგარეთ')) {
      const c = good(); c.fields.city = city; c.evidence[0].quote = `Kolkhi Games is an indie game studio founded in 2021 in ${studioTerm('city', city, locale('en'))}, Georgia.`;
      expect(checkShape('kolkhi-games', c), city).toEqual([]);
      c.evidence[0].quote = 'Kolkhi Games is an indie game studio founded in 2021 in Georgia, a category of its own.';
      expect(checkShape('kolkhi-games', c).join(), city).toMatch(/არცერთ city-ციტატაში არ წერია/);
    }
  });
});

describe('website სტუდიის საკუთარი საიტია', () => {
  it('მაღაზია, სოციალური ქსელი და ბმულების გვერდი ვებგვერდად არ გადის', async () => {
    const { notOwnSite } = await import('../../scripts/lib/candidates.mjs');
    for (const u of ['https://steamdeck.com/en/verified', 'https://linktr.ee/syntheticdomain', 'https://store.steampowered.com/developer/x', 'https://www.facebook.com/x', 'https://discord.gg/abc']) expect(notOwnSite(u), u).toBe(true);
    for (const u of ['https://fndr.ge/', 'https://sollerstech.com/', 'https://nebitula.itch.io/', 'https://www.artstation.com/x', 'not a url']) expect(notOwnSite(u), u).toBe(false);
    const c = good(); c.fields.website = 'https://linktr.ee/kolkhigames';
    expect(checkShape('kolkhi-games', c).join()).toMatch(/საკუთარი საიტი არ არის/);
  });
});

describe('სტუდია კატალოგში რაღაცით უნდა ჩანდეს', () => {
  it('საიტის და მაღაზიის გვერდის გარეშე კანდიდატი არ გადის', async () => {
    const { hasShowcase } = await import('../../scripts/lib/candidates.mjs');
    expect(hasShowcase({ website: 'https://fndr.ge/' })).toBe(true);
    expect(hasShowcase({ links: { Steam: 'https://store.steampowered.com/app/2412280/' } })).toBe(true);
    expect(hasShowcase({ links: { 'itch.io': 'https://nebitula.itch.io/' } })).toBe(true);
    expect(hasShowcase({ links: { Facebook: 'https://www.facebook.com/x', LinkedIn: 'https://www.linkedin.com/company/x' } })).toBe(false);
    expect(hasShowcase({ website: 'https://linktr.ee/x' })).toBe(false);
    const c = good(); delete c.fields.website; c.fields.links = { Facebook: 'https://www.facebook.com/kolkhigames' };
    expect(checkShape('kolkhi-games', c).join()).toMatch(/ცარიელი ბარათი/);
    expect(checkShape('kolkhi-games', good()).join()).not.toMatch(/ცარიელი ბარათი/);
  });
});
