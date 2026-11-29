/**
 * Brief 26 — speech/quotes carry speaker and quote ids.
 * Recall by quote id; no 85% word-overlap echo filter; unauthorized speech by speaker id.
 */
import { describe, expect, it } from 'vitest';
import { mintQuoteId, quoteIdsInText, recalledSaidLines, ensureSaidQuoteId } from './sceneBlock';
import { stripUnauthorizedNpcSpeech } from './intentParser';
import { stampSpeechQuoteIds } from './writerTurn';
import type { GameState, NpcMemory } from './types';

function mem(name: string, id: string, said: NpcMemory['said']): NpcMemory {
  return {
    npcId: id,
    npcName: name,
    disposition: 'neutral',
    facts: [],
    lastSeenTurn: 1,
    location: 'Hall',
    said,
  };
}

function stateWith(said: NpcMemory): GameState {
  return {
    turn: 12,
    currentLocation: 'Hall',
    npcMemories: [said],
    sceneFacts: { present: [said.npcName] },
  } as GameState;
}

describe('brief 26 quote and speaker ids', () => {
  it('mints stable quote ids and extracts them from player text', () => {
    const id = mintQuoteId('Ilyra Fen', 3, 0);
    expect(id).toBe('q:ilyra-fen:t3:0');
    expect(quoteIdsInText(`Remind me — ${id} — what she said`)).toEqual([id]);
    expect(quoteIdsInText('the March keeps what falls')).toEqual([]);
  });

  it('recalls quotes by id, not first-four-words', () => {
    const quoteId = mintQuoteId('ilyra-fen', 3, 0);
    const line = 'The March keeps what falls into it.';
    const s = stateWith(mem('Ilyra Fen', 'ilyra-fen', [
      { quoteId, topic: 'other', turn: 3, line },
      { quoteId: mintQuoteId('ilyra-fen', 9, 1), topic: 'other', turn: 9, line: 'One newer line about the door.' },
      { quoteId: mintQuoteId('ilyra-fen', 10, 2), topic: 'other', turn: 10, line: 'Two newer line about the lamp.' },
      { quoteId: mintQuoteId('ilyra-fen', 11, 3), topic: 'other', turn: 11, line: 'Three newer line about the stair.' },
    ]));
    expect(recalledSaidLines(s, 'the March keeps what falls into it')).toEqual([]);
    const hit = recalledSaidLines(s, `What about ${quoteId}?`);
    expect(hit).toHaveLength(1);
    expect(hit[0]).toContain(quoteId);
    expect(hit[0]).toContain(line);
  });

  it('ensureSaidQuoteId fills legacy rows without inventing a second store', () => {
    const filled = ensureSaidQuoteId({ topic: 'other', turn: 4, line: 'Hold the lamp.' }, 'sefa', 0);
    expect(filled.quoteId).toBe('q:sefa:t4:0');
    expect(ensureSaidQuoteId({ ...filled, quoteId: 'q:kept:t1:0' }, 'sefa', 9).quoteId).toBe('q:kept:t1:0');
  });

  it('stamps quote ids onto typed speech beats', () => {
    const speech = stampSpeechQuoteIds(
      [{ speakerId: 'extra:osric', speaker: 'Osric Coyne', words: 'Back again.' }],
      7,
    );
    expect(speech?.[0]?.quoteId).toBe('q:extra-osric:t7:0');
  });

  it('unauthorized speech drops absent speakers by id; no word-overlap echo filter', () => {
    const present = [{ id: 'brannoc', name: 'Brannoc Tew' }];
    const seated = stripUnauthorizedNpcSpeech(
      'Brannoc said, "Ask what they want from me." He waited.',
      'Ask what they want from me',
      'Jax',
      '',
      present,
    );
    // Seated speaker keeps the line — content echo is not a drop reason.
    expect(seated).toContain('Ask what they want from me');

    const ghost = stripUnauthorizedNpcSpeech(
      'Orel Vane said, "The rite is closed." He waited.',
      'Look around',
      'Jax',
      'No one present to answer (empty scene).',
      present,
    );
    expect(ghost).not.toMatch(/Orel Vane said/i);
  });
});
