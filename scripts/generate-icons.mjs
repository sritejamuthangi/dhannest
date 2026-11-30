// Rasterizes public/icons/icon.svg into the PNG icons used by the web app manifest and iOS.
// Run after changing the logo: `node scripts/generate-icons.mjs` (uses Playwright's Chromium).
import { readFileSync, writeFileSync } from 'node:fs';
import { chromium } from '@playwright/test';

const source = readFileSync('public/icons/icon.svg', 'utf8');
const defs = /<defs>[\s\S]*?<\/defs>/.exec(source)?.[0] ?? '';
const mark = /<g id="mark">[\s\S]*?<\/g>/.exec(source)?.[0] ?? '';

/**
 * Full-bleed square (no rounded corners) with the mark scaled into the center. Used for
 * maskable icons (content must fit the 80% safe zone) and the iOS home-screen icon.
 */
function fullBleed(scale) {
  const offset = (64 - 64 * scale) / 2;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">${defs}<rect width="64" height="64" fill="url(#bg)"/><g transform="translate(${offset} ${offset}) scale(${scale})">${mark}</g></svg>`;
}

const outputs = [
  { file: 'public/icons/icon-192.png', size: 192, svg: source },
  { file: 'public/icons/icon-512.png', size: 512, svg: source },
  { file: 'public/icons/maskable-512.png', size: 512, svg: fullBleed(0.72) },
  { file: 'src/app/apple-icon.png', size: 180, svg: fullBleed(0.86) },
];

const browser = await chromium.launch();
const page = await browser.newPage({ deviceScaleFactor: 1 });
for (const { file, size, svg } of outputs) {
  await page.setViewportSize({ width: size, height: size });
  const encoded = Buffer.from(svg).toString('base64');
  await page.setContent(
    `<html><body style="margin:0;background:transparent"><img src="data:image/svg+xml;base64,${encoded}" width="${size}" height="${size}" style="display:block"></body></html>`,
  );
  await page.waitForLoadState('load');
  writeFileSync(file, await page.screenshot({ omitBackground: true, type: 'png' }));
  console.info(`wrote ${file}`);
}
writeFileSync('src/app/icon.svg', source);
console.info('wrote src/app/icon.svg');
await browser.close();
