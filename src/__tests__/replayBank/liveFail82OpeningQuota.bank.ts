/**
 * Brief 82 fault A — the opening quota hollows a writer line the line gate already kept.
 * Built from the 80 RPG real walk, salt-road-heist 56001 T1 Quick start: the writer wrote "Jax lifted the Crew
 * Token and turned it so the stamped mark caught the lamplight", and the book printed "Jax lifted the." The
 * turn 1-2 quota (`stripOpeningInventQuota` via `classifyOpeningContinue`) cut the name and left the hole.
 * The DnD 56002 T1 case is brief 79's `liveFail79OpeningQuotaHole.bank.ts`.
 */
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { createDefaultSettings } from '../../game/defaults';
import { buildNewGameState, stampOpening } from '../../game/fateAutoplay';
import { mulberry32 } from '../../game/fatePick';
import { resolveTurnHeadless } from '../../game/resolveTurn';
import { pinDice } from '../../game/seededRng';
import { enableAutoplayTestLab } from '../../game/testLab';
import { setActiveSubscriptionTier } from '../../game/subscriptionTiers';
import type { GameState, Settings } from '../../game/types';
import { ORIGIN_QUICK_START_CHIP } from '../../game/rules/rpgOrigin';
import { resetWriterQueue, writerQueue } from './writerQueue';

vi.mock('../../game/aiService', async (orig) => (await import('./writerQueue')).mockAiService(await orig()));

function installNodeShims(): void {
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

function baseSettings(): Settings {
  return {
    ...createDefaultSettings(),
    subscriptionTier: 'free',
    classicMemorableImages: false,
    visualMode: 'classic',
  } as Settings;
}

function lastGmPage(state: GameState): string {
  return [...(state.log ?? [])].reverse().find((e) => e.role === 'gm')?.content ?? '';
}

/** 80-real-prose-walk-rpg.md rpg turn 1: REF ENUM, call 1 raw body, call 2 raw body (the repair reply). */
const RPG_T1_PACKET = [
  't1  place:consul-caravan-camp  place  "Consul Caravan Camp"',
  't2  place:safehouse-alley  place  "Safehouse Alley"',
  't3  place:harbor-fence  place  "Harbor Fence"',
  't4  place:bribe-market  place  "Bribe Market"',
  't5  here  place  "Salt Road Waystation"',
  't6  cast:vessa  person  "Vessa"',
  't7  kit:road-clothes  kit  "road clothes"',
].join('\n');
const RPG_T1_BODY = String.raw`{"lines":[{"fn":"action","speaker_tok":null,"text":"At the open door of the tavern car, Jax lifted the Crew Token and turned it so the stamped mark caught the lamplight."},{"fn":"react","speaker_tok":"t6","text":"@t6 looked at the token without reaching for it. She did not speak."},{"fn":"hook","speaker_tok":null,"text":"Cold wind pushed loose hay across the floorboards between them, and a caravan bell rang twice somewhere down the road."}],"newPlaces":[],"proposals":[],"refs":[{"id":"place:safehouse-alley","tok":"t2","use":"place"},{"id":"cast:vessa","tok":"t6","use":"actor"}]}`;

const RPG_T1_REPAIR = 'At the open door of the tavern car, Jax lifted the Crew Token.';

describe('brief 82 fault A — a line the line gate kept prints whole on turns 1-2', () => {
  beforeAll(() => {
    installNodeShims();
  });

  it('must-fail-first: RPG 56001 T1 Quick start keeps "Jax lifted the Crew Token" with its name', async () => {
    resetWriterQueue();
    pinDice(mulberry32(56001 ^ 0xd1ce5));
    const settings = baseSettings();
    enableAutoplayTestLab('free');
    setActiveSubscriptionTier('free');
    const { state: raw } = buildNewGameState({
      bibleId: 'salt-road-heist',
      characterName: 'Jax',
      seed: 56001,
      personality: 'cold-system',
      engineMode: 'rpg',
    });
    writerQueue.text = RPG_T1_BODY;
    writerQueue.recordedPacket = RPG_T1_PACKET;
    writerQueue.repairText = RPG_T1_REPAIR;
    const state = await resolveTurnHeadless(stampOpening(raw), settings, ORIGIN_QUICK_START_CHIP, { dryRun: false });
    const page = lastGmPage(state);
    expect(page, page).not.toMatch(/\bthe\s*[.,]/);
    expect(page, page).toContain('Jax lifted the Crew Token');
  }, 120_000);
});

