// გაზიარების სურათი (og:image), 1200×630: public/img/brand/share.png.
// იგივე სტილია, რაც მთავარი გვერდის ბანერს აქვს. ხელით ეშვება, როცა ლოგო ან სლოგანი იცვლება:
//   node scripts/build-share.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { chromium } from '@playwright/test';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const font = (pkg, file) => pathToFileURL(path.join(root, 'node_modules/@fontsource-variable', pkg, 'files', file)).href;
const logo = fs.readFileSync(path.join(root, 'public/img/brand/ggi-logo.svg'), 'utf8');
const out = path.join(root, 'public/img/brand/share.png');

const html = `<!doctype html><html lang="ka"><head><meta charset="utf-8"><style>
  @font-face { font-family: Display; src: url('${font('space-grotesk', 'space-grotesk-latin-wght-normal.woff2')}') format('woff2'); font-weight: 300 700; }
  @font-face { font-family: Ka; src: url('${font('noto-sans-georgian', 'noto-sans-georgian-georgian-wght-normal.woff2')}') format('woff2'); font-weight: 100 900; }
  * { box-sizing: border-box; margin: 0; }
  body { width: 1200px; height: 630px; overflow: hidden; position: relative; color: #fff; font-family: Display, Ka, sans-serif;
    background: radial-gradient(120% 140% at 85% 0%, #2a0b0f 0%, #0b0c10 55%); }
  .stripe { position: absolute; top: -20%; height: 140%; transform: skewX(-32deg); background: #e5202e; }
  .s1 { right: 3%; width: 170px; } .s2 { right: 21%; width: 50px; background: #ff6b73; opacity: .85; } .s3 { right: 28%; width: 14px; opacity: .6; }
  .ridge { position: absolute; left: 0; right: 0; bottom: 0; width: 100%; height: 40%; fill: none; stroke: #3a3f4b; stroke-width: 1.2; }
  .in { position: absolute; left: 72px; top: 64px; right: 72px; bottom: 64px; display: flex; flex-direction: column; }
  .logo svg { display: block; height: 76px; width: auto; }
  h1 { margin-top: auto; font-size: 82px; line-height: 1; letter-spacing: -.02em; text-transform: uppercase; font-weight: 700; }
  h1 em { font-style: normal; color: #e5202e; }
  .ka { margin-top: 22px; font: 600 30px Ka, sans-serif; }
  .site { margin-top: 18px; font: 500 22px Ka, sans-serif; color: #9aa0ac; }
</style></head><body>
  <span class="stripe s1"></span><span class="stripe s2"></span><span class="stripe s3"></span>
  <svg class="ridge" viewBox="0 0 1200 220" preserveAspectRatio="none"><polyline points="0,200 90,170 150,185 240,120 300,150 380,70 430,110 500,40 560,95 620,60 700,130 770,100 850,160 930,125 1010,175 1100,150 1200,190"/></svg>
  <div class="in">
    <div class="logo">${logo}</div>
    <h1>Built in <em>Georgia</em>.<br>Played everywhere.</h1>
    <p class="ka">შექმნილი საქართველოში. ნათამაშები ყველგან.</p>
    <p class="site">ქართული გეიმინგის სახლი</p>
  </div>
</body></html>`;

const tmp = path.join(root, 'node_modules/.cache-share.html');
fs.writeFileSync(tmp, html);
const browser = await chromium.launch();
try {
  const page = await browser.newPage({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 1 });
  await page.goto(pathToFileURL(tmp).href);
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: out, type: 'png' });
} finally {
  await browser.close();
  fs.rmSync(tmp, { force: true });
}
console.log(`${path.relative(root, out)}: ${Math.round(fs.statSync(out).size / 1024)} KB`);
