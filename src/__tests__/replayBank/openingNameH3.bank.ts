/**
 * Queue h job h3: opening prose must not ask for a name that was set at setup.
 * Live path is paintLiveOpeningPage / buildWriterRequest (H18), never stampOpening.
 * A locked setup name drops the typed name-ask rite step from the writer prompt;
 * an unnamed opening still carries that step. The existing locked-name clean-up
 * runs on the painted page.
 */
import { getCampaignBibleById } from '@/data/campaigns';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { createDefaultSettings } from '../../game/defaults';
import { buildNewGameState } from '../../game/fateAutoplay';
import { mockLiveOpeningStructuredReply } from '../../game/liveOpening';
import { buildWriterRequest } from '../../game/masterPrompt';
import { resolveOpeningHookPick } from '../../game/openingEstablishment';
import { attachOpeningInstance, snapshotFromPickedHook } from '../../game/openingInstance';
import { createHeadlessTurnHost, resolveTurnHeadless } from '../../game/resolveTurn';
import { ORIGIN_QUICK_START_CHIP } from '../../game/rules/rpgOrigin';
import { enableAutoplayTestLab } from '../../game/testLab';
import { setActiveSubscriptionTier } from '../../game/subscriptionTiers';
import type { EngineMode, GameState, Settings } from '../../game/types';
import { resetWriterQueue } from './writerQueue';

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

const CASES: { mode: EngineMode; bibleId: string; seed: number; personality: string }[] = [
  { mode: 'litrpg', bibleId: 'summoned-pact', seed: 56000, personality: 'cold-system' },
  { mode: 'rpg', bibleId: 'salt-road-heist', seed: 56001, personality: 'cold-system' },
  { mode: 'dnd', bibleId: 'cursed-keep', seed: 56002, personality: 'chilled-gm' },
];

const settings = (): Settings =>
  ({ ...createDefaultSettings(), subscriptionTier: 'free', classicMemorableImages: false, visualMode: 'classic' }) as Settings;

/** New Game as useGame builds it: minted opening instance, page 1 not yet written. */
function liveNewGame(c: (typeof CASES)[number], characterName: string): GameState {
  enableAutoplayTestLab('free');
  setActiveSubscriptionTier('free');
  const { state: raw, bible } = buildNewGameState({
    bibleId: c.bibleId,
    characterName,
    seed: c.seed,
    personality: c.personality,
    engineMode: c.mode,
    tabletopCreation: c.mode === 'dnd',
  });
  const picked = resolveOpeningHookPick(getCampaignBibleById(bible.id)!, raw.seed);
  const attached = attachOpeningInstance(raw, snapshotFromPickedHook(picked), picked?.text);
  return {
    ...attached,
    character: { ...attached.character, name: characterName },
    openingEstablishment: {
      ...attached.openingEstablishment!,
      sceneWritten: false,
      answers: { ...(attached.openingEstablishment?.answers ?? {}), name: characterName },
    },
  };
}

function openingPrompt(state: GameState): string {
  const req = buildWriterRequest(state, '(opening)', settings());
  return `${req.systemPrompt}\n${req.userPrompt}`;
}

function nameAskOnPage(prose: string): boolean {
  return /give a name|waits on a name|waiting for a name|what do you enter|what name do you/i.test(prose);
}

/** Writer reply that still carries the page-1 name-ask the existing clean-up already knows. */
async function openingWriterWithNameAsk(s: GameState): Promise<string> {
  const parsed = JSON.parse(mockLiveOpeningStructuredReply(s)) as { prose: string };
  parsed.prose = `${parsed.prose} The panel waits on a name. What do you enter?`;
  return JSON.stringify(parsed);
}

async function paintLive(state: GameState, mode: EngineMode): Promise<{ state: GameState; prose: string }> {
  if (mode === 'rpg') {
    const after = await resolveTurnHeadless(state, settings(), ORIGIN_QUICK_START_CHIP, {
      dryRun: false,
      liveOpeningWriter: openingWriterWithNameAsk,
    });
    const gm = [...(after.log ?? [])].reverse().find((e) => e.role === 'gm');
    return { state: after, prose: gm?.content ?? '' };
  }
  const host = createHeadlessTurnHost(state, settings(), {
    dryRun: false,
    liveOpeningWriter: openingWriterWithNameAsk,
  });
  const painted = await host.paintLiveOpeningPage(state, settings());
  expect(painted.failed, `${mode} page 1 painted`).toBe(false);
  return { state: painted.state, prose: painted.prose };
}

describe('queue h3 — opening does not ask for a name already set at setup', () => {
  beforeAll(() => installNodeShims());

  for (const c of CASES) {
    it(`must-fail-first: ${c.mode} named opening writer prompt omits the naming step`, () => {
      resetWriterQueue();
      const fresh = liveNewGame(c, 'Jax');
      expect(fresh.character.name).toBe('Jax');
      const prompt = openingPrompt(fresh);
      expect(prompt, `${c.mode} named prompt still has the naming rite step`).not.toMatch(/give a name/i);
      expect(prompt, `${c.mode} named prompt still says the character is waiting for a name`).not.toMatch(
        /waits on a name|waiting for a name/i,
      );
    });

    it(`must-fail-first: ${c.mode} named live opening page does not ask for the locked name`, async () => {
      resetWriterQueue();
      const fresh = liveNewGame(c, 'Jax');
      const painted = await paintLive(fresh, c.mode);
      expect(painted.prose.length, `${c.mode} opening prose`).toBeGreaterThan(20);
      expect(nameAskOnPage(painted.prose), `${c.mode} painted page still asks for a name: ${painted.prose.slice(0, 240)}`).toBe(
        false,
      );
    }, 120_000);

    it(`${c.mode} opening with no name still asks`, async () => {
      resetWriterQueue();
      const fresh = liveNewGame(c, 'Unknown Survivor');
      const prompt = openingPrompt(fresh);
      expect(prompt, `${c.mode} unnamed prompt lost the naming step`).toMatch(/give a name/i);
      const painted = await paintLive(fresh, c.mode);
      expect(nameAskOnPage(painted.prose), `${c.mode} unnamed opening stopped asking for a name`).toBe(true);
    }, 120_000);
  }
});
