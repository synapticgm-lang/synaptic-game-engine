/**
 * UI-1 — contrast helpers for theme catalog colours.
 * Derivation (UI-3) will shrink the allowlist; this module only measures pairs.
 */

export type ContrastPairName =
  | 'text/panel'
  | 'muted/panel'
  | 'accent/panel'
  | 'text/bg'
  | 'muted/bg';

export interface ThemePreviewColors {
  accent: string;
  bg: string;
  panel: string;
  text: string;
  muted: string;
}

export interface ContrastFailure {
  themeKey: string;
  pair: ContrastPairName;
  ratio: number;
  minimum: number;
}

/** WCAG relative luminance for an sRGB hex (`#rgb` or `#rrggbb`). */
export function relativeLuminance(hex: string): number {
  const { r, g, b } = hexToRgb(hex);
  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
}

/** WCAG contrast ratio between two hex colours (order-independent). */
export function contrastRatio(a: string, b: string): number {
  const L1 = relativeLuminance(a);
  const L2 = relativeLuminance(b);
  const hi = Math.max(L1, L2);
  const lo = Math.min(L1, L2);
  return (hi + 0.05) / (lo + 0.05);
}

const TEXT_MIN = 4.5;

/** Pairs checked today (text / muted / accent-as-text on panel and bg). */
export function themeContrastPairs(preview: ThemePreviewColors): Array<{ pair: ContrastPairName; fg: string; bg: string; minimum: number }> {
  return [
    { pair: 'text/panel', fg: preview.text, bg: preview.panel, minimum: TEXT_MIN },
    { pair: 'muted/panel', fg: preview.muted, bg: preview.panel, minimum: TEXT_MIN },
    { pair: 'accent/panel', fg: preview.accent, bg: preview.panel, minimum: TEXT_MIN },
    { pair: 'text/bg', fg: preview.text, bg: preview.bg, minimum: TEXT_MIN },
    { pair: 'muted/bg', fg: preview.muted, bg: preview.bg, minimum: TEXT_MIN },
  ];
}

export function measureThemeContrast(themeKey: string, preview: ThemePreviewColors): ContrastFailure[] {
  const out: ContrastFailure[] = [];
  for (const row of themeContrastPairs(preview)) {
    const ratio = contrastRatio(row.fg, row.bg);
    if (ratio + 1e-9 < row.minimum) {
      out.push({ themeKey, pair: row.pair, ratio: round2(ratio), minimum: row.minimum });
    }
  }
  return out;
}

/**
 * Known catalog failures as of UI-1 (17 Dec 2026). UI-3 must empty this for text pairs.
 * Key form: `${themeKey}::${pair}`.
 */
export const THEME_CONTRAST_ALLOWLIST: ReadonlySet<string> = new Set([
  'integration-blue::muted/panel',
  'integration-blue::muted/bg',
  'parchment-ledger::accent/panel',
  'bone-reliquary::muted/panel',
  'bone-reliquary::accent/panel',
  'bone-reliquary::muted/bg',
  'phosphor-terminal::muted/panel',
  'phosphor-terminal::muted/bg',
  'noir-crimson::accent/panel',
  'glass-spire::muted/panel',
  'orc-warcamp::accent/panel',
  'vampire-nocturne::accent/panel',
]);

export function allowlistKey(themeKey: string, pair: ContrastPairName): string {
  return `${themeKey}::${pair}`;
}

function hexToRgb(hex: string): { r: number; g: number; b: number } {
  let h = hex.trim().replace(/^#/, '');
  if (h.length === 3) h = [...h].map((c) => c + c).join('');
  if (!/^[0-9a-fA-F]{6}$/.test(h)) {
    throw new Error(`themeContrast: not a hex colour: ${hex}`);
  }
  const n = parseInt(h, 16);
  return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
}

function channel(c: number): number {
  const s = c / 255;
  return s <= 0.04045 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}
