/**
 * UI-1 — write the planned screenshot matrix as CSV (no browser, no new deps).
 * Output: scripts/ui-shots/out/manifest.csv
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '../..');
const outDir = path.join(__dirname, 'out');

const THEME_KEYS = [
  'integration-blue',
  'neon-protocol',
  'parchment-ledger',
  'bone-reliquary',
  'phosphor-terminal',
  'noir-crimson',
  'glass-spire',
  'ember-depths',
  'wood-elf-grove',
  'dark-elf-umbrance',
  'high-elf-spire',
  'dwarf-forgehall',
  'orc-warcamp',
  'dragon-hoard',
  'phoenix-ashrise',
  'cyborg-chassis',
  'angelic-radiance',
  'infernal-pact',
  'undead-ossuary',
  'fae-glamour',
  'goblin-scrapheap',
  'merfolk-abyss',
  'vampire-nocturne',
  'dark-fantasy',
  'nocturnal-high-fantasy',
  'warm-tavern',
  'deep-sci-fi',
];

const WIDTHS = [390, 1280];
const SLOTS = [
  'prose',
  'options',
  'modal',
  'hud',
  'btn-normal',
  'btn-hover',
  'btn-pressed',
  'btn-disabled',
];

fs.mkdirSync(outDir, { recursive: true });
const rows = [['themeKey', 'width', 'slot', 'status', 'note']];
for (const themeKey of THEME_KEYS) {
  for (const width of WIDTHS) {
    for (const slot of SLOTS) {
      rows.push([
        themeKey,
        String(width),
        slot,
        'planned',
        'capture deferred — compare saved shots with compare.mjs (see README.md)',
      ]);
    }
  }
}

const csv = rows.map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(',')).join('\n') + '\n';
const csvPath = path.join(outDir, 'manifest.csv');
fs.writeFileSync(csvPath, csv);

const contact = path.join(outDir, 'CONTACT-SHEET.txt');
fs.writeFileSync(
  contact,
  [
    'UI-1 contact sheet placeholder',
    `themes=${THEME_KEYS.length} widths=${WIDTHS.length} slots=${SLOTS.length}`,
    `cells=${THEME_KEYS.length * WIDTHS.length * SLOTS.length}`,
    `manifest=${path.relative(root, csvPath)}`,
    'No PNGs written by the manifest. Compare saved PNGs with compare.mjs.',
    '',
  ].join('\n'),
);

console.log(`ui:shots wrote ${rows.length - 1} planned cells → ${path.relative(root, csvPath)}`);
console.log(`contact placeholder → ${path.relative(root, contact)}`);
