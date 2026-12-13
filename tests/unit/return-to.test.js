import { describe, it, expect } from 'vitest';
import { safeNext, nextFrom, afterLogin, loginHref, authRedirect } from '../../src/lib/return-to.js';
import { parseProviders, providerList } from '../../src/lib/providers.js';

describe('safeNext: მხოლოდ საიტის საკუთარი გვერდი', () => {
  it('ჩვეულებრივი გვერდები გადის (search და # რჩება)', () => {
    expect(safeNext('/games/hellven/')).toBe('/games/hellven/');
    expect(safeNext('/games/hellven/#reviews')).toBe('/games/hellven/#reviews');
    expect(safeNext('/posts/view/?id=5')).toBe('/posts/view/?id=5');
    expect(safeNext('/dev/', '')).toBe('/dev/');
    expect(safeNext('/ggi/dev/', '/ggi')).toBe('/ggi/dev/');
    expect(safeNext('/ggi/dev/', '/ggi/')).toBe('/ggi/dev/');
  });

  it('სხვა საიტი: //, სქემა, უკუხაზი, დაშიფრული ხაზი', () => {
    for (const bad of [
      '//evil.com', '//evil.com/games/', '///evil.com', '/\\evil.com', '\\\\evil.com', '\\/evil.com',
      'https://evil.com', 'http://ggi.ge/games/', 'javascript:alert(1)', 'JaVaScRiPt:alert(1)', 'data:text/html,x',
      'evil.com', 'games/', ' /games/', '/games/ x', '/%2F%2Fevil.com', '/%2fevil.com', '/%5Cevil.com', '/%5c%5cevil.com',
      '/\tevil', '/\nevil', '/\u0000', '/games\\..\\..\\evil',
    ]) expect(safeNext(bad), JSON.stringify(bad)).toBeNull();
  });

  it('არა-ტექსტი, ცარიელი და ზედმეტად გრძელი', () => {
    for (const bad of [null, undefined, '', 0, {}, ['/games/'], `/${'a'.repeat(600)}`]) expect(safeNext(bad)).toBeNull();
  });

  it('შესვლის გვერდი (წრე) არ მიიღება, ნებისმიერი ფორმით', () => {
    for (const bad of ['/login/', '/login', '/login/?next=/games/', '/LOGIN/', '/%6Cogin/', '/./login/', '/games/../login/', '//login/'])
      expect(safeNext(bad), bad).toBeNull();
    expect(safeNext('/ggi/login/', '/ggi')).toBeNull();
    expect(safeNext('/loginx/')).toBe('/loginx/'); // სხვა გვერდია
  });

  it('base-ის გარეთ (GitHub Pages /ggi/) არ გადის, ../-ითაც', () => {
    expect(safeNext('/games/', '/ggi')).toBeNull();
    expect(safeNext('/ggi', '/ggi')).toBeNull();
    expect(safeNext('/ggiother/', '/ggi')).toBeNull();
    expect(safeNext('/ggi/../other/', '/ggi')).toBeNull();
    expect(safeNext('/ggi/%2e%2e/other/', '/ggi')).toBeNull();
  });

  it('../ ბილიკი სუფთავდება', () => {
    expect(safeNext('/games/../dev/')).toBe('/dev/');
  });
});

describe('nextFrom / afterLogin', () => {
  it('?next= იკითხება, საეჭვო უარყოფილია', () => {
    expect(nextFrom('?next=%2Fgames%2Fx%2F')).toBe('/games/x/');
    expect(nextFrom('?next=//evil.com')).toBeNull();
    expect(nextFrom('?next=https%3A%2F%2Fevil.com')).toBeNull();
    expect(nextFrom('')).toBeNull();
    expect(nextFrom(undefined)).toBeNull();
  });
  it('ნაგულისხმევი პროფილია', () => {
    expect(afterLogin('?next=%2Fdev%2F')).toBe('/dev/');
    expect(afterLogin('?next=%2F%2Fevil.com')).toBe('/profile/');
    expect(afterLogin('')).toBe('/profile/');
    expect(afterLogin('', '/ggi')).toBe('/ggi/profile/');
    expect(afterLogin('?next=%2Fggi%2Fdev%2F', '/ggi')).toBe('/ggi/dev/');
    expect(afterLogin('?next=%2Fdev%2F', '/ggi')).toBe('/ggi/profile/');
  });
});

describe('loginHref: „შესვლა“ ბმული მიმდინარე გვერდს ატარებს', () => {
  const here = (pathname, search = '', hash = '') => ({ pathname, search, hash });
  it('გვერდი next-ად', () => {
    expect(loginHref('/login/', here('/games/hellven/', '', '#reviews'))).toBe('/login/?next=%2Fgames%2Fhellven%2F%23reviews');
    expect(loginHref('/ggi/login/', here('/ggi/dev/'), '/ggi')).toBe('/ggi/login/?next=%2Fggi%2Fdev%2F');
  });
  it('მთავარი გვერდი და პროფილი: next-ის გარეშე (პროფილზე)', () => {
    expect(loginHref('/login/', here('/'))).toBe('/login/');
    expect(loginHref('/login/', here('/profile/'))).toBe('/login/');
    expect(loginHref('/ggi/login/', here('/ggi/'), '/ggi')).toBe('/ggi/login/');
  });
  it('შესვლის გვერდზე უკვე არსებული next რჩება, წრე არ იქმნება', () => {
    expect(loginHref('/login/', here('/login/', '?next=%2Fdev%2F'))).toBe('/login/?next=%2Fdev%2F');
    expect(loginHref('/login/', here('/login/', '?next=%2F%2Fevil.com'))).toBe('/login/');
    expect(loginHref('/login/', here('/login/'))).toBe('/login/');
  });
});

describe('authRedirect: მეილის და OAuth-ის დასაბრუნებელი მისამართი', () => {
  it('next-ით შესვლის გვერდზე ბრუნდება, უამისოდ პროფილზე', () => {
    expect(authRedirect('https://ggi.ge', '', '/games/x/')).toBe('https://ggi.ge/login/?next=%2Fgames%2Fx%2F');
    expect(authRedirect('https://ggi.ge', '', null)).toBe('https://ggi.ge/profile/');
    expect(authRedirect('https://ggi.ge', '', '//evil.com')).toBe('https://ggi.ge/profile/');
    expect(authRedirect('https://chubabria.github.io', '/ggi', '/ggi/dev/')).toBe('https://chubabria.github.io/ggi/login/?next=%2Fggi%2Fdev%2F');
    expect(authRedirect('https://chubabria.github.io/', '/ggi/', null)).toBe('https://chubabria.github.io/ggi/profile/');
  });
});

describe('PUBLIC_AUTH_PROVIDERS', () => {
  it('მძიმით გამოყოფილი სია', () => {
    expect(parseProviders('google')).toEqual(['google']);
    expect(parseProviders(' google , Discord ,')).toEqual(['google', 'discord']);
    expect(parseProviders('google,google')).toEqual(['google']);
    expect(parseProviders('')).toEqual([]);
    expect(parseProviders(undefined)).toEqual([]);
    expect(parseProviders('<x>,discord')).toEqual(['discord']);
  });
  it('ტექსტი: „Google-ით ან Discord-ით“', () => {
    expect(providerList([])).toBe('');
    expect(providerList(['google'])).toBe('Google-ით');
    expect(providerList(['google', 'discord'])).toBe('Google-ით ან Discord-ით');
  });
});
