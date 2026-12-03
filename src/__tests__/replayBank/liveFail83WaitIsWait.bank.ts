/**
 * Brief 83 N3 — Wait is narrated as Wait.
 * 82 all-mode LitRPG 56000 T4 Wait at Cathedral Close printed "Jax got their bearings in this ruin — what still
 * stood, which way out, what the pocket showed." The writer's first body was a real wait; the repair reply came
 * from the repair's Engine fact, which was this turn's ENGINE RESULT: every open quest step at the spot, ticked
 * by the Wait as a find. The red replays the recorded T1-T4 bodies on the live path.
 */
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { baseSettings, chip, installNodeShims, newWalkGame, playRecorded, type RecordedTurn } from './rpg56001Walk83v';
import { writerQueue } from './writerQueue';

vi.mock('../../game/aiService', async (orig) => (await import('./writerQueue')).mockAiService(await orig()));

beforeAll(() => installNodeShims());

const ROAD = [
  't1  place:cathedral-close  place  "Cathedral Close"',
  't2  here  place  "the back streets"',
  't3  kit:the-clothes-you-had-on-when-the-light-to  kit  "clothes"',
].join('\n');
const CLOSE = [
  't1  place:contract-hall  place  "Contract Hall"',
  't2  place:lowmarket  place  "Lowmarket"',
  't3  place:west-wall  place  "West Wall"',
  't4  place:cathedral-undercroft  place  "Cathedral Undercroft"',
  't5  here  place  "Cathedral Close"',
  't6  kit:the-clothes-you-had-on-when-the-light-to  kit  "clothes"',
].join('\n');

const T1_T3: RecordedTurn[] = [
  {
    pick: (s) => chip(s, 'Travel toward Cathedral Close'),
    packet: ROAD,
    body: '{"lines":[{"fn":"action","speaker_tok":null,"text":"The Summons\' Price kept walking."},{"fn":"action","speaker_tok":null,"text":"@t5 followed the @t3, because the pact had to."}],"newPlaces":[],"proposals":[],"refs":[{"id":"place:cathedral-close","tok":"t1","use":"place"},{"id":"here","tok":"t2","use":"place"},{"id":"kit:the-clothes-you-had-on-when-the-light-to","tok":"t3","use":"worn"},{"id":"place:cathedral-close","tok":"t1","use":"actor"},{"id":"place:cathedral-close","tok":"t1","use":"place"}]}',
  },
  {
    pick: (s) => chip(s, 'Reach into the pocket'),
    packet: ROAD,
    body: '{"lines":[{"fn":"action","speaker_tok":null,"text":"Jax\'s fingers went into the cloth at their hip, and the pocket gave back the same pale shape it always did — a screen no bigger than a palm, floating where no screen hung on any line. It showed Jax exactly what Jax already carried: their name, their bare hands, the clothes from the night the light took them off Earth, and not one coin."},{"fn":"react","speaker_tok":null,"text":"Nothing had filled the space since the last look. The pocket sat open and empty, and Jax could store a thing or take a thing out, but there was nothing in it to take."},{"fn":"hook","speaker_tok":null,"text":"Ahead of Jax the back street ran on, past the stone outline of the building that was gone, toward the rising shape of Cathedral Close and the bells low over it, and the pact still waited to be signed."}],"newPlaces":[] ,"proposals":[] ,"refs":[] }',
  },
  {
    pick: (s) => chip(s, 'Walk on'),
    packet: CLOSE,
    body: '{"lines":[{"fn":"place","speaker_tok":null,"text":"@t5 is a wide open square of cracked stone, ringed by broken arches where a great cathedral used to stand."},{"fn":"action","speaker_tok":null,"text":"Jax stepped out from the ruins behind them and stood in the open, their worn clothes the only thing on their back."},{"fn":"react","speaker_tok":null,"text":"Wind moved through the empty arches and carried the smell of cold ash from the @t2 district beyond the square."},{"fn":"hook","speaker_tok":null,"text":"A low stone pedestal waits in the middle of the square, and on it rests a flat black panel that glows faintly with a single line of writing."}] ,"newPlaces":[] ,"proposals":[] ,"refs":[{"id":"place:cathedral-undercroft","tok":"t4","use":"place"},{"id":"here","tok":"t5","use":"place"}]}',
  },
];

const T4_WAIT: RecordedTurn = {
  pick: (s) => chip(s, 'Wait'),
  packet: CLOSE,
  body: '{"lines":[{"fn":"action","speaker_tok":null,"text":"Jax stood still within the broken walls and let the morning have its way, listening to wind push dust across the flagstones. Stone pillars leaned overhead, snapped off at different heights, and the sky showed through the gaps."},{"fn":"react","speaker_tok":null,"text":"Nothing moved but the dust and the far-off rattle of a cart somewhere past the Lowmarket."},{"fn":"hook","speaker_tok":null,"text":"A strip of pale vellum curled near Jax\'s shoe, weighed down with a small brass bead, and the writing on it was fresh."}],"newPlaces":[],"proposals":[],"refs":[{"id":"place:cathedral-undercroft","tok":"t4","use":"place"}]}',
  repair: 'Jax got their bearings in this ruin — what still stood, which way out, what the pocket showed.',
};

const openSteps = (state: Awaited<ReturnType<typeof playRecorded>>) =>
  (state.quests ?? [])
    .filter((q) => q.status === 'active')
    .flatMap((q) => (q.objectives ?? []).filter((o) => !o.completed).map((o) => `${q.id}/${o.id}`));

describe('brief 83 N3 — a Wait finds no quest step', () => {
  it('must-fail-first: 82 all-mode LitRPG T4 Wait carries no quest step as its engine result and ticks none', async () => {
    let state = newWalkGame('summoned-pact', 56000, 'litrpg');
    state = await playRecorded(state, baseSettings(), T1_T3);
    expect(state.currentLocation, 'fixture setup: T3 did not reach Cathedral Close').toBe('Cathedral Close');
    const before = openSteps(state);
    const stepText = (state.quests ?? []).flatMap((q) => (q.objectives ?? []).filter((o) => !o.completed).map((o) => o.description.trim()));
    expect(stepText.length, 'fixture setup: no open quest step at T4').toBeGreaterThan(0);
    writerQueue.payloads = [];
    const after = await playRecorded(state, baseSettings(), [T4_WAIT]);
    const packet = writerQueue.payloads.find((p) => p.includes('COMPLETED EVENT:')) ?? '';
    expect(packet, 'fixture setup: no T4 writer packet').toContain('ACTION ID: INTENT_WAIT');
    const engineLine = packet.split('\n').find((l) => l.startsWith('ENGINE RESULT:')) ?? '';
    for (const d of stepText) expect(engineLine.toLowerCase(), engineLine).not.toContain(d.slice(1).toLowerCase());
    expect(openSteps(after)).toEqual(before);
  }, 180_000);
});
