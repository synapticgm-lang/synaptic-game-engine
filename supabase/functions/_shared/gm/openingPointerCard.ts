/**
 * Opening POINTER CARD — slots + FORBID, not a genre lecture.
 * Page 1 is a committed scene: stitch first, GM continues these slots.
 */

import type { GameState, SceneFacts } from './types.ts';
import { formatOpeningWriterNotes } from './openingWriterNotes.ts';
import { filterChromeFromPresent } from './chromeAuthority.ts';
import { syncPresentToCount } from './crowdAuthority.ts';
import { openingCastLabel } from './openingEstablishment.ts';
import { openingCastRecords } from './npcRecords.ts';
import { systemHousingWriterSentence } from './systemHousing.ts';
import { presenceFactsPatch } from './presentAuthority.ts';

export type PointerWhoBand = 0 | 1 | 2 | 4 | 5;

export type PointerCardSlots = {
  id: string;
  where: string;
  who: string;
  whoCount: PointerWhoBand;
  why: string;
  firstPressure: string;
  offer: string;
  forbid: string[];
  beats: string[];
  alone: boolean;
};

export type SnapshotGist = {
  location: string;
  crowd: string;
  crowdCount?: number;
  presence: string;
  hookWhy?: string;
  lastBeat: string;
  turn: number;
  stamp?: string;
};

function stripProseChrome(prose: string): string {
  return prose
    .replace(/<\/?(?:i|em|b|strong|u|br)\b[^>]*>/gi, '')
    .replace(/\s{2,}/g, ' ')
    .replace(/\s+([,.;:!?])/g, '$1')
    .trim();
}

function lineAfter(text: string, label: RegExp): string {
  const m = text.match(label);
  return (m?.[1] ?? '').replace(/\s+/g, ' ').trim();
}

function slugId(raw: string): string {
  const s = raw.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  return s.slice(0, 48) || 'opening-card';
}

export function inferWhoCountFromHook(
  who: string,
  why: string,
  beats: string[],
  alone: boolean
): PointerWhoBand {
  if (alone) return 0;
  const blob = `${who} ${why} ${beats.join(' ')}`.toLowerCase();
  if (/\b(crowd|betting|mass summon|four bodies|festival)\b/.test(blob)) return 5;
  if (/\b(handlers|figures|robes|soldiers|robed)\b/.test(blob)) return 4;
  if (/\b(two|pair|both)\b/.test(blob)) return 2;
  if (/\b(one |a handler|a priest|a sergeant|a scribe)\b/.test(blob)) return 1;
  if (who.trim()) return 2;
  return 2;
}

export function compilePointerCardSlots(state: GameState): PointerCardSlots | null {
  const est = state.openingEstablishment;
  const text = (est?.pickedHook ?? '').trim();
  const fallback = (est?.pickedHookFallback ?? '').trim();
  const alone = est?.aloneArrival === true;
  if (!text && !fallback) return null;

  const where =
    lineAfter(text, /^Location:\s*(.+)$/m)
    || state.currentLocation
    || 'here';
  const who = lineAfter(text, /^Who is here(?:\s*\/\s*who summoned)?:\s*(.+)$/m);
  const why = lineAfter(text, /^Why this happened:\s*(.+)$/m);
  const offer = lineAfter(text, /^Opening offer[^:]*:\s*(.+)$/m);
  const beats = (text.match(/^-\s+(.+)$/gm) ?? []).map((l) => l.replace(/^-\s+/, '').trim());
  const firstPressure =
    beats[0]
    || offer
    || fallback.split(/(?<=[.!?])\s+/)[1]
    || (alone ? 'Nothing else moves in this room.' : 'Someone is already deciding what you are worth.');
  const whoCount = inferWhoCountFromHook(who, why, beats, alone);
  const forbid = [
    'Do not invent a new room, crowd size, or summon-why.',
    'Do not write an ordinary Earth street first unless this card is Earth Integration.',
    'Do not add named people or places beyond this card.',
    state.engineMode === 'litrpg'
      ? state.systemHousing
        ? 'Chrome (Place, Registration) is not a person.'
        : 'Chrome (blue panel, Place, Registration) is not a person.'
      : 'Chrome labels (Place) are not a person.',
  ];
  if (alone) {
    forbid.push('Alone card: no handlers, bystanders, or welcoming NPC on page one.');
  }

  return {
    id: est?.pickedHookId || slugId(where),
    where,
    who,
    whoCount,
    why,
    firstPressure,
    offer,
    forbid,
    beats,
    alone,
  };
}

export function formatPointerCardSlotBlock(slots: PointerCardSlots, mode: 'establish' | 'continue'): string {
  const whoLine =
    slots.alone || slots.whoCount === 0
      ? 'WHO_COUNT: 0 (alone — no people)'
      : `WHO_COUNT: ${slots.whoCount}${slots.who ? ` — ${slots.who}` : ''}`;
  const verb = mode === 'continue' ? 'Continue' : 'Establish';
  return `${verb} this card. Do not invent a new room, crowd, or why.
WHERE: ${slots.where}
${whoLine}
WHY: ${slots.why || 'not stated — do not invent a new summon-why'}
FIRST_PRESSURE: ${slots.firstPressure}
FORBID:
${slots.forbid.map((f) => `- ${f}`).join('\n')}`;
}

export function formatPointerCardForSnapshot(state: GameState): string {
  const slots = compilePointerCardSlots(state);
  if (!slots) return '';
  const est = state.openingEstablishment;
  const opening = !est?.complete || (state.turn ?? 0) <= 2 || est?.sceneWritten;
  if (!opening && (state.turn ?? 0) > 8) return '';
  return `### POINTER CARD (${slots.id})
${formatPointerCardSlotBlock(slots, est?.sceneWritten ? 'continue' : 'establish')}`;
}

/** Chapter One chrome for an unnamed present group — never "Someone is here." */
export function groupPresenceChrome(groupLabel?: string): string {
  const bare = (groupLabel ?? '').replace(/^(?:the|a|an)\s+/i, '').trim().toLowerCase();
  if (!bare) return 'Someone is here.';
  const plural = /^(?:faces|people|watchmen|hirelings|others|hands)$/i.test(bare) || (/s$/i.test(bare) && !/ss$/i.test(bare) && !/crew|company|crowd|outfit|gang/i.test(bare));
  if (/^crew$/i.test(bare)) return 'The crew is here.';
  return `The ${bare} ${plural ? 'are' : 'is'} here.`;
}

/** Player-facing Chapter One line — not eval language. */
export function formatOpeningCardChrome(state: GameState): string {
  const inst = state.openingEstablishment?.instance;
  if (inst?.placeName) {
    const names = (inst.cast ?? []).map((c) => c.name).filter(Boolean);
    const who =
      inst.alone && names.length === 0
        ? 'You are alone.'
        : names.length === 0
          ? groupPresenceChrome(inst.groupLabel)
        : names.length === 1
          ? `${names[0]} is here.`
          : names.length === 2
            ? `${names[0]} and ${names[1]} are here.`
            : `${names.slice(0, -1).join(', ')}, and ${names[names.length - 1]} are here.`;
    return `Chapter One — ${inst.placeName}. ${who}`.slice(0, 220);
  }
  const slots = compilePointerCardSlots(state);
  if (!slots) return 'Chapter One';
  const who =
    slots.whoCount === 0
      ? 'You are alone.'
      : slots.whoCount === 1
        ? 'One person is here.'
        : slots.whoCount === 2
          ? 'Two people are here.'
          : 'A few people are here.';
  const why = slots.why ? ` ${slots.why.replace(/\.$/, '')}.` : '';
  const place = slots.where.replace(/^(the|a|an)\s+/i, '');
  return `Chapter One — ${place}. ${who}${why}`.slice(0, 220);
}

export function buildOpeningGmPlayerInput(state: GameState, playerInput?: string): string {
  const typed = (playerInput ?? '').trim();
  if (typed && typed !== '(opening)') return typed;
  if (state.engineMode !== 'pyoa' && state.openingEstablishment && !state.openingEstablishment.sceneWritten) {
    const notes = formatOpeningWriterNotes(state);
    if (notes.trim()) return notes;
  }
  const slots = compilePointerCardSlots(state);
  const lastGm = [...(state.log ?? [])].reverse().find((e) => e?.role === 'gm')?.content?.trim();
  const locked = lastGm
    ? `LOCKED SCENE (continue this — do not restart or invent a new room):\n${lastGm.slice(0, 900)}`
    : '';
  if (!slots) {
    return locked || 'Establish this opening scene from the campaign bible. Do not invent a new room.';
  }
  const mode = lastGm || state.openingEstablishment?.sceneWritten ? 'continue' : 'establish';
  return [formatPointerCardSlotBlock(slots, mode), locked].filter(Boolean).join('\n\n');
}

export function seedCrowdCountFromCard(state: GameState): number | undefined {
  const slots = compilePointerCardSlots(state);
  if (!slots) return undefined;
  return slots.whoCount;
}

/** Filter leftover — legal name-ask may keep the words; smash always repeats the stub. */
export function hasOpeningInventSmashLeak(prose: string): boolean {
  const withoutAsk = prose.replace(/need someone here to write/gi, '');
  return /\bsomeone here\b/i.test(withoutAsk);
}

function openingCollidesEarthStreet(prose: string, here: string): boolean {
  if (/\b(?:street|mall|earth|crosswalk|pavement)\b/i.test(here)) return false;
  return (
    /\b(?:you (?:are|wake) (?:in|on|at) (?:an? )?(?:ordinary )?(?:street|mall|apartment|earth))\b/i.test(prose)
    || /\b(?:remember the street|cracked street|ordinary street|the street the moment)\b/i.test(prose)
  );
}

export function classifyOpeningContinue(
  state: GameState,
  prose: string
): { accept: boolean; prose: string; reasons: string[] } {
  const reasons: string[] = [];
  let next = stripProseChrome(prose);
  const slots = compilePointerCardSlots(state);
  if (hasOpeningInventSmashLeak(next)) {
    reasons.push('invent-smash');
  }
  if (slots?.where) {
    const here = slots.where.toLowerCase();
    if (openingCollidesEarthStreet(next, here)) reasons.push('invented-earth-street');
  }
  if (slots && slots.whoCount === 0 && /\b(handlers?|bystanders?|crowd|people who saw you)\b/i.test(next)) {
    reasons.push('invented-crowd');
    next = next
      .replace(/\b(?:the )?handlers?\b/gi, '')
      .replace(/\b(?:the )?bystanders?\b/gi, '')
      .replace(/\s{2,}/g, ' ');
  }
  if (slots?.why && /bought here as a pawn|pellane'?s game/i.test(next) && !/pawn/i.test(slots.why)) {
    reasons.push('invented-why');
  }
  if (
    /\bnarrate this completed event\b/i.test(next)
    || /\bcompleted event in past tense\b/i.test(next)
    || /\bhere is the narrative of the completed event\b/i.test(next)
    || /\badhering to the (?:provided )?guidelines\b/i.test(next)
    || /\bYOU MAY ONLY MENTION\b/.test(next)
    || /\bCOMPLETED EVENT:\s*/.test(next)
  ) {
    reasons.push('writer-monologue');
  }
  if (
    /\b(?:later )?learned was called\s*[,“"']?\s*,/.test(next)
    || /\bcalled\s+[“"']\s*,\s*[”"']/.test(next)
  ) {
    reasons.push('empty-here');
  }
  const accept =
    !reasons.includes('invented-earth-street')
    && !reasons.includes('invented-why')
    && !reasons.includes('invent-smash')
    && !reasons.includes('writer-monologue')
    && !reasons.includes('empty-here');
  return { accept, prose: next.trim(), reasons };
}

export function buildSnapshotGist(state: GameState): SnapshotGist {
  const present = filterChromeFromPresent(state.sceneFacts?.present ?? []).slice(0, 6);
  const count = state.sceneFacts?.crowdCount;
  const crowd =
    typeof count === 'number'
      ? `${state.sceneFacts?.crowd ?? 'present'} (~${count})`
      : (state.sceneFacts?.crowd ?? 'unknown');
  return {
    location: state.currentLocation || 'unknown',
    crowd,
    crowdCount: typeof count === 'number' ? count : undefined,
    presence: present.join(', ') || 'none',
    hookWhy: state.sceneFacts?.hookLock?.nature,
    lastBeat: (state.sceneFacts?.lastBeat ?? '').slice(0, 180),
    turn: state.turn ?? 0,
    stamp: state.runManifest?.buildStamp,
  };
}

/** Compact gist for ai_traffic / GM log — never the full prompt. */
export function compactTrafficGist(state: GameState): SnapshotGist {
  return buildSnapshotGist(state);
}

export function persistSnapshotGist(state: GameState, lastBeat?: string): GameState {
  const base = state.sceneFacts;
  if (!base) return state;
  const gist = buildSnapshotGist({
    ...state,
    sceneFacts: lastBeat ? { ...base, lastBeat: lastBeat.slice(0, 180) } : base,
  });
  return {
    ...state,
    sceneFacts: {
      ...base,
      lastBeat: lastBeat?.slice(0, 180) ?? base.lastBeat,
      lastSnapshotGist: gist,
    },
  };
}

export function formatLastSnapshotGistLine(state: GameState): string | null {
  const g = state.sceneFacts?.lastSnapshotGist;
  if (!g) return null;
  return `LAST SNAPSHOT (T${g.turn}): Location=${g.location}; Crowd=${g.crowd}; Presence=${g.presence}${g.hookWhy ? `; Why=${g.hookWhy}` : ''}`;
}

export function applyCardCrowdToFacts(state: GameState, withoutProps: SceneFacts): SceneFacts {
  const slots = compilePointerCardSlots(state);
  if (!slots) return withoutProps;
  const cardProps = (state.openingEstablishment?.card?.props ?? []).filter(
    (p) => !(withoutProps.props ?? []).some((q) => q.toLowerCase() === p.toLowerCase())
  );
  const facts = cardProps.length ? { ...withoutProps, props: [...(withoutProps.props ?? []), ...cardProps] } : withoutProps;
  const pins = state.openingEstablishment?.pinnedNpcNames ?? [];
  const pinned = filterChromeFromPresent([
    ...(pins.length || slots.whoCount === 0
      ? pins
      : openingCastRecords(state).length
        ? openingCastRecords(state).map((r) => r.npcName)
        : [openingCastLabel(state)].filter(Boolean)),
    ...(facts.present ?? []),
  ]);
  if (slots.whoCount === 0) {
    return presenceFactsPatch(facts, {
      crowd: 'none',
      noise: 'quiet',
      present: [],
      crowdCount: 0,
      lastBeat: facts.lastBeat && !/people are present/i.test(facts.lastBeat)
        ? facts.lastBeat
        : 'The room is empty of other people.',
    });
  }
  return presenceFactsPatch(facts, {
    crowd: 'present',
    crowdCount: slots.whoCount,
    present: syncPresentToCount(pinned, slots.whoCount),
    lastBeat: facts.lastBeat && !/people are present/i.test(facts.lastBeat)
      ? facts.lastBeat
      : `${slots.whoCount} ${slots.whoCount === 1 ? 'person is' : 'people are'} here.`,
  });
}

export function compileLitrpgCoreIdentity(state: GameState): string {
  const id = (state.campaignBibleId ?? '').toLowerCase();
  const premise = state.campaignPremise ?? '';
  const arch = String(state.campaignArchetype ?? '');
  if (id === 'system-integration' || /every human on earth|integration protocol/i.test(premise)) {
    return state.systemHousing
      ? `Modern Integration Earth. ${systemHousingWriterSentence(state.systemHousing.housing)} Dungeon cores. Wave threats.`
      : 'Modern Integration Earth. Blue System panels. Dungeon cores. Wave threats.';
  }
  if (id === 'summoned-pact' || arch === 'isekai' || /summoned pact|isekai|pactborn/i.test(`${id} ${premise}`)) {
    return state.systemHousing
      ? `Other-world summon. You arrived HERE — not Earth Integration. ${systemHousingWriterSentence(state.systemHousing.housing)} Rite or ruin, honest physics.`
      : 'Other-world summon. You arrived HERE — not Earth Integration. Private blue panel, rite or ruin, honest physics.';
  }
  if (id === 'hero-awakening' || /wake ledger/i.test(premise)) {
    return 'Wake Ledger. You were already in this world. Not a summon, not Earth Integration.';
  }
  return "LitRPG System physics in THIS bible's world-shape. Do not default to Modern Integration Earth.";
}
