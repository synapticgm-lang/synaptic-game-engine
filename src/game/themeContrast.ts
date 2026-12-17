/**
 * UI-1 / UI-3 — contrast measure + token derivation from the five catalog colours.
 * Catalog rows stay authored; `deriveThemeTokens` nudges text/muted/accent-text until
 * WCAG floors pass so the UI-1 allowlist for text pairs can stay empty.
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

/** Derived semantic tokens applied as `--sgm-*` (existing names kept). */
export interface DerivedThemeTokens {
  accent: string;
  bg: string;
  panel: string;
  text: string;
  textMuted: string;
  accentText: string;
  onAccent: string;
  surface1: string;
  surface2: string;
  surface3: string;
  border: string;
  borderStrong: string;
  focus: string;
  btnBg: string;
  btnHover: string;
  btnActive: string;
  btnDisabled: string;
  radiusPanel: string;
  radiusBtn: string;
  borderW: string;
  motionFast: string;
  motionSlow: string;
}

export const TEXT_CONTRAST_MIN = 4.5;
export const UI_CONTRAST_MIN = 3;

/**
 * Raw catalog failures as of UI-1 (kept for docs / UI-9 colour edits).
 * Live UI uses `deriveThemeTokens`, so the runtime text-pair allowlist is empty.
 */
export const CATALOG_CONTRAST_ALLOWLIST: ReadonlySet<string> = new Set([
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

/** Runtime text-pair allowlist after UI-3 derivation — must stay empty. */
export const THEME_CONTRAST_ALLOWLIST: ReadonlySet<string> = new Set();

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

/** Pairs checked for text / muted / accent-as-text on panel and bg. */
export function themeContrastPairs(
  preview: ThemePreviewColors,
): Array<{ pair: ContrastPairName; fg: string; bg: string; minimum: number }> {
  return [
    { pair: 'text/panel', fg: preview.text, bg: preview.panel, minimum: TEXT_CONTRAST_MIN },
    { pair: 'muted/panel', fg: preview.muted, bg: preview.panel, minimum: TEXT_CONTRAST_MIN },
    { pair: 'accent/panel', fg: preview.accent, bg: preview.panel, minimum: TEXT_CONTRAST_MIN },
    { pair: 'text/bg', fg: preview.text, bg: preview.bg, minimum: TEXT_CONTRAST_MIN },
    { pair: 'muted/bg', fg: preview.muted, bg: preview.bg, minimum: TEXT_CONTRAST_MIN },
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

export function allowlistKey(themeKey: string, pair: ContrastPairName): string {
  return `${themeKey}::${pair}`;
}

/**
 * From the five catalog colours, derive semantic tokens and nudge text / muted /
 * accent-text lightness until contrast floors pass against panel and bg.
 */
export function deriveThemeTokens(preview: ThemePreviewColors): DerivedThemeTokens {
  const panel = normalizeHex(preview.panel);
  const bg = normalizeHex(preview.bg);
  const accent = normalizeHex(preview.accent);

  const text = ensureContrast(normalizeHex(preview.text), panel, TEXT_CONTRAST_MIN);
  const textOnBg = ensureContrast(text, bg, TEXT_CONTRAST_MIN);
  const textMuted = ensureContrast(
    ensureContrast(normalizeHex(preview.muted), panel, TEXT_CONTRAST_MIN),
    bg,
    TEXT_CONTRAST_MIN,
  );
  const accentText = ensureContrast(accent, panel, TEXT_CONTRAST_MIN);
  const onAccent = ensureContrast(relativeLuminance(accent) > 0.4 ? '#0f172a' : '#f8fafc', accent, TEXT_CONTRAST_MIN);

  const surface1 = mixHex(bg, panel, 0.35);
  const surface2 = panel;
  const surface3 = mixHex(panel, textOnBg, 0.12);
  const border = ensureContrast(mixHex(panel, textOnBg, 0.28), panel, UI_CONTRAST_MIN);
  const borderStrong = ensureContrast(mixHex(panel, textOnBg, 0.45), panel, UI_CONTRAST_MIN);
  const focus = ensureContrast(accentText, panel, UI_CONTRAST_MIN);

  const btnBg = accent;
  const btnHover = mixHex(accent, onAccent, 0.18);
  const btnActive = mixHex(accent, onAccent, 0.32);
  const btnDisabled = mixHex(panel, textMuted, 0.35);

  return {
    accent,
    bg,
    panel,
    text: textOnBg,
    textMuted,
    accentText,
    onAccent,
    surface1,
    surface2,
    surface3,
    border,
    borderStrong,
    focus,
    btnBg,
    btnHover,
    btnActive,
    btnDisabled,
    radiusPanel: '0.75rem',
    radiusBtn: '0.5rem',
    borderW: '1px',
    motionFast: '120ms',
    motionSlow: '280ms',
  };
}

/** Preview colours as the live UI applies them (derived muted / accent-text). */
export function derivedPreviewColors(preview: ThemePreviewColors): ThemePreviewColors {
  const t = deriveThemeTokens(preview);
  return {
    accent: t.accentText,
    bg: t.bg,
    panel: t.panel,
    text: t.text,
    muted: t.textMuted,
  };
}

export function ensureContrast(fg: string, bg: string, minimum: number): string {
  let colour = normalizeHex(fg);
  if (contrastRatio(colour, bg) + 1e-9 >= minimum) return colour;

  const towardLight = nudgeLightness(colour, 1);
  const towardDark = nudgeLightness(colour, -1);
  const lightPass = contrastRatio(towardLight, bg) >= contrastRatio(towardDark, bg);
  const step = lightPass ? 1 : -1;

  for (let i = 0; i < 40; i++) {
    colour = nudgeLightness(colour, step);
    if (contrastRatio(colour, bg) + 1e-9 >= minimum) return colour;
  }
  // Last resort: pure white or black.
  const white = '#ffffff';
  const black = '#000000';
  return contrastRatio(white, bg) >= contrastRatio(black, bg) ? white : black;
}

function nudgeLightness(hex: string, dir: 1 | -1): string {
  const { h, s, l } = hexToHsl(hex);
  const next = Math.max(0, Math.min(1, l + dir * 0.035));
  return hslToHex(h, s, next);
}

function mixHex(a: string, b: string, t: number): string {
  const A = hexToRgb(a);
  const B = hexToRgb(b);
  const u = Math.max(0, Math.min(1, t));
  return rgbToHex({
    r: Math.round(A.r + (B.r - A.r) * u),
    g: Math.round(A.g + (B.g - A.g) * u),
    b: Math.round(A.b + (B.b - A.b) * u),
  });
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

function rgbToHex({ r, g, b }: { r: number; g: number; b: number }): string {
  const clamp = (n: number) => Math.max(0, Math.min(255, Math.round(n)));
  return `#${[clamp(r), clamp(g), clamp(b)].map((n) => n.toString(16).padStart(2, '0')).join('')}`;
}

function normalizeHex(hex: string): string {
  return rgbToHex(hexToRgb(hex));
}

function channel(c: number): number {
  const s = c / 255;
  return s <= 0.04045 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
}

function hexToHsl(hex: string): { h: number; s: number; l: number } {
  const { r, g, b } = hexToRgb(hex);
  const R = r / 255;
  const G = g / 255;
  const B = b / 255;
  const max = Math.max(R, G, B);
  const min = Math.min(R, G, B);
  const l = (max + min) / 2;
  if (max === min) return { h: 0, s: 0, l };
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h = 0;
  if (max === R) h = ((G - B) / d + (G < B ? 6 : 0)) / 6;
  else if (max === G) h = ((B - R) / d + 2) / 6;
  else h = ((R - G) / d + 4) / 6;
  return { h, s, l };
}

function hslToHex(h: number, s: number, l: number): string {
  if (s === 0) {
    const v = Math.round(l * 255);
    return rgbToHex({ r: v, g: v, b: v });
  }
  const hue2rgb = (p: number, q: number, t: number) => {
    let T = t;
    if (T < 0) T += 1;
    if (T > 1) T -= 1;
    if (T < 1 / 6) return p + (q - p) * 6 * T;
    if (T < 1 / 2) return q;
    if (T < 2 / 3) return p + (q - p) * (2 / 3 - T) * 6;
    return p;
  };
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  return rgbToHex({
    r: Math.round(hue2rgb(p, q, h + 1 / 3) * 255),
    g: Math.round(hue2rgb(p, q, h) * 255),
    b: Math.round(hue2rgb(p, q, h - 1 / 3) * 255),
  });
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}
