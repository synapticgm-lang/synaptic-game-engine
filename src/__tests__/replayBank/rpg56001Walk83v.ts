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

/** 83 real RPG-only salt-road-heist 56001 T1–T2 (`83-real-prose-walk-rpg.md`): Call 1 raw body, Call 2 (repair) raw body. */
export const RPG_56001_83RPG: Record<'t1' | 't2', RecordedTurn> = {
  t1: {
    pick: RPG_56001_83V.t1.pick,
    packet: T1_PACKET,
    body: String.raw`{"lines":[{"fn":"action","speaker_tok":null,"text":"Jax held the Crew Token flat in one bare hand over the scarred counter and set it down between them. The token was the little iron swoop-and-anchor the temple kitchen staff gave runners who carried messages between the docks. It lay there on the wood, dark and simple. Jax kept both hands in view on the counter, the way the temple had taught them to move through other people's rooms: slowly, and without surprising anyone."},{"fn":"react","speaker_tok":null,"text":"@t6 looked at the token, then at Jax, and did not touch it. Her shoulders stayed tight under her coat. She said nothing, so the quiet of @t5 grew longer than it needed to be, and the lamp above the counter buzzed on its hook."},{"fn":"hook","speaker_tok":null,"text":"@t6 drew her hand back inside her sleeve and left the token where Jax had set it, eyes now fixed on the road-side door behind Jax as if she were counting who else might walk in before she spoke."}] , "newPlaces": [] , "proposals": [] , "refs": [{"id":"place:safehouse-alley","tok":"t2","use":"place"},{"id":"place:bribe-market","tok":"t4","use":"place"},{"id":"here","tok":"t5","use":"place"},{"id":"cast:vessa","tok":"t6","use":"actor"}]}`,
    repair:
      'Jax held the Crew Token flat in one bare hand over the scarred counter, the same hand that had once poured temple offerings, and set it down between them.',
  },
  t2: {
    pick: RPG_56001_83V.t2.pick,
    packet: RPG_56001_83V.t2.packet,
    body: String.raw`{"lines":[{"fn":"action","speaker_tok":null,"text":"Jax ran their hands along the underside of the bench near the back wall, and their fingers closed on a leather strap. A Longsword was tucked there, blade wrapped in cloth, hilt worn smooth by someone's grip."},{"fn":"react","speaker_tok":null,"text":"@t6 watched from a few steps away. Vessa stayed where she was, arms crossed tight."},{"fn":"speech","speaker_tok":"t6","text":"\"That's been under there a while. Whoever left it isn't missing it yet. It's yours to carry — or to trade. Your call.\""},{"fn":"hook","speaker_tok":null,"text":"Rain ticked against @t5's shutter boards, and beyond the door the @t4 road stayed gray and empty toward @t1."}],"newPlaces":[],
"proposals":[{"strategy":"investigate","summary":"Trace who left the Longsword tucked under the waystation bench and what it has to do with the caravan.","techLevel":0,"title":"The Hidden Blade"}],
"refs":[{"id":"cast:vessa","tok":"t6","use":"actor"},
{"id":"here","tok":"t5","use":"place"},
{"id":"place:consul-caravan-camp","tok":"t1","use":"place"},
{"id":"place:bribe-market","tok":"t4","use":"place"}]}`,
    repair: 'Beyond the door the Bribe Market road stayed gray and empty, and Jax did not step onto it.',
  },
};

/** 82 real all-mode LitRPG summoned-pact 56000 T1–T4 (`82-real-prose-walk.md`). */
const LITRPG_ROAD_PACKET = [
  't1  place:cathedral-close  place  "Cathedral Close"',
  't2  here  place  "the back streets"',
  't3  kit:the-clothes-you-had-on-when-the-light-to  kit  "clothes"',
].join('\n');
const LITRPG_CLOSE_PACKET = [
  't1  place:contract-hall  place  "Contract Hall"',
  't2  place:lowmarket  place  "Lowmarket"',
  't3  place:west-wall  place  "West Wall"',
  't4  place:cathedral-undercroft  place  "Cathedral Undercroft"',
  't5  here  place  "Cathedral Close"',
  't6  kit:the-clothes-you-had-on-when-the-light-to  kit  "clothes"',
].join('\n');

export function newLitrpg56000(): GameState {
  return newWalkGame('summoned-pact', 56000, 'litrpg');
}

export const LITRPG_56000_82: Record<'t1' | 't2' | 't3' | 't4', RecordedTurn> = {
  t1: {
    pick: (s) => chip(s, 'Travel toward Cathedral Close'),
    packet: LITRPG_ROAD_PACKET,
    body: '{"lines":[{"fn":"action","speaker_tok":null,"text":"The Summons\' Price kept walking."},{"fn":"action","speaker_tok":null,"text":"@t5 followed the @t3, because the pact had to."}],"newPlaces":[],"proposals":[],"refs":[{"id":"place:cathedral-close","tok":"t1","use":"place"},{"id":"here","tok":"t2","use":"place"},{"id":"kit:the-clothes-you-had-on-when-the-light-to","tok":"t3","use":"worn"},{"id":"place:cathedral-close","tok":"t1","use":"actor"},{"id":"place:cathedral-close","tok":"t1","use":"place"}]}',
  },
  t2: {
    pick: (s) => chip(s, 'Reach into the pocket'),
    packet: LITRPG_ROAD_PACKET,
    body: '{"lines":[{"fn":"action","speaker_tok":null,"text":"Jax\'s fingers went into the cloth at their hip, and the pocket gave back the same pale shape it always did — a screen no bigger than a palm, floating where no screen hung on any line. It showed Jax exactly what Jax already carried: their name, their bare hands, the clothes from the night the light took them off Earth, and not one coin."},{"fn":"react","speaker_tok":null,"text":"Nothing had filled the space since the last look. The pocket sat open and empty, and Jax could store a thing or take a thing out, but there was nothing in it to take."},{"fn":"hook","speaker_tok":null,"text":"Ahead of Jax the back street ran on, past the stone outline of the building that was gone, toward the rising shape of Cathedral Close and the bells low over it, and the pact still waited to be signed."}],"newPlaces":[] ,"proposals":[] ,"refs":[] }',
  },
  t3: {
    pick: (s) => chip(s, 'Walk on'),
    packet: LITRPG_CLOSE_PACKET,
    body: '{"lines":[{"fn":"place","speaker_tok":null,"text":"@t5 is a wide open square of cracked stone, ringed by broken arches where a great cathedral used to stand."},{"fn":"action","speaker_tok":null,"text":"Jax stepped out from the ruins behind them and stood in the open, their worn clothes the only thing on their back."},{"fn":"react","speaker_tok":null,"text":"Wind moved through the empty arches and carried the smell of cold ash from the @t2 district beyond the square."},{"fn":"hook","speaker_tok":null,"text":"A low stone pedestal waits in the middle of the square, and on it rests a flat black panel that glows faintly with a single line of writing."}] ,"newPlaces":[] ,"proposals":[] ,"refs":[{"id":"place:cathedral-undercroft","tok":"t4","use":"place"},{"id":"here","tok":"t5","use":"place"}]}',
  },
  t4: {
    pick: (s) => chip(s, 'Wait'),
    packet: LITRPG_CLOSE_PACKET,
    body: '{"lines":[{"fn":"action","speaker_tok":null,"text":"Jax stood still within the broken walls and let the morning have its way, listening to wind push dust across the flagstones. Stone pillars leaned overhead, snapped off at different heights, and the sky showed through the gaps."},{"fn":"react","speaker_tok":null,"text":"Nothing moved but the dust and the far-off rattle of a cart somewhere past the Lowmarket."},{"fn":"hook","speaker_tok":null,"text":"A strip of pale vellum curled near Jax\'s shoe, weighed down with a small brass bead, and the writing on it was fresh."}],"newPlaces":[],"proposals":[],"refs":[{"id":"place:cathedral-undercroft","tok":"t4","use":"place"}]}',
    repair: 'Jax got their bearings in this ruin — what still stood, which way out, what the pocket showed.',
  },
};

const POCKET_AT_CLOSE: RecordedTurn = {
  pick: (s) => {
    const hit = (s.offeredPad?.chips ?? []).find((c) => c.actionId === 'INTENT_STATUS');
    if (!hit) throw new Error(`fixture setup: no INTENT_STATUS on pad ${JSON.stringify(s.offeredPad?.chips ?? [])}`);
    return hit.label;
  },
  packet: '',
  body: '',
};

/**
 * Brief 107b (D-108): Cathedral Close now has a townsperson whose Talk chip takes Wait's slot on arrival. Two
 * Reach into the pocket turns (no quest step, no roll, no move; double's default reply) between the recorded T3
 * and T4 bring Wait back, so the recorded T4 Wait still plays at Cathedral Close.
 */
export const LITRPG_56000_82_POCKET_TWICE: RecordedTurn[] = [POCKET_AT_CLOSE, POCKET_AT_CLOSE];
