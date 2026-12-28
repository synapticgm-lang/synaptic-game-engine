/**
 * One immutable scene plan, built from the sealed turn. The writer realises it.
 * Publication renders accepted units and never edits the accepted page.
 */
import { MISSING_WORK_FACT, resolveObjectClaim, workEventOf, type ObjectResolution, type WorkEvent } from './claimedWork.ts';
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
      fact: record.speech.answers?.find((row) => row.fact)?.fact || `${record.speech.addressee} answers.`,
    });
  }
  if (record?.fact) beats.push({ id: 'outcome', kind: 'outcome', required: true, fact: record.fact });
  const systemDisplay = (record?.kind === 'system-read' || record?.kind === 'stat-spend' || record?.kind === 'stat-refuse')
    ? [...(record.pageSlots ?? [])]
    : [];
  if (record?.progression?.leveled) systemDisplay.push(`${actor} reached level ${record.progression.level}.`);
  for (const row of record?.required ?? []) {
    if (/\b(?:quest|reached level|entered|handed|step)\b/i.test(row) && !systemDisplay.includes(row)) systemDisplay.push(row);
  }
  for (const name of packet.loot ?? []) {
    const line = `${actor} gained ${name}.`;
    if (!systemDisplay.includes(line)) systemDisplay.push(line);
  }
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

/** The missing thing, worded by what the player tried to do with it. */
function missingObjectSentence(plan: ScenePlan, record: SettledTurnRecord | undefined, name: string): string {
  const attempt = record?.attempted ?? '';
  const thing = name === 'the claimed work' ? 'finished work' : name;
  const who = (record?.speech?.addressee ?? '').trim();
  if (/\b(?:repair|mend|sharpen)\b/i.test(attempt)) return `${plan.actor} had no ${thing} to mend`;
  if (/\b(?:sell|sold|trade|offer)\b/i.test(attempt)) return `${plan.actor} had nothing like that to sell${who ? `, so ${who} had nothing to buy` : ''}`;
  if (/\b(?:give|hand)\b/i.test(attempt)) return `${plan.actor} had no ${thing} to give${who ? ` ${who}` : ''}`;
  return who
    ? `${plan.actor} had no ${thing} to show ${who}, so there was nothing to look over`
    : `${plan.actor} had no ${thing} to show`;
}

/** Why no work came of the attempt, worded once: the record line, the bag, and the forge are one event. */
function failedWorkSentence(plan: ScenePlan, record: SettledTurnRecord | undefined): string {
  const craft = record?.craft;
  if (!craft || craft.succeeded) return '';
  const product = craft.product.replace(/^(?:the|a|an)\s+/i, '');
  const repair = /\brepaired\b/i.test(craft.reason);
  if (craft.facility === 'missing-forge') {
    if (plan.object.status === 'missing' && !repair) return `${missingObjectSentence(plan, record, plan.object.name)}, and there was no forge here to make any`;
    const article = repair ? 'the ' : /s$/i.test(product) ? '' : /^[aeiou]/i.test(product) ? 'an ' : 'a ';
    return `${plan.actor} meant to ${repair ? 'repair' : 'forge'} ${article}${product}, but there was no forge here`;
  }
  if (craft.facility === 'no-room') return `${plan.actor} had no room left to carry the ${product}, so it was never forged`;
  return `${plan.actor} held nothing that could be repaired`;
}

/**
 * Emergency page used only when the writer errors or both drafts fail.
 * Brief plain prose from settled facts. No memory fragments, no listening stub, no broken quote.
 */
export function renderEmergencyScene(plan: ScenePlan, record?: SettledTurnRecord): string {
  const lines: string[] = [];
  const say = (text: string | undefined) => {
    const line = sentence(text ?? '');
    if (line && !lines.join(' ').toLowerCase().includes(line.toLowerCase())) lines.push(line);
  };
  const fact = (record?.fact ?? plan.facts[0] ?? '').trim();
  const missing = plan.object.status === 'missing' ? missingObjectSentence(plan, record, plan.object.name) : '';
  const failed = failedWorkSentence(plan, record);
  const ownFact = [MISSING_WORK_FACT, record?.craft?.succeeded === false ? record.craft.reason : '', plan.object.status === 'missing' ? `${plan.object.name} is not carried.` : '']
    .filter(Boolean)
    .reduce((text, row) => text.replace(row, ' '), fact)
    .replace(/\s+/g, ' ')
    .trim();
  say(failed || missing);
  say(ownFact);
  if (!failed && plan.work?.outcome === 'blocked') say(`The ${plan.work.itemName} was not made`);
  if (plan.social?.response === 'refusal') say(`${plan.social.respondent} refused`);
  else for (const answer of record?.speech?.answers ?? []) say(answer.fact || (answer.respondent ? `${answer.respondent} answers.` : ''));
  if (!lines.length) say(`${plan.actor} ${record?.secondary?.travel ? 'came to' : 'stayed at'} ${plan.place}`);
  return lines.join(' ').replace(/\bI am listening\b/gi, '').replace(/\s+/g, ' ').trim();
}

/** System lines stay a separate display. They are never sliced out of a narrative sentence. */
export function renderSystemDisplay(plan: ScenePlan): string {
  return plan.systemDisplay.map(sentence).filter(Boolean).join(' ');
}
