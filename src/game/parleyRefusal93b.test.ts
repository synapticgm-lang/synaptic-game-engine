/**
 * Brief 93b (D-93a, 12 Dec 2026) — RPG salt-road-heist 56001 T10–T11 (5 Dec walk): "Talk your way past the
 * thugs" failed its parley and the same page ran a five-round fight with loot and `corpse:the-thugs`.
 * A failed Talk in a non-round road meeting keeps the meeting open with Talk spent; the next pad offers
 * Face / Pay / Turn back, plus the leader's ordinary "Talk to <leader>" dialogue chip (D-93b). A failed Flee
 * still forces the fight, and a successful Talk still settles it.
 *
 * Seed 56001 on the stub path never reaches the T10 thugs, so the stretch is the live Travel turn with the
 * walk's meeting (Elric Crane and two thugs, wanting a toll) put on it and that stretch's pad stamped.
 */
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { resolveTurnHeadless } from './resolveTurn';
import { ORIGIN_QUICK_START_CHIP } from './rules/rpgOrigin';
import { mulberry32 } from './fatePick';
import { pinDice } from './seededRng';
import { journeyPadChips, roadEncounterLevel } from './travelJourney';
import type { GameState, RoadEncounter } from './types';
import { baseSettings, installNodeShims, newRpg56001 } from '../__tests__/replayBank/rpg56001Walk83v';
import { writerQueue } from '../__tests__/replayBank/writerQueue';

vi.mock('./aiService', async (orig) => (await import('../__tests__/replayBank/writerQueue')).mockAiService(await orig()));

const TALK = 'journey:meeting:thugs:talk';
const FACE = 'journey:meeting:thugs:face';

/** The offered chip's label, as the walk picks it. */
function chipWhere(state: GameState, test: (c: { label: string; actionId: string }) => boolean): string {
  const hit = (state.offeredPad?.chips ?? []).find(test);
  if (!hit) throw new Error(`fixture setup: no chip on pad ${JSON.stringify(state.offeredPad?.chips ?? [])}`);
  return hit.label;
}

/** The live Travel turn out of the waystation, then the walk's T10 meeting on this stretch and its pad. */
async function meetingOnStretch(over: Partial<RoadEncounter> = {}): Promise<GameState> {
  const settings = baseSettings();
  let state = newRpg56001();
  state = await resolveTurnHeadless(state, settings, ORIGIN_QUICK_START_CHIP, { dryRun: false });
  state = await resolveTurnHeadless(state, settings, chipWhere(state, (c) => /^Travel toward /.test(c.label)), { dryRun: false });
  const j = state.journey!;
  expect(j, 'fixture setup: Travel left the waystation').toBeTruthy();
  const encounter: RoadEncounter = {
    kind: 'thugs',
    level: roadEncounterLevel(state, j.areaTier ?? 1),
    stretch: j.legsDone,
    dangerous: false,
    count: 2,
    want: 'a toll for the road',
    name: 'Elric Crane',
    ...over,
  };
  const met: GameState = { ...state, journey: { ...j, encounter } };
  const chips = journeyPadChips(met);
  return { ...met, offeredPad: { turn: met.turn ?? 0, choices: chips.map((c) => c.label), chips } };
}

/** One live turn whose first engine die (the check) is pinned (low = it fails, high = it passes); later dice roll on. */
async function playPinned(state: GameState, actionId: string, die: number): Promise<{ state: GameState; packet: string }> {
  const rest = mulberry32(56001);
  let first = true;
  pinDice(() => (first ? ((first = false), die) : rest()));
  const before = writerQueue.payloads.length;
  const next = await resolveTurnHeadless(state, baseSettings(), chipWhere(state, (c) => c.actionId === actionId), { dryRun: false });
  pinDice(null);
  return { state: next, packet: writerQueue.payloads[before] ?? '' };
}

describe('brief 93b — a failed road-meeting Talk keeps the meeting open (D-93a, D-93b)', () => {
  beforeAll(() => {
    installNodeShims();
  });
  afterEach(() => {
    pinDice(null);
  });

  it('must-fail-first: a failed Talk runs no fight; the meeting stays with Talk spent and Face / Pay / Turn back on the pad', { timeout: 60_000 }, async () => {
    const before = await meetingOnStretch();
    expect(before.offeredPad!.chips!.map((c) => c.actionId)).toContain(TALK);
    const { state, packet } = await playPinned(before, TALK, 0.01);
    expect(state.log.flatMap((e) => e.systemLog ?? []).some((r) => /^Parley check: .+ — failure$/.test(r))).toBe(true);
    expect(packet).toMatch(/^t\d+\s+here\s/m);
    expect(packet, packet).not.toMatch(/\bcorpse:/);
    expect(state.sceneFacts?.lastKill?.turn).not.toBe(state.turn);
    expect(state.activeEncounter ?? null).toBeNull();
    expect(state.gold).toBe(before.gold);
    expect(state.inventory?.length).toBe(before.inventory?.length);
    expect(state.character.hp).toBe(before.character.hp);
    expect(state.character.xp).toBe(before.character.xp);

    const enc = state.journey?.encounter;
    expect(enc?.kind).toBe('thugs');
    expect(enc?.engaged).toBeFalsy();
    expect(enc?.escaped).toBeFalsy();
    expect(enc?.lost).toBeFalsy();
    expect(enc?.talkRefused).toBe(true);

    const chips = state.offeredPad?.chips ?? [];
    const ids = chips.map((c) => c.actionId);
    expect(state.offeredPad?.turn).toBe(state.turn);
    expect(chips.length, JSON.stringify(chips)).toBe(4);
    expect(ids).toContain(FACE);
    expect(ids).toContain('journey:meeting:thugs:toll');
    expect(chips.some((c) => /^Turn back toward /.test(c.label))).toBe(true);
    expect(ids).not.toContain(TALK);
    expect(chips.some((c) => /^Talk your way past /.test(c.label))).toBe(false);
    // D-93b — the fourth seat is the leader's ordinary dialogue chip, not a new meeting chip.
    expect(chips.some((c) => /^person:.+:talk$/.test(c.actionId) && c.label === 'Talk to Elric Crane'), JSON.stringify(chips)).toBe(true);
  });

  it('must-fail-first: after a failed Talk, Talk to Elric Crane is dialogue only (no parley roll, the meeting stays open)', { timeout: 60_000 }, async () => {
    const refused = (await playPinned(await meetingOnStretch(), TALK, 0.01)).state;
    expect(refused.journey?.encounter?.talkRefused).toBe(true);
    pinDice(mulberry32(93));
    const talked = await resolveTurnHeadless(refused, baseSettings(), chipWhere(refused, (c) => /^person:.+:talk$/.test(c.actionId)), { dryRun: false });
    pinDice(null);
    const log = talked.log.slice(refused.log.length).flatMap((e) => e.systemLog ?? []);
    expect(log.some((r) => /^Parley check: /.test(r)), JSON.stringify(log)).toBe(false);
    expect(log.some((r) => /^Fight: /.test(r)), JSON.stringify(log)).toBe(false);
    const enc = talked.journey?.encounter;
    expect(enc?.kind).toBe('thugs');
    expect(enc?.talkRefused).toBe(true);
    expect(enc?.engaged).toBeFalsy();
    expect(enc?.lost).toBeFalsy();
    expect(talked.activeEncounter ?? null).toBeNull();
    expect((talked.offeredPad?.chips ?? []).map((c) => c.actionId)).not.toContain(TALK);
  });

  it('must-fail-first: after a failed Talk, Face the thugs still settles the fight and Talk is never offered again', { timeout: 60_000 }, async () => {
    const refused = (await playPinned(await meetingOnStretch(), TALK, 0.01)).state;
    expect(refused.journey?.encounter?.talkRefused).toBe(true);
    pinDice(mulberry32(93));
    let fought = refused;
    for (let i = 0; i < 12; i++) {
      const face = (fought.offeredPad?.chips ?? []).find((c) => c.actionId === FACE)?.label ?? 'Face the thugs';
      fought = await resolveTurnHeadless(fought, baseSettings(), face, { dryRun: false });
      if (fought.log.flatMap((e) => e.systemLog ?? []).some((r) => /^Fight: (VICTORY|DEFEAT) vs the thugs/.test(r))) break;
    }
    pinDice(null);
    const log = fought.log.flatMap((e) => e.systemLog ?? []);
    expect(log.some((r) => /^Fight: (VICTORY|DEFEAT) vs the thugs/.test(r))).toBe(true);
    // A win leaves the meeting closed on the road. A loss can end the trip and send the player back.
    const meeting = fought.journey?.encounter;
    expect(!meeting || meeting.engaged || meeting.lost).toBe(true);
    expect((fought.offeredPad?.chips ?? []).map((c) => c.actionId)).not.toContain(TALK);
  });

  it('a failed Flee still forces the fight on the same stretch (unchanged)', { timeout: 60_000 }, async () => {
    const before = await meetingOnStretch({ kind: 'undead', name: undefined, want: undefined });
    const slip = 'journey:meeting:undead:slip';
    expect(before.offeredPad!.chips!.map((c) => c.actionId)).toContain(slip);
    let { state } = await playPinned(before, slip, 0.01);
    expect(state.log.flatMap((e) => e.systemLog ?? [])).toContain('Fight: the restless dead forces the fight');
    for (let i = 0; i < 16; i++) {
      if (state.log.flatMap((e) => e.systemLog ?? []).some((r) => /^Fight: (VICTORY|DEFEAT) vs the restless dead/.test(r))) break;
      const attack = (state.offeredPad?.chips ?? []).find((c) => /attack/i.test(c.actionId) || /^Press the attack$/i.test(c.label))?.label ?? 'Press the attack';
      pinDice(mulberry32(93));
      state = await resolveTurnHeadless(state, baseSettings(), attack, { dryRun: false });
      pinDice(null);
    }
    const log = state.log.flatMap((e) => e.systemLog ?? []);
    expect(log).toContain('Fight: the restless dead forces the fight');
    expect(log.some((r) => /^Fight: (VICTORY|DEFEAT) vs the restless dead/.test(r))).toBe(true);
  });

  it('a successful Talk settles the meeting as parleyResolved (unchanged)', { timeout: 60_000 }, async () => {
    const { state } = await playPinned(await meetingOnStretch(), TALK, 0.99);
    expect(state.journey?.encounter?.engaged).toBe(true);
    expect(state.journey?.encounter?.talkRefused).toBeFalsy();
    const log = state.log.flatMap((e) => e.systemLog ?? []);
    expect(log).toContain('Encounter cleared: the thugs (parleyResolved)');
    expect((state.offeredPad?.chips ?? []).map((c) => c.actionId)).not.toContain(TALK);
  });
});
