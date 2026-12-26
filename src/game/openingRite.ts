/**
 * XP-D1 OPEN — LitRPG Opening Rite engine.
 * Deterministic accept/refuse; engine-owned XP fill to Level 2.
 * Never runs for tabletop / RPG / PYOA.
 */
import { applyCharacterXpGain } from './characterXp';
import { levelBar } from './rules/xpPace';
import { isLockablePcName } from './pcNameAuthority';
import { getCampaignBibleById } from '@/data/campaigns';
import { proseAsksForPcName, resolveOpeningHookPick } from './openingEstablishment';
import {
  inOpeningStartingArea,
  openingRiteOpeningChips,
  openingRiteIsOpen,
  openingRiteRefuseWriterFact,
  openingRiteWriterOffer,
  riteEntryForState,
} from './openingRiteFacts';
import {
  type OpeningRiteEntry,
} from './openingRiteTable';
import { modeProfile } from './rules/modeProfile';
import type { GameState, Quest } from './types';

export {
  openingRiteIsOpen,
  openingRiteRefuseWriterFact,
  openingRiteWriterOffer,
  riteEntryForState,
} from './openingRiteFacts';
export type { OpeningRiteState } from './openingRiteFacts';

export type OpeningRiteClass = 'accept' | 'refuse' | 'none';

const RITE_QUEST_PREFIX = 'opening-rite:';

export function openingRiteQuestId(scenarioId: string): string {
  return `${RITE_QUEST_PREFIX}${scenarioId}`;
}

export function isOpeningRiteQuestId(id: string | undefined): boolean {
  return !!id && id.startsWith(RITE_QUEST_PREFIX);
}

/** Fill remaining L1 bar so the player lands on Level 2 exactly (never Level 3 via this award). */
export function openingRiteXpFill(state: Pick<GameState, 'character' | 'engineMode'>): number {
  if (state.engineMode !== 'litrpg') return 0;
  const level = state.character?.level ?? 1;
  if (level !== 1) return 0;
  const bar = levelBar('litrpg', 1);
  const have = Math.max(0, state.character?.xp ?? 0);
  return Math.max(0, bar - have);
}

function fillName(line: string, name: string): string {
  const n = (name || 'Adventurer').trim() || 'Adventurer';
  return line.replace(/<name>/gi, n);
}

function makeRiteQuest(entry: OpeningRiteEntry): Quest {
  return {
    id: openingRiteQuestId(entry.scenarioId),
    name: entry.title,
    description: entry.offerSentence,
    status: 'active',
    // The opening rite is an engine XP beat, never the story's main quest.
    type: 'side',
    revealed: false,
    giver: entry.giver,
    objectives: [
      {
        id: `${openingRiteQuestId(entry.scenarioId)}-step`,
        description: entry.acceptChip,
        completed: false,
      },
    ],
  } as Quest;
}

/** Seed flag + one-step quest on LitRPG New Game / stamp. No-op for other modes. */
export function ensureOpeningRite(state: GameState): GameState {
  if (state.engineMode !== 'litrpg') return state;
  if (state.openingRite?.done) return state;
  const entry = riteEntryForState(state);
  if (!entry) return state;
  const id = openingRiteQuestId(entry.scenarioId);
  const nextQuest = makeRiteQuest(entry);
  let quests = [...(state.quests ?? [])];
  const idx = quests.findIndex((q) => q.id === id);
  if (idx >= 0) {
    const prev = quests[idx]!;
    if (prev.status !== 'completed') {
      quests[idx] = {
        ...nextQuest,
        status: prev.status,
        revealed: false,
        objectives: nextQuest.objectives.map((obj, i) => ({
          ...obj,
          completed: prev.objectives?.[i]?.completed ?? obj.completed,
        })),
      };
    }
  } else {
    quests = [nextQuest, ...quests];
  }
  return {
    ...state,
    quests,
    openingRite: state.openingRite?.done
      ? state.openingRite
      : {
          ...state.openingRite,
          id,
          done: false,
          turn: state.openingRite?.turn ?? 0,
          title: entry.title,
          acceptLabel: openingRiteAcceptChip({ ...state, openingRite: { id, done: false, turn: 0 } }),
          refuseLabel: openingRiteRefuseChip({ ...state, openingRite: { id, done: false, turn: 0 } }),
        },
  };
}

function lockedRiteName(state: GameState): string | null {
  const name = (state.openingEstablishment?.answers?.name ?? state.character?.name ?? '').trim();
  return isLockablePcName(name) && !/unknown survivor/i.test(name) ? name : null;
}

/** Typed rite steps for this save's seed-picked hook (brief 02 — no English splitter). */
function riteStepsForState(state: GameState): Array<{ id: string; label: string }> | undefined {
  const bibleId = state.campaignBibleId;
  if (!bibleId) return undefined;
  const bible = getCampaignBibleById(bibleId);
  const pick = resolveOpeningHookPick(bible, state.seed);
  if (!pick?.rite?.steps?.length) return undefined;
  return pick.rite.steps;
}

/** Name-ask steps are keyed in data (id segment `name`), not by parsing the label. */
export function isNameAskStep(step: { id: string; label: string }): boolean {
  return /(^|-)name($|-)/i.test(step.id);
}

/**
 * The rite's accept as the player should see it. Once the name is set, name-ask steps are dropped
 * from the typed rite steps. Beat order stays on the hook's beatOrder field.
 */
export function riteAcceptLabelForState(state: GameState, chip: string): string | null {
  const name = lockedRiteName(state);
  if (!name) return chip;
  const steps = riteStepsForState(state);
  if (steps?.length) {
    const kept = steps.filter((s) => !isNameAskStep(s));
    if (kept.length === steps.length) {
      // No name-ask in data — keep the table chip as authored.
      return chip;
    }
    // D-139: the name step is gone once the name is set, but the rite's own decision remains.
    // Only an accept chip that is itself one of those name-ask steps drops out.
    if (!kept.length) {
      const low = chip.replace(/\s+/g, ' ').trim().toLowerCase();
      const onlyName = steps.some(
        (s) => isNameAskStep(s) && (s.label ?? '').replace(/\s+/g, ' ').trim().toLowerCase() === low,
      ) || low === 'give your name';
      if (onlyName) return null;
      // D-139: name-ask steps drop out, but the rite's own remaining decision stays.
      // SI typed data has only the name step; the table refuse is the remaining registration.
      if (proseAsksForPcName(chip) || chipAsksNameThenRite(chip)) {
        const refuse = (riteEntryForState(state)?.refuseChip ?? '').trim();
        if (refuse) return remainingRiteAcceptAfterName(refuse, name);
        return null;
      }
      return chip;
    }
    // Remaining typed steps replace the accept only when the table chip itself asks for the name.
    // A catalog decision such as Sign the pact stays, even when the seed-picked hook has other steps.
    const low = chip.replace(/\s+/g, ' ').trim().toLowerCase();
    const tableIsNameAsk = proseAsksForPcName(chip) || steps.some(
      (s) => isNameAskStep(s) && (s.label ?? '').replace(/\s+/g, ' ').trim().toLowerCase() === low,
    );
    if (!tableIsNameAsk) return chip;
    const rest = kept.map((s) => s.label).join(' and ');
    const label = rest.charAt(0).toUpperCase() + rest.slice(1);
    return /\s/.test(label) ? label : `${label} as ${name}`;
  }
  // No typed steps: do not English-split the chip (brief 02 deleted that parser).
  return chip;
}

/** Name-ask plus a remaining rite clause on the same table chip (D-139). */
function chipAsksNameThenRite(chip: string): boolean {
  const low = (chip ?? '').replace(/\s+/g, ' ').trim().toLowerCase();
  return proseAsksForPcName(chip) && low !== 'give your name' && /\s/.test(low);
}

/** Remaining rite accept after the name is locked, from the table refuse chip. */
function remainingRiteAcceptAfterName(refuseChip: string, name: string): string {
  const rest = refuseChip.replace(/^Refuse to\s+/i, '').replace(/^Refuse\s+/i, '').trim();
  const verb = rest ? rest.charAt(0).toUpperCase() + rest.slice(1) : 'Register';
  return `${verb} as ${name}`;
}

export function openingRiteAcceptChip(state: GameState): string | null {
  if (!openingRiteIsOpen(state)) return null;
  const chip = riteEntryForState(state)?.acceptChip ?? null;
  return chip ? riteAcceptLabelForState(state, chip) : null;
}

export function openingRiteRefuseChip(state: GameState): string | null {
  if (!openingRiteIsOpen(state)) return null;
  return riteEntryForState(state)?.refuseChip ?? null;
}

/**
 * The open rite's own accept / refuse chips, which the pad must keep while the rite is open.
 * A card with an offer owns its accept / refuse through the offer pads (shown until decided, then gone),
 * so its rite has no chips of its own to keep.
 */
export function openingRiteOwnChips(state: GameState): string[] {
  if (!openingRiteIsOpen(state)) return [];
  // D-139: the pact choice is offered only while the player is in the starting area.
  if (!inOpeningStartingArea(state)) return [];
  const oe = state.openingEstablishment;
  if (oe?.instance?.offerChips?.length || oe?.card?.offer) return [];
  return [openingRiteAcceptChip(state), openingRiteRefuseChip(state)].filter((c): c is string => !!c);
}

/**
 * Small classifier: accept / refuse / neither.
 * Free text is never rejected by the game — this only decides whether the rite completes.
 */
export function classifyOpeningRiteInput(raw: string, entry?: OpeningRiteEntry | null): OpeningRiteClass {
  const t = (raw ?? '').replace(/\s+/g, ' ').trim();
  if (!t) return 'none';
  const lower = t.toLowerCase();

  // Exact chip labels first.
  if (entry?.acceptChip && lower === entry.acceptChip.toLowerCase()) return 'accept';
  if (entry?.refuseChip && lower === entry.refuseChip.toLowerCase()) return 'refuse';

  // Negatives that must not complete (before broad accept patterns).
  if (
    /^(?:who are you|what is this|where am i|what(?:'s| is) going on|look around|wait|inspect)\b/i.test(lower)
    || /\bwho are you\b|\bwhat is this\b/.test(lower)
  ) {
    return 'none';
  }

  // Attack the summoner / giver → refuse path.
  if (
    /\b(?:attack|strike|hit|kill|stab|punch|slash)\b/i.test(lower)
    && /\b(?:summoner|handler|chanter|auditor|system|him|her|them|you)\b/i.test(lower)
  ) {
    return 'refuse';
  }

  // Bare refuse / no.
  if (
    /^(?:no|nope|nah)[.!]?$/i.test(lower)
    || /^(?:i\s+)?(?:refuse|decline|reject)\b/i.test(lower)
    || /\bi (?:won't|will not|dont|don't) (?:sign|accept|agree|register|take)\b/i.test(lower)
  ) {
    return 'refuse';
  }

  // Accept patterns (incl. name registration).
  if (
    /^(?:yes|yep|yeah|yup|ok|okay|sure)[.!]?$/i.test(lower)
    || /\b(?:i(?:'| wi)?ll |i will )?(?:sign|accept|agree|register|enroll|claim)\b/i.test(lower)
    || /\b(?:sign|take) the (?:pact|oath|mark|trial|deal)\b/i.test(lower)
    || /\bi(?:'| a)?m (?:in|ready)\b/i.test(lower)
    || /\bhere is my name\b|\bmy name is\s+[a-z]/i.test(lower)
    || /\bgive (?:you )?my name\b|\bregister\b/i.test(lower)
    || /\bi(?:'| wi)?ll do it\b|\blet'?s do (?:it|this)\b/i.test(lower)
  ) {
    return 'accept';
  }

  return 'none';
}

function completeRite(
  state: GameState,
  entry: OpeningRiteEntry,
  opts: { forced: boolean; turnCount: number }
): { state: GameState; receipts: string[]; xpPaid: number } {
  const name =
    state.openingEstablishment?.answers?.name?.trim()
    || state.character?.name?.trim()
    || 'Adventurer';
  // Refuse still completes the rite (player chose), but never a System-seals-it-anyway line.
  const line = opts.forced ? '' : fillName(entry.completionLine, name);
  const xpPaid = openingRiteXpFill(state);
  const leveled = applyCharacterXpGain(
    state.character,
    xpPaid,
    'litrpg',
    state.systemHousing
  );
  const questId = openingRiteQuestId(entry.scenarioId);
  const quests = (state.quests ?? []).map((q) => {
    if (q.id !== questId) return q;
    return {
      ...q,
      status: 'completed' as const,
      objectives: (q.objectives ?? []).map((o) => ({ ...o, completed: true })),
    };
  });
  const receipts: string[] = [
    `Quest complete: ${entry.title}`,
    ...(xpPaid > 0 ? [`XP Gained: ${xpPaid} (opening rite: ${entry.title})`] : []),
    ...leveled.notes,
    ...(line ? [line] : []),
  ];
  // Guard key — excluded from repeat ladder logic; flag is the pay gate.
  const awardKeys = [...(state.sandboxAwardKeys ?? [])];
  const guard = `opening-rite-done:${questId}`;
  if (!awardKeys.includes(guard)) awardKeys.push(guard);

  return {
    state: {
      ...state,
      character: leveled.character,
      quests,
      sandboxAwardKeys: awardKeys,
      openingRite: {
        id: questId,
        done: true,
        turn: opts.turnCount,
        forced: opts.forced || undefined,
        title: entry.title,
        xpPaid,
        // Commit lands on the upcoming turn number (apply runs before turn++).
        completedAtTurn: (state.turn ?? 0) + 1,
      },
      sceneFacts: {
        ...state.sceneFacts,
        openingRiteOffer: undefined,
        openingRiteRefusePersist: opts.forced
          ? 'The System/summoner persists with no punishment and registers them anyway.'
          : state.sceneFacts?.openingRiteRefusePersist,
      },
    },
    receipts,
    xpPaid,
  };
}

/**
 * Apply one player turn against the open rite.
 * Accept → complete now. Refuse → complete now (same XP).
 * Neither → the rite stays open as a side quest. There is no safety-timer completion.
 */
export function applyOpeningRiteTurn(
  state: GameState,
  playerInput: string
): { state: GameState; receipts: string[] } {
  if (state.engineMode !== 'litrpg') return { state, receipts: [] };
  let next = ensureOpeningRite(state);
  if (!openingRiteIsOpen(next)) return { state: next, receipts: [] };
  const entry = riteEntryForState(next);
  if (!entry) return { state: next, receipts: [] };

  const turnCount = (next.openingRite?.turn ?? 0) + 1;
  next = {
    ...next,
    openingRite: { ...next.openingRite!, turn: turnCount },
    sceneFacts: {
      ...next.sceneFacts,
      openingRiteOffer: entry.offerSentence,
    },
  };

  const shownAccept = openingRiteAcceptChip(next);
  const input = (playerInput ?? '').replace(/\s+/g, ' ').trim();
  // A click arrives as the offered chip's action id (Brief 14); read the rite's own chip it names.
  const clicked = openingRiteOpeningChips(next).find((c) => c.actionId === input);
  const kind =
    clicked?.actionId === 'opening:accept'
      ? 'accept'
      : clicked?.actionId === 'opening:refuse'
        ? 'refuse'
        : shownAccept && shownAccept.toLowerCase() === input.toLowerCase()
          ? 'accept'
          : classifyOpeningRiteInput(playerInput, entry);
  const offerTaken = next.openingEstablishment?.offerTaken;
  if (kind === 'accept' || (kind === 'none' && offerTaken === 'accepted')) {
    return completeRite(next, entry, { forced: false, turnCount });
  }
  if (kind === 'refuse' || (kind === 'none' && offerTaken === 'refused')) {
    return completeRite(next, entry, { forced: true, turnCount });
  }
  return { state: next, receipts: [] };
}

const isFreeInputPad = (c: string) => /^(?:say something|do something else)\b/i.test((c ?? '').trim());

/**
 * Pin the accept chip first while the rite is open. Accept (and refuse, if pinned)
 * take scene slots: the scene list stays at the mode's scene count (4 for LitRPG, where the rite runs),
 * dropping the last (weakest) pads.
 * Free-input chips stay after the scene pads and do not count.
 */
export function pinOpeningRiteChip(state: GameState, choices: string[]): string[] {
  if (!openingRiteIsOpen(state)) return choices;
  const chip = openingRiteAcceptChip(state);
  const refuse = openingRiteRefuseChip(state);
  if (!chip && !refuse) return choices;
  const free = choices.filter(isFreeInputPad);
  const list = choices.filter((c) => !isFreeInputPad(c));
  const want = chip?.toLowerCase() ?? '';
  if (chip) {
    const idx = list.findIndex((c) => c.toLowerCase() === want);
    if (idx > 0) list.splice(idx, 1);
    if (idx !== 0) list.unshift(chip);
  }
  if (refuse && refuse.toLowerCase() !== want) {
    const at = chip ? 1 : 0;
    const r = list.findIndex((c) => c.toLowerCase() === refuse.toLowerCase());
    if (r >= 0) list.splice(r, 1);
    list.splice(Math.min(at, list.length), 0, refuse);
  }
  return [...list.slice(0, modeProfile(state.engineMode).sceneOptionCount), ...free];
}

/** Chip families that move the story (quest-profile preference after rite / story pin). */
function isQuestProgressChip(chip: string): boolean {
  const c = (chip ?? '').trim();
  if (!c) return false;
  if (/^(?:travel\s+(?:toward|to)|go\s+to|head\s+(?:to|toward)|walk\s+(?:to|on)|enter|return\s+to|face the|fight the|attack|seek|look for a fight)\b/i.test(c)) {
    return true;
  }
  if (/\b(?:accept|take (?:on |up )?(?:the )?(?:job|work|quest|contract|bounty)|hear (?:their |the )?reason|ask .+ about the lead|report back)\b/i.test(c)) {
    return true;
  }
  if (/^(?:talk to|speak (?:to|with)|ask)\b/i.test(c) && !/\bwhat they want\b/i.test(c)) {
    return true;
  }
  return false;
}

function lastPlayerChip(state: GameState): string {
  const log = state.log ?? [];
  for (let i = log.length - 1; i >= 0; i--) {
    if (log[i]?.role === 'player') {
      return String(log[i]?.content ?? '').replace(/\s+/g, ' ').trim();
    }
  }
  return '';
}

/**
 * Quest-seeking autoplay: rite chip → A2 story chip → progress chips → fallback.
 * Never re-picks the exact no-progress chip just taken. Random profile does not use this.
 * `pinnedStory` is the A2 `storyChip(state)` from the caller (avoids a circular import).
 * `isProgress` optional scorer (chipProgressScore ≤ 2) from choiceRanking when provided.
 */
export function pickQuestProfileChoice(
  offered: string[],
  state: GameState,
  fallback: () => string,
  pinnedStory?: string | null,
  isProgress?: (chip: string) => boolean
): string {
  if (!offered.length) return fallback();
  const rite = openingRiteAcceptChip(state);
  if (rite) {
    const hit = offered.find((c) => c.toLowerCase() === rite.toLowerCase());
    if (hit) return hit;
  }
  if (pinnedStory) {
    const hit = offered.find((c) => c.toLowerCase() === pinnedStory.toLowerCase());
    if (hit) return hit;
  }
  const last = lastPlayerChip(state).toLowerCase();
  const progressOf = isProgress ?? isQuestProgressChip;
  const progress = offered.filter((c) => progressOf(c) && c.toLowerCase() !== last);
  if (progress.length) return progress[0]!;
  // Avoid immediately repeating the exact chip that just yielded nothing.
  if (last) {
    const fresh = offered.filter((c) => c.toLowerCase() !== last);
    if (fresh.length) {
      const pick = fallback();
      if (fresh.some((c) => c.toLowerCase() === pick.toLowerCase())) return pick;
      return fresh[0]!;
    }
  }
  return fallback();
}
