import { describe, it, expect } from 'vitest';
import { readConsent, writeConsent, needsBanner, allowed, cleanUrl, cleanText, cleanChain, scrub, isAnalyticsKey } from '../../src/lib/privacy.js';

const fakeStore = (init = {}) => {
  const m = new Map(Object.entries(init));
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k), has: (k) => m.has(k) };
};
const broken = { getItem() { throw new Error('private mode'); }, setItem() { throw new Error('private mode'); }, removeItem() { throw new Error('private mode'); } };
const DAY = 864e5;
const NOW = Date.UTC(2026, 11, 8);
const saved = (v, t = NOW) => fakeStore({ 'ggi-consent': JSON.stringify({ v, t }) });

describe('თანხმობის ჩაწერა და წაკითხვა', () => {
  it('ჩაწერილი პასუხი იკითხება უკან', () => {
    for (const choice of ['yes', 'no']) {
      const store = fakeStore();
      expect(writeConsent(choice, store, NOW)).toBe(true);
      expect(readConsent(store, NOW + DAY)).toBe(choice);
    }
  });

  it('პასუხის გარეშე null-ია', () => {
    expect(readConsent(fakeStore(), NOW)).toBeNull();
  });

  it('სხვა მნიშვნელობა არ იწერება', () => {
    const store = fakeStore();
    for (const bad of ['', 'maybe', 'YES', true, 1, null, undefined, {}]) expect(writeConsent(bad, store, NOW), String(bad)).toBe(false);
    expect(store.has('ggi-consent')).toBe(false);
  });

  it('ერთი წლის შემდეგ ისევ ვკითხავთ და ძველი ჩანაწერი იშლება', () => {
    const store = saved('yes');
    expect(readConsent(store, NOW + 364 * DAY)).toBe('yes');
    expect(readConsent(store, NOW + 365 * DAY)).toBeNull();
    expect(store.has('ggi-consent')).toBe(false);
  });

  it('მომავლის თარიღით ჩაწერილი პასუხი არ ითვლება', () => {
    const store = saved('yes', NOW + DAY);
    expect(readConsent(store, NOW)).toBeNull();
    expect(store.has('ggi-consent')).toBe(false);
  });

  it('გაფუჭებული ჩანაწერი არასდროს ნიშნავს თანხმობას', () => {
    const cases = ['yes', '"yes"', 'true', '1', '{', '{}', '[]', '{"v":"yes"}', '{"v":"yes","t":"x"}', '{"v":"yes","t":null}', '{"v":"YES","t":1}', '{"v":true,"t":1}', '{"t":1}', 'null', ''];
    for (const raw of cases) expect(readConsent(fakeStore({ 'ggi-consent': raw }), NOW), raw).toBeNull();
  });

  it('თუ მეხსიერება მიუწვდომელია (პირადი რეჟიმი), პასუხი null-ია და ჩაწერა false', () => {
    expect(readConsent(broken, NOW)).toBeNull();
    expect(writeConsent('yes', broken, NOW)).toBe(false);
  });
});

describe('როდის ჩანს ბანერი და როდის ირთვება ანალიტიკა', () => {
  const key = 'phc_x';

  it('გასაღების გარეშე არც ბანერია, არც ანალიტიკა, თანხმობის მიუხედავად', () => {
    for (const k of ['', undefined, null]) {
      for (const choice of ['yes', 'no', null]) {
        expect(needsBanner({ key: k, choice, gpc: false })).toBe(false);
        expect(allowed({ key: k, choice })).toBe(false);
      }
    }
  });

  it('ბანერი ჩანს მხოლოდ მაშინ, როცა პასუხი ჯერ არ არის', () => {
    expect(needsBanner({ key, choice: null, gpc: false })).toBe(true);
    expect(needsBanner({ key, choice: 'yes', gpc: false })).toBe(false);
    expect(needsBanner({ key, choice: 'no', gpc: false })).toBe(false);
  });

  it('Global Privacy Control უკვე „არა“-ა: ბანერი არ ჩანს და ანალიტიკა გამორთულია', () => {
    expect(needsBanner({ key, choice: null, gpc: true })).toBe(false);
    expect(allowed({ key, choice: null, gpc: true })).toBe(false);
  });

  it('ანალიტიკა ირთვება მხოლოდ მკაფიო „კი“-ზე', () => {
    expect(allowed({ key, choice: 'yes' })).toBe(true);
    for (const choice of ['no', null, undefined, '', true, 'YES', 1]) expect(allowed({ key, choice }), String(choice)).toBe(false);
  });

  it('მკაფიო თანხმობა ძალაშია მაშინაც, თუ ბრაუზერი GPC-ს აგზავნის (ვიზიტორმა თვითონ ჩართო კონფიდენციალურობის გვერდიდან)', () => {
    expect(allowed({ key, choice: 'yes', gpc: true })).toBe(true);
  });
});

describe('მისამართების გაწმენდა', () => {
  it('შესვლის კოდები, გამოწერის გასაღები, მოწვევის კოდი და ელფოსტა იშლება', () => {
    expect(cleanUrl('https://ggi.ge/profile/?code=abc123')).toBe('https://ggi.ge/profile/');
    expect(cleanUrl('https://ggi.ge/unsubscribe/?t=11111111-1111-4111-8111-111111111111')).toBe('https://ggi.ge/unsubscribe/');
    expect(cleanUrl('https://ggi.ge/?ref=0a1b2c3d4e')).toBe('https://ggi.ge/');
    expect(cleanUrl('https://ggi.ge/login/?next=%2Fpublishers%2Fjoin%2F%3Ft%3Dabc')).toBe('https://ggi.ge/login/');
    expect(cleanUrl('https://ggi.ge/login/?email=a%40b.ge&token=x&token_hash=y&redirect_to=https%3A%2F%2Fggi.ge%2F')).toBe('https://ggi.ge/login/');
    expect(cleanUrl('https://ggi.ge/profile/?error=access_denied&error_description=Email+link+is+invalid')).toBe('https://ggi.ge/profile/?error=access_denied');
    expect(cleanUrl('http://localhost:4321/ggi/profile/?access_token=a&refresh_token=b')).toBe('http://localhost:4321/ggi/profile/');
  });

  it('# ნაწილი მთლიანად იჭრება (იქ შეიძლება შესვლის გასაღები იყოს)', () => {
    expect(cleanUrl('https://ggi.ge/profile/#access_token=eyJhbGciOi.x.y&refresh_token=r&type=magiclink')).toBe('https://ggi.ge/profile/');
    expect(cleanUrl('https://ggi.ge/how-we-work/#rewards')).toBe('https://ggi.ge/how-we-work/');
  });

  it('ფილტრების და რეკლამის ნიშნულების პარამეტრები რჩება', () => {
    expect(cleanUrl('https://ggi.ge/games/?genre=RPG&platform=PC&ref=0a1b2c3d4e#top')).toBe('https://ggi.ge/games/?genre=RPG&platform=PC');
    expect(cleanUrl('https://ggi.ge/?utm_source=facebook&utm_campaign=launch')).toBe('https://ggi.ge/?utm_source=facebook&utm_campaign=launch');
  });

  it('განმეორებული საიდუმლო პარამეტრიც მთლიანად იშლება', () => {
    expect(cleanUrl('https://ggi.ge/?code=a&x=1&code=b')).toBe('https://ggi.ge/?x=1');
  });

  it('რაც მისამართი არ არის, უცვლელი რჩება', () => {
    for (const v of ['', 'RPG', '/games/?code=1', 'code=abc', 'mailto:a@b.ge', 'ftp://x/?code=1', 42, null, undefined, true]) expect(cleanUrl(v)).toBe(v);
    const obj = { a: 1 };
    expect(cleanUrl(obj)).toBe(obj);
  });

  it('გაუმართავი მისამართი არ აგდებს შეცდომას', () => {
    expect(cleanUrl('https://')).toBe('https://');
    expect(cleanUrl('http://[bad')).toBe('http://[bad');
  });
});

describe('scrub: მოვლენის გაწმენდა გაგზავნამდე', () => {
  const SECRET = 'https://ggi.ge/profile/?code=SECRETCODE&genre=RPG#access_token=SECRETTOKEN';
  const CLEAN = 'https://ggi.ge/profile/?genre=RPG';

  it('წმენდს ყველა ადგილს, სადაც PostHog მისამართს წერს', () => {
    const event = scrub({
      event: '$pageview',
      properties: {
        $current_url: SECRET, $referrer: SECRET, $initial_current_url: SECRET, $prev_pageview_url: SECRET, $session_entry_url: SECRET, $pathname: '/profile/', $host: 'ggi.ge', member: true, count: 3,
        $set: { $current_url: SECRET, plan: 'x' }, $set_once: { $initial_current_url: SECRET, $initial_referrer: SECRET },
        $elements: [{ tag_name: 'a', attr__href: SECRET, $el_text: 'გახსნა' }, { tag_name: 'div', nth_child: 2 }],
      },
      $set: { $current_url: SECRET }, $set_once: { $initial_current_url: SECRET },
    });
    expect(JSON.stringify(event)).not.toMatch(/SECRET/);
    expect(event.properties.$current_url).toBe(CLEAN);
    expect(event.properties.$set_once.$initial_referrer).toBe(CLEAN);
    expect(event.properties.$elements[0]).toEqual({ tag_name: 'a', attr__href: CLEAN, $el_text: 'გახსნა' });
    expect(event.$set.$current_url).toBe(CLEAN);
  });

  it('გვერდის სათაური არ იგზავნება (პროფილზე იქ წევრის სახელია)', () => {
    const event = scrub({ event: '$pageview', properties: { title: 'ტესტერი — GGI', $pathname: '/profile/' } });
    expect(event.properties).toEqual({ $pathname: '/profile/' });
  });

  it('დანარჩენ თვისებებს არ ეხება', () => {
    const event = scrub({ event: 'filter', properties: { key: 'genre', value: 'RPG', on: true, n: 0, list: ['a'], nothing: null } });
    expect(event).toEqual({ event: 'filter', properties: { key: 'genre', value: 'RPG', on: true, n: 0, list: ['a'], nothing: null } });
  });

  it('აბრუნებს იმავე მოვლენას (PostHog null-ზე მოვლენას აგდებს)', () => {
    const event = { event: 'x', properties: {} };
    expect(scrub(event)).toBe(event);
  });

  it('უცნაურ შეტანაზე არ ვარდება', () => {
    for (const v of [null, undefined, 'text', 0, { event: 'x' }, { properties: null }, { properties: { $elements: 'no' } }, { properties: { $elements: [null, 'x', 3] } }, { properties: { $set: 'x' } }]) {
      expect(() => scrub(v)).not.toThrow();
      expect(scrub(v)).toBe(v);
    }
  });
});

describe('მისამართები ტექსტის შიგნით', () => {
  it('ტექსტში ჩაწერილი მისამართიც იწმინდება, დანარჩენი ტექსტი რჩება', () => {
    expect(cleanText('ნახე https://ggi.ge/profile/?code=SECRET#x და https://ggi.ge/?ref=0a1b2c3d4e&utm_source=fb აქ')).toBe('ნახე https://ggi.ge/profile/ და https://ggi.ge/?utm_source=fb აქ');
    expect(cleanText('attr__href="https://ggi.ge/unsubscribe/?t=SECRET"nth-child="1"')).toBe('attr__href="https://ggi.ge/unsubscribe/"nth-child="1"');
  });
  it('ტექსტი მისამართის გარეშე უცვლელია; არასტრიქონი უცვლელია', () => {
    for (const v of ['', 'უფასო 70', 'code=abc', '/games/?code=1', 42, null, undefined]) expect(cleanText(v)).toBe(v);
  });
});

describe('დაჭერილი ელემენტები: ატრიბუტების თეთრი სია', () => {
  it('რჩება მხოლოდ ნებადართული ატრიბუტები; იდენტიფიკატორები და უცნობი data-* იშლება', () => {
    const event = scrub({ event: '$autocapture', properties: { $elements: [
      { tag_name: 'button', $el_text: 'სასარგებლოა', classes: ['btn'], attr__class: 'btn', attr__type: 'button', 'attr__data-key': 'genre', 'attr__data-value': 'RPG', 'attr__data-store-link': 'hellven',
        'attr__data-review': 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'attr__data-user': 'USERID', 'attr__data-astro-cid-x': '', attr__value: 'TYPED', attr__title: 'x', nth_child: 1, nth_of_type: 1 },
      { tag_name: 'a', attr__href: 'https://ggi.ge/?ref=0a1b2c3d4e', 'attr__aria-label': 'მთავარი', attr__id: 'home', 'attr__data-groups': '[{"key":"x"}]' },
    ] } });
    expect(event.properties.$elements).toEqual([
      { tag_name: 'button', $el_text: 'სასარგებლოა', classes: ['btn'], attr__class: 'btn', attr__type: 'button', 'attr__data-key': 'genre', 'attr__data-value': 'RPG', 'attr__data-store-link': 'hellven', nth_child: 1, nth_of_type: 1 },
      { tag_name: 'a', attr__href: 'https://ggi.ge/', 'attr__aria-label': 'მთავარი', attr__id: 'home' },
    ]);
  });

  it('იგივე წესი ელემენტების სტრიქონზე ($elements_chain)', () => {
    const chain = 'button.chip:attr__aria-pressed="false"attr__class="chip"attr__data-astro-cid-2t5tmnod=""attr__data-key="price"attr__data-user="USERID"attr__type="button"nth-child="1"nth-of-type="1"text="უფასო 70";'
      + 'a.card:attr__class="card"attr__data-groups="[{\\"key\\":\\"price\\",\\"x\\":\\"SECRETJSON\\"}]"attr__href="https://ggi.ge/games/x/?code=SECRETCODE#SECRETHASH"nth-child="2"';
    const event = scrub({ event: '$autocapture', properties: { $elements_chain: chain } });
    expect(event.properties.$elements_chain).toBe('button.chip:attr__aria-pressed="false"attr__class="chip"attr__data-key="price"attr__type="button"nth-child="1"nth-of-type="1"text="უფასო 70";'
      + 'a.card:attr__class="card"attr__href="https://ggi.ge/games/x/"nth-child="2"');
    expect(event.properties.$elements_chain).not.toMatch(/SECRET|USERID/);
  });

  it('cleanChain არასტრიქონს არ ეხება', () => {
    for (const v of [null, undefined, 5, ['a']]) expect(cleanChain(v)).toBe(v);
  });
});

describe('PostHog-ის ჩანაწერების ამოცნობა (უარზე იშლება)', () => {
  it('PostHog-ის გასაღებებს ცნობს', () => {
    for (const k of ['ph_phc_abc_posthog', 'ph_phc_abc_window_id', '__ph_opt_in_out_phc_abc', 'posthog_something', 'PH_x']) expect(isAnalyticsKey(k), k).toBe(true);
  });
  it('საიტის საკუთარ ჩანაწერებს არ ეხება', () => {
    for (const k of ['ggi-consent', 'ggi-ref', 'sb-localhost-auth-token', 'sb-jqaqyqbsteggvbyxwzsz-auth-token', 'graph', 'alpha_ph_', '', null, undefined, 5]) expect(isAnalyticsKey(k), String(k)).toBe(false);
  });
});
