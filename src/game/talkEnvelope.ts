/**
 * Batch 12f — Manus option 1 (talk-only E path).
 * Compact addressee envelope for callGm. Does not write A–D. No SNAPSHOT/CRAFT.
 */
import type { GameState, NarrativePerspective } from './types';
import { sealedCastNames } from './beatContract';
import { formatWriterFacingEvent, type CompletedEventPacket } from './completedEventPacket';
import { hasMetBefore } from './npcMemory';
import {
  hallTalkAsksRefuse,
  hallTalkAsksWant,
  hallTalkAsksWho,
  openingCastNames,
  openingSpokenIdentityQuote,
  shortCardCost,
  shortCardOffer,
  shortCardWant,
  shouldStitchOpeningContinue,
} from './openingEstablishment';
import { shouldUseSilentMudTurn } from './freeMudPresentation';
import { resolveLitRpgFolkStamp } from '@/data/quests/litrpgMainSpines';
import { authoredTopicForState } from './manusTopicBanks';
import { isOpeningCastSpeaker } from './spokenAnswer';

export type ResponsePath = 'A' | 'B' | 'C' | 'D' | 'E';
export type WriterOutcome = 'accepted' | 'retry' | 'fallback';

function clip(raw: string, max: number): string {
  const t = (raw ?? '').replace(/\s+/g, ' ').trim();
  if (!t) return '';
  return t.length > max ? `${t.slice(0, max - 1).trim()}…` : t;
}

function livingCast(state: GameState): string[] {
  const kill = state.sceneFacts?.lastKill?.name?.toLowerCase();
  // The card's own person (the innkeep) on the ledger's present list can answer, named or not.
  const cardCast = openingCastNames(state).map((c) => c.toLowerCase());
  const here = (state.sceneFacts?.present ?? []).filter(
    (n) => typeof n === 'string' && cardCast.includes(n.trim().toLowerCase())
  );
  const cast = [...sealedCastNames(state)];
  for (const n of here) {
    if (!cast.some((c) => c.toLowerCase() === n.toLowerCase())) cast.push(n);
  }
  return cast.filter((n) => {
    const low = n.toLowerCase();
    return !kill || (low !== kill && !kill.includes(low));
  });
}

/** Named person in the line if they are on the living ledger; else the last addressee; else the sole living cast. */
export function addressedCastName(state: GameState, playerInput: string): string {
  const want = (playerInput ?? '').toLowerCase();
  const cast = livingCast(state);
  const named = cast.find((n) => {
    const low = n.toLowerCase();
    return want.includes(low) || want.includes(low.split(/\s+/).pop() ?? '___');
  });
  if (named) return named;
  const last = (state.sceneFacts?.lastAddressee ?? '').trim();
  if (last && cast.some((n) => n.toLowerCase() === last.toLowerCase())) return last;
  if (cast.length === 1) return cast[0] ?? '';
  return '';
}

function bystandersOf(state: GameState, addressed: string): string[] {
  const skip = addressed.trim().toLowerCase();
  return livingCast(state).filter((n) => n.toLowerCase() !== skip);
}

function stanceOf(state: GameState, who: string): string {
  const mem = (state.npcMemories ?? []).find((m) => m.npcName.toLowerCase() === who.toLowerCase());
  return (mem?.disposition ?? mem?.sheet?.job ?? 'neutral').toString();
}

function identityHay(state: GameState): string {
  return [
    state.openingEstablishment?.pickedHookFallback,
    state.openingEstablishment?.pickedHook,
    state.currentLocation,
  ]
    .filter(Boolean)
    .join(' ');
}

/** Card/ledger line the addressee already owns — never invent a deal. */
export function legalAddresseeFact(state: GameState, playerInput: string): string {
  const who = addressedCastName(state, playerInput);
  const quote = openingSpokenIdentityQuote(who, {
    location: state.currentLocation,
    engineMode: state.engineMode,
    hay: identityHay(state),
    stamp: resolveLitRpgFolkStamp(state),
    state,
  });
  if (hallTalkAsksWho(playerInput)) return clip(quote, 180);
  const topic = authoredTopicForState(state, who, playerInput);
  if (who && !isOpeningCastSpeaker(state, who)) return clip(topic, 180);
  if (hallTalkAsksWant(playerInput)) {
    return clip([shortCardWant(state), shortCardOffer(state)].filter(Boolean).join(' '), 180);
  }
  if (hallTalkAsksRefuse(playerInput)) return clip(shortCardCost(state), 180);
  return clip([shortCardWant(state), shortCardOffer(state)].filter(Boolean).join(' ') || topic || quote, 180);
}

export function classifyResponsePath(opts: {
  state: GameState;
  playerInput: string;
  subscriptionTier?: string;
  freeOpeningTurn?: boolean;
}): ResponsePath {
  const { state, playerInput } = opts;
  const complete = state.openingEstablishment?.complete === true;
  const sceneWritten = state.openingEstablishment?.sceneWritten === true;
  // 13b — C/D only if a skip gate still fires. After page 1 both gates are off → E.
  if (shouldStitchOpeningContinue(state, playerInput)) {
    return complete ? 'C' : 'B';
  }
  if (
    shouldUseSilentMudTurn({
      subscriptionTier: opts.subscriptionTier,
      openingComplete: complete,
      freeOpeningTurn: opts.freeOpeningTurn,
      playerInput,
    })
  ) {
    return 'D';
  }
  if (!sceneWritten && !complete) return 'A';
  return 'E';
}

export function buildTalkEnvelope(
  state: GameState,
  playerInput: string,
  packet: CompletedEventPacket
): string {
  // A parley is spoken to the foe the engine resolved, not to whoever is first on the cast list.
  const settled = packet.settledTurn;
  if (settled && settled.kind !== 'talk' && settled.kind !== 'ask' && settled.kind !== 'offer') return '';
  if (settled?.speech?.missingRecipients) return '';
  const foe = packet.verb === 'parleyed' ? (packet.target ?? '').trim() : '';
  const who = settled?.speech?.addressee || foe || addressedCastName(state, playerInput);
  const met = !foe && !!who && hasMetBefore(state, who);
  const fact = foe ? '' : legalAddresseeFact(state, playerInput);
  const askedAgain = /\b(?:again|repeat|remind me|one more time)\b/i.test(playerInput ?? '');
  const told = !!fact && !askedAgain && priorGmHay(state).includes(fact.slice(0, 40).toLowerCase());
  const pc = packet.pc?.name?.trim() || 'the player character';
  const beats = packet.infoSheet ? [] : (packet.recentBeats ?? []).slice(-2).map((b) => `- ${clip(b, 220)}`);
  const bystanders = who ? bystandersOf(state, who) : livingCast(state);
  const stance = who ? stanceOf(state, who) : '';
  return [
    'TALK:',
    `PLAYER SAID: ${clip(playerInput, 240) || '(empty)'}`,
    `playerActionOrUtterance: ${clip(playerInput, 240) || '(empty)'}`,
    `ADDRESSEE: ${who || 'no named speaker on the ledger'}`,
    who ? `addressedNpc: ${who}${stance ? ` (stance ${stance})` : ''}` : 'addressedNpc: (none)',
    'addressedNpcMustRespond: true',
    ...(settled?.speech?.question ? ['QUESTION: yes', `SPOKEN ANSWER: ${who || 'ADDRESSEE'} gives a spoken answer to PLAYER SAID. Silence or looking up is not an answer.`] : []),
    ...(settled?.outcome === 'refusal' ? ['OUTCOME: refused', `${who || 'ADDRESSEE'} refuses or pushes back. Agreement is not the settled outcome.`] : []),
    `BYSTANDERS: ${bystanders.length ? bystanders.join(', ') : '(none)'}`,
    ...(met ? [`MET: ${who} already met ${pc} and gave their name. They do not introduce themselves again.`] : []),
    told
      ? `ALREADY TOLD (${pc} has heard this; do not say it again — answer with what is new, or a short plain reply): ${fact}`
      : fact
        ? `ALREADY SAID (reuse if they asked this; do not invent a different deal): ${fact}`
        : 'ALREADY SAID: (none on the card — do not invent a want or name)',
    ...(packet.infoSheet ? [] : ['LAST BEATS:', ...(beats.length ? beats : ['- (none)'])]),
    `Answer PLAYER SAID. Only ADDRESSEE may speak the reply. ${who || 'The addressee'} looks at ${pc} and answers ${pc}, never a bystander. Bystanders may react briefly and never replace the addressed NPC's response. If PLAYER SAID is a threat, confrontation, or question, ADDRESSEE answers with friction that matches their stance — not silence, and not a friendly bystander softening the scene. Ground the reply in playerActionOrUtterance, the current place, and what just happened. Do not quote a stock motive or biography line. Do not introduce a person who is not on PRESENT. ${pc} says only the words in PLAYER SAID; if PLAYER SAID is an action, give ${pc} no spoken line. Stay inside YOU MAY ONLY MENTION below.`,
  ].join('\n');
}

function priorGmBodies(state: GameState): Set<string> {
  return new Set(
    (state.log ?? [])
      .filter((e) => e.role === 'gm')
      .map((e) => String(e.content ?? '').replace(/\s+/g, ' ').trim().toLowerCase())
  );
}

function priorGmHay(state: GameState): string {
  return [...priorGmBodies(state)].join(' ');
}

export function formatTalkWriterFacing(
  packet: CompletedEventPacket,
  state: GameState,
  opts?: { stricter?: boolean; perspective?: NarrativePerspective }
): string {
  const speech = packet.settledTurn?.kind === 'talk' || packet.settledTurn?.kind === 'ask' || packet.settledTurn?.kind === 'offer';
  const spoke = speech && (packet.outcome === 'spoke' || packet.verb === 'spoke' || packet.settledTurn?.outcome === 'refusal');
  const talkContext =
    (packet.talkContext ?? '').trim() || (spoke ? buildTalkEnvelope(state, packet.playerAction, packet) : '');
  const stamped = talkContext ? { ...packet, talkContext } : packet;
  return formatWriterFacingEvent(stamped, opts);
}

export function tallyResponsePaths(
  turns: Array<{ responsePath?: ResponsePath; writerOutcome?: WriterOutcome }>
): {
  A: number;
  B: number;
  C: number;
  D: number;
  E: number;
  E_accepted: number;
  E_retry: number;
  E_fallback: number;
} {
  const out = {
    A: 0,
    B: 0,
    C: 0,
    D: 0,
    E: 0,
    E_accepted: 0,
    E_retry: 0,
    E_fallback: 0,
  };
  for (const t of turns) {
    const p = t.responsePath;
    if (p === 'A' || p === 'B' || p === 'C' || p === 'D' || p === 'E') out[p] += 1;
    if (p === 'E') {
      if (t.writerOutcome === 'accepted') out.E_accepted += 1;
      if (t.writerOutcome === 'retry') out.E_retry += 1;
      if (t.writerOutcome === 'fallback') out.E_fallback += 1;
    }
  }
  return out;
}
