/**
 * Brief 94c (D-94b) — a valid token repair reaches the page whatever reply shape the request invites.
 * Real DeepSeek walk at 491157db (`94bv2-real-dnd.md`, `94bv2-real-rpg.md`):
 * - Tabletop T13 / T14: two flagged lines, the reply was one JSON object per sentence. The reader parsed first `{` to
 *   last `}` as one object, so both repairs were dropped (T14 lost all speech, T13 its opening action and hook).
 * - RPG T8: the one dropped action line came back as one object with two token lines; the reader wanted one.
 * - RPG T5: one object, one line; dropped by the way-out gate (the rewrite keeps "one door"), which stands.
 *
 * Live path: `resolveTurnHeadless` with the writer double returning the recorded bodies verbatim (@tN remapped by id).
 * T13 / T14 run on the 94b T15 setup (T1 open road, a camp meeting led by Sorrel Dale, the Keep Gate four seated), which
 * gives the walk's REF ENUM rows. RPG runs Quick start then Travel toward Consul Caravan Camp with the Longsword the walk's
 * T3 Search found already carried, which gives the walk's T5 / T8 REF ENUM rows.
 */
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { RPG_56001_83V, baseSettings, installNodeShims, lastGmPage, newRpg56001, playRecorded } from '../__tests__/replayBank/rpg56001Walk83v';
import { resetWriterQueue, writerQueue } from '../__tests__/replayBank/writerQueue';
import { debugLogger } from './debugLogger';
import { buildNewGameState, stampOpening } from './fateAutoplay';
import { mulberry32 } from './fatePick';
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

/**
 * Walk sections "dnd turn 13" / "dnd turn 14": REF ENUM, Call 1 and Call 2 raw bodies verbatim.
 * D-122: "a camp" is no longer a present person, so the T13 speech line that the recording bound to
 * `present:a-camp` (t9) is bound to Sorrel Dale (`present:sorrel-dale`, t4), whom the line names as its speaker.
 */
const CAMP_PACKET = [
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
const T13_BODY = String.raw`{"lines":[{"fn":"action","speaker_tok":null,"text":"Jax walked on through the late afternoon, one hand resting on the spear, keeping their eyes across the scrub. Thin smoke lifted ahead. It came from a cookfire, and the fire sat in a ring of stones beside the open road. Five people were spread around it. Sorrel Dale was one of them, and they all looked up at the same time."},{"fn":"speech","speaker_tok":"t5","text":"Edda Coyne set down a bowl and watched Jax without standing. \"Well,\" she said. \"The one from the camp.\""},{"fn":"speech","speaker_tok":"t4","text":"Sorrel Dale stayed seated and held up one open hand, fingers spread, palm toward Jax. \"We are not chasing you. Look at the fire. We want to trade, that is all.\""},{"fn":"hook","speaker_tok":null,"text":"Between Jax and the fire sat a flat stone with a folded cloth on it, and on the cloth were three small goods laid out in a row, waiting."}] ,"newPlaces":[],"proposals":[] ,"refs":[{"id":"place:keep-gate","tok":"t1","use":"place"},{"id":"place:greyhollow-inn","tok":"t2","use":"place"},{"id":"here","tok":"t3","use":"place"},{"id":"present:sorrel-dale","tok":"t4","use":"speaker"},{"id":"present:edda-coyne","tok":"t5","use":"speaker"},{"id":"present:col-tew","tok":"t6","use":"actor"},{"id":"present:tamsin-oakley","tok":"t7","use":"actor"},{"id":"present:jora-pike","tok":"t8","use":"actor"},{"id":"present:a-camp","tok":"t9","use":"speaker"}]}`;
const T13_REPAIR = [
  String.raw`{"refs":[{"tok":"t4","use":"addressed"}],"lines":[{"fn":"react","text":"@t4 was one of them, and they all looked up at the same time."}]}`,
  String.raw`{"refs":[{"tok":"t4","use":"addressed"}],"lines":[{"fn":"action","text":"Between Jax and the fire sat a flat stone with a folded cloth on it, and on the cloth were small goods laid out in a row, waiting."}]}`,
].join('\n');
const T14_BODY = String.raw`{"lines":[{"fn":"action","speaker_tok":null,"text":"Jax took in the camp on the open road and watched each face for a moment that did not fit. Sorrel Dale's fingers moved against his cup. He looked away a beat too late. Jax had read him plain."},{"fn":"speech","speaker_tok":"t4","text":"Sorrel Dale set his cup down and kept his voice flat: \"You want the truth, don't you. Fine. I was told to watch this stretch. Two days now, watching for someone coming up from the keep.\""},{"fn":"hook","speaker_tok":null,"text":"The other four around the fire had gone still and quiet, their eyes on Sorrel and their hands near their belts."}] ,"newPlaces":[],"refs":[{"id":"here","tok":"t3","use":"place"},{"id":"present:sorrel-dale","tok":"t4","use":"speaker"} ,{"id":"present:edda-coyne","tok":"t5","use":"actor"},{"id":"present:col-tew","tok":"t6","use":"actor"},{"id":"present:tamsin-oakley","tok":"t7","use":"actor"},{"id":"present:jora-pike","tok":"t8","use":"actor"}]}`;
const T14_REPAIR = [
  String.raw`{"refs":[{"tok":"t4","use":"speaker"}],"lines":[{"fn":"speech","text":"You want the truth, don't you. Fine. I was told to watch this stretch. Watching for someone coming up from the keep."}]}`,
  String.raw`{"refs":[{"tok":"t4","use":"actor"}],"lines":[{"fn":"react","text":"The others around the fire had gone still and quiet, their eyes on @t4 and their hands near their belts."}]}`,
].join('\n');

/** Walk sections "rpg turn 5" / "rpg turn 8". */
const RPG_T5_PACKET = [
  't1  place:salt-road-waystation  place  "Salt Road Waystation"',
  't2  place:consul-caravan-camp  place  "Consul Caravan Camp"',
  't3  here  place  "the back streets"',
  't4  kit:road-clothes  kit  "road clothes"',
  't5  kit:crew-token  carried  "Crew Token"  (carried, not worn)',
  't6  kit:longsword  carried  "Longsword"  (carried, not worn)',
].join('\n');
const RPG_T5_BODY = String.raw`{"lines":[{"fn":"place","speaker_tok":"t3","text":"Salt Road Waystation sat behind Jax now, and the back streets of the road carried them north toward @t2. The road was packed dirt with wagon ruts cut deep into it. Weeds pushed up along the edges."},{"fn":"action","speaker_tok":null,"text":"Jax set out from @t1 without a word to anyone. They walked with the @t5 tucked in a pocket and kept their bare hands loose at their sides."},{"fn":"react","speaker_tok":null,"text":"The road gave back only the sound of boots on dirt. No carts moved this way, and the waystation shrank to a small dark shape behind them."},{"fn":"hook","speaker_tok":null,"text":"Up ahead, a crooked row of shacks leaned against the road on both sides, and one door hung open onto a room where a low fire still glowed."}],"newPlaces":[],"proposals":[]   ,"refs":[{"id":"here","tok":"t3","use":"place"},{"id":"place:consul-caravan-camp","tok":"t2","use":"place"},{"id":"kit:crew-token","tok":"t5","use":"worn"},{"id":"place:salt-road-waystation","tok":"t1","use":"place"}]}`;
const RPG_T5_REPAIR = String.raw`{"refs":[{"tok":"t1","use":"place"},{"tok":"t2","use":"place"}],"lines":[{"fn":"react","text":"Up ahead, a crooked row of shacks leaned against the road on both sides, and one door hung open onto a room where a low fire still glowed; the ways out of @t1 and @t2 were still unmarked, and the road held no other sign of a way."}]}`;
const RPG_T8_PACKET = [
  't1  place:consul-caravan-camp  place  "Consul Caravan Camp"',
  't2  place:safehouse-alley  place  "Safehouse Alley"',
  't3  here  place  "the back streets"',
  't4  kit:road-clothes  kit  "road clothes"',
  't5  kit:crew-token  carried  "Crew Token"  (carried, not worn)',
  't6  kit:longsword  carried  "Longsword"  (carried, not worn)',
].join('\n');
const RPG_T8_BODY = String.raw`{"lines":[{"fn":"place","speaker_tok":null,"text":"Then Jax was on @t3, the road leading away from @t1. The ground was packed dirt with deep wheel ruts dried hard into it. Stone walls stood on both sides, gray and spotted with moss. A few dead weeds grew through cracks near the bottom."},{"fn":"action","speaker_tok":null,"text":"Jax put their @t4 on and set off down @t3, their @t5 hanging at their side and their @t6 quiet on their back. They had said their goodbyes at @t1 and now there was only the walking to do."},{"fn":"react","speaker_tok":null,"text":"Up ahead a cat sat on a low wall and watched Jax pass. It flicked its tail once, then looked away."},{"fn":"hook","speaker_tok":null,"text":"Ahead of Jax the alley bent left around a tall wooden fence. Just past the bend, someone had propped a broken cart wheel against the wall, and a thin line of smoke rose from somewhere beyond it."}],"newPlaces":[],
"refs":[{"id":"place:consul-caravan-camp","tok":"t1","use":"place"},{"id":"place:safehouse-alley","tok":"t2","use":"place"},{"id":"here","tok":"t3","use":"place"},{"id":"kit:road-clothes","tok":"t4","use":"worn"},{"id":"kit:crew-token","tok":"t5","use":"worn"},{"id":"kit:longsword","tok":"t6","use":"worn"}]}`;
const RPG_T8_REPAIR = String.raw`{"refs":[{"tok":"t4","use":"worn"},{"tok":"t5","use":"actor"},{"tok":"t6","use":"actor"},{"tok":"t1","use":"place"}],"lines":[{"fn":"action","text":"Jax pulled on @t4 and set off down the back streets, @t5 hanging at their side and @t6 quiet on their back."},{"fn":"react","text":"They had said their goodbyes at @t1 and now there was only the walking to do."}]}`;

type Logged = { level: string; message: string; data: Record<string, unknown> };
type Played = { page: string; log: Logged[]; next: GameState };
function logSpy(): { rows: Logged[]; restore: () => void } {
  const rows: Logged[] = [];
  const spy = vi.spyOn(debugLogger, 'record').mockImplementation(((level: string, message: string, data?: Record<string, unknown>) => {
    rows.push({ level, message, data: data ?? {} });
  }) as never);
  return { rows, restore: () => spy.mockRestore() };
}
const repairRows = (log: Logged[]) => JSON.stringify(log.filter((r) => /repair/i.test(r.message)).map((r) => [r.message, r.data.sentence, r.data.bug]));
const quoteMarks = (page: string) => (page.match(/["\u201c\u201d]/g) ?? []).length;

async function play(state: GameState, actionId: string, packet: string, body: string, repair: string): Promise<Played> {
  writerQueue.text = body;
  writerQueue.recordedPacket = packet;
  writerQueue.repairText = repair;
  const log = logSpy();
  try {
    const next = await resolveTurnHeadless(state, baseSettings(), actionId, { dryRun: false });
    return { page: lastGmPage(next), log: log.rows, next };
  } finally {
    log.restore();
    pinDice(null);
  }
}

/** Cursed-keep 56002 tabletop, T1 open road, then a camp meeting led by Sorrel Dale with the Keep Gate four seated. */
async function playCamp(pick: { label: string; actionId: string }, body: string, repair: string): Promise<Played> {
  resetWriterQueue();
  pinDice(mulberry32(56002 ^ 0xd1ce5));
  enableAutoplayTestLab('free');
  setActiveSubscriptionTier('free');
  const start = stampOpening(
    buildNewGameState({ bibleId: 'cursed-keep', characterName: 'Jax', seed: 56002, personality: 'chilled-gm', engineMode: 'dnd', tabletopCreation: true }).state,
  );
  const travel = (start.offeredPad?.chips ?? []).find((c) => c.label === 'Travel toward Greyhollow Inn');
  if (!travel) throw new Error(`fixture setup: no Greyhollow Inn chip on ${JSON.stringify(start.offeredPad?.chips)}`);
  writerQueue.text = T1_BODY;
  writerQueue.recordedPacket = T1_PACKET;
  writerQueue.repairText = '';
  const state = await resolveTurnHeadless(start, baseSettings(), travel.actionId, { dryRun: false });
  const j = state.journey;
  if (!j) throw new Error('fixture setup: T1 left no journey');
  const companions = ['Edda Coyne', 'Col Tew', 'Tamsin Oakley', 'Jora Pike'].map((name) => ({ id: name.toLowerCase().replace(/ /g, '-'), name }));
  const chips = [...(state.offeredPad?.chips ?? []), pick];
  const met = {
    ...state,
    companions,
    journey: { ...j, encounter: { kind: 'camp', level: roadEncounterLevel(state, j.areaTier ?? 1), stretch: j.legsDone, dangerous: false, count: 5, name: 'Sorrel Dale', want: 'to trade' } },
    offeredPad: { turn: state.turn ?? 0, choices: chips.map((c) => c.label), chips },
  } as unknown as GameState;
  const before = writerQueue.payloads.length;
  const played = await play(met, pick.actionId, CAMP_PACKET, body, repair);
  expect(writerQueue.payloads[before] ?? '', "fixture setup: the walk's REF ENUM rows").toMatch(/^t\d+\s+present:sorrel-dale\s+person\s/m);
  return played;
}
const TALK_SORREL = { label: 'Talk to Sorrel Dale', actionId: 'person:sorrel-dale:talk' };
const READ_SORREL = { label: 'Read Sorrel Dale', actionId: 'person:sorrel-dale:insight' };

/** RPG salt-road-heist 56001: Quick start, the walk's T3 Longsword carried, then Travel toward Consul Caravan Camp. */
async function rpgOnTheRoad(repair: string): Promise<{ state: GameState; t5: Played }> {
  let state = await playRecorded(newRpg56001(), baseSettings(), [RPG_56001_83V.t1]);
  const token = state.inventory.find((i) => i.name === 'Crew Token');
  if (!token) throw new Error('fixture setup: Quick start carries no Crew Token');
  state = { ...state, inventory: [...state.inventory, { ...token, id: 'salt-road-heist-longsword', name: 'Longsword' }] };
  const travel = (state.offeredPad?.chips ?? []).find((c) => c.label === 'Travel toward Consul Caravan Camp');
  if (!travel) throw new Error(`fixture setup: no Consul Caravan Camp chip on ${JSON.stringify(state.offeredPad?.chips)}`);
  pinDice(mulberry32(56001 ^ 0xd1ce5));
  const t5 = await play(state, travel.actionId, RPG_T5_PACKET, RPG_T5_BODY, repair);
  return { state: t5.next, t5 };
}

describe('brief 94c — every reply shape the repair request invites is read (D-94b)', () => {
  beforeAll(() => {
    installNodeShims();
  });

  it('must-fail-first: tabletop T14 keeps both repairs, one JSON object each, in their own slots', async () => {
    const { page, log } = await playCamp(READ_SORREL, T14_BODY, T14_REPAIR);
    expect(writerQueue.openRouterCalls).toBe(0);
    const action = page.indexOf('Jax had read him plain.');
    const speech = page.indexOf("You want the truth, don't you. Fine. I was told to watch this stretch. Watching for someone coming up from the keep.");
    const react = page.indexOf('The others around the fire had gone still and quiet, their eyes on Sorrel Dale and their hands near their belts.');
    expect(action, page).toBeGreaterThanOrEqual(0);
    expect(speech, `${page}\n${repairRows(log)}`).toBeGreaterThan(action);
    expect(react, page).toBeGreaterThan(speech);
    expect(page).not.toMatch(/Two days now|other four/);
    expect(page).not.toMatch(/@t\d/);
    expect(quoteMarks(page) % 2, page).toBe(0);
    expect(log.filter((r) => r.message === 'Sentence repaired')).toHaveLength(2);
  }, 120_000);

  it('must-fail-first: tabletop T13 puts the opening action first and the hook last, around the two kept speech lines', async () => {
    const { page, log } = await playCamp(TALK_SORREL, T13_BODY, T13_REPAIR);
    expect(page, repairRows(log)).toBe(
      [
        'Sorrel Dale was one of them, and they all looked up at the same time.',
        'Edda Coyne set down a bowl and watched Jax without standing. "Well," she said. "The one from the camp."',
        'Sorrel Dale stayed seated and held up one open hand, fingers spread, palm toward Jax. "We are not chasing you. Look at the fire. We want to trade, that is all."',
        'Between Jax and the fire sat a flat stone with a folded cloth on it, and on the cloth were small goods laid out in a row, waiting.',
      ].join(' '),
    );
  }, 120_000);

  it('must-fail-first: RPG T8 lands the two-line rewrite of the one dropped action line after the place line', async () => {
    const { state } = await rpgOnTheRoad('');
    const onward = (state.offeredPad?.chips ?? []).find((c) => c.label === 'Walk on');
    if (!onward) throw new Error(`fixture setup: no Walk on chip on ${JSON.stringify(state.offeredPad?.chips)}`);
    writerQueue.text = '';
    writerQueue.repairText = undefined;
    const camp = await resolveTurnHeadless(state, baseSettings(), onward.actionId, { dryRun: false });
    const alley = (camp.offeredPad?.chips ?? []).find((c) => c.label === 'Travel toward Safehouse Alley');
    if (!alley) throw new Error(`fixture setup: no Safehouse Alley chip on ${JSON.stringify(camp.offeredPad?.chips)}`);
    const { page, log } = await play(camp, alley.actionId, RPG_T8_PACKET, RPG_T8_BODY, RPG_T8_REPAIR);
    const place = 'A few dead weeds grew through cracks near the bottom.';
    const rewrite =
      'Jax pulled on their road clothes and set off down the back streets, Crew Token hanging at their side and Longsword quiet on their back. They had said their goodbyes at Consul Caravan Camp and now there was only the walking to do.';
    expect(page, repairRows(log)).toContain(`${place} ${rewrite} Up ahead a cat sat on a low wall`);
    expect(page).not.toMatch(/put their road clothes on/);
  }, 180_000);

  it('RPG T5: the one-line rewrite of the hook still keeps "one door", so the way-out gate drops it', async () => {
    const { t5 } = await rpgOnTheRoad(RPG_T5_REPAIR);
    expect(t5.page).not.toMatch(/crooked row of shacks|ways out of/);
    const dropped = t5.log.find((r) => r.message === 'Sentence repair failed' && String(r.data.sentence).startsWith('Up ahead, a crooked row of shacks'));
    expect(dropped?.data.bug, repairRows(t5.log)).toBe(
      // D-147: the leg from Salt Road Waystation to Consul Caravan Camp is on the open road.
      'repair failed the gate: Gives the wrong number of ways out: the open road has 2 (Salt Road Waystation, Consul Caravan Camp).',
    );
  }, 120_000);
});

describe('brief 94d — bare speech paints with quote marks and a said-tag (D-94d)', () => {
  beforeAll(() => {
    installNodeShims();
  });

  it('must-fail-first: 94d tabletop T14 repaired speech paints with quote marks and Sorrel Dale\'s said-tag', async () => {
    const { page } = await playCamp(READ_SORREL, T14_BODY, T14_REPAIR);
    expect(writerQueue.openRouterCalls).toBe(0);
    const said = 'Sorrel Dale said, "You want the truth, don\'t you. Fine. I was told to watch this stretch. Watching for someone coming up from the keep."';
    const action = page.indexOf('Jax had read him plain.');
    const speech = page.indexOf(said);
    const react = page.indexOf('The others around the fire had gone still and quiet, their eyes on Sorrel Dale and their hands near their belts.');
    expect(action, page).toBeGreaterThanOrEqual(0);
    expect(speech, page).toBeGreaterThan(action);
    expect(react, page).toBeGreaterThan(speech);
    expect(page.split(said)).toHaveLength(2);
    expect(quoteMarks(page), page).toBeGreaterThanOrEqual(2);
    expect(quoteMarks(page) % 2, page).toBe(0);
    expect(page).not.toMatch(/@t/);
  }, 120_000);

  it('guard: a Call 1 speech line that already carries the writer\'s own marks and tag paints exactly as written', async () => {
    const { page } = await playCamp(TALK_SORREL, T13_BODY, T13_REPAIR);
    const written = 'Edda Coyne set down a bowl and watched Jax without standing. "Well," she said. "The one from the camp."';
    expect(page, page).toContain(written);
    expect(page).not.toContain(`said, "${written}`);
    expect(page).not.toContain('""');
    expect(page).toContain('Sorrel Dale stayed seated and held up one open hand, fingers spread, palm toward Jax. "We are not chasing you. Look at the fire. We want to trade, that is all."');
  }, 120_000);

  it('guard: a Call 1 speech line with a sole speaker ref, no speaker_tok and no marks paints with marks and the said-tag', async () => {
    const bare = T14_BODY
      .replace('"speaker_tok":"t4"', '"speaker_tok":null')
      .replace(
        'Sorrel Dale set his cup down and kept his voice flat: \\"You want the truth, don\'t you. Fine. I was told to watch this stretch. Two days now, watching for someone coming up from the keep.\\"',
        "You want the truth, don't you. Fine. I was told to watch this stretch. Watching for someone coming up from the keep.",
      );
    if (bare === T14_BODY) throw new Error('fixture setup: Call 1 speech not made bare');
    // Read Sorrel Dale names the speaker, and the same-beat restatement trim then drops the painted said-tag.
    // Approach keeps the painted line; a later mention polish may shorten the second "Sorrel Dale" to "Sorrel".
    const { page } = await playCamp({ label: 'Approach the camp', actionId: 'journey:meeting:camp:approach' }, bare, '');
    const said = /Sorrel(?: Dale)? said, "You want the truth, don't you\. Fine\. I was told to watch this stretch\. Watching for someone coming up from the keep\."/;
    expect(page, page).toMatch(said);
    expect(page.match(/said, "You want the truth/g) ?? []).toHaveLength(1);
    expect(quoteMarks(page), page).toBeGreaterThanOrEqual(2);
    expect(quoteMarks(page) % 2, page).toBe(0);
    expect(page).not.toMatch(/@t/);
    expect(writerQueue.openRouterCalls).toBe(0);
  }, 120_000);
});

describe('brief 94c guards — the 94b drops still hold for every object of the reply (D-94b)', () => {
  beforeAll(() => {
    installNodeShims();
  });

  it('an ambiguous shape (one object, 3 lines for 2 items) is dropped with a logged reason', async () => {
    const three = String.raw`{"refs":[{"tok":"t4","use":"actor"}],"lines":[{"fn":"react","text":"@t4 said nothing."},{"fn":"react","text":"The fire cracked."},{"fn":"react","text":"Nobody moved."}]}`;
    const { page, log } = await playCamp(READ_SORREL, T14_BODY, three);
    expect(page).not.toMatch(/said nothing|fire cracked|Nobody moved/);
    const bugs = log.filter((r) => r.message === 'Sentence repair failed').map((r) => r.data.bug);
    expect(bugs, repairRows(log)).toEqual([
      'repair reply shape is ambiguous: 1 objects with 3 token lines for 2 sentences',
      'repair reply shape is ambiguous: 1 objects with 3 token lines for 2 sentences',
    ]);
  }, 120_000);

  it('one object of several binding HERE drops the whole reply (a repair re-places nobody)', async () => {
    const here = T13_REPAIR.replace(
      String.raw`{"refs":[{"tok":"t4","use":"addressed"}],"lines":[{"fn":"action","text":"Between Jax`,
      String.raw`{"refs":[{"tok":"t3","use":"place"}],"lines":[{"fn":"action","text":"On @t3, between Jax`,
    );
    if (here === T13_REPAIR) throw new Error('fixture setup: second object not replaced');
    const { page, log } = await playCamp(TALK_SORREL, T13_BODY, here);
    expect(page).not.toMatch(/looked up at the same time|folded cloth/);
    const bugs = log.filter((r) => r.message === 'Sentence repair failed').map((r) => r.data.bug);
    expect(bugs, repairRows(log)).toEqual([expect.stringMatching(/re-places/), expect.stringMatching(/re-places/)]);
  }, 120_000);

  it('a token not in the REF ENUM drops the whole reply', async () => {
    const stray = T14_REPAIR.replace('"tok":"t4","use":"actor"', '"tok":"t12","use":"actor"').replace('eyes on @t4', 'eyes on @t12');
    if (stray === T14_REPAIR) throw new Error('fixture setup: token not replaced');
    const { page, log } = await playCamp(READ_SORREL, T14_BODY, stray);
    expect(page).not.toMatch(/You want the truth|gone still/);
    const bugs = log.filter((r) => r.message === 'Sentence repair failed').map((r) => r.data.bug);
    expect(bugs, repairRows(log)).toEqual([expect.stringMatching(/failed the line gate/), expect.stringMatching(/failed the line gate/)]);
  }, 120_000);
});
