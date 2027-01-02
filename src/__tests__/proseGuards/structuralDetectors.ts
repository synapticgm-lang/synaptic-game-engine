/**
 * Offline structural prose and packet detectors.
 *
 * Flag only — never rewrite live prose, never scrub by an English banned-word list.
 * Tests and evals only: this module must not be imported from the live game path.
 *
 * Chip count, setup isolation, and target existence call the live owners
 * (`sceneOptionCount`, `isSetupOption`, `storyChipTargetsAreReal`, `resolveOutcome`).
 */
import {
  resolveOutcome,
  storyChipTargetsAreReal,
  verbFromActionId,
  type CompletedEventPacket,
} from '../../game/completedEventPacket';
import { isSetupOption, sceneOptionCount } from '../../game/finalOptions';
import { splitProseSentences } from '../../game/proseSentences';
import { systemPromptChips } from '../../game/rules/abilityPoints';
import type { EngineMode, GameState } from '../../game/types';

export type StructuralFlagKind =
  | 'chip-count'
  | 'setup-mix'
  | 'chip-target'
  | 'outcome-missing'
  | 'quote-balance'
  | 'speech-speaker'
  | 'repeated-sentence'
  | 'raw-token'
  | 'empty-page'
  | 'one-line-page'
  | 'punct-residue'
  | 'doubled-of-the'
  | 'false-nothing-changed'
  | 'trademark';

export interface StructuralFlag {
  kind: StructuralFlagKind;
  quote: string;
  missing: string;
}

export interface SpeechLineView {
  fn: string;
  text: string;
  speaker_tok?: string | null;
  speaker?: string | null;
}

export interface ChipView {
  label: string;
  actionId?: string;
  entityId?: string;
}

export interface GuardInput {
  prose: string;
  mode?: EngineMode;
  state?: GameState;
  chips?: ChipView[];
  packet?: CompletedEventPacket | null;
  pick?: string;
  speechLines?: SpeechLineView[];
  writerFacing?: string;
}

const RAW_TOKEN_RES: Array<{ re: RegExp; label: string }> = [
  { re: /@@/, label: '@@' },
  { re: /@t\d*\b/i, label: '@t' },
  { re: /<system>/i, label: '<system>' },
  { re: /\bundefined\b/, label: 'undefined' },
  { re: /\bNaN\b/, label: 'NaN' },
];

const NOTHING_CHANGED_RE = /\bnothing changed\b|\bfacts did not change\b|\bcommitted facts did not change\b/i;

/** Product copy must never print the tabletop trademark. Built so this file is the only matcher. */
const TRADEMARK_FULL = ['Dungeons', '&', 'Dragons'].join(' ');
const TRADEMARK_SHORT = ['D', '&', 'D'].join('');

function flag(kind: StructuralFlagKind, quote: string, missing: string): StructuralFlag {
  return { kind, quote: quote.slice(0, 160), missing };
}

function chipsOf(input: GuardInput): ChipView[] {
  if (input.chips?.length) return input.chips;
  const pad = input.state?.offeredPad?.chips;
  if (pad?.length) {
    return pad.map((c) => ({
      label: c.label,
      actionId: c.actionId,
      entityId: c.entityId,
    }));
  }
  const labels = input.state?.offeredPad?.choices ?? [];
  return labels.map((label) => ({ label }));
}

/** Scene-count chips: D-99 / D-100 rows ride on the pad and are not part of 4/4/3. */
function sceneChipsOf(input: GuardInput): ChipView[] {
  const chips = chipsOf(input);
  if (!input.state) return chips;
  const extra = new Set(systemPromptChips(input.state).map((c) => c.actionId));
  return chips.filter((c) => !c.actionId || !extra.has(c.actionId));
}

function packetBoundNames(input: GuardInput): string[] {
  const names: string[] = [];
  const add = (raw: string | null | undefined) => {
    const v = (raw ?? '').replace(/\s+/g, ' ').trim();
    if (v.length >= 2) names.push(v);
  };
  const packet = input.packet;
  if (packet) {
    add(packet.location);
    add(packet.target);
    add(packet.actor);
    add(packet.playerAction);
    add(packet.outcome);
    for (const w of packet.witnesses ?? []) add(w);
    for (const item of packet.loot ?? []) add(item);
    for (const id of packet.targetIds ?? []) {
      add(id);
      const colon = id.indexOf(':');
      if (colon >= 0) add(id.slice(colon + 1).replace(/:(search|talk|travel|inspect|use|read)$/i, ''));
    }
  }
  add(input.pick);
  add(input.state?.currentLocation);
  add(input.state?.character?.name);
  add(input.state?.character?.origin);
  const facing = input.writerFacing ?? '';
  for (const m of facing.matchAll(/^t\d+\s+\S+\s+\S+\s+"([^"]+)"/gm)) add(m[1]);
  const outcomeLine = facing.match(/^Outcome:\s*([^.]+)/m)?.[1];
  add(outcomeLine);
  return [...new Set(names.map((n) => n.toLowerCase()))];
}

function pageMentionsBoundName(prose: string, names: string[]): boolean {
  const hay = prose.toLowerCase();
  return names.some((n) => n.length >= 2 && hay.includes(n));
}

/** Exact 4/4/3 on a scene pad; setup rows stay setup and never mix with scene chips. */
export function flagChipPad(input: GuardInput): StructuralFlag[] {
  const flags: StructuralFlag[] = [];
  const chips = sceneChipsOf(input);
  if (!chips.length) return flags;
  const mode = input.mode ?? input.state?.engineMode;
  const state = input.state;
  const setupFlags = chips.map((c) => (state ? isSetupOption(state, c.label) : false));
  const setupCount = setupFlags.filter(Boolean).length;
  const sceneCount = chips.length - setupCount;

  if (setupCount > 0 && sceneCount > 0) {
    flags.push(
      flag(
        'setup-mix',
        chips.map((c) => c.label).join(' | '),
        'setup buttons mixed with scene buttons',
      ),
    );
  }

  if (setupCount === chips.length) return flags;

  if (mode) {
    const want = sceneOptionCount(mode);
    if (chips.length !== want) {
      flags.push(
        flag('chip-count', `Options (${chips.length})`, `expected ${want} for ${mode}`),
      );
    }
  }
  return flags;
}

/** Every action chip's target exists in the current scene / packet state. */
export function flagChipTargets(input: GuardInput): StructuralFlag[] {
  const flags: StructuralFlag[] = [];
  const state = input.state;
  if (!state) return flags;
  for (const chip of chipsOf(input)) {
    const actionId = (chip.actionId ?? '').trim();
    if (!actionId) {
      flags.push(flag('chip-target', chip.label, 'chip has no action id'));
      continue;
    }
    if (!storyChipTargetsAreReal(state, actionId, chip.entityId)) {
      flags.push(
        flag(
          'chip-target',
          `${chip.label} (${actionId}${chip.entityId ? ` → ${chip.entityId}` : ''})`,
          'target id is not in the current scene/packet',
        ),
      );
    }
  }
  return flags;
}

/**
 * Chosen action's outcome is on the page via packet IDs and live `resolveOutcome`.
 * Covers `chose` / origin and place-bound bearings (`inspected`).
 */
export function flagOutcomeOnPage(input: GuardInput): StructuralFlag[] {
  const flags: StructuralFlag[] = [];
  const packet = input.packet;
  const prose = (input.prose ?? '').trim();
  if (!packet) return flags;

  // Callers that still hold the pre-commit state may pass it; post-turn state can
  // change encounter / travel extras, so live tests compare resolveOutcome themselves.
  if (input.state && packet.actionId && input.state.turn === packet.turn) {
    const verb = verbFromActionId(packet.actionId);
    if (verb && verb !== 'traveled' && verb !== 'left') {
      const live = resolveOutcome(input.state, verb, input.pick ?? packet.playerAction);
      if (packet.outcome !== live) {
        flags.push(
          flag(
            'outcome-missing',
            `packet ${packet.outcome} vs resolveOutcome ${live}`,
            'packet outcome drifted from live resolveOutcome',
          ),
        );
      }
    }
  }

  if ((packet.outcome as string) === 'unchanged') {
    flags.push(flag('outcome-missing', 'unchanged', 'real pick resolved as a no-op'));
  }

  if (!prose) return flags;

  const names = packetBoundNames(input);
  if (names.length && !pageMentionsBoundName(prose, names)) {
    flags.push(
      flag(
        'outcome-missing',
        prose.slice(0, 80),
        `page does not name packet ids for outcome ${packet.outcome}`,
      ),
    );
  }

  if (packet.outcome === 'chose') {
    const pick = (input.pick ?? packet.playerAction ?? '').toLowerCase();
    const origin = (input.state?.character?.origin ?? '').toLowerCase();
    const hay = prose.toLowerCase();
    const reflected =
      (pick && hay.includes(pick.slice(0, Math.min(24, pick.length))))
      || (origin && hay.includes(origin))
      || pageMentionsBoundName(prose, names);
    if (!reflected) {
      flags.push(flag('outcome-missing', prose.slice(0, 80), 'chose / origin outcome not on the page'));
    }
  }

  const pick = input.pick ?? packet.playerAction ?? '';
  if (/bearings/i.test(pick) && packet.outcome === 'inspected') {
    const place = (packet.location || input.state?.currentLocation || '').toLowerCase();
    if (place && !prose.toLowerCase().includes(place) && !/bearings/i.test(prose)) {
      flags.push(flag('outcome-missing', prose.slice(0, 80), 'Get bearings outcome not on the page'));
    }
  }

  return flags;
}

function quoteBalanceFlags(prose: string): StructuralFlag[] {
  const flags: StructuralFlag[] = [];
  const straight = (prose.match(/"/g) ?? []).length;
  if (straight % 2 === 1) {
    flags.push(flag('quote-balance', prose.slice(0, 80), 'odd straight-quote count'));
  }
  const opens = (prose.match(/\u201c/g) ?? []).length;
  const closes = (prose.match(/\u201d/g) ?? []).length;
  if (opens !== closes) {
    flags.push(flag('quote-balance', prose.slice(0, 80), 'unbalanced curly quotes'));
  }
  return flags;
}

function speechSpeakerFlags(input: GuardInput): StructuralFlag[] {
  const flags: StructuralFlag[] = [];
  for (const line of input.speechLines ?? []) {
    if (line.fn !== 'speech') continue;
    const speaker = (line.speaker_tok ?? line.speaker ?? '').trim();
    const text = line.text ?? '';
    const tagged = /\b(said|asked|replied|answered|whispered|called)\b/i.test(text)
      || /^[A-Z][\w'’-]+(?:\s+[A-Z][\w'’-]+)?\b/.test(text.trim());
    if (!speaker && !tagged) {
      flags.push(flag('speech-speaker', text.slice(0, 80), 'fn:speech line has no speaker'));
    }
    flags.push(...quoteBalanceFlags(text).map((f) => ({ ...f, kind: 'quote-balance' as const })));
  }

  const prose = input.prose ?? '';
  if (!input.speechLines?.length && /["\u201c]/.test(prose)) {
    const sentences = splitProseSentences(prose);
    for (const s of sentences) {
      if (!/["\u201c]/.test(s)) continue;
      const tagged = /\b(said|asked|replied|answered|whispered|called)\b/i.test(s)
        || /\b[A-Z][a-z]+(?:\s+[A-Z][a-z]+)?\b/.test(s);
      if (!tagged) {
        flags.push(flag('speech-speaker', s.slice(0, 80), 'quoted dialogue has no speaker'));
      }
    }
  }
  return flags;
}

export function flagQuotesAndSpeech(input: GuardInput): StructuralFlag[] {
  return [...quoteBalanceFlags(input.prose ?? ''), ...speechSpeakerFlags(input)];
}

export function flagPageProse(input: GuardInput): StructuralFlag[] {
  const flags: StructuralFlag[] = [];
  const prose = (input.prose ?? '').trim();
  const lines = prose.split(/\n/).map((l) => l.trim()).filter(Boolean);

  if (!prose) {
    flags.push(flag('empty-page', '', 'empty GM prose'));
    return flags;
  }

  const sentences = splitProseSentences(prose);
  if (lines.length <= 1 && sentences.length <= 1 && prose.length < 80) {
    flags.push(flag('one-line-page', prose.slice(0, 80), 'empty or one-line page'));
  }

  const seen = new Map<string, number>();
  for (const s of sentences) {
    const key = s.replace(/\s+/g, ' ').trim().toLowerCase();
    if (!key) continue;
    seen.set(key, (seen.get(key) ?? 0) + 1);
  }
  for (const [key, n] of seen) {
    if (n > 1) flags.push(flag('repeated-sentence', key.slice(0, 80), `sentence repeated ${n} times`));
  }

  for (const tok of RAW_TOKEN_RES) {
    if (tok.re.test(prose)) {
      flags.push(flag('raw-token', tok.label, `raw token ${tok.label} on the page`));
    }
  }

  if (/,\./.test(prose)) flags.push(flag('punct-residue', ',.', 'comma-period residue'));
  if (/\.\s+and\s+[a-z]/.test(prose)) flags.push(flag('punct-residue', '. and', '. and residue'));

  const doubled = prose.match(/\b([A-Za-z][A-Za-z'-]*)\s+of\s+the\s+\1\b/i);
  if (doubled) flags.push(flag('doubled-of-the', doubled[0], 'doubled "X of the X"'));

  const packet = input.packet;
  const realPick = !!(packet?.actionId || input.pick);
  if (realPick && NOTHING_CHANGED_RE.test(prose)) {
    flags.push(
      flag('false-nothing-changed', 'nothing changed', 'page claims no change after a sealed pick'),
    );
  }

  if (prose.includes(TRADEMARK_FULL) || new RegExp(`\\b${TRADEMARK_SHORT}\\b`).test(prose)) {
    flags.push(flag('trademark', 'tabletop trademark', 'accidental tabletop trademark text'));
  }

  return flags;
}

/** Run every detector. Empty array means the page / pad / packet is structurally clean. */
export function flagStructuralDefects(input: GuardInput): StructuralFlag[] {
  return [
    ...flagChipPad(input),
    ...flagChipTargets(input),
    ...flagOutcomeOnPage(input),
    ...flagQuotesAndSpeech(input),
    ...flagPageProse(input),
  ];
}

export function flagKinds(flags: StructuralFlag[]): StructuralFlagKind[] {
  return flags.map((f) => f.kind);
}
