/**
 * Brief 94b — publication no longer sentence-repairs a finished page.
 * A usable recorded draft publishes as rendered. A repair payload cannot relocate
 * the scene or splice a line into quoted speech.
 *
 * Live path: `resolveTurnHeadless` with the writer double returning the recorded bodies verbatim.
 */
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { baseSettings, installNodeShims, lastGmPage } from '../__tests__/replayBank/rpg56001Walk83v';
import { resetWriterQueue, writerQueue } from '../__tests__/replayBank/writerQueue';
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

async function playT5(repair: string): Promise<string> {
  const state = await playT1();
  writerQueue.text = T5_BODY;
  writerQueue.recordedPacket = T5_PACKET;
  writerQueue.repairText = repair;
  const next = await resolveTurnHeadless(state, baseSettings(), 'journey:onward', { dryRun: false });
  pinDice(null);
  return lastGmPage(next);
}

describe('brief 94b — a recorded inn page publishes without a sentence repair', () => {
  beforeAll(() => {
    installNodeShims();
  });

  it('keeps the recorded Greyhollow Inn page and does not take the crossroads repair', async () => {
    const page = await playT5(T5_REPAIR);
    expect(writerQueue.openRouterCalls).toBe(0);
    expect(page).toMatch(/Greyhollow Inn/);
    expect(page).not.toMatch(/crossroads/);
    expect(page).toContain('The door of Greyhollow Inn swung shut behind Jax');
    expect(page).toContain('The innkeeper nodded from behind the bar.');
    expect(page).not.toMatch(/Jax fled from\./);
  }, 120_000);

  it('a token repair payload does not re-place the accepted inn page', async () => {
    const page = await playT5(T5_REPAIR_TOKEN);
    expect(page).toMatch(/Greyhollow Inn/);
    expect(page).not.toMatch(/crossroads/);
    expect(page).toContain('The innkeeper nodded from behind the bar.');
  }, 120_000);

  it('a later repair payload does not replace a rendered line on the opening road', async () => {
    const body = T1_BODY.replace(
      String.raw`"@t4 did not raise her bow. She nodded once. \"Toll Stone's up ahead,\" she said. \"Camp past it. Five of them.\""`,
      '"A crow lifted off the verge. The innkeeper nodded from behind the bar."',
    );
    if (body === T1_BODY) throw new Error('fixture setup: react line not replaced');
    const repair = String.raw`{"refs":[{"tok":"t4","use":"actor"}],"lines":[{"fn":"react","text":"@t4 nodded once from the verge."}]}`;
    const page = lastGmPage(await playT1(body, repair));
    pinDice(null);
    expect(page).toContain('A crow lifted off the verge.');
    expect(page).toContain('The innkeeper nodded from behind the bar.');
    expect(page).not.toMatch(/Edda Coyne nodded once from the verge/);
  }, 120_000);
});

describe('brief 94b — quoted speech stays whole', () => {
  beforeAll(() => {
    installNodeShims();
  });

  it('the shared splitter keeps a single-quoted utterance whole; an apostrophe opens no quote', () => {
    const page = `${SORREL}. Nobody moved toward Jax. Edda Coyne stood at the cookfire, watching Jax's face.`;
    expect(splitProseSentences(page)).toEqual([`${SORREL}.`, 'Nobody moved toward Jax.', "Edda Coyne stood at the cookfire, watching Jax's face."]);
    expect(splitProseSentences("Jax's pack was light. She didn't look up. Rain fell.")).toEqual(["Jax's pack was light.", "She didn't look up.", 'Rain fell.']);
    expect(splitProseSentences("She said, 'Run. Now.' He ran.")).toEqual(["She said, 'Run. Now.'", 'He ran.']);
  });

  it("T15 keeps Sorrel Dale's utterance whole and does not splice a repair into it", async () => {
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
