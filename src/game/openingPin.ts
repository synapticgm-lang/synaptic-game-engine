/**
 * 29c — pin opening hook NPCs into scene presence so Free T1–12 don't forget Silas / Vessa.
 */

import type { CampaignBible } from '@/data/campaigns/types';
import type { GameState } from './types';
import { isChromePersonToken, isNonPersonNameToken } from './chromeAuthority';
import { canHarvestAsNamedPerson } from './entityRegistry';
import { npcRecordNames, resolveNpcRecord } from './npcRecords';
import { ledgerPlaceTitles } from './slotGlue';
import { isTitlePiece } from './neverCast';
import { applyPresenceFacts } from './presentAuthority';

const OPENING_PIN_TURN_CAP = 20;

const samePlace = (a?: string, b?: string) => (a ?? '').trim().toLowerCase() === (b ?? '').trim().toLowerCase();

/**
 * A pinned person is here only where they are: their record's place, else the place the pin was set.
 * A pin never follows the player to a new place.
 */
function pinIsHere(state: GameState, name: string, pinnedAt: string | undefined): boolean {
  const record = resolveNpcRecord(state, name);
  if (record?.location) return samePlace(record.location, state.currentLocation);
  return samePlace(pinnedAt, state.currentLocation);
}

/** "Ledger Row" out of "a Scale counting-house on Ledger Row" is the opening place's own name, not a person. */
function isOpeningPlaceName(state: GameState, name: string): boolean {
  const n = name.trim().toLowerCase();
  if (!n) return false;
  const esc = n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const words = new RegExp(`\\b${esc}\\b`, 'i');
  const est = state.openingEstablishment;
  const where = [est?.answers?.where, est?.pinnedAt ?? state.currentLocation];
  return where.some((p) => !!p && words.test(p)) || ledgerPlaceTitles(state).some((t) => t.toLowerCase() === n);
}

function pinsHere(state: GameState): string[] {
  const est = state.openingEstablishment;
  return (est?.pinnedNpcNames ?? []).filter((n) => pinIsHere(state, n, est?.pinnedAt));
}

/** Extract Title-Case person names from opener prose (light heuristic). */
export function extractNamesFromHookText(text: string | undefined): string[] {
  if (!text) return [];
  const names: string[] = [];
  const re = /\b([A-Z][a-z]+(?:[ \t]+[A-Z][a-z]+)?)\b/g;
  let m: RegExpExecArray | null;
  const stop = new Set([
    'The', 'You', 'Your', 'A', 'An', 'And', 'Or', 'But', 'When', 'Where', 'What',
    'Who', 'Why', 'How', 'This', 'That', 'These', 'Those', 'With', 'From', 'Into',
    'Before', 'After', 'Beside', 'Armored', 'Guild', 'System', 'Status', 'Earth',
    'Circle', 'Sevenfold', 'Harbor', 'Quay', 'Keep', 'Inn', 'Church', 'Road',
    'Salt', 'Camp', 'Waystation', 'Alley', 'Ward', 'Rest', 'Ashline', 'Yard',
    'Place', 'Name', 'Look', 'Kit', 'Wear', 'Where', 'Origin', 'Appearance',
    'Designation', 'Registration', 'Panel', 'Official', 'Speaker', 'Palm',
    'Eye', 'Level', 'Location', 'Ash', 'Court', 'Adjacent', 'Ritual', 'Hall',
    'Burnt', 'Iron', 'Mark', 'Scale', 'Crown', 'Pactborn', 'Calamity',
    'Sevenfold', 'Valespire', 'Pellane', 'Lowmarket', 'Circle', 'System',
  ]);
  while ((m = re.exec(text)) !== null) {
    const n = m[1]!;
    if (stop.has(n.split(/\s+/)[0]!)) continue;
    if (n.length < 3) continue;
    if (!names.some((x) => x.toLowerCase() === n.toLowerCase())) names.push(n);
  }
  return names.slice(0, 3);
}

/** Bible opening contacts — first 1–2 named NPCs for the flagship opener. */
export function openingNpcFromBible(bible: CampaignBible | undefined | null): string[] {
  if (!bible) return [];
  const fromKey = (bible.keyNPCs ?? []).map((n) => n.name).filter(Boolean);
  const out: string[] = [];
  for (const n of fromKey) {
    if (!out.some((x) => x.toLowerCase() === n.toLowerCase())) out.push(n);
    if (out.length >= 2) break;
  }
  return out;
}

export function resolveOpeningPinnedNames(
  state: GameState,
  bible?: CampaignBible | null
): string[] {
  const existing = state.openingEstablishment?.pinnedNpcNames ?? [];
  if (existing.length) return existing.filter((n) => !/[\r\n]/.test(n) && !isOpeningPlaceName(state, n));
  if (state.openingEstablishment?.aloneArrival) return [];
  const fromHook = extractNamesFromHookText(
    state.openingEstablishment?.pickedHook ?? state.openingEstablishment?.pickedHookFallback
  );
  // Never fall back to bible keyNPCs[0..1] (catalog Orel / Sera on an unnamed hook).
  // Pins after attach come from the minted opening cast.
  const merged = [...fromHook];
  const out: string[] = [];
  const bibleId = state.campaignBibleId ?? bible?.id;
  for (const n of merged) {
    if (isChromePersonToken(n) || isNonPersonNameToken(n) || isOpeningPlaceName(state, n) || isTitlePiece(n, state)) continue;
    if (!canHarvestAsNamedPerson(n, bibleId, npcRecordNames(state))) continue;
    if (!out.some((x) => x.toLowerCase() === n.toLowerCase())) out.push(n);
    if (out.length >= 2) break;
  }
  return out;
}

/** Stamp pinned names on openingEstablishment + ensure sceneFacts.present. */
export function ensureOpeningNpcPinned(
  state: GameState,
  bible?: CampaignBible | null
): GameState {
  if (state.openingEstablishment?.aloneArrival) return state;
  if ((state.turn ?? 0) > OPENING_PIN_TURN_CAP) return state;

  const pinned = resolveOpeningPinnedNames(state, bible);
  const est = state.openingEstablishment;
  const dropped = (est?.pinnedNpcNames ?? []).filter((n) => !pinned.some((p) => p.toLowerCase() === n.toLowerCase()));
  if (!pinned.length && !dropped.length) return state;

  const pinnedAt = est?.pinnedAt ?? state.currentLocation;
  const present = (state.sceneFacts?.present ?? []).filter(
    (p) => !dropped.some((d) => d.toLowerCase() === p.toLowerCase())
  );
  let changed = present.length !== (state.sceneFacts?.present ?? []).length;
  for (const n of pinned) {
    if (isChromePersonToken(n)) continue;
    if (!pinIsHere(state, n, pinnedAt)) continue;
    if (!present.some((p) => p.toLowerCase() === n.toLowerCase())) {
      present.push(n);
      changed = true;
    }
  }

  const needStamp =
    dropped.length > 0 ||
    !est?.pinnedNpcNames?.length ||
    (!!pinnedAt && est?.pinnedAt !== pinnedAt) ||
    pinned.some((n) => !(est.pinnedNpcNames ?? []).some((p) => p.toLowerCase() === n.toLowerCase()));

  if (!changed && !needStamp) return state;

  const stamped = {
    ...state,
    openingEstablishment: est
      ? { ...est, pinnedNpcNames: pinned, ...(pinnedAt ? { pinnedAt } : {}) }
      : {
          pending: [],
          answers: {},
          complete: true,
          pinnedNpcNames: pinned,
          ...(pinnedAt ? { pinnedAt } : {}),
        },
  };
  return changed ? applyPresenceFacts(stamped, { present }) : stamped;
}

export function formatOpeningPinMandate(state: GameState): string | null {
  const pinned = pinsHere(state);
  if (!pinned.length) return null;
  if ((state.turn ?? 0) > OPENING_PIN_TURN_CAP) return null;
  if (state.openingEstablishment?.aloneArrival) return null;
  return `OPENING PIN (BINDING): ${pinned.join(', ')} remain present and consequential this beat — do not forget, replace with stranger/kit nouns, or soft-reset the opening offer.`;
}
