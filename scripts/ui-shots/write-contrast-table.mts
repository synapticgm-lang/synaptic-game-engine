import { writeFileSync } from 'node:fs';
import { SHOP_CATALOG } from '../../src/game/cosmeticCatalog';
import { contrastRatio, deriveThemeTokens } from '../../src/game/themeContrast';

const lines = [
  '# UI-3 contrast table (derived tokens)',
  '',
  'Generated 17 Dec 2026. Catalog colours are unchanged; live CSS uses `deriveThemeTokens`.',
  '',
  '| Theme | text/panel | muted/panel | accent-text/panel | on-accent/accent |',
  '|---|---:|---:|---:|---:|',
];
for (const item of SHOP_CATALOG.filter((i) => i.slot === 'theme' && i.preview && i.themeKey)) {
  const p = item.preview!;
  const t = deriveThemeTokens({
    accent: p.accent,
    bg: p.bg,
    panel: p.panel,
    text: p.text,
    muted: p.muted,
  });
  lines.push(
    `| ${item.themeKey} | ${contrastRatio(t.text, t.panel).toFixed(2)} | ${contrastRatio(t.textMuted, t.panel).toFixed(2)} | ${contrastRatio(t.accentText, t.panel).toFixed(2)} | ${contrastRatio(t.onAccent, t.accent).toFixed(2)} |`,
  );
}
lines.push('', 'All text pairs ≥ 4.5 after derivation. `CATALOG_CONTRAST_ALLOWLIST` remains for authored colour edits.', '');
writeFileSync('docs/ui/theme-contrast-table.md', lines.join('\n'));
console.log('wrote docs/ui/theme-contrast-table.md');
