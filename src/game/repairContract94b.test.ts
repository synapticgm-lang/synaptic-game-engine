/**
 * Brief 94b (D-94b) — the one sentence repair is bound to the turn's REF ENUM and lands only in its own slot.
 * - Fault A, tabletop cursed-keep 56002 T5 (5 Dec walk): the gate cut "The innkeeper nodded from behind the bar." and the
 *   plain repair "Jax stood at the crossroads …" put Jax outside Greyhollow Inn while the page stood inside it.
 * - Fault B, tabletop 56002 T15 (12 Dec walk): the answer line `"I don't want any trouble…," Edda Coyne said.` landed
 *   inside Sorrel Dale's single-quoted utterance, because the shared splitter cut that utterance in two.
 *
 * Live path: `resolveTurnHeadless` with the writer double returning the recorded bodies verbatim. T15's own route does
 * not replay offline: its bodies run on the T1 open road with a camp meeting led by Sorrel Dale and the Keep Gate four
 * seated, which gives the walk's REF ENUM rows (token numbers differ; the double remaps by id).
 */
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { baseSettings, installNodeShims, lastGmPage } from '../__tests__/replayBank/rpg56001Walk83v';
import { resetWriterQueue, writerQueue } from '../__tests__/replayBank/writerQueue';
import { debugLogger } from './debugLogger';
import { buildNewGameState, stampOpening } from './fateAutoplay';
import { mulberry32 } from './fatePick';
import { splitProseSentences } from './proseSentences';
import { resolveTurnHeadless } from './resolveTurn';
import { pinDice } from './seededRng';
import { setActiveSubscriptionTier } from './subscriptionTiers';
import { enableAutoplayTestLab } from './testLab';
import { roadEncounterLevel } from './travelJourney';
import type { GameState } from './types';

vi.mock('./aiService', async (orig) => (await import('../__tests__/replayBank/writerQueue')).mockAiService(await orig()));

const T1_PACKET = [
  't1  place:keep-gate  place  "Keep Gate"',
  't2  place:greyhollow-inn  place  "Greyhollow Inn"',
  't3  here  place  "the open road"',
  't4  present:edda-coyne  person  "Edda Coyne"',
  't5  present:col-tew  person  "Col Tew"',
  't6  present:tamsin-oakley  person  "Tamsin Oakley"',
  't7  present:jora-pike  person  "Jora Pike"',
].join('\n');
const T1_BODY = String.raw`{"lines":[{"fn":"place","speaker_tok":null,"text":"@t3 wound away from @t1, hard-packed dirt between low grass, and the wind carried the smell of wet field and woodsmoke. @t4 stood at the edge of the verge with a bow across her back."},{"fn":"action","speaker_tok":null,"text":"Jax shouldered their pack and walked on, heading for @t2."},{"fn":"react","speaker_tok":null,"text":"@t4 did not raise her bow. She nodded once. \"Toll Stone's up ahead,\" she said. \"Camp past it. Five of them.\""},{"fn":"hook","speaker_tok":null,"text":"Farther on, a squat grey stone stood in the road, and beyond it a cookfire burned low, with a figure sitting beside it."}] ,"newPlaces":[] ,"refs":[{"id":"place:keep-gate","tok":"t1","use":"place"},{"id":"place:greyhollow-inn","tok":"t2","use":"place"},{"id":"here","tok":"t3","use":"place"},{"id":"present:edda-coyne","tok":"t4","use":"actor"}]}`;

const T5_PACKET = [
  't1  place:keep-gate  place  "Keep Gate"',
  't2  place:greyhollow-church  place  "Greyhollow Church"',
  't3  place:greyhollow-graveyard  place  "Greyhollow Graveyard"',
  "t4  place:mira-s-apothecary  place  \"Mira's Apothecary\"",
  't5  here  place  "Greyhollow Inn"',
].join('\n');
const T5_BODY = String.raw`{"lines":[{"fn":"place","speaker_tok":null,"text":"The door of @t5 swung shut behind Jax, and the warm smell of woodsmoke and old ale wrapped around them."},{"fn":"action","speaker_tok":null,"text":"Jax crossed the room and set their pack down by an empty table near the hearth."},{"fn":"react","speaker_tok":null,"text":"A few heads turned, then looked away. The innkeeper nodded from behind the bar."},{"fn":"hook","speaker_tok":null,"text":"A big man in a woodcutter's coat sat alone by the window, nursing a drink and watching the door."}] ,"newPlaces":[],"proposals":[] 


,
"refs":[{"id":"place:greyhollow-graveyard","tok":"t3","use":"place"},{"id":"place:mira-s-apothecary","tok":"t4","use":"place"},{"id":"here","tok":"t5","use":"place"}]}`;
const T5_REPAIR = 'Jax stood at the crossroads in the afternoon light, the wooden sign for Greyhollow Inn creaking overhead.';
/** The same sentence in the token contract, HERE bound as its place (the brief's honesty case (ii)). */
const T5_REPAIR_TOKEN = String.raw`{"refs":[{"tok":"t5","use":"place"}],"lines":[{"fn":"react","text":"Jax stood at the crossroads in the afternoon light, the wooden sign for @t5 creaking overhead."}]}`;

const T15_PACKET = [
  't1  place:keep-gate  place  "Keep Gate"',
  't2  place:greyhollow-inn  place  "Greyhollow Inn"',
  't3  here  place  "the open road"',
  't4  present:sorrel-dale  person  "Sorrel Dale"',
  't5  present:edda-coyne  person  "Edda Coyne"',
  't6  present:col-tew  person  "Col Tew"',
  't7  present:tamsin-oakley  person  "Tamsin Oakley"',
  't8  present:jora-pike  person  "Jora Pike"',
  't9  present:a-camp  person  "a camp"',
].join('\n');
const T15_BODY = String.raw`{"lines":[{"fn":"speech","speaker_tok":"t4","text":"Sorrel Dale said, 'We want a trade. Old bronze chest out past the treeline — we hear you might know where it lies.'"},{"fn":"react","speaker_tok":null,"text":"Nobody moved toward Jax."},{"fn":"hook","speaker_tok":null,"text":"Edda Coyne stood at the cookfire with her arms crossed, watching Jax's face."}],"newPlaces":[] ,"refs":[{"id":"present:sorrel-dale","tok":"t4","use":"speaker"},{"id":"present:edda-coyne","tok":"t5","use":"actor"},{"id":"here","tok":"t3","use":"place"}]}`;
const T15_REPAIR = `"I don't want any trouble. I want to stay alive," Edda Coyne said.`;
const SORREL = "Sorrel Dale said, 'We want a trade. Old bronze chest out past the treeline — we hear you might know where it lies.'";

const A_KEPT = [
  'The door of Greyhollow Inn swung shut behind Jax, and the warm smell of woodsmoke and old ale wrapped around them.',
  'Jax crossed the room and set their pack down by an empty table near the hearth.',
  'A few heads turned, then looked away.',
  "A big man in a woodcutter's coat sat alone by the window, nursing a drink and watching the door.",
];

type Logged = { level: string; message: string; data: Record<string, unknown> };
function logSpy(): { rows: Logged[]; restore: () => void } {
  const rows: Logged[] = [];
  const spy = vi.spyOn(debugLogger, 'record').mockImplementation(((level: string, message: string, data?: Record<string, unknown>) => {
    rows.push({ level, message, data: data ?? {} });
  }) as never);
  return { rows, restore: () => spy.mockRestore() };
}

/** Cursed-keep 56002 tabletop start; `t1Body` is the T1 "Travel toward Greyhollow Inn" Call 1 body. */
async function playT1(t1Body = T1_BODY, repair = ''): Promise<GameState> {
  resetWriterQueue();
  pinDice(mulberry32(56002 ^ 0xd1ce5));
  enableAutoplayTestLab('free');
  setActiveSubscriptionTier('free');
  const state = stampOpening(
    buildNewGameState({ bibleId: 'cursed-keep', characterName: 'Jax', seed: 56002, personality: 'chilled-gm', engineMode: 'dnd', tabletopCreation: true }).state,
  );
  const travel = (state.offeredPad?.chips ?? []).find((c) => c.label === 'Travel toward Greyhollow Inn');
  if (!travel) throw new Error(`fixture setup: no Greyhollow Inn chip on ${JSON.stringify(state.offeredPad?.chips)}`);
  writerQueue.text = t1Body;
  writerQueue.recordedPacket = T1_PACKET;
  writerQueue.repairText = repair;
  return resolveTurnHeadless(state, baseSettings(), travel.actionId, { dryRun: false });
}

/** T1, then Walk on into Greyhollow Inn with the T5 Call 1 body and `repair` as Call 2. */
async function playT5(repair: string): Promise<{ page: string; log: Logged[] }> {
  const state = await playT1();
  writerQueue.text = T5_BODY;
  writerQueue.recordedPacket = T5_PACKET;
  writerQueue.repairText = repair;
  const log = logSpy();
  try {
    const next = await resolveTurnHeadless(state, baseSettings(), 'journey:onward', { dryRun: false });
    return { page: lastGmPage(next), log: log.rows };
  } finally {
    log.restore();
    pinDice(null);
  }
}

describe('brief 94b fault A — a sentence repair is bound to the REF ENUM (D-94b)', () => {
  beforeAll(() => {
    installNodeShims();
  });

  it('must-fail-first: the recorded plain repair is dropped; the page stays inside Greyhollow Inn', async () => {
    const { page, log } = await playT5(T5_REPAIR);
    expect(writerQueue.openRouterCalls).toBe(0);
    expect(page).not.toMatch(/crossroads/);
    expect(page).not.toMatch(/innkeeper/);
    for (const line of A_KEPT) expect(page, page).toContain(line);
    const dropped = log.find((r) => r.message === 'Sentence repair failed' && r.data.sentence === 'The innkeeper nodded from behind the bar.');
    expect(dropped?.data.bug, JSON.stringify(log.map((r) => r.message))).toMatch(/token line bound to the REF ENUM/);
  }, 120_000);

  it('must-fail-first: the same sentence in token form, binding HERE in a react line, is dropped (a repair re-places nobody)', async () => {
    const { page, log } = await playT5(T5_REPAIR_TOKEN);
    expect(page).not.toMatch(/crossroads/);
    for (const line of A_KEPT) expect(page, page).toContain(line);
    const dropped = log.find((r) => r.message === 'Sentence repair failed' && r.data.sentence === 'The innkeeper nodded from behind the bar.');
    expect(dropped?.data.bug).toMatch(/re-places/);
  }, 120_000);

  it('guard: a token repair bound to a present id that passes the line gate is kept in the rejected sentence\'s slot', async () => {
    const body = T1_BODY.replace(
      String.raw`"@t4 did not raise her bow. She nodded once. \"Toll Stone's up ahead,\" she said. \"Camp past it. Five of them.\""`,
      '"A crow lifted off the verge. The innkeeper nodded from behind the bar."',
    );
    if (body === T1_BODY) throw new Error('fixture setup: react line not replaced');
    const repair = String.raw`{"refs":[{"tok":"t4","use":"actor"}],"lines":[{"fn":"react","text":"@t4 nodded once from the verge."}]}`;
    const log = logSpy();
    let page = '';
    try {
      page = lastGmPage(await playT1(body, repair));
    } finally {
      log.restore();
      pinDice(null);
    }
    const repaired = log.rows.find((r) => r.message === 'Sentence repaired' && r.data.sentence === 'The innkeeper nodded from behind the bar.');
    expect(repaired?.data.repaired, JSON.stringify(log.rows.filter((r) => /repair/i.test(r.message)))).toBe('Edda Coyne nodded once from the verge.');
    expect(page).not.toMatch(/innkeeper/);
    expect(page, page).toMatch(/A crow lifted off the verge\. Edda Coyne nodded once from the verge\. Farther on,/);
  }, 120_000);
});

describe('brief 94b fault B — a repair never lands inside quoted speech (D-94b)', () => {
  beforeAll(() => {
    installNodeShims();
  });

  it('the shared splitter keeps a single-quoted utterance whole; an apostrophe opens no quote', () => {
    const page = `${SORREL}. Nobody moved toward Jax. Edda Coyne stood at the cookfire, watching Jax's face.`;
    expect(splitProseSentences(page)).toEqual([`${SORREL}.`, 'Nobody moved toward Jax.', "Edda Coyne stood at the cookfire, watching Jax's face."]);
    expect(splitProseSentences("Jax's pack was light. She didn't look up. Rain fell.")).toEqual(["Jax's pack was light.", "She didn't look up.", 'Rain fell.']);
    expect(splitProseSentences("She said, 'Run. Now.' He ran.")).toEqual(["She said, 'Run. Now.'", 'He ran.']);
  });

  it("must-fail-first: T15 keeps Sorrel Dale's utterance whole and the answer line outside it", async () => {
    const state = await playT1();
    const j = state.journey;
    if (!j) throw new Error('fixture setup: T1 left no journey');
    const companions = ['Edda Coyne', 'Col Tew', 'Tamsin Oakley', 'Jora Pike'].map((name) => ({ id: name.toLowerCase().replace(/ /g, '-'), name }));
    const talk = { label: 'Talk to Sorrel Dale', actionId: 'person:sorrel-dale:talk' };
    const chips = [...(state.offeredPad?.chips ?? []), talk];
    const met = {
      ...state,
      companions,
      journey: { ...j, encounter: { kind: 'camp', level: roadEncounterLevel(state, j.areaTier ?? 1), stretch: j.legsDone, dangerous: false, count: 5, name: 'Sorrel Dale', want: 'to trade' } },
      offeredPad: { turn: state.turn ?? 0, choices: chips.map((c) => c.label), chips },
    } as unknown as GameState;
    writerQueue.text = T15_BODY;
    writerQueue.recordedPacket = T15_PACKET;
    writerQueue.repairText = T15_REPAIR;
    const before = writerQueue.payloads.length;
    const next = await resolveTurnHeadless(met, baseSettings(), talk.actionId, { dryRun: false });
    pinDice(null);
    expect(writerQueue.payloads[before] ?? '', "fixture setup: the walk's REF ENUM rows").toMatch(/^t\d+\s+present:sorrel-dale\s+person\s/m);
    expect(writerQueue.payloads[before] ?? '').toMatch(/^t\d+\s+present:edda-coyne\s+person\s/m);
    const page = lastGmPage(next);
    expect(page, 'fixture setup: the turn committed the recorded page').toMatch(/Nobody moved toward Jax\./);
    expect((page.match(/["\u201c\u201d]/g) ?? []).length % 2, page).toBe(0);
    expect(page, page).toContain(SORREL);
    const open = page.indexOf("'We want a trade.");
    const close = page.indexOf("lies.'", open);
    const edda = page.indexOf('Edda Coyne said');
    expect(edda < 0 || edda < open || edda > close, page).toBe(true);
  }, 120_000);
});
