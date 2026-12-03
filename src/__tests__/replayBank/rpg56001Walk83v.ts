/**
 * 83v real all-mode RPG salt-road-heist 56001 T1–T4 (`83v-real-prose-all.md`): recorded raw writer bodies, repair
 * replies and REF ENUMs, replayed on the live path (`resolveTurnHeadless`) through the writer double.
 */
import { createDefaultSettings } from '../../game/defaults';
import { buildNewGameState, stampOpening } from '../../game/fateAutoplay';
import { mulberry32 } from '../../game/fatePick';
import { resolveTurnHeadless } from '../../game/resolveTurn';
import { pinDice } from '../../game/seededRng';
import { enableAutoplayTestLab } from '../../game/testLab';
import { setActiveSubscriptionTier } from '../../game/subscriptionTiers';
import { ORIGIN_QUICK_START_CHIP } from '../../game/rules/rpgOrigin';
import type { GameState, Settings } from '../../game/types';
import { resetWriterQueue, writerQueue } from './writerQueue';

export function installNodeShims(): void {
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

export function baseSettings(): Settings {
  return {
    ...createDefaultSettings(),
    subscriptionTier: 'free',
    classicMemorableImages: false,
    visualMode: 'classic',
  } as Settings;
}

export function lastGmPage(state: GameState): string {
  return [...(state.log ?? [])].reverse().find((e) => e.role === 'gm')?.content ?? '';
}

export function chip(state: GameState, label: string): string {
  const hit = (state.offeredPad?.chips ?? []).find((c) => c.label === label);
  if (!hit) throw new Error(`fixture setup: no "${label}" on pad ${JSON.stringify(state.offeredPad?.chips ?? [])}`);
  return hit.label;
}

/** A walk New Game as the random walk starts it (same dice pin). */
export function newWalkGame(bibleId: string, seed: number, engineMode: GameState['engineMode']): GameState {
  resetWriterQueue();
  pinDice(mulberry32(seed ^ 0xd1ce5));
  enableAutoplayTestLab('free');
  setActiveSubscriptionTier('free');
  const { state } = buildNewGameState({
    bibleId,
    characterName: 'Jax',
    seed,
    personality: 'cold-system',
    engineMode,
  });
  return stampOpening(state);
}

export function newRpg56001(): GameState {
  return newWalkGame('salt-road-heist', 56001, 'rpg');
}

export interface RecordedTurn {
  pick: (state: GameState) => string;
  packet: string;
  body: string;
  repair?: string;
}

export async function playRecorded(state: GameState, settings: Settings, turns: RecordedTurn[]): Promise<GameState> {
  let next = state;
  for (const turn of turns) {
    writerQueue.text = turn.body;
    writerQueue.recordedPacket = turn.packet;
    writerQueue.repairText = turn.repair;
    next = await resolveTurnHeadless(next, settings, turn.pick(next), { dryRun: false });
  }
  return next;
}

const T1_PACKET = [
  't1  place:consul-caravan-camp  place  "Consul Caravan Camp"',
  't2  place:safehouse-alley  place  "Safehouse Alley"',
  't3  place:harbor-fence  place  "Harbor Fence"',
  't4  place:bribe-market  place  "Bribe Market"',
  't5  here  place  "Salt Road Waystation"',
  't6  cast:vessa  person  "Vessa"',
  't7  kit:road-clothes  kit  "road clothes"',
].join('\n');
const ROAD_PACKET = [
  't1  place:salt-road-waystation  place  "Salt Road Waystation"',
  't2  place:consul-caravan-camp  place  "Consul Caravan Camp"',
  't3  here  place  "the back streets"',
  't4  kit:road-clothes  kit  "road clothes"',
].join('\n');

export const RPG_56001_83V: Record<'t1' | 't2' | 't3' | 't4', RecordedTurn> = {
  t1: {
    pick: () => ORIGIN_QUICK_START_CHIP,
    packet: T1_PACKET,
    body: '{"lines":[{"fn":"action","speaker_tok":null,"text":"Jax waited for the woman to say something. She did not."},{"fn":"react","speaker_tok":"t6","text":"The murmur of the room filled the space where her answer should have been, and Vessa only watched Jax the way a person watches a door that has not closed yet."},{"fn":"hook","speaker_tok":null,"text":"Her cup sat untouched between them, and one thumb pressed a slow dent into its rim."}],"newPlaces":[],"proposals":[],"refs":[{"id":"place:safehouse-alley","tok":"t2","use":"place"},{"id":"place:harbor-fence","tok":"t3","use":"place"},{"id":"place:bribe-market","tok":"t4","use":"place"},{"id":"here","tok":"t5","use":"place"},{"id":"cast:vessa","tok":"t6","use":"actor"}]}',
    repair: 'Jax stayed put in the alley, watching the woman, waiting for her to say something.',
  },
  t2: {
    pick: (state) => chip(state, 'Search the area'),
    packet: `${T1_PACKET}\nt8  kit:longsword  carried  "Longsword"`,
    body: '{"lines":[{"fn":"action","speaker_tok":null,"text":"Jax worked along the dusty floorboards and the loose boards of the waystation wall, and under a bench near the door their fingers closed on something long and cold. They pulled out a Longsword."},{"fn":"react","speaker_tok":"t6","text":"@t6 watched from her stool, arms folded, and gave a short nod when the blade came free. \\"Well,\\" she said. \\"That\'ll do you more good than it did the last fool who left it.\\""},{"fn":"hook","speaker_tok":null,"text":"Dust hung in the low light, and @t6 sat with her eyes on Jax and one scuffed boot tapping the floor."}],"newPlaces":[] , "refs":[{"id":"place:safehouse-alley","tok":"t2","use":"place"},{"id":"place:consul-caravan-camp","tok":"t1","use":"place"},{"id":"here","tok":"t5","use":"place"},{"id":"cast:vessa","tok":"t6","use":"actor"},{"id":"kit:longsword","tok":"t8","use":"prop_used"}]}',
    repair: 'Jax searched along the dusty floorboards and found a Longsword.',
  },
  t3: {
    pick: (state) => chip(state, 'Travel toward Consul Caravan Camp'),
    packet: ROAD_PACKET,
    body: '{"lines":[{"fn":"place","speaker_tok":null,"text":"The back streets of Salt Road ran narrow and dim, with tall wooden buildings leaning close on both sides."},{"fn":"action","speaker_tok":null,"text":"Jax walked on from @t3, road clothes dusty and their bare hands loose at their sides, and pointed their path toward @t2."},{"fn":"react","speaker_tok":null,"text":"A few shutters creaked open as Jax passed, then closed again."},{"fn":"hook","speaker_tok":null,"text":"Up ahead, a crooked sign hung over a gap in the wall, and the alley beside it smelled of old rope and salt."}] , "newPlaces": [] , "refs":[{"id":"place:consul-caravan-camp","tok":"t2","use":"place"},{"id":"here","tok":"t3","use":"place"},{"id":"kit:road-clothes","tok":"t4","use":"worn"}]}',
  },
  t4: {
    pick: (state) => chip(state, 'Wait'),
    packet: ROAD_PACKET,
    body: '{"lines":[{"fn":"action","speaker_tok":null,"text":"Jax stood still and listened. The wind moved through the dry grass along the ditch."},{"fn":"react","speaker_tok":null,"text":"The back streets stayed quiet in the morning light, with nobody walking the road."},{"fn":"hook","speaker_tok":null,"text":"Far down the road, the tents of @t2 rose against the sky, and a thin line of smoke drifted up from one of them."}] ,"newPlaces":[] ,"proposals":[] ,"refs":[{"id":"place:salt-road-waystation","tok":"t1","use":"place"},{"id":"place:consul-caravan-camp","tok":"t2","use":"place"},{"id":"here","tok":"t3","use":"place"},{"id":"kit:road-clothes","tok":"t4","use":"worn"}]}',
    repair: 'Jax kept still and listened.\nJax could see the tents of Consul Caravan Camp rising against the sky far down the road,',
  },
};
