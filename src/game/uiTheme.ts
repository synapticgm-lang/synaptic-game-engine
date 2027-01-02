import type { ShopItem } from './cosmeticCatalog';
import { THEME_ITEMS, shopItemById } from './cosmeticCatalog';
import { deriveThemeTokens } from './themeContrast';
import type { ContentMode, EngineMode } from './types';

/** UI-10 — document attribute values for the per-mode trim. Tabletop's engine id is `dnd`. */
export type SgmModeAttribute = 'litrpg' | 'rpg' | 'tabletop';

export function sgmModeAttribute(mode: EngineMode | undefined): SgmModeAttribute | undefined {
  if (mode === 'litrpg') return 'litrpg';
  if (mode === 'dnd') return 'tabletop';
  if (mode === 'rpg' || mode === 'pyoa') return 'rpg';
  return undefined;
}

/** Gothic frame skins used by the gothic (horror) frame family. */
const GOTHIC_FRAME_STYLES = new Set(['bone', 'velvet', 'sulfur', 'ember']);

const uiLayer: { mode?: SgmModeAttribute; kid: boolean } = { kid: false };

function writeUiLayerAttributes(root: HTMLElement): void {
  if (uiLayer.mode) root.dataset.sgmMode = uiLayer.mode;
  else delete root.dataset.sgmMode;
  if (uiLayer.kid) root.dataset.sgmKid = '1';
  else delete root.dataset.sgmKid;
}

/**
 * UI-10 — set `data-sgm-mode` and `data-sgm-kid` on <html>. The Kid layer sits on top of
 * the equipped theme; it does not replace the saved theme.
 */
export function applyUiModeLayer(layer: { engineMode?: EngineMode; contentMode?: ContentMode }): void {
  uiLayer.mode = sgmModeAttribute(layer.engineMode);
  uiLayer.kid = layer.contentMode === 'kid';
  if (typeof document === 'undefined') return;
  writeUiLayerAttributes(document.documentElement);
}

/** Integration defaults — when a race kit theme is equipped, these mean "never customized". */
export const INTEGRATION_COSMETIC_DEFAULTS = {
  fontPackId: 'font.cold-registrar',
  diceCosmeticId: 'dice.system-holo',
  turnFrameCosmeticId: 'frame.glitch-static',
  voicePackId: 'voice.cold-registrar',
} as const;

export function themeBySettingsId(uiThemeId: string | undefined): ShopItem {
  const id = uiThemeId?.startsWith('theme.') ? uiThemeId : `theme.${uiThemeId ?? 'integration-blue'}`;
  return shopItemById(id) ?? THEME_ITEMS[0]!;
}

/** Shop catalog name for the equipped theme — same string in Shop, Themes, and play chrome. */
export function equippedSetName(uiThemeId: string | undefined): string {
  return themeBySettingsId(uiThemeId).name;
}

export function equippedSetLabel(uiThemeId: string | undefined): string {
  return `equipped set: ${equippedSetName(uiThemeId)}`;
}

/**
 * Prefer kit parts when a race/material set is equipped but Customize still sits on
 * Integration defaults (theme-only equip / old saves). Explicit Customize picks still win.
 */
export function resolveThemeKitExtras(settings: {
  uiThemeId?: string;
  fontPackId?: string;
  diceCosmeticId?: string;
  turnFrameCosmeticId?: string;
}): { font?: ShopItem | null; dice?: ShopItem | null; frame?: ShopItem | null } {
  const theme = themeBySettingsId(settings.uiThemeId);
  const kit = theme.kit;

  const resolve = (
    savedId: string | undefined,
    kitId: string | undefined,
    integrationDefault: string,
  ): ShopItem | null | undefined => {
    if (kit && kitId && (!savedId || savedId === integrationDefault || savedId === kitId)) {
      return shopItemById(kitId);
    }
    return savedId ? shopItemById(savedId) : null;
  };

  return {
    font: resolve(settings.fontPackId, kit?.fontId, INTEGRATION_COSMETIC_DEFAULTS.fontPackId),
    dice: resolve(settings.diceCosmeticId, kit?.diceId, INTEGRATION_COSMETIC_DEFAULTS.diceCosmeticId),
    frame: resolve(
      settings.turnFrameCosmeticId,
      kit?.frameId,
      INTEGRATION_COSMETIC_DEFAULTS.turnFrameCosmeticId,
    ),
  };
}

/**
 * Non-basic material kits that ship OpenRouter panel / frame / atmosphere PNGs
 * under `public/themes/<themeKey>/`. Plain Integration stays CSS-only (price ladder).
 */
export const MATERIAL_THEME_KEYS = [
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
  'neon-protocol',
  'parchment-ledger',
  'bone-reliquary',
  'phosphor-terminal',
  'noir-crimson',
  'glass-spire',
  'ember-depths',
] as const;

export type MaterialThemeKey = (typeof MATERIAL_THEME_KEYS)[number];

const MATERIAL_THEME_KEY_SET = new Set<string>(MATERIAL_THEME_KEYS);

/** UI-5 — six frame families; colours come from tokens, not per-theme hex. */
export type FrameFamily = 'plain-line' | 'tech' | 'ornate' | 'organic' | 'heavy' | 'gothic';

const FRAME_FAMILY_BY_THEME: Record<string, FrameFamily> = {
  'integration-blue': 'plain-line',
  'parchment-ledger': 'plain-line',
  'noir-crimson': 'plain-line',
  'glass-spire': 'plain-line',
  'neon-protocol': 'tech',
  'phosphor-terminal': 'tech',
  'cyborg-chassis': 'tech',
  'high-elf-spire': 'ornate',
  'angelic-radiance': 'ornate',
  'dark-elf-umbrance': 'ornate',
  'fae-glamour': 'ornate',
  'wood-elf-grove': 'organic',
  'dragon-hoard': 'organic',
  'merfolk-abyss': 'organic',
  'dwarf-forgehall': 'heavy',
  'orc-warcamp': 'heavy',
  'goblin-scrapheap': 'heavy',
  'bone-reliquary': 'gothic',
  'undead-ossuary': 'gothic',
  'infernal-pact': 'gothic',
  'vampire-nocturne': 'gothic',
  'ember-depths': 'gothic',
  'phoenix-ashrise': 'gothic',
  'dark-fantasy': 'gothic',
  'nocturnal-high-fantasy': 'ornate',
  'warm-tavern': 'heavy',
  'deep-sci-fi': 'tech',
};

export function frameFamilyForTheme(themeKey: string | undefined): FrameFamily {
  if (themeKey && FRAME_FAMILY_BY_THEME[themeKey]) return FRAME_FAMILY_BY_THEME[themeKey]!;
  return 'plain-line';
}

/** Undead keeps legacy panel-ash.png filename from the first AI pass. */
function panelFileForTheme(themeKey: string): string {
  return themeKey === 'undead-ossuary' ? 'panel-ash.png' : 'panel.png';
}

export function isMaterialThemeKey(themeKey: string | undefined): themeKey is MaterialThemeKey {
  return !!themeKey && MATERIAL_THEME_KEY_SET.has(themeKey);
}

/**
 * Theme-keyed coin / gold chrome — aesthetic weight only (no AI assets).
 * Dark kits: tarnished silver / blood-gold; high fantasy: polished gold / mithril.
 */
const THEME_COIN_COLORS: Partial<Record<string, string>> = {
  'vampire-nocturne': '#c9a227',
  'undead-ossuary': '#a8a29e',
  'bone-reliquary': '#b8a99a',
  'infernal-pact': '#d97706',
  'noir-crimson': '#b45309',
  'ember-depths': '#e8a54b',
  'high-elf-spire': '#e8d48b',
  'wood-elf-grove': '#d4a574',
  'dark-elf-umbrance': '#c4b5fd',
  'dwarf-forgehall': '#f59e0b',
  'angelic-radiance': '#fde68a',
  'dragon-hoard': '#fbbf24',
  'fae-glamour': '#f0abfc',
  'orc-warcamp': '#ca8a04',
  'goblin-scrapheap': '#a3e635',
  'merfolk-abyss': '#67e8f9',
  'phoenix-ashrise': '#fb923c',
  'cyborg-chassis': '#67e8f9',
  'neon-protocol': '#22d3ee',
  'phosphor-terminal': '#86efac',
  'glass-spire': '#e0f2fe',
  'parchment-ledger': '#d6b56e',
  'dark-fantasy': '#c4a35a',
  'nocturnal-high-fantasy': '#d4c48a',
  'warm-tavern': '#d4a054',
  'deep-sci-fi': '#2dd4bf',
};

/** Coin accent for currency counters — falls back to warm gold for Free / unknown. */
export function themeCoinColor(themeKey: string | undefined): string {
  if (themeKey && THEME_COIN_COLORS[themeKey]) {
    return THEME_COIN_COLORS[themeKey]!;
  }
  return '#fbbf24';
}

/** Hosted / script-generated panel bitmaps — keyed by themeKey (not shared texture token). */
export function themePanelTextureUrl(
  themeKeyOrTexture: string | undefined,
  themeKey?: string | undefined,
): string | undefined {
  const key = themeKey ?? themeKeyOrTexture;
  if (!isMaterialThemeKey(key)) return undefined;
  return `/themes/${key}/${panelFileForTheme(key)}`;
}

export function themeAtmosphereUrl(
  themeKeyOrTexture: string | undefined,
  themeKey?: string | undefined,
): string | undefined {
  const key = themeKey ?? themeKeyOrTexture;
  if (!isMaterialThemeKey(key)) return undefined;
  return `/themes/${key}/atmosphere.png`;
}

export function themeFrameFiligreeUrl(themeKey: string | undefined): string | undefined {
  if (!isMaterialThemeKey(themeKey)) return undefined;
  return `/themes/${themeKey}/frame-filigree.png`;
}

/** Play log / chips / input — never a smash display face. */
export const PLAY_PROSE_FONT_STACK =
  '"Libre Baskerville", Georgia, "Times New Roman", serif';

const SMASH_DISPLAY_FACE = /Playfair|Cinzel|Grenze Gotisch|MedievalSharp/i;

export function readablePlayStoryStack(stack?: string): string {
  if (!stack || SMASH_DISPLAY_FACE.test(stack)) return PLAY_PROSE_FONT_STACK;
  return stack;
}

/** Apply theme + optional font/dice/frame kit CSS variables to :root. */
export function applyUiThemeToDocument(
  theme: ShopItem | null | undefined,
  extras?: { font?: ShopItem | null; dice?: ShopItem | null; frame?: ShopItem | null },
): void {
  const p = theme?.preview;
  const root = document.documentElement;
  if (!p) {
    clearDerivedThemeVars(root);
    root.style.removeProperty('--sgm-font-ui');
    root.style.removeProperty('--sgm-font-story');
    root.style.removeProperty('--sgm-font-display');
    root.style.removeProperty('--sgm-dice-accent');
    root.style.removeProperty('--sgm-dice-face');
    root.style.removeProperty('--sgm-coin');
    root.style.removeProperty('--sgm-panel-texture');
    root.style.removeProperty('--sgm-atmosphere');
    root.style.removeProperty('--sgm-frame-filigree');
    delete root.dataset.sgmFrame;
    delete root.dataset.sgmFrameFamily;
    delete root.dataset.sgmDice;
    delete root.dataset.sgmTexture;
    delete root.dataset.sgmTheme;
    delete root.dataset.sgmMaterial;
    writeUiLayerAttributes(root);
    return;
  }
  // UI-3 — derive semantic tokens (contrast floors) from the five catalog colours.
  const tokens = deriveThemeTokens({
    accent: p.accent,
    bg: p.bg,
    panel: p.panel,
    text: p.text,
    muted: p.muted,
  });
  root.style.setProperty('--sgm-accent', tokens.accent);
  root.style.setProperty('--sgm-bg', tokens.bg);
  root.style.setProperty('--sgm-panel', tokens.panel);
  root.style.setProperty('--sgm-text', tokens.text);
  root.style.setProperty(
    '--sgm-muted',
    uiLayer.kid ? `color-mix(in srgb, ${tokens.textMuted} 55%, ${tokens.text})` : tokens.textMuted,
  );
  root.style.setProperty('--sgm-accent-text', tokens.accentText);
  root.style.setProperty('--sgm-on-accent', tokens.onAccent);
  root.style.setProperty('--sgm-surface-1', tokens.surface1);
  root.style.setProperty('--sgm-surface-2', tokens.surface2);
  root.style.setProperty('--sgm-surface-3', tokens.surface3);
  root.style.setProperty('--sgm-border', tokens.border);
  root.style.setProperty('--sgm-border-strong', tokens.borderStrong);
  root.style.setProperty('--sgm-focus', tokens.focus);
  root.style.setProperty('--sgm-btn-bg', tokens.btnBg);
  root.style.setProperty('--sgm-btn-hover', tokens.btnHover);
  root.style.setProperty('--sgm-btn-active', tokens.btnActive);
  root.style.setProperty('--sgm-btn-disabled', tokens.btnDisabled);
  root.style.setProperty('--sgm-radius-panel', uiLayer.kid ? '1.25rem' : tokens.radiusPanel);
  root.style.setProperty('--sgm-radius-btn', uiLayer.kid ? '1rem' : tokens.radiusBtn);
  root.style.setProperty('--sgm-border-w', tokens.borderW);
  root.style.setProperty('--sgm-motion-fast', tokens.motionFast);
  root.style.setProperty('--sgm-motion-slow', tokens.motionSlow);
  const fontUi = extras?.font?.preview?.fontUi ?? p.fontUi;
  const fontStory = readablePlayStoryStack(extras?.font?.preview?.fontStory ?? p.fontStory);
  const displayStack =
    theme?.themeKey === 'vampire-nocturne'
      ? '"Grenze Gotisch", "Libre Baskerville", Georgia, serif'
      : theme?.themeKey === 'high-elf-spire'
        ? 'Cinzel, Georgia, serif'
        : theme?.themeKey === 'dragon-hoard'
          ? '"Cinzel Decorative", Cinzel, Georgia, serif'
          : theme?.themeKey === 'dwarf-forgehall'
            ? 'MedievalSharp, Georgia, serif'
            : theme?.themeKey === 'undead-ossuary'
              ? '"Special Elite", Georgia, serif'
              : theme?.themeKey === 'cyborg-chassis'
                ? 'Orbitron, ui-sans-serif, system-ui, sans-serif'
                : theme?.themeKey === 'phoenix-ashrise'
                  ? 'Cinzel, Georgia, serif'
                  : theme?.themeKey === 'dark-fantasy'
                    ? 'Cinzel, Georgia, serif'
                    : theme?.themeKey === 'nocturnal-high-fantasy'
                      ? '"Cormorant Garamond", Palatino, Georgia, serif'
                      : theme?.themeKey === 'warm-tavern'
                        ? '"Libre Baskerville", Georgia, serif'
                        : theme?.themeKey === 'deep-sci-fi'
                          ? 'Orbitron, ui-sans-serif, system-ui, sans-serif'
                          : undefined;
  if (fontUi) root.style.setProperty('--sgm-font-ui', fontUi);
  if (fontStory) root.style.setProperty('--sgm-font-story', fontStory);
  if (displayStack) root.style.setProperty('--sgm-font-display', displayStack);
  else root.style.removeProperty('--sgm-font-display');
  const diceAccent = extras?.dice?.diceSkin?.accent ?? p.accent;
  const diceFace = extras?.dice?.diceSkin?.face ?? p.panel;
  root.style.setProperty('--sgm-dice-accent', diceAccent);
  root.style.setProperty('--sgm-dice-face', diceFace);
  const themeKey = theme?.themeKey ?? 'integration-blue';
  root.style.setProperty('--sgm-coin', themeCoinColor(themeKey));
  root.dataset.sgmTheme = themeKey;
  const frameStyle = extras?.frame?.frameSkin?.style ?? p.frameStyle ?? 'plain';
  const frameFamily = frameFamilyForTheme(themeKey);
  const kidSwapsHorror = uiLayer.kid && (frameFamily === 'gothic' || GOTHIC_FRAME_STYLES.has(frameStyle));
  root.dataset.sgmFrame = kidSwapsHorror ? 'plain' : frameStyle;
  root.dataset.sgmFrameFamily = kidSwapsHorror ? 'plain-line' : frameFamily;
  root.dataset.sgmTexture = p.texture ?? 'plain';
  if (isMaterialThemeKey(themeKey)) root.dataset.sgmMaterial = '1';
  else delete root.dataset.sgmMaterial;
  const panelTex = themePanelTextureUrl(themeKey);
  if (panelTex) root.style.setProperty('--sgm-panel-texture', `url('${panelTex}')`);
  else root.style.removeProperty('--sgm-panel-texture');
  const atmosphere = themeAtmosphereUrl(themeKey);
  if (atmosphere) root.style.setProperty('--sgm-atmosphere', `url('${atmosphere}')`);
  else root.style.removeProperty('--sgm-atmosphere');
  const frameFiligree = kidSwapsHorror ? undefined : themeFrameFiligreeUrl(themeKey);
  if (frameFiligree) root.style.setProperty('--sgm-frame-filigree', `url('${frameFiligree}')`);
  else root.style.removeProperty('--sgm-frame-filigree');
  const diceMaterial = extras?.dice?.diceSkin?.material ?? p.diceMaterial;
  if (diceMaterial) root.dataset.sgmDice = diceMaterial;
  else delete root.dataset.sgmDice;
  writeUiLayerAttributes(root);
}

export function applySettingsCosmetics(settings: {
  uiThemeId?: string;
  fontPackId?: string;
  diceCosmeticId?: string;
  turnFrameCosmeticId?: string;
  systemWindowCosmeticId?: string;
}): void {
  applyUiThemeToDocument(themeBySettingsId(settings.uiThemeId), resolveThemeKitExtras(settings));
  applySystemWindowStyle(settings.systemWindowCosmeticId);
}

const COLD_REGISTRAR_VARS = {
  accent: '--sgm-cold-registrar-accent',
  bg: '--sgm-cold-registrar-bg',
  panel: '--sgm-cold-registrar-panel',
  text: '--sgm-cold-registrar-text',
} as const;

/**
 * D-151: the System window item the equipped id names. The id is system.cold-registrar
 * itself, or a bundle whose `includes` list holds a System window item.
 */
export function systemWindowItemFor(equippedId: string | undefined): ShopItem | null {
  if (!equippedId) return null;
  const item = shopItemById(equippedId);
  if (!item) return null;
  if (item.slot === 'systemWindow') return item.systemWindowSkin ? item : null;
  if (item.slot !== 'bundle') return null;
  for (const part of item.includes ?? []) {
    const included = shopItemById(part);
    if (included?.slot === 'systemWindow' && included.systemWindowSkin) return included;
  }
  return null;
}

/** D-151: apply the equipped System window style to <html>, or clear it for the theme look. */
export function applySystemWindowStyle(equippedId: string | undefined): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  const skin = systemWindowItemFor(equippedId)?.systemWindowSkin;
  const colours = skin ? shopItemById(skin.coloursFromThemeId)?.preview : undefined;
  if (!skin || !colours) {
    delete root.dataset.sgmSystemWindowStyle;
    for (const name of Object.values(COLD_REGISTRAR_VARS)) root.style.removeProperty(name);
    return;
  }
  root.dataset.sgmSystemWindowStyle = skin.style;
  root.style.setProperty(COLD_REGISTRAR_VARS.accent, colours.accent);
  root.style.setProperty(COLD_REGISTRAR_VARS.bg, colours.bg);
  root.style.setProperty(COLD_REGISTRAR_VARS.panel, colours.panel);
  root.style.setProperty(COLD_REGISTRAR_VARS.text, colours.text);
}

function clearDerivedThemeVars(root: HTMLElement): void {
  for (const name of [
    '--sgm-accent',
    '--sgm-bg',
    '--sgm-panel',
    '--sgm-text',
    '--sgm-muted',
    '--sgm-accent-text',
    '--sgm-on-accent',
    '--sgm-surface-1',
    '--sgm-surface-2',
    '--sgm-surface-3',
    '--sgm-border',
    '--sgm-border-strong',
    '--sgm-focus',
    '--sgm-btn-bg',
    '--sgm-btn-hover',
    '--sgm-btn-active',
    '--sgm-btn-disabled',
    '--sgm-radius-panel',
    '--sgm-radius-btn',
    '--sgm-border-w',
    '--sgm-motion-fast',
    '--sgm-motion-slow',
  ]) {
    root.style.removeProperty(name);
  }
}
