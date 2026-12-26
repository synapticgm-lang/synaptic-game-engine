/**
 * 23 Dec prose review: writer prompt + offline guards for NPC stance, scene awareness,
 * and turn-to-turn continuity. Offline only — no OpenRouter calls.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { createInitialState } from './defaults';
import { assembleWriterSystemPrompt } from './masterPrompt';
import { applyProseWarden, scrubInventedTensionChange } from './proseWarden';
import { detectSceneContradiction } from './sceneFacts';
import { OPENROUTER_DEEPSEEK_V41_FLASH, modelLicence } from './modelIds';
import type { SceneFacts, Settings } from './types';

const settings = { contentMode: 'adult', perspective: 'second-person' } as Settings;
const ROOT = resolve(__dirname, '../..');

function livePrompt(): string {
  return assembleWriterSystemPrompt(createInitialState('The Summoned Pact', 'litrpg'), settings);
}

function facts(partial: Partial<SceneFacts>): SceneFacts {
  return {
    crowd: 'none',
    noise: 'unknown',
    present: [],
    props: [],
    lastBeat: '',
    updatedTurn: 3,
    ...partial,
  };
}

describe('23 Dec writer pin and licence', () => {
  it('pins the MIT 1214 checkpoint and keeps deepseek-chat quarantined', () => {
    expect(OPENROUTER_DEEPSEEK_V41_FLASH).toBe('deepseek/deepseek-v4.1-flash-1214');
    expect(modelLicence('deepseek/deepseek-v4.1-flash-1214')).toEqual({ licence: 'MIT', trainable: true });
    expect(modelLicence('deepseek/deepseek-chat').trainable).toBe(false);
  });
});

describe('assembled writer prompt: NPC stance and scene awareness', () => {
  it('tells NPCs to keep motives, push back, and hold leverage instead of folding to please the player', () => {
    const prompt = livePrompt();
    expect(prompt).toMatch(/Characters have their own motives/i);
    expect(prompt).toMatch(/refusals meaningful/i);
    expect(prompt).toMatch(/does not make everybody friendly/i);
    expect(prompt).toMatch(/Do not reset the scene/i);
    expect(prompt).toMatch(/remove its tension/i);
  });

  it('requires the writer to react to the room mood, danger, consequences, and the previous turn', () => {
    const prompt = livePrompt();
    expect(prompt).toMatch(/established place/i);
    expect(prompt).toMatch(/danger and consequences/i);
    expect(prompt).toMatch(/recent events/i);
    expect(prompt).toMatch(/Keep the world alive/i);
    expect(prompt).toMatch(/Do not reset the scene/i);
    expect(prompt).toMatch(/Keep threats threatening/i);
  });

  it('client and edge model pins stay identical, and gm-turn still takes the client-built writer prompt', () => {
    const clientIds = readFileSync(resolve(ROOT, 'src/game/modelIds.ts'), 'utf8');
    const edgeIds = readFileSync(resolve(ROOT, 'supabase/functions/_shared/gm/modelIds.ts'), 'utf8');
    expect(clientIds).toContain("export const OPENROUTER_DEEPSEEK_V41_FLASH = 'deepseek/deepseek-v4.1-flash-1214'");
    expect(edgeIds).toContain("export const OPENROUTER_DEEPSEEK_V41_FLASH = 'deepseek/deepseek-v4.1-flash-1214'");
    const gmTurn = readFileSync(resolve(ROOT, 'supabase/functions/gm-turn/index.ts'), 'utf8');
    expect(gmTurn).toMatch(/writerRequest is required/);
    expect(gmTurn).toMatch(/systemPrompt = writerRequest\.systemPrompt/);
    expect(gmTurn).not.toMatch(/assembleWriterSystemPrompt/);
  });
});

describe('offline prose guards: scene-state continuity and tension', () => {
  it('scrubs a calm reset while combat or danger is still live', () => {
    const raw = 'The danger fades. Calm settles over the hall. You relax.';
    const cleaned = scrubInventedTensionChange(raw, 'combat', 'combat');
    expect(cleaned.toLowerCase()).not.toMatch(/danger fades/);
    expect(cleaned.toLowerCase()).not.toMatch(/calm settles/);
    expect(applyProseWarden(raw, { currentTension: 'danger', previousTension: 'danger' }).toLowerCase()).not.toMatch(
      /you relax/
    );
  });

  it('flags prose that ignores live danger and resets the room to safety', () => {
    const prev = facts({
      tension: 'combat',
      lastBeat: 'The levy spear is already at your ribs.',
    });
    expect(detectSceneContradiction(prev, 'Everyone smiles. The danger is gone and the room is safe now.')).toMatch(
      /danger|threat|tension/i
    );
    expect(detectSceneContradiction(prev, 'The spear stays at your ribs. The levy does not lower it.')).toBeNull();
  });

  it('does not flag a calm claim after the engine actually dropped the tension', () => {
    const prev = facts({ tension: 'calm', lastBeat: 'The levy lowers the spear and steps back.' });
    expect(detectSceneContradiction(prev, 'Calm settles. The hall is quiet.')).toBeNull();
  });
});
