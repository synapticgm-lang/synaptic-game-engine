/**
 * PYOA spine — Thornferry (AI prose + 12 nodes) and Umbra (authored book).
 * Other PYOA bibles keep old branch-lock / crisis behavior.
 */

import type { GameState } from './types.ts';
import { aimsAtSelf } from './intentParser.ts';
import { setPlayPhase } from './playPhase.ts';
import { pyoaCondHolds, resolvePyoaPage, type PyoaCond, type PyoaPageVariant } from './pyoaCond.ts';
import { isAuthoredPyoaBookId } from './pyoaBookCatalog.ts';
const umbraBook = { startId: 'up-bell-tower', nodes: [] };

export type PyoaSpineNodeId = string;

export interface PyoaSpineExit {
  id: string;
  label: string;
  to: PyoaSpineNodeId;
  /**
   * Engine action this chip runs (RC-K1). Required on every authored step;
   * sealed to `pyoa:<id>` when omitted in the raw table.
   */
  action: string;
  /** Soft tags stamped onto spine.flags when taken. */
  setFlags?: Record<string, string | boolean>;
  /** Only offer this exit when the condition holds against spine.flags. */
  when?: PyoaCond;
}

export interface PyoaSpineNode {
  id: PyoaSpineNodeId;
  /** Compact stake for SNAPSHOT / TURN JOB. */
  stake: string;
  exits: PyoaSpineExit[];
  majorFork?: boolean;
  /** When set, arriving here commits an ending (honest gate). */
  endingId?: string;
  /** Compiled book prose. Thornferry omits this and still calls the writer. */
  page?: string;
  /** Flag-gated text variants layered onto `page`. */
  variants?: PyoaPageVariant[];
  /** HERE label committed when the player arrives on this node; omitted = stay put. */
  place?: string;
}

export type PyoaSpineBibleId = 'thornferry-road' | 'umbra-protocol';

export interface PyoaSpineState {
  bibleId: PyoaSpineBibleId;
  currentNodeId: PyoaSpineNodeId;
  visited: PyoaSpineNodeId[];
  flags: Record<string, string | boolean>;
  /** Delay pads exhausted once → force a legal edge. */
  delayCount: number;
  endingId?: string | null;
}

const START = 'tf-landing';

type RawSpineExit = Omit<PyoaSpineExit, 'action'> & { action?: string };
type RawSpineNode = Omit<PyoaSpineNode, 'exits'> & { exits: RawSpineExit[] };

/** Curated Thornferry spine (raw): 12 nodes, 3 major forks, 6 ending leaves. */
const RAW_THORNFERRY: RawSpineNode[] = [
  {
    id: 'tf-landing',
    stake: 'Mill landing — Wren offers the road; charter is sealed.',
    place: 'The mill landing at Thornferry',
    exits: [
      { id: 'accept-wren', label: 'Walk the road together', to: 'tf-streets', setFlags: { wren: 'with' } },
      { id: 'refuse-wren', label: 'Go alone', to: 'tf-streets', setFlags: { wren: 'solo' } },
      { id: 'hear-pell', label: 'Hear the coin offer', to: 'tf-streets', setFlags: { heardPell: true } },
    ],
  },
  {
    id: 'tf-streets',
    stake: 'Thornferry streets — mill, inn, clerk. One pressure.',
    place: 'Thornferry streets',
    majorFork: true,
    exits: [
      {
        id: 'keep-local',
        label: 'Keep the charter with the mill',
        to: 'tf-road',
        setFlags: { charterIntent: 'mill' },
      },
      {
        id: 'take-pell',
        label: 'Take the coin in secret',
        to: 'tf-road',
        setFlags: { charterIntent: 'pell' },
      },
      {
        id: 'stall-charter',
        label: 'Stall and keep the charter close',
        to: 'tf-road',
        setFlags: { charterIntent: 'hold' },
      },
    ],
  },
  {
    id: 'tf-road',
    stake: 'Road east toward Highmark — choose the next stop.',
    place: 'The road east toward Highmark',
    exits: [
      { id: 'to-hamlet', label: 'Stop at the mill hamlet', to: 'tf-hamlet' },
      { id: 'to-ford', label: 'Press on to the ford', to: 'tf-ford' },
      { id: 'to-chapel', label: 'Visit the quiet chapel', to: 'tf-chapel' },
    ],
  },
  {
    id: 'tf-hamlet',
    stake: 'Mill hamlet — local grain politics and a name on the seal.',
    place: 'The mill hamlet',
    exits: [
      { id: 'hamlet-onward', label: 'Take the road onward', to: 'tf-proof' },
      { id: 'hamlet-ford', label: 'Cut down to the ford', to: 'tf-ford' },
    ],
  },
  {
    id: 'tf-ford',
    stake: 'Rain at the ford — help, rob, or pass a traveler.',
    place: 'the ford below Thornferry',
    exits: [
      { id: 'ford-help', label: 'Help the traveler', to: 'tf-proof', setFlags: { ford: 'help' } },
      { id: 'ford-rob', label: 'Rob the traveler', to: 'tf-proof', setFlags: { ford: 'rob' } },
      { id: 'ford-pass', label: 'Pass without stopping', to: 'tf-proof', setFlags: { ford: 'pass' } },
    ],
  },
  {
    id: 'tf-chapel',
    stake: 'Quiet Bell — bless, refuse, or leave the charter unblessed.',
    place: 'The Quiet Bell chapel',
    exits: [
      { id: 'chapel-bless', label: 'Let the chapel bless the charter', to: 'tf-proof', setFlags: { chapel: 'bless' } },
      { id: 'chapel-refuse', label: 'Refuse the blessing', to: 'tf-proof', setFlags: { chapel: 'refuse' } },
    ],
  },
  {
    id: 'tf-proof',
    stake: 'Proof the charter is more than paper — a name, a seal, a lie.',
    majorFork: true,
    exits: [
      { id: 'proof-true', label: 'Face the honest seal', to: 'tf-gate', setFlags: { proof: 'honest' } },
      { id: 'proof-lie', label: 'Lean on the forged line', to: 'tf-gate', setFlags: { proof: 'forge' } },
    ],
  },
  {
    id: 'tf-gate',
    stake: 'Highmark gate — deliver, sell, burn, or rewrite the charter.',
    place: 'Highmark gate',
    majorFork: true,
    exits: [
      {
        id: 'gate-mill',
        label: 'Deliver the charter back toward the mill',
        to: 'tf-end-mill-wren',
        setFlags: { resolution: 'mill' },
      },
      {
        id: 'gate-pell',
        label: 'Sell the charter',
        to: 'tf-end-pell-wren',
        setFlags: { resolution: 'pell' },
      },
      {
        id: 'gate-burn',
        label: 'Burn or forge the charter',
        to: 'tf-end-burn',
        setFlags: { resolution: 'burn' },
      },
      {
        id: 'gate-honest',
        label: 'Deliver honestly to Highmark',
        to: 'tf-end-honest',
        setFlags: { resolution: 'honest' },
      },
    ],
  },
  {
    id: 'tf-end-mill-wren',
    stake: 'Ending — mill kept; Wren stayed or not.',
    endingId: 'thornferry:mill-kept',
    exits: [],
  },
  {
    id: 'tf-end-pell-wren',
    stake: 'Ending — sold to Pell; companion cost.',
    endingId: 'thornferry:sold-pell',
    exits: [],
  },
  {
    id: 'tf-end-burn',
    stake: 'Ending — charter burned or forged; both sides hunt.',
    endingId: 'thornferry:burned',
    exits: [],
  },
  {
    id: 'tf-end-honest',
    stake: 'Ending — honest Highmark delivery with Wren.',
    endingId: 'thornferry:honest-delivery',
    exits: [],
  },
];

/** Every spine step must carry an engine action (RC-K1). Missing action is a data bug. */
export const THORNFERRY_SPINE: PyoaSpineNode[] = [];
for (const n of RAW_THORNFERRY) {
  const exits: PyoaSpineExit[] = [];
  for (const e of n.exits) {
    const action = (e.action ?? '').trim() || (e.id ? `pyoa:${e.id}` : '');
    if (!action) throw new Error(`PYOA spine ${n.id}: exit missing action`);
    exits.push({ ...e, action });
  }
  THORNFERRY_SPINE.push({ ...n, exits });
}

const NODE_BY_ID = new Map(THORNFERRY_SPINE.map((n) => [n.id, n]));

const UMBRA_START = (umbraBook as { startId?: string }).startId || 'up-bell-tower';
const UMBRA_SPINE: PyoaSpineNode[] = [];
for (const n of (umbraBook as { nodes?: RawSpineNode[] }).nodes ?? []) {
  const exits: PyoaSpineExit[] = [];
  for (const e of n.exits ?? []) {
    const action = (e.action ?? '').trim() || (e.id ? `pyoa:${e.id}` : '');
    if (!action) throw new Error(`PYOA spine ${n.id}: exit missing action`);
    exits.push({
      id: e.id,
      label: e.label,
      to: e.to,
      action,
      setFlags: e.setFlags,
      when: e.when,
    });
  }
  UMBRA_SPINE.push({
    id: n.id,
    stake: n.stake,
    majorFork: !!n.majorFork,
    endingId: n.endingId || undefined,
    page: typeof n.page === 'string' ? n.page : undefined,
    variants: Array.isArray(n.variants) && n.variants.length ? n.variants : undefined,
    place: typeof n.place === 'string' && n.place.trim() ? n.place.trim() : undefined,
    exits,
  });
}
const UMBRA_BY_ID = new Map(UMBRA_SPINE.map((n) => [n.id, n]));

/** Vitest-only synthetic nodes — never used in live play. */
const TEST_BY_ID = new Map<string, PyoaSpineNode>();

/** Install a tiny synthetic book for flag-gating tests; returns a disposer. */
export function installPyoaTestSpineNodes(nodes: PyoaSpineNode[]): () => void {
  for (const n of nodes) TEST_BY_ID.set(n.id, n);
  return () => {
    for (const n of nodes) TEST_BY_ID.delete(n.id);
  };
}

export function spineBibleSupported(bibleId: string | undefined | null): boolean {
  return bibleId === 'thornferry-road' || bibleId === 'umbra-protocol';
}

export function isAuthoredPyoaBook(bibleId: string | undefined | null): boolean {
  return isAuthoredPyoaBookId(bibleId);
}

export function getSpineNode(id: string | undefined | null): PyoaSpineNode | undefined {
  if (!id) return undefined;
  return TEST_BY_ID.get(id) ?? NODE_BY_ID.get(id) ?? UMBRA_BY_ID.get(id);
}

export function initThornferrySpine(): PyoaSpineState {
  return {
    bibleId: 'thornferry-road',
    currentNodeId: START,
    visited: [START],
    flags: {},
    delayCount: 0,
    endingId: null,
  };
}

export function initUmbraSpine(): PyoaSpineState {
  return {
    bibleId: 'umbra-protocol',
    currentNodeId: UMBRA_START,
    visited: [UMBRA_START],
    flags: {},
    delayCount: 0,
    endingId: null,
  };
}

export function initPyoaSpine(bibleId: string | undefined | null): PyoaSpineState {
  return bibleId === 'umbra-protocol' ? initUmbraSpine() : initThornferrySpine();
}

export function authoredPageText(state: GameState): string | null {
  const node = currentSpineNode(state) ?? getSpineNode(state.pyoaSpine?.currentNodeId);
  if (!node) return null;
  const page = resolvePyoaPage(node.page, node.variants, state.pyoaSpine?.flags ?? {});
  return page || null;
}

export function authoredStartPage(): string {
  const node = UMBRA_BY_ID.get(UMBRA_START);
  return resolvePyoaPage(node?.page, node?.variants, {}) || '';
}

export function ensurePyoaSpine(state: GameState): GameState {
  if (state.engineMode !== 'pyoa') return state;
  if (!spineBibleSupported(state.campaignBibleId)) return state;
  if (state.pyoaSpine?.currentNodeId) return state;
  return { ...state, pyoaSpine: initPyoaSpine(state.campaignBibleId) };
}

export function currentSpineNode(state: GameState): PyoaSpineNode | undefined {
  const sp = state.pyoaSpine;
  if (!sp) return undefined;
  return getSpineNode(sp.currentNodeId);
}

export function legalSpineExits(state: GameState): PyoaSpineExit[] {
  const node = currentSpineNode(state);
  if (!node) return [];
  if (node.endingId) return [];
  const flags = state.pyoaSpine?.flags ?? {};
  // Gate honest-with-Wren only if Wren is with the player; then `when` on authored exits.
  const thornferryOk = (e: PyoaSpineExit): boolean => {
    if (e.to === 'tf-end-honest' && flags.wren === 'solo') return false;
    if (e.id === 'gate-mill' && flags.charterIntent === 'pell' && flags.wren === 'solo') {
      // Still allow mill return — redirects ending leaf via resolveEndingLeaf
      return true;
    }
    return true;
  };
  const gated = node.exits.filter((e) => thornferryOk(e) && pyoaCondHolds(e.when, flags));
  if (gated.length) return gated;
  // Safety net: never a dead end on a non-ending node when `when` gates everything out.
  if (!node.exits.length) return [];
  const ungated = node.exits.filter((e) => !e.when && thornferryOk(e));
  if (ungated.length) return ungated;
  const fallback = node.exits.filter(thornferryOk);
  return fallback.length ? fallback : node.exits.slice();
}

/** Map gate choice + flags onto the honest ending leaf (Wren/solo variants share leaf ids). */
function resolveEndingLeaf(to: string, flags: Record<string, string | boolean>): string {
  if (to === 'tf-end-mill-wren') {
    return flags.wren === 'solo' ? 'tf-end-mill-wren' : 'tf-end-mill-wren';
  }
  if (to === 'tf-end-pell-wren') {
    return 'tf-end-pell-wren';
  }
  return to;
}

export function isSpineDelayPad(choice: string): boolean {
  const lower = (choice ?? '').toLowerCase();
  return /\b(buy time|call for help|wait and watch|^wait$|stand around|do nothing|inspect the (?:crisis|scene|road)|study the|delay|stall)\b/i.test(
    lower
  );
}

/**
 * Advance spine from a player choice label (or exit id).
 * Delay pads: count once, then force first legal exit.
 */
export function advancePyoaSpine(state: GameState, playerInput: string): GameState {
  if (state.engineMode !== 'pyoa') return state;
  if (!spineBibleSupported(state.campaignBibleId)) return state;
  const working = ensurePyoaSpine(state);
  const spine = working.pyoaSpine!;

  // 08d — Accept the ending must terminate, not infinite-loop as buy-time.
  if (spine.endingId) {
    if (/\baccept the ending\b/i.test(playerInput) || /\bclose the (?:book|road|chapter)\b/i.test(playerInput)) {
      return setPlayPhase(
        {
          ...working,
          pyoaSpine: { ...spine, flags: { ...spine.flags, endingAccepted: '1' } },
        },
        'ended',
      );
    }
    return working;
  }

  const node = getSpineNode(spine.currentNodeId);
  if (!node) return working;

  if (node.endingId) {
    return {
      ...working,
      pyoaSpine: { ...spine, endingId: node.endingId },
    };
  }

  // The engine settled the act through commitDeath('self'); the story returns to this choice.
  if (spineSelfEnding(working, playerInput)) return working;

  const lower = (playerInput ?? '').toLowerCase().trim();
  const exits = legalSpineExits(working);

  if (isSpineDelayPad(playerInput) && !isAuthoredPyoaBook(working.campaignBibleId)) {
    const delayCount = (spine.delayCount ?? 0) + 1;
    if (delayCount < 2 || !exits.length) {
      return {
        ...working,
        pyoaSpine: { ...spine, delayCount },
      };
    }
    // Force first legal edge after one delay exhaust
    return applyExit(working, exits[0]!);
  }

  const match = matchSpineExit(exits, lower);
  if (!match) return working;
  return applyExit(working, match);
}

function matchSpineExit(exits: PyoaSpineExit[], lower: string): PyoaSpineExit | undefined {
  return exits.find((e) => e.action.toLowerCase() === lower)
    || exits.find((e) => e.label.toLowerCase() === lower)
    || exits.find((e) => lower.includes(e.label.toLowerCase().slice(0, 18)))
    || exits.find((e) => lower.includes(e.id.replace(/-/g, ' ')))
    || fuzzyExitMatch(exits, lower);
}

/**
 * O2: a pre-written PYOA ending where the player character kills themselves is a self cause like any other —
 * the act aimed at self, or the exit / ending page it takes. It routes through commitDeath('self') and never ends.
 */
export function spineSelfEnding(state: GameState, playerInput: string): boolean {
  if (state.engineMode !== 'pyoa' || !state.pyoaSpine || state.pyoaSpine.endingId) return false;
  if (aimsAtSelf(playerInput)) return true;
  const exit = matchSpineExit(legalSpineExits(state), (playerInput ?? '').toLowerCase().trim());
  const nextFlags = { ...state.pyoaSpine.flags, ...(exit?.setFlags ?? {}) };
  const dest = exit ? getSpineNode(resolveEndingLeaf(exit.to, nextFlags)) : undefined;
  const destPage = dest ? resolvePyoaPage(dest.page, dest.variants, nextFlags) : '';
  return !!exit && !!dest?.endingId && (aimsAtSelf(exit.label) || aimsAtSelf(destPage));
}

function fuzzyExitMatch(exits: PyoaSpineExit[], lower: string): PyoaSpineExit | undefined {
  if (/\b(walk|travel|accept).{0,20}\bwren\b|\bwith wren\b/.test(lower)) {
    return exits.find((e) => e.id === 'accept-wren');
  }
  if (/\bgo alone\b|\bsolo\b|\brefuse wren\b/.test(lower)) {
    return exits.find((e) => e.id === 'refuse-wren');
  }
  if (/\bpell.?s coin\b|\btake pell\b|\bsell .{0,12}pell\b/.test(lower)) {
    return exits.find((e) => e.id === 'take-pell' || e.id === 'gate-pell');
  }
  if (/\bkeep .{0,12}mill\b|\bmill kept\b|\bwith the mill\b/.test(lower)) {
    return exits.find((e) => e.id === 'keep-local' || e.id === 'gate-mill');
  }
  if (/\bburn\b|\bforge\b/.test(lower)) {
    return exits.find((e) => e.id === 'gate-burn' || e.id === 'proof-lie');
  }
  if (/\bdeliver honestly\b|\bhonest(ly)?\b.{0,20}\bhighmark\b/.test(lower)) {
    return exits.find((e) => e.id === 'gate-honest');
  }
  if (/\bface the crisis\b|\bturn the page\b|\bpress on\b/.test(lower)) {
    return exits[0];
  }
  return undefined;
}

function applyExit(state: GameState, exit: PyoaSpineExit): GameState {
  const spine = state.pyoaSpine ?? initPyoaSpine(state.campaignBibleId);
  const flags = { ...spine.flags, ...(exit.setFlags ?? {}) };
  const to = resolveEndingLeaf(exit.to, flags);
  const dest = getSpineNode(to);
  const visited = [...spine.visited, to].filter((v, i, a) => a.indexOf(v) === i).slice(-24);
  const endingId = dest?.endingId ?? null;
  const here = (state.currentLocation ?? '').replace(/\s+/g, ' ').trim();
  const moveTo =
    dest?.place && dest.place.toLowerCase() !== here.toLowerCase() ? dest.place : null;
  const moved: GameState = {
    ...state,
    ...(moveTo ? { currentLocation: moveTo } : {}),
    pyoaSpine: {
      ...spine,
      currentNodeId: to,
      visited,
      flags,
      delayCount: 0,
      endingId,
    },
  };
  return endingId && isAuthoredPyoaBook(state.campaignBibleId) ? setPlayPhase(moved, 'ended') : moved;
}

/** Honest ending gate: ending leaf + required flags. */
export function evaluateSpineEndingGate(state: GameState): {
  ok: boolean;
  endingId: string | null;
  reason?: string;
} {
  const spine = state.pyoaSpine;
  if (!spine?.endingId) return { ok: false, endingId: null, reason: 'no-ending' };
  const flags = spine.flags;
  const id = spine.endingId;

  if (id === 'thornferry:honest-delivery') {
    if (flags.wren !== 'with') {
      return { ok: false, endingId: id, reason: 'honest-requires-wren' };
    }
    if (flags.resolution !== 'honest') {
      return { ok: false, endingId: id, reason: 'resolution-mismatch' };
    }
    return { ok: true, endingId: id };
  }
  if (id === 'thornferry:mill-kept') {
    if (flags.resolution !== 'mill' && flags.charterIntent !== 'mill') {
      return { ok: false, endingId: id, reason: 'mill-resolution-required' };
    }
    return { ok: true, endingId: id };
  }
  if (id === 'thornferry:sold-pell') {
    if (flags.resolution !== 'pell' && flags.charterIntent !== 'pell') {
      return { ok: false, endingId: id, reason: 'pell-resolution-required' };
    }
    return { ok: true, endingId: id };
  }
  if (id === 'thornferry:burned') {
    if (flags.resolution !== 'burn' && flags.proof !== 'forge') {
      return { ok: false, endingId: id, reason: 'burn-resolution-required' };
    }
    return { ok: true, endingId: id };
  }
  return { ok: true, endingId: id };
}

export function formatPyoaSpineSnapshotLines(state: GameState): string[] {
  if (state.engineMode !== 'pyoa' || !spineBibleSupported(state.campaignBibleId)) return [];
  const spine = state.pyoaSpine ?? initPyoaSpine(state.campaignBibleId);
  const node = getSpineNode(spine.currentNodeId);
  if (!node) return [];
  const exits = legalSpineExits({ ...state, pyoaSpine: spine });
  const exitLabels = exits.map((e) => e.label).slice(0, 4);
  const lines = [
    `PYOA SPINE: ${node.id} — ${node.stake}`,
  ];
  if (spine.endingId) {
    lines.push(`PYOA ENDING LOCKED: ${spine.endingId}`);
  } else if (exitLabels.length) {
    lines.push(`PYOA EXITS: ${exitLabels.join(' | ')}`);
  } else {
    lines.push('PYOA EXITS: (none — ending leaf)');
  }
  if ((spine.delayCount ?? 0) >= 1) {
    lines.push('PYOA DELAY EXHAUSTED: next beat must take a legal exit (turn the page).');
  }
  return lines;
}

export function formatPyoaSpineTurnJob(state: GameState): string | null {
  if (state.engineMode !== 'pyoa' || !spineBibleSupported(state.campaignBibleId)) return null;
  const node = currentSpineNode(ensurePyoaSpine(state));
  if (!node) return null;
  if (node.endingId) return `PYOA ending: close ${node.endingId} — unique prose, fixed outcome.`;
  if (node.majorFork) return `PYOA fork at ${node.id}: pick one legal exit — no delay stall.`;
  return `PYOA page ${node.id}: advance via a legal exit; unique prose, fixed stake.`;
}

export function spineChoiceLabels(state: GameState): string[] {
  return legalSpineExits(state).map((e) => e.label);
}

/** The spine's legal exits as typed chips carrying each exit's authored action (RC-K1). */
export function spinePadChips(state: GameState): { label: string; actionId: string; kind: 'pyoa-spine' }[] {
  if (state.engineMode !== 'pyoa' || !spineBibleSupported(state.campaignBibleId) || !state.pyoaSpine) return [];
  return legalSpineExits(state).map((e) => ({ label: e.label, actionId: e.action, kind: 'pyoa-spine' as const }));
}

export const SPINE_ENDING_CHIP = 'Accept the ending that follows';

/**
 * Chips the spine itself offers this turn (legal exits + the ending close).
 * These are engine edges with actions, never invented context (RC-K1).
 */
export function spineEngineChipLabels(state: GameState): string[] {
  if (state.engineMode !== 'pyoa' || !spineBibleSupported(state.campaignBibleId)) return [];
  const spine = state.pyoaSpine;
  if (!spine) return [];
  const labels = spineChoiceLabels(state);
  if (spine.endingId && state.playPhase !== 'ended' && spine.flags?.endingAccepted !== '1') {
    labels.push(SPINE_ENDING_CHIP);
  }
  return labels;
}

export function spineForceEdgeAfterDelay(state: GameState): boolean {
  return (state.pyoaSpine?.delayCount ?? 0) >= 1 && legalSpineExits(state).length > 0;
}
