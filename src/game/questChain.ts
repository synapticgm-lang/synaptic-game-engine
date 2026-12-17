/**
 * Brief 104 — Quest Library chains (chainMechanics in questLibrary.json). When a library quest resolves, one
 * seeded roll (save seed, quest id, "chain") at the blueprint's chainChance decides whether its giver offers a
 * follow-on. The follow-on waits on the giver's row and is offered through the brief 103 offer path on their next
 * visit, with a "follows" fact for the writer. The final quest of a chain that ends in success pays the capped
 * chain bonus beside its completion XP (sandboxXp). The writer is never told a reward.
 */
import { QUEST_LIBRARY, questBlueprint, rolePool, type QuestBlueprint } from '../data/quests/questLibrary';
import { bindsWhereGiverIs, inMode, npcPoolRole, offerable } from './questOffers';
import { isGiverName } from './questGiver';
import { isOpenQuest } from './questGenerator';
import { replayPreFeature } from './replaySeam';
import { createHashRng, type Rng } from './seededRng';
import type { GameState, NpcMemory, Quest, QuestCue, Rarity } from './types';

type ChainMechanics = {
  chainRoll: { clamp: [number, number] };
  chainBonus: { table: Array<{ length: number | string; xp: string; gold: string; extra: string }> };
};
const MECHANICS = QUEST_LIBRARY.chainMechanics as ChainMechanics;

/** chainRoll.modifiers — the pack gives these only as sentences; this is their one numeric source. */
export const CHAIN_ROLL_MODIFIERS = {
  giverFriendly: 0.1,
  rolePoolUnseen: 0.1,
  twoOrMoreOpenChains: -0.2,
  giverLastTwoChained: -0.15,
} as const;
export const CHAIN_CHANCE_CLAMP = MECHANICS.chainRoll.clamp;
const EDGE_WEIGHT = 3;
const POOL_WEIGHT = 1;
const FRIENDLY = new Set<NpcMemory['disposition']>(['friendly', 'allied', 'romanced']);

export type ChainOutcome = 'success' | 'failure';

export interface ChainBonus {
  length: number;
  xpPct: number;
  goldPct: number;
  extraLoot: boolean;
  rarityStep: number;
  maxRarity?: Rarity;
  standingSteps: number;
}

const pct = (cell: string): number => Number(cell.match(/([+-]?\d+)%/)?.[1] ?? 0) / 100;

/** The chainBonus row for a chain of this many completed quests; longer than 5 pays the 4-5 row. */
export function chainBonusFor(length: number): ChainBonus {
  const rows = MECHANICS.chainBonus.table;
  const row = rows.find((r) => {
    if (typeof r.length === 'number') return r.length === length;
    const [lo, hi] = r.length.split('-').map(Number);
    return length >= lo! && length <= hi!;
  }) ?? rows[rows.length - 1]!;
  const extra = row.extra.toLowerCase();
  const maxRarity = extra.match(/max (common|uncommon|rare|epic|legendary)/)?.[1];
  return {
    length,
    xpPct: pct(row.xp),
    goldPct: pct(row.gold),
    extraLoot: extra.includes('loot roll'),
    rarityStep: Number(extra.match(/rarity \+(\d+) tier/)?.[1] ?? 0),
    ...(maxRarity ? { maxRarity: (maxRarity[0]!.toUpperCase() + maxRarity.slice(1)) as Rarity } : {}),
    standingSteps: Number(extra.match(/\+(\d+) standing step/)?.[1] ?? 0),
  };
}

function chainQuests(quests: Quest[], chainId: string): Quest[] {
  return quests.filter((q) => q.chain?.id === chainId);
}

/** Completed quests in the chain, the last included; resource-repeat jobs do not count. */
export function chainLength(quests: Quest[], chainId: string): number {
  return chainQuests(quests, chainId).filter(
    (q) => q.status === 'completed' && questBlueprint(q.blueprintId ?? '')?.repeatPolicy !== 'resource',
  ).length;
}

/** The chain bonus this quest pays: only the final quest of a chain of two or more that ended in success. */
export function finalChainBonus(quests: Quest[], quest: Quest): (ChainBonus & { band: number }) | null {
  if (quest.status !== 'completed' || quest.chain?.next !== 'ended') return null;
  const length = chainLength(quests, quest.chain.id);
  const bonus = chainBonusFor(length);
  if (length < 2) return null;
  const band = Math.max(1, ...chainQuests(quests, quest.chain.id).map((q) => questBlueprint(q.blueprintId ?? '')?.levelBand ?? 1));
  return { ...bonus, band };
}

function giverOf(state: GameState, quest: Quest): NpcMemory | undefined {
  const name = quest.giver ?? '';
  return name ? (state.npcMemories ?? []).find((m) => isGiverName(m.npcName, name)) : undefined;
}

function openChainIds(state: GameState, except: string): Set<string> {
  const ids = new Set<string>();
  for (const q of state.quests ?? []) if (q.chain && q.chain.id !== except && isOpenQuest(q)) ids.add(q.chain.id);
  for (const m of state.npcMemories ?? []) {
    const cue = m.cue;
    if (cue?.source !== 'chain' || cue.state !== 'offered' || !cue.follows) continue;
    const id = (state.quests ?? []).find((q) => q.id === cue.follows!.questId)?.chain?.id;
    if (id && id !== except) ids.add(id);
  }
  return ids;
}

/** blueprint.chainChance with the chainRoll modifiers, clamped. */
export function chainChance(state: GameState, quest: Quest, bp: QuestBlueprint, giver: NpcMemory | undefined): number {
  let chance = bp.chainChance;
  if (giver && FRIENDLY.has(giver.disposition)) chance += CHAIN_ROLL_MODIFIERS.giverFriendly;
  const role = giver ? npcPoolRole(giver) : null;
  const built = new Set((state.quests ?? []).map((q) => q.blueprintId));
  if (role && rolePool(role).some((p) => inMode(state, p) && !built.has(p.id))) chance += CHAIN_ROLL_MODIFIERS.rolePoolUnseen;
  if (openChainIds(state, quest.chain?.id ?? quest.id).size >= 2) chance += CHAIN_ROLL_MODIFIERS.twoOrMoreOpenChains;
  const giverRolled = (state.quests ?? []).filter(
    (q) => q.id !== quest.id && q.chain?.next && isGiverName(q.giver ?? '', quest.giver ?? ''),
  );
  if (giverRolled.length >= 2 && giverRolled.slice(-2).every((q) => q.chain!.next === 'chained')) {
    chance += CHAIN_ROLL_MODIFIERS.giverLastTwoChained;
  }
  const [lo, hi] = CHAIN_CHANCE_CLAMP;
  return Math.max(lo, Math.min(hi, chance));
}

/**
 * Weighted 3 for the outcome's edge list, 1 for the giver's role pool or a shared scenario; mode and repeat policy
 * filter, and a draw that cannot bind where the giver is (D-117) is set aside and drawn again.
 */
export function pickFollowOn(
  state: GameState,
  bp: QuestBlueprint,
  giver: NpcMemory,
  outcome: ChainOutcome,
  rng: Rng,
): QuestBlueprint | null {
  const weights = new Map<string, number>();
  const edges = outcome === 'success' ? bp.chain.onSuccessUnlocks : bp.chain.onFailureUnlocks;
  for (const id of edges ?? []) weights.set(id, EDGE_WEIGHT);
  const role = npcPoolRole(giver);
  const scenarios = new Set(bp.scenarios ?? []);
  const pool = [
    ...(role ? rolePool(role) : []),
    ...QUEST_LIBRARY.blueprints.filter((p) => (p.scenarios ?? []).some((s) => scenarios.has(s))),
  ];
  for (const p of pool) if (!weights.has(p.id)) weights.set(p.id, POOL_WEIGHT);
  let eligible = [...weights.keys()]
    .sort()
    .map((id) => questBlueprint(id))
    .filter((p): p is QuestBlueprint => !!p && inMode(state, p) && offerable(state, p, giver.npcName, null));
  while (eligible.length) {
    const total = eligible.reduce((sum, p) => sum + weights.get(p.id)!, 0);
    let r = rng() * total;
    const drawn = eligible.find((p) => (r -= weights.get(p.id)!) < 0) ?? eligible[eligible.length - 1]!;
    if (bindsWhereGiverIs(state, giver, drawn)) return drawn;
    eligible = eligible.filter((p) => p !== drawn);
  }
  return null;
}

const resolvedNow = (before: Map<string, Quest>, q: Quest): boolean =>
  !!q.blueprintId && !q.chain?.next && (q.status === 'completed' || q.status === 'failed')
  && (!before.has(q.id) || isOpenQuest(before.get(q.id)!));

/**
 * Roll each library quest that resolved this turn, once (chain.next records the result). A chain-on leaves the
 * follow-on waiting on the giver's row (visit empty) for the offer path to surface on their next visit.
 */
export function applyQuestChainTurn(state: GameState, questsBefore: Quest[]): GameState {
  if (replayPreFeature()) return state;
  const before = new Map(questsBefore.map((q) => [q.id, q]));
  let next = state;
  for (const quest of state.quests ?? []) {
    if (!resolvedNow(before, quest)) continue;
    const bp = questBlueprint(quest.blueprintId!);
    const giver = giverOf(next, quest);
    const outcome: ChainOutcome = quest.status === 'completed' ? 'success' : 'failure';
    const rng = createHashRng(next.seed, quest.id, 'chain');
    const roll = rng();
    const followOn = bp && giver && roll < chainChance(next, quest, bp, giver) ? pickFollowOn(next, bp, giver, outcome, rng) : null;
    const chain = { id: quest.chain?.id ?? quest.id, step: quest.chain?.step ?? 1, next: followOn ? 'chained' as const : 'ended' as const };
    next = { ...next, quests: (next.quests ?? []).map((q) => (q.id === quest.id ? { ...q, chain } : q)) };
    if (!followOn || !giver) continue;
    const cue: QuestCue = {
      source: 'chain',
      blueprintId: followOn.id,
      turn: next.turn ?? 0,
      visit: '',
      state: 'offered',
      follows: { questId: quest.id, name: quest.name, outcome },
    };
    next = { ...next, npcMemories: (next.npcMemories ?? []).map((m) => (m.npcId === giver.npcId ? { ...m, cue } : m)) };
  }
  return next;
}
