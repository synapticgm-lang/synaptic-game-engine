/**
 * Brief 56 — typed engine invariants for the no-model random walk.
 * Checks read state / packet / chip fields only (never English prose).
 */
import type { CompletedEventPacket } from '../../game/completedEventPacket';
import { checkPacketInvariants, targetIdExistsInState } from '../../game/completedEventPacket';
import { sceneOptionCount, isSetupOption } from '../../game/finalOptions';
import { mainQuestEndPrompt } from '../../game/mainQuestEnd';
import { npcOfferClass, questOfferChips } from '../../game/questOffers';
import type { GameState } from '../../game/types';

export type WalkInvariantId =
  | 'option-count'
  | 'noop-outcome'
  | 'packet-action'
  | 'chip-set-stale'
  | 'packet-repeat'
  | 'empty-slot'
  | 'xp-loot-in-prose-packet'
  | 'search-found'
  | 'opening-journal-as-main-end'
  | 'quest-offer-outside-pad'
  | 'class-none-offer';

export type WalkInvariantFailure = {
  check: WalkInvariantId;
  detail?: string;
};

export type WalkTurnSnapshot = {
  mode: GameState['engineMode'];
  seed: number;
  turn: number;
  pickedActionId: string;
  pickedLabel: string;
  chipActionIds: string[];
  packet: CompletedEventPacket | null;
  writerFacing: string;
  storyText: string;
  systemLog: string[];
  state: GameState;
  prevChipActionIds: string[] | null;
  prevPacketKey: string | null;
  /** True when this pick changed scene facts / location / quests / combat / inventory. */
  stateChanged: boolean;
};

/**
 * Queue k3: progress of the quests that supply scene chips.
 * Route chips come from the main quest (questRoutes.ts openRouteView reads mainSpineQuest), so only
 * a main quest's status, visibility or completed steps count. Side quests such as the generated
 * System bounties live in the journal and add no scene chip, and annotation fields such as step
 * targets or whatNext do not change progress.
 */
function questProgressChanged(before: GameState, after: GameState): boolean {
  const beforeQuests = (before.quests ?? []).filter((q) => q.type !== 'side');
  const afterQuests = (after.quests ?? []).filter((q) => q.type !== 'side');
  const progress = (q: (typeof beforeQuests)[number]) =>
    JSON.stringify([q.status, q.revealed ?? null, (q.objectives ?? []).map((o) => !!o.completed)]);
  const beforeById = new Map(beforeQuests.map((q) => [q.id, q]));
  const afterIds = new Set(afterQuests.map((q) => q.id));
  for (const q of beforeQuests) if (!afterIds.has(q.id)) return true;
  for (const q of afterQuests) {
    const prev = beforeById.get(q.id);
    if (!prev || progress(prev) !== progress(q)) return true;
  }
  return false;
}

function journeyKey(state: GameState): string {
  const j = state.journey;
  if (!j) return '';
  return JSON.stringify([j.from, j.to, j.legsDone, j.legsTotal, !!j.encounter]);
}

/**
 * Whether this pick changed the scene, which gates chip-set-stale (brief 68).
 * Queue k3: XP and HP are character-sheet numbers. They do not change where the player is,
 * who is here, or which actions the scene offers, so they do not gate the pad comparison.
 */
export function stateChanged(before: GameState, after: GameState): boolean {
  return (
    before.currentLocation !== after.currentLocation
    || journeyKey(before) !== journeyKey(after)
    || questProgressChanged(before, after)
    || !!before.activeEncounter !== !!after.activeEncounter
    || (before.sceneFacts?.present ?? []).join('|') !== (after.sceneFacts?.present ?? []).join('|')
    || before.playPhase !== after.playPhase
    || (before.character?.origin ?? '') !== (after.character?.origin ?? '')
    || (before.character?.classId ?? '') !== (after.character?.classId ?? '')
  );
}

function packetKey(packet: CompletedEventPacket | null): string {
  if (!packet) return '';
  return [
    packet.actionId ?? '',
    packet.verb ?? '',
    packet.outcome ?? '',
    (packet.targetIds ?? []).join(','),
    packet.location ?? '',
    packet.engineResult ?? '',
  ].join('|');
}

/** Empty display / unfilled typed slots that must not reach the writer. */
export function emptySlotFailures(packet: CompletedEventPacket | null): string[] {
  if (!packet) return [];
  const bad: string[] = [];
  if (packet.location != null && String(packet.location).trim() === '') bad.push('location');
  if (packet.target != null && String(packet.target).trim() === '') bad.push('target');
  if (packet.actor != null && String(packet.actor).trim() === '') bad.push('actor');
  for (const tid of packet.targetIds ?? []) {
    if (!String(tid ?? '').trim()) bad.push('targetIds:empty');
  }
  if (Array.isArray(packet.loot) && packet.loot.some((x) => String(x ?? '').trim() === '')) {
    bad.push('loot:empty');
  }
  const sf = packet.factSheet?.searchFound;
  if (sf && !sf.nothing) {
    for (const id of sf.ids ?? []) {
      if (!String(id ?? '').trim()) bad.push('searchFound:empty');
    }
  }
  return bad;
}

/** XP / level / loot must not sit in prose-bound packet display slots (brief 52 / 56). */
export function xpLootInProseBoundFields(packet: CompletedEventPacket | null, writerFacing: string): string[] {
  if (!packet) return [];
  const bad: string[] = [];
  // Typed packet: loot/xp belong on system log, not as story-bound display strings in target/location.
  if (packet.location && /\b(?:XP|level|loot)\b/i.test(packet.location)) bad.push('location');
  if (packet.target && /\b(?:XP|level|loot)\b/i.test(packet.target)) bad.push('target');
  // Writer-facing may carry ENGINE RESULT / FOUND IDS; a prose-bound "You gain N XP" line is forbidden.
  if (/You gain \d+ XP/i.test(writerFacing)) bad.push('writerFacing:you-gain-xp');
  return bad;
}

export function isSearchAction(actionId: string, verb: string | undefined): boolean {
  const id = (actionId ?? '').toLowerCase();
  const v = (verb ?? '').toLowerCase();
  return v === 'inspected' && (/\bsearch\b/.test(id) || id.includes(':search') || id.endsWith(':search'));
}

/**
 * Run every walk invariant for one committed turn. Returns the first failure, or null.
 */
export function checkWalkInvariants(snap: WalkTurnSnapshot): WalkInvariantFailure | null {
  const { state, packet, pickedActionId, pickedLabel } = snap;

  // Opening journal / Get bearings must not finish the story's main quest (live #98).
  const openingJournal = (state.quests ?? []).find((q) => q.id === 'opening-live-journal');
  if (openingJournal?.status === 'completed') {
    const prompt = mainQuestEndPrompt(state);
    if (prompt && prompt.questId === 'opening-live-journal') {
      return {
        check: 'opening-journal-as-main-end',
        detail: `mainQuestEndPrompt questId=${prompt.questId}`,
      };
    }
    if (state.playPhase === 'ended') {
      return { check: 'opening-journal-as-main-end', detail: 'playPhase=ended' };
    }
  }

  // Setup / origin / storyteller-retry pads are not the 4/4/3 scene count.
  const setup =
    isSetupOption(state, pickedLabel)
    || isSetupOption(snap.state, pickedLabel)
    || !!state.pendingWriterRetry?.act
    || state.playPhase === 'ended';
  if (!setup) {
    const want = sceneOptionCount(snap.mode);
    const n = snap.chipActionIds.length;
    if (n > 0 && n !== want) {
      return { check: 'option-count', detail: `got ${n} want ${want}` };
    }
    // Brief 105 / D-105 — a library offer takes a slot inside the exact pad; it is never shown beside it.
    const outside = questOfferChips(state).find((chip) => !snap.chipActionIds.includes(chip.actionId));
    if (outside) return { check: 'quest-offer-outside-pad', detail: outside.actionId };
  }

  // Brief 105 / D-104 — a class-none person never makes an unprompted offer.
  const loud = (state.npcMemories ?? []).find(
    (m) => m.cue?.source === 'ambient' && (m.cue.state === 'offered' || m.cue.state === 'accepted') && npcOfferClass(m) === 'none',
  );
  if (loud) return { check: 'class-none-offer', detail: `${loud.npcId}:${loud.cue!.blueprintId}` };

  if (packet) {
    if ((packet.outcome as string) === 'unchanged') {
      return { check: 'noop-outcome', detail: pickedActionId };
    }
    const inv = checkPacketInvariants(state, packet);
    if (inv) {
      return {
        check: inv.check === 'noop-outcome' ? 'noop-outcome' : 'packet-action',
        detail: `${inv.check}:${inv.detail ?? inv.actionId ?? ''}`,
      };
    }
    if (!(packet.actionId ?? '').trim() || !(packet.verb ?? '').trim()) {
      return { check: 'packet-action', detail: 'missing actionId or verb' };
    }
    for (const tid of packet.targetIds ?? []) {
      if (!targetIdExistsInState(state, tid)) {
        return { check: 'packet-action', detail: `missing-target:${tid}` };
      }
    }
    const empty = emptySlotFailures(packet);
    if (empty.length) return { check: 'empty-slot', detail: empty.join(',') };
    const xpBad = xpLootInProseBoundFields(packet, snap.writerFacing);
    if (xpBad.length) return { check: 'xp-loot-in-prose-packet', detail: xpBad.join(',') };

    if (isSearchAction(packet.actionId ?? pickedActionId, packet.verb)) {
      const sf = packet.factSheet?.searchFound;
      if (!sf) return { check: 'search-found', detail: 'missing searchFound' };
      if (!sf.nothing) {
        for (const id of sf.ids) {
          if (!targetIdExistsInState(state, id)) {
            return { check: 'search-found', detail: `id-not-in-state:${id}` };
          }
        }
      }
    }
  }

  if (
    snap.stateChanged
    && snap.prevChipActionIds
    && snap.prevChipActionIds.length > 0
    && snap.chipActionIds.length > 0
  ) {
    const a = [...snap.prevChipActionIds].sort().join('\0');
    const b = [...snap.chipActionIds].sort().join('\0');
    if (a === b) {
      return { check: 'chip-set-stale', detail: a.slice(0, 120) };
    }
  }

  if (snap.prevPacketKey != null && packet) {
    const key = packetKey(packet);
    if (key && key === snap.prevPacketKey) {
      return { check: 'packet-repeat', detail: key.slice(0, 120) };
    }
  }

  return null;
}

export function formatWalkFailure(
  snap: WalkTurnSnapshot,
  fail: WalkInvariantFailure,
): string {
  const excerpt = (snap.writerFacing || '').slice(0, 240).replace(/\s+/g, ' ');
  return [
    `random-walk fail mode=${snap.mode} seed=${snap.seed} turn=${snap.turn}`,
    `picked=${snap.pickedActionId || snap.pickedLabel}`,
    `invariant=${fail.check}${fail.detail ? ` detail=${fail.detail}` : ''}`,
    `packet=${excerpt}`,
  ].join('\n');
}

export { packetKey };
