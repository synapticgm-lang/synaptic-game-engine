/**
 * Pass 36 — token-prose bind, inventory readout, and remaining composition faults.
 * Offline only — no OpenRouter calls.
 */
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { createInitialState } from '../game/defaults';
import { clampSystemHousing } from '../game/systemHousing';
import { buildCompletedEventPacket, polishStoryJoins } from '../game/completedEventPacket';
import { composeSettledPage, sealSettledTurn } from '../game/turnPrimaryEvent';
import { engineOwnedWriterPage } from '../game/talkEnvelope';
import { renderWriterDraft, finalizeWriterPage, validateWriterDraft } from '../game/writerTurn';
import { parsePlayerIntent } from '../game/intentParser';
import { addItem, stackUnequippedDuplicates } from '../game/inventory';
import { enableAutoplayTestLab } from '../game/testLab';
import { setActiveSubscriptionTier } from '../game/subscriptionTiers';
import { applyTabletopSheet, resolveSheet } from '../game/tabletop/characterBuild';
import { DEFAULT_HOUSE_RULES } from '../game/rules/houseRules';
import type { GameState, Item } from '../game/types';

vi.mock('../game/aiService', async (orig) => (await import('./replayBank/writerQueue')).mockAiService(await orig()));

function installNodeShims(): void {
  const g = globalThis as unknown as { localStorage?: Storage; window?: { localStorage: Storage } };
  if (g.localStorage) return;
  const store = new Map<string, string>();
  const ls = {
    getItem: (k: string) => (store.has(k) ? store.get(k)! : null),
    setItem: (k: string, v: string) => void store.set(k, String(v)),
    removeItem: (k: string) => void store.delete(k),
    clear: () => store.clear(),
    key: (i: number) => [...store.keys()][i] ?? null,
    get length() {
      return store.size;
    },
  } as Storage;
  g.localStorage = ls;
  if (!g.window) g.window = { localStorage: ls };
}

function rpgHall(seed: string, turn: number, over: Partial<GameState> = {}): GameState {
  const base = createInitialState('Jax', 'rpg', undefined, seed) as GameState;
  return {
    ...base,
    engineMode: 'rpg',
    campaignBibleId: 'embercourt-oath',
    currentLocation: 'Ash Hall',
    turn,
    gold: 0,
    character: { ...base.character, name: 'Jax' },
    openingEstablishment: { pending: [], answers: {}, complete: true, sceneWritten: true },
    places: [
      { id: 'ash-hall', name: 'Ash Hall', description: 'A cold hall with no forge.', kind: 'town' },
      { id: 'village-smithy', name: 'Village smithy', description: 'A working forge and anvil.', kind: 'town' },
    ],
    sceneFacts: {
      crowd: 'sparse',
      noise: 'quiet',
      present: ['Lisle Moss', 'Sefa Coyne', 'Kellan Hart', 'Rhea Fenwick', 'Col Elder', 'Zora Quill', 'Nessa Crow', 'Merek Sallow', 'Faye Hart', 'Sorrel Coyne'],
      props: [],
      lastBeat: '',
      updatedTurn: turn,
    },
    npcMemories: [
      { npcId: 'lisle-moss', npcName: 'Lisle Moss', disposition: 'unknown', facts: ['Lisle lives in the east house by the smithy.'], lastSeenTurn: turn, location: 'Ash Hall', met: true },
      { npcId: 'sefa-coyne', npcName: 'Sefa Coyne', disposition: 'neutral', facts: ['Iron costs 4 coin. Coal costs 2 coin.'], lastSeenTurn: turn, location: 'Ash Hall', met: true },
      { npcId: 'kellan-hart', npcName: 'Kellan Hart', disposition: 'neutral', facts: ['Kellan can take a delivery to the mill.'], lastSeenTurn: turn, location: 'Ash Hall', met: true },
      { npcId: 'rhea-fenwick', npcName: 'Rhea Fenwick', disposition: 'neutral', facts: ['Iron costs 4 coin. Coal costs 2 coin.'], lastSeenTurn: turn, location: 'Ash Hall', met: true },
      { npcId: 'col-elder', npcName: 'Col Elder', disposition: 'neutral', facts: ['Col keeps the hall stores.'], lastSeenTurn: turn, location: 'Ash Hall', met: true },
      { npcId: 'zora-quill', npcName: 'Zora Quill', disposition: 'friendly', facts: [], lastSeenTurn: turn, location: 'Ash Hall', met: true, aliases: ['Underhill'] },
      { npcId: 'nessa-crow', npcName: 'Nessa Crow', disposition: 'neutral', facts: [], lastSeenTurn: turn, location: 'Ash Hall', met: true },
      { npcId: 'merek-sallow', npcName: 'Merek Sallow', disposition: 'neutral', facts: [], lastSeenTurn: turn, location: 'Ash Hall', met: true },
      { npcId: 'faye-hart', npcName: 'Faye Hart', disposition: 'neutral', facts: [], lastSeenTurn: turn, location: 'Ash Hall', met: true },
      { npcId: 'sorrel-coyne', npcName: 'Sorrel Coyne', disposition: 'neutral', facts: [], lastSeenTurn: turn, location: 'Ash Hall', met: true },
    ],
    inventory: [{ id: 'axe', name: 'Hand Axe', quantity: 1, rarity: 'Common' }],
    ...over,
  } as GameState;
}

function tabletopReady(seed: string, turn: number, over: Partial<GameState> = {}): GameState {
  const s0 = createInitialState(undefined, 'dnd');
  const applied = applyTabletopSheet({
    ...s0,
    seed,
    engineMode: 'dnd',
    turn,
    houseRules: { ...DEFAULT_HOUSE_RULES, choiceCountLimit: 3 },
  }, resolveSheet({
    classId: 'rogue',
    speciesId: 'halfling',
    backgroundId: 'criminal',
    method: 'point-buy',
    baseScores: { STR: 8, DEX: 15, CON: 14, INT: 10, WIS: 12, CHA: 10 },
    kitId: 'A',
    source: 'build',
  }));
  return {
    ...applied,
    companions: [],
    openingEstablishment: { pending: [], answers: {}, complete: true, sceneWritten: true },
    firstFightGateDone: true,
    gold: 0,
    character: { ...applied.character, name: 'Jax', level: 1, hp: 10, maxHp: 10 },
    currentLocation: 'Greyhollow Inn',
    sceneFacts: {
      crowd: 'sparse',
      noise: 'quiet',
      present: ['Hale Jessop', 'Edda Marl', 'Zora Quill', 'Heleda Marr'],
      props: [],
      lastBeat: '',
      updatedTurn: turn,
    },
    npcMemories: [
      { npcId: 'hale-jessop', npcName: 'Hale Jessop', disposition: 'neutral', facts: ['Hale watches the ford at dusk.'], lastSeenTurn: turn, location: 'Greyhollow Inn', met: true },
      { npcId: 'edda-marl', npcName: 'Edda Marl', disposition: 'neutral', facts: ['Edda lives in the mill house.'], lastSeenTurn: turn, location: 'Greyhollow Inn', met: true },
      { npcId: 'zora-quill', npcName: 'Zora Quill', disposition: 'friendly', facts: [], lastSeenTurn: turn, location: 'Greyhollow Inn', met: true, aliases: ['Underhill'] },
      { npcId: 'heleda-marr', npcName: 'Heleda Marr', disposition: 'neutral', facts: [], lastSeenTurn: turn, location: 'Greyhollow Inn', met: true },
    ],
    inventory: [
      { id: 'shortsword', name: 'Shortsword', quantity: 1, rarity: 'Common', itemType: 'weapon', equipped: true },
      { id: 'tunic', name: 'Tunic', quantity: 1, rarity: 'Common' },
      { id: 'draught', name: 'Draught', quantity: 1, rarity: 'Common' },
      { id: 'letter', name: 'Letter', quantity: 1, rarity: 'Common' },
      { id: 'leather', name: 'Leather Armor', quantity: 1, rarity: 'Common' },
      { id: 'crossbow', name: 'Light Crossbow', quantity: 1, rarity: 'Common' },
      { id: 'scimitar', name: 'Scimitar', quantity: 1, rarity: 'Common' },
    ],
    ...over,
  } as GameState;
}

function litrpgReady(seed: string, turn: number, over: Partial<GameState> = {}): GameState {
  const base = createInitialState('Jax', 'litrpg', undefined, seed) as GameState;
  return {
    ...base,
    engineMode: 'litrpg',
    campaignBibleId: 'ascending-spire',
    currentLocation: 'On the road between places',
    turn,
    gold: 0,
    character: { ...base.character, name: 'Jax', level: 2, xp: 46, xpToNext: 187, hp: 18, maxHp: 31, mp: 12, maxMp: 12 },
    inventory: [
      { id: 'starter-weapon', name: 'Worn Iron Shortsword', quantity: 1, rarity: 'Common', itemType: 'weapon', equipped: true },
    ],
    systemHousing: clampSystemHousing({
      housing: 'private_window',
      parts: { level: true, experience: true, health: true, power_pool: true, skills: true } as never,
    }),
    openingEstablishment: { pending: [], answers: {}, complete: true, sceneWritten: true },
    sceneFacts: { crowd: 'none', noise: 'quiet', present: ['Hale Jessop'], props: [], lastBeat: '', updatedTurn: turn },
    npcMemories: [
      { npcId: 'hale-jessop', npcName: 'Hale Jessop', disposition: 'neutral', facts: ['Hale watches the ford at dusk.'], lastSeenTurn: turn, location: 'On the road between places', met: true },
    ],
    activeEncounter: null,
    ...over,
  } as GameState;
}

function draftCheck(state: GameState, playerInput: string) {
  return {
    state: { ...state, completedEvent: state.completedEvent ?? buildCompletedEventPacket(state, playerInput, { typed: true }) },
    playerInput,
    intent: parsePlayerIntent(playerInput, state),
    engineFact: playerInput,
    previousGm: '',
  };
}

beforeAll(() => {
  installNodeShims();
  enableAutoplayTestLab('free');
  setActiveSubscriptionTier('free');
});

describe('Pass 36 — token-prose bind keeps a valid draft', () => {
  it('accepts use speaker and mismatched use on registered ids without returning empty', () => {
    const hall = rpgHall('p36-bind', 4);
    const line = 'Talk to Lisle Moss.';
    const packet = buildCompletedEventPacket(hall, line, { typed: true });
    const lisle = packet.refEnum.find((row) => /Lisle Moss/i.test(row.display));
    const kellan = packet.refEnum.find((row) => /Kellan Hart/i.test(row.display));
    const here = packet.refEnum.find((row) => row.id === 'here');
    expect(lisle && kellan && here).toBeTruthy();
    const raw = JSON.stringify({
      refs: [
        { tok: lisle!.tok, id: lisle!.id, use: 'speaker' },
        { tok: here!.tok, id: here!.id, use: 'place' },
        { tok: kellan!.tok, id: kellan!.id, use: 'place' },
      ],
      lines: [
        { fn: 'place', text: `Ash Hall stayed quiet around @${here!.tok}.` },
        { fn: 'speech', text: `@${lisle!.tok} said, "The east house is still standing."`, speaker_tok: lisle!.tok },
        { fn: 'react', text: `@${kellan!.tok} waited by the tally board.` },
        { fn: 'hook', text: 'The next word stayed with Lisle Moss.' },
      ],
    });
    const rendered = renderWriterDraft(raw, hall, packet);
    expect(rendered.prose.trim().length).toBeGreaterThan(24);
    expect(rendered.prose).toMatch(/Lisle Moss/);
    expect(rendered.prose).toMatch(/east house is still standing/);
    expect(rendered.prose).not.toMatch(/answered in their own voice/);
  });
});

describe('Pass 36 — inventory readout and Longsword stacks', () => {
  it('Tabletop status readout lists looted Leather Armor, Light Crossbow, and Scimitar', () => {
    const table = tabletopReady('p36-bag', 49);
    const look = 'Take stock';
    const sealed = sealSettledTurn(table, look);
    expect(sealed.fact ?? '').toMatch(/Leather Armor/);
    expect(sealed.fact ?? '').toMatch(/Light Crossbow/);
    expect(sealed.fact ?? '').toMatch(/Scimitar/);
    expect(sealed.fact ?? '').toMatch(/Shortsword/);
    const later = sealSettledTurn(tabletopReady('p36-bag-99', 99), look);
    expect(later.fact ?? '').toMatch(/Leather Armor/);
    expect(later.fact ?? '').toMatch(/Light Crossbow/);
    expect(later.fact ?? '').toMatch(/Scimitar/);
  });

  it('LitRPG identical Longsword loot stacks into one entry', () => {
    const first = { id: 'longsword-a', name: 'Longsword', rarity: 'Common', quantity: 1 } as Item;
    const second = { id: 'longsword-b', name: 'Longsword', rarity: 'Common', quantity: 1, itemLevel: 1, itemType: 'weapon' } as Item;
    const stacked = stackUnequippedDuplicates([first, second]);
    expect(stacked.filter((row) => row.name === 'Longsword')).toHaveLength(1);
    expect(stacked.find((row) => row.name === 'Longsword')?.quantity).toBe(2);
    const added = addItem({ ...litrpgReady('p36-stack', 75), inventory: [first] } as GameState, second);
    expect(added.state.inventory.filter((row) => row.name === 'Longsword')).toHaveLength(1);
    expect(added.state.inventory.find((row) => row.name === 'Longsword')?.quantity).toBe(2);
  });
});

describe('Pass 36 — silence, records, craft, grammar, and mediation', () => {
  it('silence beside speech recognises pronouns, surnames, and post-speech denial', () => {
    const hall = rpgHall('p36-silence', 56);
    const nessa = 'Talk to Nessa Crow.';
    const nessaPacket = buildCompletedEventPacket(hall, nessa, { typed: true });
    const pronoun = 'She said nothing. Nessa Crow said, "The mill road is clear."';
    expect(validateWriterDraft(pronoun, draftCheck({ ...hall, completedEvent: nessaPacket }, nessa)).some((issue) => issue.code === 'response' && issue.mandatory)).toBe(true);
    expect(finalizeWriterPage({ ...hall, completedEvent: nessaPacket }, pronoun, nessa)).not.toMatch(/said nothing/i);

    const table = tabletopReady('p36-edda', 76);
    const edda = 'Talk to Edda Marl.';
    const eddaPacket = buildCompletedEventPacket(table, edda, { typed: true });
    const unanswered = 'Edda did not answer at all. Edda said, "The ford is quiet."';
    expect(validateWriterDraft(unanswered, draftCheck({ ...table, completedEvent: eddaPacket }, edda)).some((issue) => issue.mandatory)).toBe(true);
    expect(finalizeWriterPage({ ...table, completedEvent: eddaPacket }, unanswered, edda)).not.toMatch(/did not answer/i);

    const zora = 'Talk to Zora Quill.';
    const zoraPacket = buildCompletedEventPacket(table, zora, { typed: true });
    const surname = 'Underhill did not answer. Zora said, "Ask plainly."';
    expect(finalizeWriterPage({ ...table, completedEvent: zoraPacket }, surname, zora)).not.toMatch(/did not answer/i);

    const heleda = 'Talk to Heleda Marr.';
    const heledaPacket = buildCompletedEventPacket(table, heleda, { typed: true });
    const after = 'Heleda Marr said, "The bench is free." She gave nothing back.';
    expect(finalizeWriterPage({ ...table, completedEvent: heledaPacket }, after, heleda)).not.toMatch(/gave nothing back/i);
  });

  it('record facts stay out of quoted speech and published disposition', () => {
    const lit = litrpgReady('p36-hale', 99);
    const hale = 'Talk to Hale Jessop.';
    const halePage = finalizeWriterPage(
      { ...lit, completedEvent: buildCompletedEventPacket(lit, hale, { typed: true }) },
      'Hale Oakley said, "Hale Oakley gave nothing away." The road stayed quiet.',
      hale,
    );
    expect(halePage).not.toMatch(/said,\s*"Hale Oakley gave nothing away/);

    const hall = rpgHall('p36-price', 19);
    const price = 'Ask Rhea Fenwick what iron and coal cost.';
    const sealed = sealSettledTurn(hall, price);
    expect(sealed.speech?.answers?.[0]?.kind).toBe('open');
    expect(sealed.speech?.answers?.[0]?.fact ?? '').not.toMatch(/iron 4, coal 2; together 6 coin/);
    const pricePage = finalizeWriterPage(
      { ...hall, completedEvent: buildCompletedEventPacket(hall, price, { typed: true }) },
      'Rhea Fenwick said, "iron 4, coal 2; together 6 coin."',
      price,
    );
    expect(pricePage).not.toMatch(/"iron 4, coal 2; together 6 coin\."/);

    const look = 'I check what smithing skill I have gained, what I have forged, and how Lisle Moss regards me now.';
    const lookSeal = sealSettledTurn(hall, look);
    expect(lookSeal.fact ?? '').not.toMatch(/regards Jax as/i);
    const lookPage = finalizeWriterPage(
      { ...hall, completedEvent: buildCompletedEventPacket(hall, look, { typed: true }) },
      `${lookSeal.fact ?? ''} Lisle Moss regards Jax as unknown.`,
      look,
    );
    expect(lookPage).not.toMatch(/regards Jax as unknown/i);
  });

  it('craft refusal, loot grammar, token splice, and mediation keep one clean receipt', () => {
    const hall = rpgHall('p36-craft', 69);
    const repair = sealSettledTurn(hall, 'I repair the dented shield.');
    const slots = (repair.pageSlots ?? []).join(' ');
    expect(slots.match(/No dented shield was repaired/gi)?.length ?? 0).toBe(1);
    expect(slots).not.toMatch(/No dented shield was forged/);
    expect(slots).toMatch(/no forge here/i);
    const page = composeSettledPage({ ...hall, completedEvent: buildCompletedEventPacket(hall, 'I repair the dented shield.', { typed: true }) }, slots);
    expect(page.match(/No dented shield was repaired/gi)?.length ?? 0).toBe(1);
    expect(page).not.toMatch(/No dented shield was forged/);

    const lit = litrpgReady('p36-loot', 39);
    const loot = sealSettledTurn(lit, 'I take the cores, coins or gear worth keeping.');
    expect(loot.fact ?? '').toMatch(/found nothing to take/);
    expect(loot.fact ?? '').not.toMatch(/No any |were there to take|was there to take/);

    const spliced = polishStoryJoins(
      { ...lit, inventory: [{ id: 'worn', name: 'Worn Iron Shortsword', quantity: 4, rarity: 'Common' }] },
      'Worn Iron Shortswordü4 over the stair.',
    );
    expect(spliced).not.toMatch(/ü4/);
    expect(spliced).toMatch(/Worn Iron Shortsword/);

    const mediate = sealSettledTurn(hall, 'I mediate between Merek Sallow and the others.');
    expect(mediate.fact ?? '').toMatch(/Merek Sallow/);
    expect(mediate.targets ?? []).toContain('Merek Sallow');
  });

  it('engine-owned open talk never publishes the hollow voice stub', () => {
    const hall = rpgHall('p36-owned', 7);
    const packet = buildCompletedEventPacket(hall, 'Talk to Lisle Moss.', { typed: true });
    const owned = engineOwnedWriterPage(hall, packet);
    expect(owned).toMatch(/Lisle Moss/);
    expect(owned).not.toMatch(/answered in their own voice/);
    const sealed = finalizeWriterPage({ ...hall, completedEvent: packet }, owned, 'Talk to Lisle Moss.');
    expect(sealed).not.toMatch(/answered in their own voice/);
  });
});
