// გაზიარების მეტამონაცემები (og:url, og:image): რას ხედავს Facebook, მესენჯერი ან Discord, როცა ბმულს აზიარებენ.
// მისამართები სრული უნდა იყოს და იქ მიუთითებდეს, სადაც საიტი სინამდვილეში დევს: Facebook og:url-ს მიჰყვება და
// მეტამონაცემებს იქიდან კითხულობს. ამიტომ აქ გამოქვეყნების მისამართია (PUBLIC_DEPLOY_ORIGIN), არა canonical-ის.

export const DEFAULT_IMAGE = '/img/brand/share.png'; // scripts/build-share.mjs
export const DEFAULT_SIZE = { width: 1200, height: 630 };

const trim = (v) => String(v ?? '').replace(/\/+$/, '');

// origin: 'https://chubabria.github.io' ან 'https://ggi.ge'; base: '' ან '/ggi'; path: გვერდი ('/games/x/');
// image: საიტის ფაილი ('/img/…') ან გარე https მისამართი (მაღაზიის ყდა). სხვა ყველაფერზე საერთო სურათია.
export function shareMeta({ origin, base = '', path = '/', image } = {}) {
  const root = trim(origin) + trim(base);
  const text = typeof image === 'string' ? image.trim() : '';
  const external = /^https:\/\/[^\s"'<>\\]+$/.test(text);
  const local = /^\/[^/\\]/.test(text) && !text.includes('..') && !/[\s"'<>\\]/.test(text);
  const isDefault = !external && !local;
  return {
    url: root + (String(path || '/').startsWith('/') ? path || '/' : `/${path}`),
    image: external ? text : root + (local ? text : DEFAULT_IMAGE),
    isDefault,
    ...(isDefault ? DEFAULT_SIZE : {}),
  };
}
