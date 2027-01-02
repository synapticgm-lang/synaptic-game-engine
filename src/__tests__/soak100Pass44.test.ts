import { readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { createDefaultSettings, createInitialState } from '../game/defaults';
import { buildCompletedEventPacket } from '../game/completedEventPacket';
import { resolveClaimedWork, resolveObjectClaim, workEventOf } from '../game/claimedWork';
import { decidePublication } from '../game/publishScene';
import { renderEmergencyScene } from '../game/scenePlan';
import { sealSettledTurn } from '../game/turnPrimaryEvent';
import { parsePlayerIntent } from '../game/intentParser';
import { resolveTurnHeadless } from '../game/resolveTurn';
import { runWriterTurnWithFightRetry } from '../game/writerTurn';
import { resetWriterQueue, writerQueue } from './replayBank/writerQueue';
import type { EngineMode, GameState, Item } from '../game/types';

vi.mock('../game/aiService', async (orig) => (await import('./replayBank/writerQueue')).mockAiService(await orig()));

function scene(mode: EngineMode, turn: number, place: string, present: string[], over: Partial<GameState> = {}): GameState {
  const base = createInitialState('Jax', mode, undefined, `pass44-${mode}`) as GameState;
  return {
    ...base,
    engineMode: mode,
    currentLocation: place,
    turn,
    character: { ...base.character, name: 'Jax' },
    openingEstablishment: { pending: [], answers: {}, complete: true, sceneWritten: true },
    places: [{ id: 'p', name: place, description: 'A plain place.', kind: 'town' }],
    sceneFacts: { crowd: 'sparse', noise: 'quiet', present, props: [], lastBeat: '', updatedTurn: turn },
    npcMemories: present.map((name) => ({ npcId: name.toLowerCase().replace(/ /g, '-'), npcName: name, disposition: 'neutral', facts: [], lastSeenTurn: turn, location: place, met: true })),
    ...over,
  } as unknown as GameState;
}

function knife(name = 'iron knife'): Item {
  return { id: 'k1', name, quantity: 1, rarity: 'Common', itemType: 'weapon' };
}

async function publish(state: GameState, line: string, first: string, second = first) {
  const packet = buildCompletedEventPacket(state, line, { typed: true });
  const settled = { ...state, completedEvent: packet };
  const check = { state: settled, playerInput: line, intent: parsePlayerIntent(line, settled), engineFact: packet.engineResult ?? line, previousGm: '' };
  return runWriterTurnWithFightRetry({ firstRaw: first, packet, check, rewrite: async () => second });
}

describe('Pass 44 — accepted prose is published unchanged', () => {
  beforeAll(() => {
    const store = new Map<string, string>();
    const localStorage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k), clear: () => store.clear(), key: () => null, length: 0 };
    Object.assign(globalThis, { localStorage, window: { localStorage } });
  });

  it('keeps a valid scene exactly as rendered', async () => {
    const hall = scene('rpg', 12, 'Ash Hall', ['Kellan Hart']);
    const draft = 'Kellan Hart looked up from the bench. "The hall stays open until dusk, Jax."';
    const turn = await publish(hall, 'Talk to Kellan Hart', draft);
    expect(turn.outcome).toBe('accepted');
    expect(turn.prose).toContain('The hall stays open until dusk, Jax.');
    expect(turn.prose).toContain('Kellan Hart');
  });

  it('does not cut a flee sentence or a toll demand', async () => {
    const road = scene('dnd', 57, 'On the road between places', ['the scavengers']);
    const fled = 'Jax fled from the scavengers and kept the ditch between them.';
    const turn = await publish(road, 'Flee', fled, fled);
    expect(turn.prose).toContain('Jax fled from the scavengers');
    const toll = 'The biggest one stepped in and said, "Ten coin to walk this road." His friends spread out.';
    const kept = await publish(scene('litrpg', 43, 'On the road between places', ['the thugs']), 'Look around', toll, toll);
    expect(kept.prose).toContain('Ten coin to walk this road.');
  });

  it('keeps a System readout out of mid-sentence cuts', async () => {
    const lit = scene('litrpg', 56, 'Spire Gate Plaza', []);
    const draft = 'Jax opened the panel and read the quiet square.';
    const turn = await publish(lit, 'Check Status', draft, draft);
    expect(turn.prose).toContain('Jax opened the panel and read the quiet square.');
    expect(turn.prose).not.toMatch(/Jax fled from\./);
    expect(turn.prose).not.toMatch(/quiet square\s*[^.!?\s]/);
  });

  it('keeps the T54 toll demand and the T78 and T81 System sentences intact', async () => {
    const toll = 'The guard lifted a hand. "Two coin, or you turn back." The gate stayed shut.';
    const kept = await publish(scene('litrpg', 54, 'On the road between places', ['the guard']), 'Look around', toll, toll);
    expect(kept.prose).toContain('Two coin, or you turn back.');
    const level = 'Jax read the pane. Level 2 sat under the name, and the square stayed quiet.';
    const t78 = await publish(scene('litrpg', 78, 'Spire Gate Plaza', []), 'Check Status', level, level);
    expect(t78.prose).toContain('Level 2 sat under the name, and the square stayed quiet.');
    const xp = 'The pane showed 46 XP. Jax closed it and looked back at the gate.';
    const t81 = await publish(scene('litrpg', 81, 'Spire Gate Plaza', []), 'Check Status', xp, xp);
    expect(t81.prose).toContain('The pane showed 46 XP.');
    expect(t81.prose).toContain('Jax closed it and looked back at the gate.');
  });
});

describe('Pass 44 — settlement decides objects, work, and social answers', () => {
  beforeAll(() => {
    const store = new Map<string, string>();
    const localStorage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k), clear: () => store.clear(), key: () => null, length: 0 };
    Object.assign(globalThis, { localStorage, window: { localStorage } });
  });

  it('T64 resolves an unowned knife as missing before writing', () => {
    const hall = scene('rpg', 64, 'Ash Hall', ['Lisle Moss']);
    const claim = resolveClaimedWork(hall, 'I offer to sell Lisle Moss the knife I forged.');
    expect(claim.claimed).toBe(true);
    expect(claim.available).toBe(false);
    expect(resolveObjectClaim(hall, 'I offer to sell Lisle Moss the knife I forged.').status).toBe('missing');
  });

  it('T59 failed craft is not logged as done and is not credited as work', () => {
    const hall = scene('rpg', 59, 'Ash Hall', ['Kellan Hart'], {
      craftAttempt: { turn: 59, succeeded: false, source: 'craft', itemName: 'iron knife blade' },
    });
    const record = sealSettledTurn(hall, 'I forge an iron knife blade.');
    expect(record.craft?.succeeded).toBe(false);
    expect(record.craft?.performed).toBe(false);
    expect(record.fact).toMatch(/No iron knife blade was forged|no forge/i);
    expect(workEventOf(hall)?.outcome).toBe('blocked');
  });

  it('T59 live system log does not mark a failed craft done', async () => {
    resetWriterQueue();
    writerQueue.text = 'Jax set the cold iron down. No iron knife blade was forged.';
    const hall = scene('rpg', 59, 'Ash Hall', ['Kellan Hart'], {
      campaignBibleId: 'embercourt-oath',
      places: [{ id: 'ash-hall', name: 'Ash Hall', description: 'A cold hall with no forge.', kind: 'town' }],
    });
    const next = await resolveTurnHeadless(hall, createDefaultSettings(), 'I forge an iron knife blade.', { dryRun: false, typed: true });
    const gm = [...(next.log ?? [])].reverse().find((row) => row.role === 'gm');
    const log = (gm?.systemLog ?? []).join('\n');
    expect(log).not.toMatch(/(?<!not )done: craft iron knife blade/i);
    expect(log).toMatch(/not done: craft iron knife blade|not forged/i);
    expect(gm?.content ?? '').not.toMatch(/turned the iron knife blade/i);
    expect(next.turn).toBe(60);
  });

  it('a successful persuasion settles a concession', () => {
    const inn = scene('dnd', 34, 'Greyhollow Inn', ['Hale Jessop'], {
      lastCheckResult: { label: 'Persuasion', d20s: [16], kept: 16, advState: 'normal', mods: [], total: 16, dc: 10, outcome: 'success' },
    });
    const record = sealSettledTurn(inn, 'Persuade Hale Jessop to let me pass.');
    expect(record.speech?.answers?.[0]?.kind).toBe('accepts');
    expect(record.speech?.answers?.[0]?.fact).toMatch(/agreed/i);
  });

  it('a failed persuasion settles a refusal', () => {
    const inn = scene('dnd', 35, 'Greyhollow Inn', ['Hale Jessop'], {
      lastCheckResult: { label: 'Persuasion', d20s: [4], kept: 4, advState: 'normal', mods: [], total: 4, dc: 15, outcome: 'failure' },
    });
    const record = sealSettledTurn(inn, 'Persuade Hale Jessop to let me pass.');
    expect(record.speech?.answers?.[0]?.kind).toBe('refuses');
  });
});

describe('Pass 44 — missing objects and failed work stay off the page', () => {
  it.each([
    ['T64', 'I offer to sell Lisle Moss the knife I forged.', 'Lisle Moss turned the knife over and named a price.'],
    ['T59', 'I forge an iron knife blade.', 'Jax turned the iron knife blade over in their hands.'],
    ['T69', 'I repair the dented shield.', 'The dented shield shone after the repair.'],
    ['T94', 'Ask Col Elder what smithing skill I have.', 'Col Elder said, "Fine work, Jax. I can see the hours in that blade."'],
    ['T99', 'Show Col Elder the forge work.', 'Col Elder judged the finished work and nodded.'],
  ])('%s rejects a draft that treats missing work as real', async (_id, line, draft) => {
    const hall = scene('rpg', 64, 'Ash Hall', ['Lisle Moss', 'Kellan Hart', 'Col Elder'], {
      craftAttempt: { turn: 64, succeeded: false, source: 'craft', itemName: 'iron knife blade' },
    });
    const turn = await publish(hall, line, draft, draft);
    expect(turn.prose).not.toMatch(/turned the knife|turned the iron knife blade|shone after the repair|Fine work|judged the finished work/);
    expect(turn.prose).not.toMatch(/I am listening/);
    expect(turn.prose).not.toMatch(/said, "the open road\."/);
  });

  it('T84 emergency speech is not a memory fragment', () => {
    const road = scene('dnd', 84, 'On the road between places', ['Liora Dale']);
    const packet = buildCompletedEventPacket(road, 'Talk to Liora Dale', { typed: true });
    const page = renderEmergencyScene(packet.scenePlan!, packet.settledTurn);
    expect(page).not.toMatch(/said, "the open road\."/);
    expect(page).not.toMatch(/I am listening/);
    expect(page.length).toBeGreaterThan(12);
  });

  it('T65 keeps a complete quote when the draft is valid', async () => {
    const hall = scene('dnd', 65, 'Ash Hall', ['Lisle Moss']);
    const draft = 'Lisle Moss set the cup down. "Bring the shield when you have it, Jax."';
    const turn = await publish(hall, 'Talk to Lisle Moss', draft);
    expect(turn.prose).toContain('"Bring the shield when you have it, Jax."');
  });
});

describe('Pass 44 — positive controls', () => {
  it('a genuinely crafted knife may be handled', async () => {
    const hall = scene('rpg', 20, 'Ash Hall', ['Kellan Hart'], {
      inventory: [knife('iron knife blade')],
      craftAttempt: { turn: 20, succeeded: true, source: 'craft', itemName: 'iron knife blade' },
    });
    expect(resolveObjectClaim(hall, 'Show Kellan Hart the iron knife blade.').status).toBe('available');
    const draft = 'Kellan Hart said, "The edge is true, Jax." Jax held the iron knife blade out.';
    const turn = await publish(hall, 'Show Kellan Hart the iron knife blade.', draft);
    expect(turn.prose).toContain('iron knife blade');
  });

  it('a purchased knife may be sold', () => {
    const hall = scene('rpg', 21, 'Ash Hall', ['Lisle Moss'], { inventory: [knife('iron knife')] });
    expect(resolveObjectClaim(hall, 'I offer to sell Lisle Moss the iron knife.').status).toBe('available');
  });

  it('a crafted knife that was sold is no longer available', () => {
    const hall = scene('rpg', 22, 'Ash Hall', ['Lisle Moss'], {
      inventory: [],
      craftAttempt: { turn: 18, succeeded: true, source: 'craft', itemName: 'iron knife' },
    });
    expect(resolveObjectClaim(hall, 'I offer to sell Lisle Moss the iron knife.').status).toBe('missing');
  });

  it('witnessed labour without production is not a finished piece', () => {
    const hall = scene('rpg', 23, 'Ash Hall', ['Col Elder'], {
      craftAttempt: { turn: 23, succeeded: false, source: 'craft', itemName: 'iron knife' },
    });
    expect(workEventOf(hall)?.outcome).toBe('blocked');
    expect(workEventOf(hall)?.witnessedBy).toContain('Col Elder');
  });

  it('a truthful denial and conditional forge advice still publish', async () => {
    const hall = scene('rpg', 69, 'Ash Hall', ['Lisle Moss']);
    const denial = 'Lisle Moss said, "There is no forge here, Jax. I cannot judge a blade you do not have."';
    const advice = 'Lisle Moss said, "If you find a forge, bring the shield then."';
    expect((await publish(hall, 'I repair the dented shield.', denial)).prose).toContain('no forge here');
    expect((await publish(hall, 'Ask Lisle Moss about the shield.', advice)).prose).toContain('If you find a forge');
  });
});

describe('Pass 44 — architectural invariants', () => {
  it('publishes an accepted candidate unchanged', async () => {
    const hall = scene('rpg', 8, 'Ash Hall', ['Kellan Hart']);
    const packet = buildCompletedEventPacket(hall, 'Look around', { typed: true });
    const page = 'The hall stayed quiet, and Kellan Hart kept to the bench.';
    const decision = decidePublication({ ...hall, completedEvent: packet }, packet, page);
    expect(decision.status).toBe('publish');
    if (decision.status === 'publish') expect(decision.prose).toBe(page);
    const turn = await publish(hall, 'Look around', page, page);
    expect(turn.outcome).toBe('accepted');
    expect(turn.prose).toBe(page);
  });

  it('seals the same action to the same record', () => {
    const hall = scene('rpg', 9, 'Ash Hall', ['Kellan Hart']);
    const first = sealSettledTurn(hall, 'Look around');
    const second = sealSettledTurn(hall, 'Look around');
    expect(second).toEqual(first);
  });

  it('settles a turn once even when both writer drafts fail', async () => {
    resetWriterQueue();
    writerQueue.text = '';
    writerQueue.repairText = '';
    const hall = scene('rpg', 9, 'Ash Hall', ['Kellan Hart'], { gold: 7 });
    const next = await resolveTurnHeadless(hall, createDefaultSettings(), 'Look around', { dryRun: false, typed: true });
    expect(next.turn).toBe(10);
    expect(next.gold).toBe(7);
    expect(next.inventory).toEqual(hall.inventory);
    const gm = [...(next.log ?? [])].reverse().find((row) => row.role === 'gm')?.content ?? '';
    expect(gm.length).toBeGreaterThan(12);
    expect(gm).not.toMatch(/I am listening|said, "the open road\."/);
  });

  it('keeps client and edge publication modules in parity', () => {
    for (const file of ['claimedWork.ts', 'scenePlan.ts', 'turnPrimaryEvent.ts']) {
      const norm = (text: string) => text.replace(/from '\.\/([^']+)\.ts'/g, "from './$1'").replace(/\r\n/g, '\n');
      const client = norm(readFileSync(`src/game/${file}`, 'utf8'));
      const edge = norm(readFileSync(`supabase/functions/_shared/gm/${file}`, 'utf8'));
      expect(edge).toBe(client);
    }
    const edgePacket = readFileSync('supabase/functions/_shared/gm/completedEventPacket.ts', 'utf8');
    expect(edgePacket).toContain('scenePlan: buildScenePlan');
  });
});
