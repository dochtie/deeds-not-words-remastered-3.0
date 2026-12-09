// Builds the printable class display pack (docs/Deeds-Not-Words-1909-Class-Display.pdf).
//
//   npm run display            -> PDF
//   npm run display -- --png   -> PDF plus a PNG preview of every page in display-preview/
//
// The pack is an HTML page (display/index.html) served by Vite, so it can import the
// game's own postcard data. Chromium prints it to PDF at A4.
import { mkdir, rm } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';
import { chromium } from '@playwright/test';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const out = resolve(root, 'docs/Deeds-Not-Words-1909-Class-Display.pdf');
const wantPng = process.argv.includes('--png');
const previewDir = resolve(root, 'display-preview');

async function launch() {
  try {
    return await chromium.launch();
  } catch (err) {
    const fallback = process.env.CHROMIUM_PATH ?? '/opt/pw-browsers/chromium';
    if (!existsSync(fallback)) throw err;
    return chromium.launch({ executablePath: fallback });
  }
}

const server = await createServer({
  root,
  configFile: resolve(root, 'vite.config.ts'),
  logLevel: 'warn',
  server: { host: '127.0.0.1', port: 0, strictPort: false },
});
await server.listen();
const base = server.resolvedUrls?.local?.[0] ?? 'http://127.0.0.1:5173/';
const browser = await launch();
try {
  const page = await browser.newPage();
  page.on('console', (msg) => {
    if (msg.type() === 'error') console.error('[page]', msg.text());
  });
  page.on('pageerror', (err) => console.error('[page error]', err.message));
  await page.goto(new URL('display/index.html', base).href, { waitUntil: 'load' });
  await page.waitForFunction(() => window.__DISPLAY_READY__ === true, null, { timeout: 120_000 });
  const count = await page.evaluate(() => window.__DISPLAY_PAGES__);
  await page.pdf({ path: out, preferCSSPageSize: true, printBackground: true });
  console.log(`Wrote ${count} pages to ${out}`);

  if (wantPng) {
    await rm(previewDir, { recursive: true, force: true });
    await mkdir(previewDir, { recursive: true });
    await page.emulateMedia({ media: 'print' });
    const sections = await page.$$('section.page');
    for (let i = 0; i < sections.length; i += 1) {
      await sections[i].screenshot({ path: resolve(previewDir, `page-${String(i + 1).padStart(2, '0')}.png`) });
    }
    console.log(`Wrote ${sections.length} previews to ${previewDir}`);
  }
} finally {
  await browser.close();
  await server.close();
}
