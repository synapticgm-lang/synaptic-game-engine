/**
 * UI-2 network and font check (D-148). Serves the built app (dist/) with `vite preview`,
 * opens it in the installed Chrome or Edge, records every network request, and asks
 * document.fonts.check about each face the themes declare.
 *
 *   npm run build
 *   node scripts/ui-shots/network-check.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import puppeteer from 'puppeteer-core';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '../..');
const outDir = path.join(__dirname, 'out');
const port = 4317;
const base = `http://127.0.0.1:${port}/`;

/** Faces named by theme catalog stacks, display stacks and the stylesheet. */
const FACES = [
  ['Inter', [400, 500, 600, 700]],
  ['Cinzel', [400, 600, 700]],
  ['Cinzel Decorative', [700]],
  ['Cormorant Garamond', [400, 600]],
  ['Crimson Pro', [400, 600]],
  ['Grenze Gotisch', [400, 600]],
  ['Libre Baskerville', [400, 700]],
  ['MedievalSharp', [400]],
  ['Orbitron', [500, 700]],
  ['Special Elite', [400]],
  ['Spectral', [400, 600]],
  ['Bangers', [400]],
];

const browsers = [
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
];
const executablePath = browsers.find((p) => fs.existsSync(p));
if (!executablePath) throw new Error('No Chrome or Edge found');
if (!fs.existsSync(path.join(root, 'dist', 'index.html'))) throw new Error('Run npm run build first');

const preview = spawn(
  process.execPath,
  [path.join(root, 'node_modules', 'vite', 'bin', 'vite.js'), 'preview', '--port', String(port), '--strictPort', '--host', '127.0.0.1'],
  { cwd: root, stdio: 'ignore' },
);

async function waitForServer() {
  for (let i = 0; i < 60; i++) {
    try {
      const res = await fetch(base);
      if (res.ok) return;
    } catch {
      /* not up yet */
    }
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error('preview server did not start');
}

let browser;
try {
  await waitForServer();
  browser = await puppeteer.launch({ executablePath, headless: true });
  const page = await browser.newPage();
  const requests = [];
  page.on('request', (req) => requests.push(req.url()));
  await page.setViewport({ width: 1280, height: 800 });
  await page.goto(base, { waitUntil: 'networkidle0', timeout: 60000 });

  // Ask for every declared face so the browser fetches its file, as a theme that uses it would.
  const fonts = await page.evaluate(async (faces) => {
    const rows = [];
    for (const [family, weights] of faces) {
      for (const weight of weights) {
        const spec = `${weight} 16px "${family}"`;
        try {
          await document.fonts.load(spec, 'SynapticGM Aa');
        } catch {
          /* reported by check below */
        }
        const declared = [...document.fonts].some(
          (f) => f.family.replace(/["']/g, '') === family && f.status === 'loaded',
        );
        rows.push({ family, weight, check: document.fonts.check(spec, 'SynapticGM Aa'), loadedFace: declared });
      }
      // Italic prose face
      if (family === 'Libre Baskerville') {
        const spec = `italic 400 16px "${family}"`;
        await document.fonts.load(spec, 'SynapticGM Aa').catch(() => undefined);
        rows.push({
          family,
          weight: '400 italic',
          check: document.fonts.check(spec, 'SynapticGM Aa'),
          loadedFace: [...document.fonts].some((f) => f.family.replace(/["']/g, '') === family && f.style === 'italic' && f.status === 'loaded'),
        });
      }
    }
    return rows;
  }, FACES);

  await new Promise((r) => setTimeout(r, 1000));
  const google = requests.filter((u) => /fonts\.googleapis\.com|fonts\.gstatic\.com/.test(u));
  const fontFiles = requests.filter((u) => /\.(woff2?|ttf|otf)(\?|$)/.test(u));
  const external = requests.filter((u) => /^https?:/.test(u) && !u.startsWith(base));
  const missing = fonts.filter((f) => !f.check || !f.loadedFace);

  const transferred = await page.evaluate(() =>
    performance
      .getEntriesByType('resource')
      .filter((e) => /\.(css|js|woff2?)(\?|$)/.test(e.name) || e.initiatorType === 'css')
      .map((e) => ({ name: e.name.replace(location.origin, ''), bytes: e.transferSize || e.encodedBodySize })),
  );

  const report = {
    url: base,
    browser: executablePath,
    requestCount: requests.length,
    googleFontRequests: google,
    externalRequests: external,
    fontFileRequests: fontFiles.map((u) => u.replace(base, '')),
    fonts,
    missingFaces: missing,
    resources: transferred,
  };
  fs.mkdirSync(outDir, { recursive: true });
  fs.writeFileSync(path.join(outDir, 'network-check.json'), JSON.stringify(report, null, 2));

  console.log(`requests: ${requests.length}`);
  console.log(`Google Fonts requests: ${google.length}`);
  console.log(`external requests: ${external.length}${external.length ? ' ' + external.join(', ') : ''}`);
  console.log(`local font files fetched: ${fontFiles.length}`);
  console.log(`faces checked: ${fonts.length}, missing: ${missing.length}`);
  for (const f of missing) console.log(`  missing ${f.family} ${f.weight}`);
  process.exitCode = google.length === 0 && missing.length === 0 ? 0 : 1;
} finally {
  if (browser) await browser.close();
  preview.kill();
}
