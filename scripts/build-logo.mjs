import fs from 'node:fs';
import sharp from 'sharp';
const RED = '#e30613', WHITE = '#ffffff';
const P = (pts, dx = 0, dy = 0, sx = 1) => 'M' + pts.map(([x, y]) => `${+((x - dx) * sx).toFixed(1)} ${+(y - dy).toFixed(1)}`).join('L') + 'Z';
// ნიშანი: იზომეტრიული ბადე, დახრა 0.6, ვერტიკალური გვერდები
const whiteG = [[218,0],[218,61.5],[58,157.5],[58,240],[156,298.8],[156,209.5],[218,172.3],[218,398],[0,267.2],[0,130.8]];
const tongue = [[98,230],[98,168.3],[192,111.9],[218,127.5],[218,158]];
const redG = [[244,398],[244,161.8],[361.8,91.2],[411.5,121],[300,188],[300,299],[345.5,271.7],[345.5,337]];
const redOne = [[430,144.5],[430,286.5],[376,318.9],[376,230],[336,254],[336,200.9]];
const redTop = [[244,7.5],[340,68],[282,103],[244,80.2]];
const markPaths = `<path fill="${WHITE}" d="${P(whiteG)}${P(tongue)}"/><path fill="${RED}" d="${P(redG)}${P(redOne)}${P(redTop)}"/>`;
const mark = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 430 398" role="img" aria-label="GGI">${markPaths}</svg>\n`;
// სიტყვა GGi: ორივე G ერთი და იგივე ფორმაა
const G = [[975,145],[931,186],[827,186],[807,205.5],[807,262],[818,273],[905.5,273],[911.5,268],[911.5,247],[844.5,247],[870.5,210],[960.5,210],[960.5,283.5],[931.5,314],[791.5,314],[759,283.5],[759,195.5],[810,145]];
const sx = 209 / 216;
const g = (off) => 'M' + G.map(([x, y]) => `${+((x - 759) * sx + off).toFixed(1)} ${+(y - 145).toFixed(1)}`).join('L') + 'Z';
const iStem = [[443.5,86],[489,86],[489,169],[443.5,169]], iTop = [[489,0],[489,65],[443.5,65],[443.5,31.5],[473.5,0]];
const wordPaths = (ox, oy, s) => `<g transform="translate(${ox} ${oy}) scale(${s})"><path fill="${WHITE}" d="${g(0)}${g(225)}${P(iStem)}"/><path fill="${RED}" d="${P(iTop)}"/></g>`;
const word = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 489 169" role="img" aria-label="GGI">${wordPaths(0, 0, 1)}</svg>\n`;
// ჰორიზონტალური ვერსია: ნიშანი | GGi
const lockup = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1130 398" role="img" aria-label="GGI — Georgian Game Industry">${markPaths}<rect x="524" y="40" width="3" height="330" fill="${WHITE}"/>${wordPaths(614, 46, 1)}<g fill="${WHITE}" font-family="'Space Grotesk','Bahnschrift','Arial Narrow',Arial,sans-serif" font-weight="700" font-size="64" letter-spacing="1"><text x="612" y="296">GEORGIAN</text><text x="612" y="364">GAME INDUSTRY</text></g></svg>\n`;
const fav = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><rect width="512" height="512" rx="96" fill="#0b0b0d"/><g transform="translate(62 72) scale(0.9023)">${markPaths}</g></svg>\n`;
fs.mkdirSync('public/img/brand', { recursive: true });
fs.writeFileSync('public/img/brand/ggi-mark.svg', mark);
fs.writeFileSync('public/img/brand/ggi-wordmark.svg', word);
fs.writeFileSync('public/img/brand/ggi-logo.svg', lockup);
// იგივე ლოგო ღია ფონისთვის (პრესის გვერდი): თეთრი ნაწილი მუქია.
fs.writeFileSync('public/img/brand/ggi-logo-dark.svg', lockup.replaceAll(WHITE, '#101114'));
fs.writeFileSync('public/favicon.svg', fav);
// შედარება ორიგინალთან
const src = process.argv[2], out = process.argv[3];
if (!src || !out) process.exit(0);
const bg = (svg, w, h) => sharp(Buffer.from(svg), { density: 300 }).resize(w, h, { fit: 'contain', background: '#000' }).flatten({ background: '#000' }).png().toBuffer();
const a = await sharp(src).extract({ left: 120, top: 80, width: 480, height: 440 }).resize(960).png().toBuffer();
const b = await bg(mark, 860, 796);
const c = await sharp(src).extract({ left: 740, top: 130, width: 540, height: 200 }).resize(960).png().toBuffer();
const d = await bg(word, 960, 332);
await sharp({ create: { width: 1960, height: 1300, channels: 3, background: '#000' } }).composite([{ input: a, left: 0, top: 0 }, { input: b, left: 1030, top: 46 }, { input: c, left: 0, top: 920 }, { input: d, left: 1000, top: 932 }]).png().toFile(out);
