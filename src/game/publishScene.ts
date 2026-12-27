/**
 * Single publication decision. A valid rendered draft is published unchanged.
 * One rewrite is allowed. Only a failed draft and a failed rewrite use the emergency page.
 */
import { draftContradictsSettledObjects } from './claimedWork';
import { renderEmergencyScene, renderSystemDisplay, type ScenePlan } from './scenePlan';
import { proseBreaksMechanicalTruth } from './completedEventPacket';
import { peopleHere } from './scenePresence';
import { storyHasBody } from './turnAsk';
import type { CompletedEventPacket } from './completedEventPacket';
import type { GameState } from './types';

export type PublicationDecision =
  | { status: 'publish'; prose: string; source: 'writer-first-draft' | 'writer-rewrite' }
  | { status: 'rewrite'; issues: string[] }
  | { status: 'emergency'; prose: string; issues: string[] };

function requiredReplyMissing(plan: ScenePlan | undefined, prose: string): boolean {
  const reply = plan?.beats.find((beat) => beat.kind === 'speech' && beat.required);
  if (!reply?.speakerId || !plan) return false;
  const speaker = plan.speakers.find((row) => row.id === reply.speakerId);
  if (!speaker) return false;
  if (!/["“']/.test(prose)) return true;
  const named = prose.toLowerCase().includes(speaker.name.toLowerCase()) || prose.toLowerCase().includes(speaker.name.split(/\s+/)[0]!.toLowerCase());
  if (named) return false;
  const others = plan.speakers.filter((row) => row.id !== speaker.id);
  return others.some((row) => prose.toLowerCase().includes(row.name.toLowerCase()));
}

/** Validate a rendered candidate. This never edits the prose. */
export function candidateIssues(state: GameState, packet: CompletedEventPacket, prose: string): string[] {
  const text = (prose ?? '').replace(/\s+/g, ' ').trim();
  const issues: string[] = [];
  if (!storyHasBody(text)) issues.push('The draft has no usable scene.');
  if (/\bI am listening\b/i.test(text)) issues.push('A listening stub is not a reply.');
  if (/keep only what the scene already established/i.test(text)) issues.push('A writer instruction is not a scene.');
  if (/@[A-Za-z]|WRITER_MARKER|I already told/i.test(text)) issues.push('The draft still carries a writer leak.');
  const present = new Set(peopleHere(state).map((name) => name.toLowerCase()));
  const pc = (state.character?.name ?? '').trim().toLowerCase();
  for (const row of text.matchAll(/\b([A-Z][a-z]+(?:\s+[A-Z][a-z]+)?)\s+said\b/g)) {
    const name = (row[1] ?? '').trim();
    const key = name.toLowerCase();
    const known = present.has(key) || [...present].some((who) => who === key || who.startsWith(key) || who.endsWith(key) || who.includes(` ${key}`) || who.includes(`${key} `));
    if (name && key !== pc && !known) {
      issues.push('An absent speaker cannot take the page.');
      break;
    }
  }
  if (draftContradictsSettledObjects(state, packet.playerAction ?? '', text)) {
    issues.push('The draft treats a missing object or a failed craft as real.');
  }
  if (proseBreaksMechanicalTruth(undefined, state, text)) {
    issues.push('The draft contradicts a settled mechanical fact.');
  }
  const addressee = (packet.settledTurn?.speech?.addressee ?? '').trim();
  const askedRaw = (packet.playerAction ?? '').replace(new RegExp(`^ask\\s+${addressee.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s+`, 'i'), '');
  const asked = askedRaw.replace(/[?.!]+$/g, '').trim().toLowerCase();
  if (asked.length >= 8 && [...text.matchAll(/["“]([^"”]+)["”]/g)].some((row) => (row[1] ?? '').replace(/[?.!]+$/g, '').trim().toLowerCase() === asked)) {
    issues.push('The reply only repeats the question.');
  }
  if (requiredReplyMissing(packet.scenePlan, text)) issues.push('The addressed person must answer in their own words.');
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
): PublicationDecision {
  const first = (firstProse ?? '').trim();
  const firstIssues = candidateIssues(state, packet, first);
  if (!firstIssues.length) return { status: 'publish', prose: first, source: 'writer-first-draft' };
  if (secondProse == null) return { status: 'rewrite', issues: firstIssues };
  const second = (secondProse ?? '').trim();
  const secondIssues = candidateIssues(state, packet, second);
  if (!secondIssues.length) return { status: 'publish', prose: second, source: 'writer-rewrite' };
  const plan = packet.scenePlan;
  const emergency = plan ? renderEmergencyScene(plan, packet.settledTurn) : (packet.settledTurn?.fact ?? '').trim();
  const system = plan ? renderSystemDisplay(plan) : '';
  const prose = [emergency, system].filter(Boolean).join(' ').replace(/\s+/g, ' ').trim();
  return { status: 'emergency', prose, issues: secondIssues.length ? secondIssues : firstIssues };
}
