const tidy = (value: string | null | undefined): string =>
  (value ?? '').replace(/\s+/g, ' ').trim();

export type JourneyMeetingApproach =
  | 'talk'
  | 'greet'
  | 'deal'
  | 'hunt'
  | 'face'
  | 'approach'
  | 'skirt'
  | 'slip'
  | 'hide'
  | 'study'
  | 'help'
  | 'pass'
  | 'scout'
  | 'berth'
  | 'name'
  | 'toll'
  | 'go-around'
  | 'sneak'
  | 'champion';

export type JourneyVerb =
  | 'spoke'
  | 'attacked'
  | 'traveled'
  | 'inspected'
  | 'waited'
  | 'used';

export const JOURNEY_APPROACH_VERB: Readonly<Record<JourneyMeetingApproach, JourneyVerb>> = {
  talk: 'spoke',
  greet: 'spoke',
  name: 'spoke',
  toll: 'spoke',
  help: 'spoke',
  face: 'attacked',
  champion: 'attacked',
  hunt: 'attacked',
  deal: 'attacked',
  skirt: 'traveled',
  sneak: 'traveled',
  'go-around': 'traveled',
  approach: 'traveled',
  slip: 'traveled',
  hide: 'traveled',
  pass: 'traveled',
  berth: 'traveled',
  study: 'inspected',
  scout: 'inspected',
};

function journeyVerbForPushOn(option: string): JourneyVerb {
  if (option === 'camp' || option === 'cancel') return 'waited';
  return 'traveled';
}

/**
 * One parser for journey action ids (typed source chips only; no label phrase matching).
 * Returns null for non-journey ids or malformed ids.
 */
export function journeyVerbForActionId(actionId: string | null | undefined): JourneyVerb | null {
  const id = tidy(actionId);
  if (!id) return null;
  const parts = id.split(':').map((p) => p.trim()).filter(Boolean);
  if ((parts[0] ?? '') !== 'journey') return null;
  const kind = parts[1] ?? '';
  if (kind === 'onward' || kind === 'travel-on' || kind === 'turn-back') return 'traveled';
  if (kind === 'camp') return 'waited';
  if (kind === 'job') return parts[2] ? 'used' : null;
  if (kind === 'push-on') return parts[2] ? journeyVerbForPushOn(parts[2]) : null;
  if (kind === 'meeting') {
    const approach = parts[3] as JourneyMeetingApproach | undefined;
    return approach ? (JOURNEY_APPROACH_VERB[approach] ?? null) : null;
  }
  return null;
}
