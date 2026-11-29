/**
 * Brief 20 — look, wait, rest, refuse and plain travel never roll.
 * Risk comes from IntentKind (action id), not wording. No DC 15 fall-through.
 */
import { describe, expect, it } from 'vitest';
import { createInitialState } from './defaults';
import { checkForAction, resolveCheckContext, runPlayerCheck } from './checkMath';
import { parsePlayerIntent, type IntentKind } from './intentParser';
import type { EngineMode, GameState } from './types';

function state(mode: EngineMode): GameState {
  return createInitialState('Jax', mode);
}

const PLAIN: Array<{ text: string; kind: IntentKind }> = [
  { text: 'Look around', kind: 'observe' },
  { text: 'Wait', kind: 'observe' },
  { text: 'Wait and watch', kind: 'observe' },
  { text: 'Rest', kind: 'rest' },
  { text: 'I refuse', kind: 'refuse' },
  { text: 'Walk on', kind: 'move' },
  { text: 'Travel toward Lowmarket', kind: 'move' },
];

describe('brief 20 plain actions never roll', () => {
  for (const mode of ['dnd', 'litrpg', 'rpg'] as const) {
    it(`${mode}: look / wait / rest / refuse / plain travel skip the roll`, () => {
      const s = state(mode);
      for (const row of PLAIN) {
        const intent = parsePlayerIntent(row.text, s);
        expect(intent.kind).toBe(row.kind);
        const ctx = resolveCheckContext(s, intent, row.text);
        expect(ctx.autoSucceed || ctx.dc <= 0).toBe(true);
        expect(ctx.label).not.toBe('General check');
        const check = runPlayerCheck(s, intent, row.text);
        expect(check.skippedRoll).toBe(true);
        expect(checkForAction(s, intent, row.text)).toBeNull();
      }
    });

    it(`${mode}: risky actions still call for a check`, () => {
      const s = state(mode);
      const persuade = runPlayerCheck(s, parsePlayerIntent('Persuade the guard', s), 'Persuade the guard');
      expect(persuade.skippedRoll).not.toBe(true);
      expect(persuade.dc).toBeGreaterThan(0);

      const climb = runPlayerCheck(s, parsePlayerIntent('Climb the wall', s), 'Climb the wall');
      expect(climb.skippedRoll).not.toBe(true);
      expect(climb.dc).toBeGreaterThan(0);

      const search = runPlayerCheck(s, parsePlayerIntent('Search the rubble', s), 'Search the rubble');
      expect(search.skippedRoll).not.toBe(true);
      expect(search.dc).toBeGreaterThan(0);
    });
  }

  it('plain free-text other does not fall through to a DC 15 General check', () => {
    const s = state('litrpg');
    const intent = { kind: 'other' as const, label: 'Free action', targets: [] };
    const ctx = resolveCheckContext(s, intent, 'I stretch and stay put');
    expect(ctx.autoSucceed || ctx.dc <= 0).toBe(true);
    expect(ctx.dc).not.toBe(15);
    expect(runPlayerCheck(s, intent, 'I stretch and stay put').skippedRoll).toBe(true);
  });

  it('IntentKind plain kinds skip the roll; attack / search still roll', () => {
    const s = state('litrpg');
    expect(runPlayerCheck(s, { kind: 'observe', label: 'Look', targets: [] }, 'Look around').skippedRoll).toBe(true);
    expect(runPlayerCheck(s, { kind: 'rest', label: 'Rest', targets: [] }, 'Rest').skippedRoll).toBe(true);
    expect(runPlayerCheck(s, { kind: 'refuse', label: 'Refuse', targets: [] }, 'I refuse').skippedRoll).toBe(true);
    expect(runPlayerCheck(s, { kind: 'attack', label: 'Attack', targets: [] }, 'Attack the guard').skippedRoll).not.toBe(true);
    expect(runPlayerCheck(s, { kind: 'search', label: 'Search', targets: [] }, 'Search the rubble').skippedRoll).not.toBe(true);
  });

  it('hold the door is not wait/observe', () => {
    const s = state('litrpg');
    expect(parsePlayerIntent('Hold the door', s).kind).not.toBe('observe');
  });
});

