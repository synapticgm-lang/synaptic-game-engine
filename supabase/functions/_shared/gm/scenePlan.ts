/**
 * One immutable scene plan, built from the sealed turn. The writer realises it.
 * Publication renders accepted units and never edits the accepted page.
 */
import { resolveObjectClaim, workEventOf, type ObjectResolution, type WorkEvent } from './claimedWork.ts';
import { prosePlaceName } from './locationName.ts';
import { peopleHere } from './scenePresence.ts';
import type { CompletedEventPacket } from './completedEventPacket.ts';
import type { SettledAnswer, SettledTurnRecord } from './turnPrimaryEvent.ts';
import type { GameState } from './types.ts';

export type SocialResponse = 'concession' | 'refusal' | 'unresolved';

export interface SceneSpeaker {
  id: string;
  name: string;
}

export interface SceneBeat {
  id: string;
  kind: 'scene' | 'speech' | 'outcome' | 'system';
  speakerId?: string;
  required: boolean;
  fact: string;
}

export interface ScenePlan {
  eventId: string;
  actor: string;
  place: string;
  speakers: SceneSpeaker[];
  beats: SceneBeat[];
  facts: string[];
  object: ObjectResolution;
  work?: WorkEvent;
  social?: { respondent: string; response: SocialResponse; concession?: string };
  systemDisplay: string[];
}

function speakerId(name: string): string {
  return name.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'speaker';
}

function socialOf(answers: SettledAnswer[] | undefined): ScenePlan['social'] {
  const row = answers?.[0];
  if (!row?.respondent) return undefined;
  if (row.kind === 'accepts') return { respondent: row.respondent, response: 'concession', concession: row.fact };
  if (row.kind === 'refuses' || row.kind === 'declines') return { respondent: row.respondent, response: 'refusal', concession: row.fact };
  return { respondent: row.respondent, response: 'unresolved' };
}

/** Build the plan once from the sealed packet. Later stages read it; they do not rebuild it from prose. */
export function buildScenePlan(state: GameState, packet: CompletedEventPacket): ScenePlan {
  const record = packet.settledTurn;
  const actor = (record?.actor ?? state.character?.name ?? 'Jax').trim() || 'Jax';
  const place = prosePlaceName(state);
  const present = peopleHere(state);
  const speakers = present.map((name) => ({ id: speakerId(name), name }));
  const object = resolveObjectClaim(state, packet.playerAction ?? record?.attempted ?? '');
  const work = workEventOf(state);
  const social = socialOf(record?.speech?.answers);
  const facts = [
    record?.fact,
    record?.craft?.reason,
    object.status === 'missing' ? `${object.name} is not carried.` : '',
    object.status === 'available' ? `${object.name} is carried.` : '',
    work?.outcome === 'completed' ? `${work.itemName} was made.` : '',
    work?.outcome === 'blocked' ? `No ${work.itemName} was made.` : '',
    social?.response === 'concession' ? social.concession : '',
    social?.response === 'refusal' ? social.concession : '',
  ].map((row) => (row ?? '').replace(/\s+/g, ' ').trim()).filter(Boolean);
  const beats: SceneBeat[] = [
    { id: 'scene', kind: 'scene', required: true, fact: `${actor} is at ${place}.` },
  ];
  if (record?.speech?.addressee) {
    beats.push({
      id: 'reply',
      kind: 'speech',
      speakerId: speakerId(record.speech.addressee),
      required: true,
      fact: record.speech.answers?.find((row) => row.kind !== 'open')?.fact ?? `${record.speech.addressee} answers.`,
    });
  }
  if (record?.fact) beats.push({ id: 'outcome', kind: 'outcome', required: true, fact: record.fact });
  const systemDisplay = (record?.kind === 'system-read' || record?.kind === 'stat-spend' || record?.kind === 'stat-refuse')
    ? [...(record.pageSlots ?? [])]
    : [];
  if (systemDisplay.length) beats.push({ id: 'system', kind: 'system', required: true, fact: systemDisplay.join(' ') });
  return {
    eventId: `${record?.actionId ?? packet.actionId ?? 'turn'}:${state.turn ?? 0}`,
    actor,
    place,
    speakers,
    beats,
    facts: [...new Set(facts)],
    object,
    ...(work ? { work } : {}),
    ...(social ? { social } : {}),
    systemDisplay,
  };
}

function sentence(text: string): string {
  const clean = (text ?? '').replace(/\s+/g, ' ').trim();
  if (!clean) return '';
  return /[.!?]"?$/.test(clean) ? clean : `${clean}.`;
}

/**
 * Emergency page used only when the writer errors or both drafts fail.
 * Brief plain prose from settled facts. No memory fragments, no listening stub, no broken quote.
 */
export function renderEmergencyScene(plan: ScenePlan, record?: SettledTurnRecord): string {
  const lines: string[] = [];
  const fact = (record?.fact ?? plan.facts[0] ?? '').trim();
  if (fact) lines.push(sentence(fact));
  else lines.push(sentence(`${plan.actor} stayed at ${plan.place}`));
  if (plan.object.status === 'missing') {
    lines.push(sentence(`${plan.actor} had nothing of that kind in hand`));
  }
  if (plan.work?.outcome === 'blocked') {
    lines.push(sentence(`The ${plan.work.itemName} was not made`));
  }
  if (plan.social?.response === 'concession' && plan.social.concession) {
    lines.push(sentence(plan.social.concession.replace(/^[^"]*said,\s*"/, '').replace(/"$/, '') || `${plan.social.respondent} agreed`));
  } else if (plan.social?.response === 'refusal') {
    lines.push(sentence(`${plan.social.respondent} refused`));
  } else if (record?.speech?.answers?.length) {
    for (const answer of record.speech.answers) {
      if (answer.kind !== 'open' && answer.fact) lines.push(sentence(answer.fact));
    }
  } else if (plan.social?.respondent && record?.speech?.addressee) {
    lines.push(sentence(`${plan.social.respondent} answered`));
  }
  const page = [...new Set(lines.filter(Boolean))].join(' ');
  return page.replace(/\bI am listening\b/gi, '').replace(/\s+/g, ' ').trim();
}

/** System lines stay a separate display. They are never sliced out of a narrative sentence. */
export function renderSystemDisplay(plan: ScenePlan): string {
  return plan.systemDisplay.map(sentence).filter(Boolean).join(' ');
}
