// გაზიარების მეტამონაცემები: og:url და og:image სრული მისამართებია და იქ მიუთითებს, სადაც საიტი დევს.
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import { shareMeta, DEFAULT_IMAGE, DEFAULT_SIZE } from '../../src/lib/share.js';

const pages = { origin: 'https://chubabria.github.io', base: '/ggi' };
const own = { origin: 'https://ggi.ge', base: '' };

describe('shareMeta', () => {
  it('GitHub Pages-ის ქვესაქაღალდე: მისამართშიც და სურათშიც ჩანს', () => {
    expect(shareMeta({ ...pages, path: '/games/hellven/' })).toEqual({
      url: 'https://chubabria.github.io/ggi/games/hellven/', image: `https://chubabria.github.io/ggi${DEFAULT_IMAGE}`, isDefault: true, ...DEFAULT_SIZE,
    });
  });
  it('საკუთარი დომენი: ქვესაქაღალდის გარეშე', () => {
    expect(shareMeta({ ...own, path: '/' })).toMatchObject({ url: 'https://ggi.ge/', image: `https://ggi.ge${DEFAULT_IMAGE}` });
    expect(shareMeta({ origin: 'https://ggi.ge/', base: '/', path: '/news/' }).url).toBe('https://ggi.ge/news/');
  });
  it('საიტის საკუთარი სურათი სრულ მისამართად იქცევა; ზომას არ ვაცხადებთ, რადგან არ ვიცით', () => {
    const m = shareMeta({ ...pages, path: '/games/they/', image: '/img/games/they.webp' });
    expect(m).toEqual({ url: 'https://chubabria.github.io/ggi/games/they/', image: 'https://chubabria.github.io/ggi/img/games/they.webp', isDefault: false });
  });
  it('მაღაზიის ყდა (გარე https) უცვლელად გადადის', () => {
    const cover = 'https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/1/header.jpg?t=1';
    expect(shareMeta({ ...pages, image: cover })).toMatchObject({ image: cover, isDefault: false });
    expect(shareMeta({ ...pages, image: `  ${cover} ` }).image).toBe(cover);
  });
  it('საეჭვო ან არასრული სურათი საერთო სურათით იცვლება', () => {
    const fallback = `https://chubabria.github.io/ggi${DEFAULT_IMAGE}`;
    for (const bad of [undefined, null, '', 42, 'http://cdn.example/a.png', '//cdn.example/a.png', 'img/a.png', 'javascript:alert(1)', 'data:image/png;base64,AAAA',
      '/img/../secret.png', '/img/a b.png', 'https://x.example/a.png" onerror="x', 'https://x.example/<script>', '/\\evil']) {
      expect(shareMeta({ ...pages, image: bad }), String(bad)).toMatchObject({ image: fallback, isDefault: true });
    }
  });
  it('ცარიელი გვერდი მთავარია', () => {
    expect(shareMeta({ ...own }).url).toBe('https://ggi.ge/');
    expect(shareMeta({ ...own, path: '' }).url).toBe('https://ggi.ge/');
    expect(shareMeta({ ...own, path: 'games/' }).url).toBe('https://ggi.ge/games/');
  });
  it('საერთო სურათი არსებობს და ზუსტად 1200×630 PNG-ია', () => {
    const file = fs.readFileSync(new URL(`../../public${DEFAULT_IMAGE}`, import.meta.url));
    expect(file.subarray(1, 4).toString()).toBe('PNG');
    expect({ width: file.readUInt32BE(16), height: file.readUInt32BE(20) }).toEqual(DEFAULT_SIZE);
    expect(file.length).toBeLessThan(600 * 1024); // Facebook-ისთვის მსუბუქი უნდა იყოს
  });
});

describe('გამოქვეყნება', () => {
  it('აწყობისას GitHub Pages-ის მისამართი გადაეცემა', () => {
    const yml = fs.readFileSync(new URL('../../.github/workflows/deploy.yml', import.meta.url), 'utf8');
    expect(yml).toContain('PUBLIC_DEPLOY_ORIGIN: ${{ steps.pages.outputs.origin }}');
  });
});
