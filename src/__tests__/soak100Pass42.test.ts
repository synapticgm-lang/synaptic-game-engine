import { describe, expect, it } from 'vitest';
import { createInitialState } from '../game/defaults';
import { buildCompletedEventPacket } from '../game/completedEventPacket';
import { proseClaimsUngroundedWork } from '../game/claimedWork';
import { runWriterTurnWithFightRetry } from '../game/writerTurn';
import { parsePlayerIntent } from '../game/intentParser';
import type { EngineMode, GameState } from '../game/types';

function scene(mode: EngineMode, turn: number, place: string, present: string[], weather?: string): GameState {
  const base = createInitialState('Jax', mode, undefined, `pass42-${mode}`) as GameState;
  return {
    ...base,
    engineMode: mode,
    currentLocation: place,
    turn,
    character: { ...base.character, name: 'Jax' },
    openingEstablishment: { pending: [], answers: {}, complete: true, sceneWritten: true },
    places: [{ id: 'p', name: place, description: 'A plain place.', kind: 'town' }],
    sceneFacts: { crowd: 'sparse', noise: 'quiet', present, props: [], lastBeat: '', updatedTurn: turn, ...(weather ? { weather, indoor: false } : {}) },
    npcMemories: present.map((name) => ({ npcId: name.toLowerCase().replace(/ /g, '-'), npcName: name, disposition: 'neutral', facts: [], lastSeenTurn: turn, location: place, met: true })),
  } as unknown as GameState;
}

const META = 'Keep only what the scene already established, nothing more.';

async function publish(state: GameState, line: string, first: string, second: string) {
  const packet = buildCompletedEventPacket(state, line, { typed: true });
  const settled = { ...state, completedEvent: packet };
  const check = { state: settled, playerInput: line, intent: parsePlayerIntent(line, settled), engineFact: packet.engineResult ?? line, previousGm: '' };
  return runWriterTurnWithFightRetry({ firstRaw: first, packet, check, rewrite: async () => second } as Parameters<typeof runWriterTurnWithFightRetry>[0]);
}

describe('Pass 42 — a coherent reply reaches the page', () => {
  const inn = () => scene('dnd', 52, 'Greyhollow Inn', ['Baroness Mirelle', 'Hale Jessop']);
  it.each([
    ['T75 topic named, then answered', scene('rpg', 75, 'Ash Hall', ['Lisle Moss', 'Kellan Hart']), 'Ask Lisle Moss about the house', 'Lisle said, "About the house? I keep it, Jax, and I keep it whole. That is all I will say while he is there."', /I keep it whole/],
    ['T29 bargain, no settled speech', inn(), 'I bargain with Baroness Mirelle.', 'Baroness Mirelle said, "A bargain needs two sides, and you have shown me one. Name your price."', /Name your price/],
    ['T29 bargain, settled offer', inn(), 'I offer Baroness Mirelle a bargain: safe road for a fair price.', 'Baroness Mirelle said, "A safe road for a fair price? You will have it by morning."', /by morning/],
    ['T52 refusal', inn(), 'Ask Hale Jessop to vouch for me with Baroness Mirelle.', 'Hale Jessop said, "I will not carry your name to her, nor am I going to pretend otherwise."', /carry your name/],
    ['T52 tells a third person', inn(), 'Ask Hale Jessop to vouch for me with Baroness Mirelle.', 'Hale Jessop said, "I\'ll tell her nothing on your behalf."', /nothing on your behalf/],
  ])('%s', async (_name, state, line, reply, kept) => {
    // With no settled speech the record asks for no reply, so only the reply-first order applies.
    const orders = buildCompletedEventPacket(state, line, { typed: true }).settledTurn?.speech ? [[META, reply], [reply, META]] : [[reply, META]];
    for (const [first, second] of orders) {
      const page = (await publish(state, line, `${first} The fire settled.`, `${second} The fire settled.`)).prose;
      expect(page).toMatch(kept);
      expect(page).not.toMatch(/I am listening/);
    }
  });

  it('a named bargain settles an open answer for the person here', () => {
    const packet = buildCompletedEventPacket(inn(), 'I bargain with Baroness Mirelle.', { typed: true });
    expect(packet.settledTurn?.speech?.addressee).toBe('Baroness Mirelle');
    expect(packet.settledTurn?.speech?.answers?.[0]?.kind).toBe('open');
    expect(packet.settledTurn?.speech?.answers?.[0]?.respondent).toBe('Baroness Mirelle');
  });

  it('a pure echo still never publishes', async () => {
    const page = (await publish(scene('litrpg', 9, 'Spire Gate Plaza', ['Hale']), 'Ask Hale What floor am I on?', META, 'Hale said, "What floor am I on?" The plaza stayed open.')).prose;
    expect(page).not.toMatch(/What floor am I on/);
  });
});

describe('Pass 42 — unrecorded work is never treated as real', () => {
  const forge = scene('rpg', 84, 'Ash Hall', ['Kellan Hart']);
  const show = 'show Kellan Hart the forge work';
  it.each([
    [show, '"I\'ve seen worse come off a forge, and I\'ve seen better — but you\'ve got the hands for it, Jax, and that\'s the part that can\'t be taught," Kellan Hart said.', true],
    [show, 'Kellan Hart said, "This is good work, Jax."', true],
    [show, 'Kellan Hart said, "You have a real feel for iron, Jax."', true],
    [show, 'Jax laid out the finished work on the bench.', true],
    ['Talk to Kellan Hart', 'Kellan Hart said, "Clean work, Jax."', true],
    [show, 'Kellan Hart said, "There is nothing here to look at, Jax. Bring me something you made."', false],
    [show, 'Kellan Hart said, "I see no work in your hands."', false],
    [show, 'Kellan Hart said, "What work? You have not lit the forge."', false],
    ['Look around', 'Rain ran off the eaves and made a thin river of the gutter.', false],
    ['Look around', 'The rain had not finished with the back streets.', false],
    ['Look around', 'Kellan Hart held out his hand to Jax.', false],
    ['Walk on', 'Jax forged ahead through the crowd.', false],
    ['Walk on', 'Jax finished the bread and wiped the blade of his knife.', false],
  ])('%s | %s → %s', (line, prose, flagged) => {
    expect(proseClaimsUngroundedWork(forge, line, prose)).toBe(flagged);
  });

  it('T84 praise does not publish; T25 rain does', async () => {
    const praise = '"You\'ve got the hands for it, Jax, and that\'s the part that can\'t be taught," Kellan Hart said. The hall stayed quiet.';
    expect((await publish(forge, show, praise, praise)).prose).not.toMatch(/hands for it/);
    const rain = 'Rain ran off the eaves of the back streets and made a thin river of the gutter. Jax kept close to the wall.';
    expect((await publish(scene('litrpg', 25, 'the back streets', [], 'rain'), 'Look around', META, rain)).prose).toMatch(/thin river of the gutter/);
  });
});
