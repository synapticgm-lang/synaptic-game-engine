/**
 * Single publication decision. A valid rendered draft is published unchanged.
 * One rewrite is allowed. Only a failed draft and a failed rewrite use the emergency page.
 */
import { bagIssue, missingObjectIssue, resolveObjectClaim } from './claimedWork';
import { renderEmergencyScene, renderSystemDisplay, type ScenePlan } from './scenePlan';
import { mechanicalFault } from './completedEventPacket';
import { livingHostileRoster } from './hostileRoster';
import { peopleHere } from './scenePresence';
import { storyHasBody } from './turnAsk';
import type { CompletedEventPacket } from './completedEventPacket';
import type { LostSpeech } from './tokenProse';
import type { GameState } from './types';

/** An apostrophe inside a word is not somebody speaking. */
const HAS_SPOKEN_WORDS = /["“]|(?:^|[\s,:—])['‘]\S[^'’]*(?:['’](?=\w)[^'’]*)*[.!?,…]['’]/;
/** "He said" and "one said" name nobody, so they cannot name somebody absent. */
const NAMES_NOBODY = /^(?:the|a|an|he|she|they|it|you|i|we|one|another|both|someone|somebody|everyone|nobody|neither|then|and|but)$/i;

export type PublicationDecision =
  | { status: 'publish'; prose: string; source: 'writer-first-draft' | 'writer-rewrite' }
  | { status: 'rewrite'; issues: string[] }
  | { status: 'emergency'; prose: string; issues: string[] };

function requiredReplyMissing(plan: ScenePlan | undefined, prose: string): boolean {
  const reply = plan?.beats.find((beat) => beat.kind === 'speech' && beat.required);
  if (!reply?.speakerId || !plan) return false;
  const speaker = plan.speakers.find((row) => row.id === reply.speakerId);
  if (!speaker) return false;
  if (!HAS_SPOKEN_WORDS.test(prose)) return true;
  const named = prose.toLowerCase().includes(speaker.name.toLowerCase()) || prose.toLowerCase().includes(speaker.name.split(/\s+/)[0]!.toLowerCase());
  if (named) return false;
  const others = plan.speakers.filter((row) => row.id !== speaker.id);
  return others.some((row) => prose.toLowerCase().includes(row.name.toLowerCase()));
}

/** What the writer has to fix so the spoken line can stay. */
function lostSpeechIssue(lost: LostSpeech): string {
  const who = lost.speaker ? `${lost.speaker}'s line` : 'The spoken line';
  const fix = lost.reason === 'said-again'
    ? 'They already said this. Have them say something new.'
    : lost.reason === 'count'
      ? 'It states a number the facts do not give. Say it without that number.'
      : lost.reason === 'pc-voice'
        ? lost.speaker
          ? `It speaks as the player. ${lost.speaker} answers the player, as ${lost.speaker}, in new words.`
          : 'It reads as if the player says it. Name who says it, beside the words.'
      : lost.name
        ? `"${lost.name}" is not a name in this scene. Say the same thing without it.`
      : lost.speaker
        ? 'Keep what they mean, in plain words, with only the names in the REF ENUM.'
        : 'Set its speaker_tok to the person here who says it, from the REF ENUM.';
  return `${who} was left off the page: "${lost.words}" ${fix}`;
}

/** Words the reader already read, or that may be the player's own: worth asking for once, never worth losing the page. */
const LEFT_OUT_SAFELY = new Set(['said-again', 'pc-voice']);

/** What a rewrite could improve on a page that is already whole and true. */
function worthOneRewrite(state: GameState, packet: CompletedEventPacket, prose: string, lostSpeech: readonly LostSpeech[]): string[] {
  const page = prose.toLowerCase();
  const unnamed = (packet.settledTurn?.lookedBackOn ?? []).filter((name) => !page.includes(name.trim().split(/\s+/).pop()!.toLowerCase()));
  const bag = bagIssue(state, prose, packet.loot ?? []);
  return [
    ...(bag ? [bag] : []),
    ...lostSpeech.filter((row) => LEFT_OUT_SAFELY.has(row.reason)).map(lostSpeechIssue),
    ...(unnamed.length ? [`The player looked back on the people met so far. The page leaves out ${unnamed.join(', ')}.`] : []),
  ];
}

/** What makes a rendered candidate unfit to publish. This never edits the prose. */
export function candidateIssues(state: GameState, packet: CompletedEventPacket, prose: string, lostSpeech: readonly LostSpeech[] = []): string[] {
  const text = (prose ?? '').replace(/\s+/g, ' ').trim();
  const issues: string[] = lostSpeech.filter((row) => !LEFT_OUT_SAFELY.has(row.reason)).map(lostSpeechIssue);
  if (!storyHasBody(text)) issues.push('The draft has no usable scene.');
  if (/\bI am listening\b/i.test(text)) issues.push('A listening stub is not a reply.');
  if (/keep only what the scene already established/i.test(text)) issues.push('A writer instruction is not a scene.');
  // "I already told Zora? No." is the writer talking to itself. Inside quote marks the same words are only speech.
  if (/@[A-Za-z]|WRITER_MARKER/.test(text) || /\bI already told\b[^.!?]*\?/.test(text.replace(/["“][^"”]*["”]/g, ' '))) issues.push('The draft still carries a writer leak.');
  const present = new Set([
    ...peopleHere(state),
    ...livingHostileRoster(state),
  ].map((name) => name.toLowerCase()));
  const pc = (state.character?.name ?? '').trim().toLowerCase();
  for (const row of text.matchAll(/\b([A-Z][a-z]+(?:\s+[A-Z][a-z]+)?)\s+said\b/g)) {
    const name = (row[1] ?? '').replace(/^The\s+/, '').trim();
    const key = name.toLowerCase();
    const known = present.has(key) || [...present].some((who) => who === key || who.startsWith(key) || who.endsWith(key) || who.includes(` ${key}`) || who.includes(`${key} `));
    if (name && key !== pc && !known && !NAMES_NOBODY.test(name)) {
      issues.push('An absent speaker cannot take the page.');
      break;
    }
  }
  const missing = missingObjectIssue(state, packet.playerAction ?? '', text);
  if (missing) issues.push(missing);
  const fault = mechanicalFault(undefined, state, text);
  if (fault && fault !== missing) issues.push(fault);
  const addressee = (packet.settledTurn?.speech?.addressee ?? '').trim();
  const askedRaw = (packet.playerAction ?? '').replace(new RegExp(`^ask\\s+${addressee.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s+`, 'i'), '');
  const asked = askedRaw.replace(/[?.!]+$/g, '').trim().toLowerCase();
  if (asked.length >= 8 && [...text.matchAll(/["“]([^"”]+)["”]/g)].some((row) => (row[1] ?? '').replace(/[?.!]+$/g, '').trim().toLowerCase() === asked)) {
    issues.push('The reply only repeats the question.');
  }
  // A narrated "there was nothing to show" already answers a question about a thing that does not exist.
  const nothingToAnswer = resolveObjectClaim(state, packet.playerAction ?? '').status === 'missing';
  if (!nothingToAnswer && requiredReplyMissing(packet.scenePlan, text)) issues.push('The addressed person must answer in their own words.');
  const fight = state.sceneFacts?.lastKill;
  if (fight && fight.turn === (state.turn ?? 0) && (fight.outcome === 'victory' || fight.outcome === 'defeat' || fight.outcome === 'escape')) {
    if (fight.name && !text.toLowerCase().includes(fight.name.toLowerCase()) && !/\b(?:won|lost|fled|fight|dropped)\b/i.test(text)) {
      issues.push('The settled fight is missing from the page.');
    }
  }
  return issues;
}

export function decidePublication(
  state: GameState,
  packet: CompletedEventPacket,
  firstProse: string,
  secondProse?: string,
  lostSpeech: { first?: readonly LostSpeech[]; second?: readonly LostSpeech[] } = {},
): PublicationDecision {
  const first = (firstProse ?? '').trim();
  const firstIssues = [...candidateIssues(state, packet, first, lostSpeech.first), ...worthOneRewrite(state, packet, first, lostSpeech.first ?? [])];
  if (!firstIssues.length) return { status: 'publish', prose: first, source: 'writer-first-draft' };
  if (secondProse == null) return { status: 'rewrite', issues: firstIssues };
  const second = (secondProse ?? '').trim();
  const secondIssues = candidateIssues(state, packet, second, lostSpeech.second);
  if (!secondIssues.length) return { status: 'publish', prose: second, source: 'writer-rewrite' };
  const plan = packet.scenePlan;
  const emergency = plan ? renderEmergencyScene(plan, packet.settledTurn) : (packet.settledTurn?.fact ?? '').trim();
  const system = plan ? renderSystemDisplay(plan) : '';
  const prose = [emergency, system].filter(Boolean).join(' ').replace(/\s+/g, ' ').trim();
  return { status: 'emergency', prose, issues: secondIssues.length ? secondIssues : firstIssues };
}
