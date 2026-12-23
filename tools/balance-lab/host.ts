/**
 * Headless host helpers. New games and turns go through the live engine
 * (`buildNewGameState`, `stampOpening`, `resolveTurnHeadless`) with the dry-run
 * writer so the lab never calls OpenRouter.
 */
import { createDefaultSettings } from '../../src/game/defaults';
import { buildNewGameState, stampOpening } from '../../src/game/fateAutoplay';
import { isSetupOption, sceneOptionCount } from '../../src/game/finalOptions';
import { classOfferPad } from '../../src/game/rules/characterClass';
import { originPad } from '../../src/game/rules/rpgOrigin';
import { mulberry32, pinDice } from '../../src/game/seededRng';
import { setActiveSubscriptionTier } from '../../src/game/subscriptionTiers';
import { creationChips, tabletopCreationPending } from '../../src/game/tabletop/creationFlow';
import { enableAutoplayTestLab } from '../../src/game/testLab';
import type { GameState, Settings } from '../../src/game/types';
import { MODE_BIBLE, type LabMode } from './types';

const BLOCKED_FETCH = /openrouter\.ai|generativelanguage\.googleapis\.com|api\.openai\.com|api\.groq\.com/i;

/** Keep the lab at £0.00: refuse any paid model host if a turn tries to leave the stub writer. */
export function installOfflineGuard(): void {
  const g = globalThis as typeof globalThis & { __sgmBalanceFetchGuard?: boolean };
  if (g.__sgmBalanceFetchGuard) return;
  const orig = globalThis.fetch.bind(globalThis);
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    if (BLOCKED_FETCH.test(url)) {
      throw new Error(`balance-lab blocked paid fetch: ${url}`);
    }
    return orig(input as RequestInfo, init);
  }) as typeof fetch;
  g.__sgmBalanceFetchGuard = true;
}

export function installNodeShims(): void {
  installOfflineGuard();
  const g = globalThis as unknown as { localStorage?: Storage; window?: { localStorage: Storage } };
  if (g.localStorage) return;
  const store = new Map<string, string>();
  const ls = {
    getItem: (k: string) => (store.has(k) ? store.get(k)! : null),
    setItem: (k: string, v: string) => void store.set(k, String(v)),
    removeItem: (k: string) => void store.delete(k),
    clear: () => store.clear(),
    key: (i: number) => [...store.keys()][i] ?? null,
    get length() {
      return store.size;
    },
  } as Storage;
  g.localStorage = ls;
  if (!g.window) g.window = { localStorage: ls };
}

export function labSettings(): Settings {
  return {
    ...createDefaultSettings(),
    subscriptionTier: 'free',
    classicMemorableImages: false,
    visualMode: 'classic',
  } as Settings;
}

export function startLabGame(mode: LabMode, seed: number): GameState {
  installNodeShims();
  pinDice(mulberry32(seed ^ 0xd1ce5));
  enableAutoplayTestLab('free');
  setActiveSubscriptionTier('free');
  const bible = MODE_BIBLE[mode];
  const { state } = buildNewGameState({
    bibleId: bible.bibleId,
    characterName: 'Jax',
    seed,
    personality: bible.personality,
    engineMode: mode,
    tabletopCreation: bible.tabletopCreation === true,
  });
  return stampOpening(state);
}

export function setupLabels(state: GameState): string[] | null {
  const setup =
    originPad(state) ?? classOfferPad(state) ?? (tabletopCreationPending(state) ? creationChips(state) : null);
  return setup?.length ? setup : null;
}

export function offeredLabels(state: GameState): { labels: string[]; setup: boolean } {
  const setup = setupLabels(state);
  if (setup) return { labels: setup, setup: true };
  const labels = state.offeredPad?.choices?.length
    ? state.offeredPad.choices
    : (state.choices ?? []);
  return { labels, setup: false };
}

function actionIdForLabel(state: GameState, label: string): string {
  const chip = (state.offeredPad?.chips ?? []).find(
    (c) => c.label.replace(/\s+/g, ' ').trim().toLowerCase() === label.replace(/\s+/g, ' ').trim().toLowerCase(),
  );
  return chip?.actionId || label;
}

/** Seeded policy: Quick start on setup pads, otherwise a seeded chip from the live pad. */
export function pickAction(
  state: GameState,
  rng: () => number,
): { input: string; label: string; setup: boolean; labels: string[] } {
  const { labels, setup } = offeredLabels(state);
  if (setup) {
    const quick = labels.find((l) => /^quick start$/i.test(l.trim()));
    const label = quick ?? labels[0] ?? 'Quick start';
    return { input: actionIdForLabel(state, label), label, setup: true, labels };
  }
  if (!labels.length) return { input: 'Look around', label: 'Look around', setup: false, labels };
  const label = labels[Math.floor(rng() * labels.length)]!;
  return { input: actionIdForLabel(state, label), label, setup: false, labels };
}

export function scenePadWant(mode: LabMode): number {
  return sceneOptionCount(mode);
}

export function isScenePad(state: GameState, labels: string[], setup: boolean): boolean {
  if (setup) return false;
  if (!labels.length) return true;
  return !labels.every((l) => isSetupOption(state, l));
}

export function finiteOrNaN(n: unknown): number {
  return typeof n === 'number' ? n : Number.NaN;
}
