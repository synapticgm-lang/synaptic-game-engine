/**
 * Brief 94 fault B — a speech line complete in the writer's raw body arrived cut on the page (5 Dec 2026 DeepSeek walk).
 * - Tabletop cursed-keep 56002 T1: `"Toll Stone's up ahead," she said. "Camp past it. Five of them."` printed as
 *   `She nodded once. Five of them."`.
 * - RPG salt-road-heist 56001 T10: `"Name's Elric Crane," he said. "The road ahead runs through our camp. That costs. …"`
 *   printed starting mid-quote at `That costs.`.
 * `stripUnauthorizedNpcSpeech` split the page inside open quotes and judged the pieces apart. A quoted utterance
 * (opening mark to closing mark, with its said-tag) is kept whole or removed whole.
 *
 * Live path: `resolveTurnHeadless` with the writer double returning the recorded Call 1 bodies verbatim. The walk's
 * RPG T10 Travel roll cannot be reached offline, so its body runs on the 93b road-meeting turn, whose REF ENUM holds
 * the same `road:elric-crane` meeting and `present:thugs` rows.
 */
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { baseSettings, installNodeShims, lastGmPage, newRpg56001 } from '../__tests__/replayBank/rpg56001Walk83v';
import { resetWriterQueue, writerQueue } from '../__tests__/replayBank/writerQueue';
import { buildNewGameState, stampOpening } from './fateAutoplay';
import { mulberry32 } from './fatePick';
import { resolveTurnHeadless } from './resolveTurn';
import { ORIGIN_QUICK_START_CHIP } from './rules/rpgOrigin';
import { pinDice } from './seededRng';
import { setActiveSubscriptionTier } from './subscriptionTiers';
import { enableAutoplayTestLab } from './testLab';
import { journeyPadChips, roadEncounterLevel } from './travelJourney';
import type { GameState } from './types';

vi.mock('./aiService', async (orig) => (await import('../__tests__/replayBank/writerQueue')).mockAiService(await orig()));

const DND_T1_PACKET = [
  't1  place:keep-gate  place  "Keep Gate"',
  't2  place:greyhollow-inn  place  "Greyhollow Inn"',
  't3  here  place  "the open road"',
  't4  present:edda-coyne  person  "Edda Coyne"',
  't5  present:col-tew  person  "Col Tew"',
  't6  present:tamsin-oakley  person  "Tamsin Oakley"',
  't7  present:jora-pike  person  "Jora Pike"',
].join('\n');
const DND_T1_BODY = String.raw`{"lines":[{"fn":"place","speaker_tok":null,"text":"@t3 wound away from @t1, hard-packed dirt between low grass, and the wind carried the smell of wet field and woodsmoke. @t4 stood at the edge of the verge with a bow across her back."},{"fn":"action","speaker_tok":null,"text":"Jax shouldered their pack and walked on, heading for @t2."},{"fn":"react","speaker_tok":null,"text":"@t4 did not raise her bow. She nodded once. \"Toll Stone's up ahead,\" she said. \"Camp past it. Five of them.\""},{"fn":"hook","speaker_tok":null,"text":"Farther on, a squat grey stone stood in the road, and beyond it a cookfire burned low, with a figure sitting beside it."}] ,"newPlaces":[] ,"refs":[{"id":"place:keep-gate","tok":"t1","use":"place"},{"id":"place:greyhollow-inn","tok":"t2","use":"place"},{"id":"here","tok":"t3","use":"place"},{"id":"present:edda-coyne","tok":"t4","use":"actor"}]}`;

const RPG_T10_PACKET = [
  't1  place:safehouse-alley  place  "Safehouse Alley"',
  't2  place:consul-caravan-camp  place  "Consul Caravan Camp"',
  't3  here  place  "the back streets"',
  't4  road:elric-crane  meeting  "Elric Crane"',
  't5  present:thugs  person  "thugs"',
  't6  kit:road-clothes  kit  "road clothes"',
].join('\n');
const RPG_T10_BODY = String.raw`{"lines":[{"fn":"action","speaker_tok":null,"text":"The back streets ran behind the boarded shops and the cheap inns, narrow and rutted, and the smell of wet stone and old fish rose from the gutters. Jax set one foot in front of the other toward the caravan camp, and the road clothes moved with them, light and worn thin at the elbows."},{"fn":"react","speaker_tok":null,"text":"A tall man stepped out from the dark of a doorway. He had a broken nose bent off to one side, and he held his hands loose, the way someone does when they have done this before. Behind him stood two thugs, wide in the shoulders and still as posts. The tall man spoke first, civil and calm. \"Name's Elric Crane,\" he said. \"The road ahead runs through our camp. That costs. Coin, goods, or a favor owed. Pay the toll, and you and your sword pass on through.\""},{"fn":"hook","speaker_tok":null,"text":"Elric Crane waited with his hand out, palm up, watching Jax's face and not the hand."}],"newPlaces":[],"refs":[{"id":"place:safehouse-alley","tok":"t1","use":"place"},{"id":"place:consul-caravan-camp","tok":"t2","use":"place"},{"id":"here","tok":"t3","use":"place"},{"id":"road:elric-crane","tok":"t4","use":"actor"},{"id":"present:thugs","tok":"t5","use":"actor"},{"id":"kit:road-clothes","tok":"t6","use":"worn"}]}`;

/** Straight and curly quote marks on the page: an even count means no stranded opening or closing mark. */
const quoteMarks = (page: string) => (page.match(/["\u201c\u201d]/g) ?? []).length;

describe('brief 94 fault B — a quoted utterance is kept whole or removed whole', () => {
  beforeAll(() => {
    installNodeShims();
  });

  it("must-fail-first: tabletop 56002 T1 keeps Edda Coyne's utterance whole or drops it whole", async () => {
    resetWriterQueue();
    pinDice(mulberry32(56002 ^ 0xd1ce5));
    enableAutoplayTestLab('free');
    setActiveSubscriptionTier('free');
    let state = stampOpening(
      buildNewGameState({ bibleId: 'cursed-keep', characterName: 'Jax', seed: 56002, personality: 'chilled-gm', engineMode: 'dnd', tabletopCreation: true }).state,
    );
    const travel = (state.offeredPad?.chips ?? []).find((c) => c.label === 'Travel toward Greyhollow Inn');
    if (!travel) throw new Error(`fixture setup: no Greyhollow Inn chip on ${JSON.stringify(state.offeredPad?.chips)}`);
    writerQueue.text = DND_T1_BODY;
    writerQueue.recordedPacket = DND_T1_PACKET;
    writerQueue.repairText = '';
    state = await resolveTurnHeadless(state, baseSettings(), travel.actionId, { dryRun: false });
    pinDice(null);
    expect(writerQueue.openRouterCalls).toBe(0);
    const page = lastGmPage(state);
    expect(page, 'fixture setup: the turn committed the recorded page').toMatch(/Edda Coyne stood at the edge of the verge/);
    expect(quoteMarks(page) % 2, page).toBe(0);
    const whole = page.includes('"Toll Stone\'s up ahead," she said. "Camp past it. Five of them."');
    const none = !/Toll Stone's up ahead|Camp past it|Five of them/.test(page);
    expect(whole || none, page).toBe(true);
  }, 120_000);

  it("must-fail-first: RPG 56001 T10 keeps Elric Crane's utterance whole or drops it whole", async () => {
    const settings = baseSettings();
    let state = newRpg56001();
    state = await resolveTurnHeadless(state, settings, ORIGIN_QUICK_START_CHIP, { dryRun: false });
    const travel = (state.offeredPad?.chips ?? []).find((c) => /^Travel toward /.test(c.label));
    if (!travel) throw new Error(`fixture setup: no Travel chip on ${JSON.stringify(state.offeredPad?.chips)}`);
    state = await resolveTurnHeadless(state, settings, travel.actionId, { dryRun: false });
    const j = state.journey;
    if (!j) throw new Error('fixture setup: Travel left the waystation');
    const met: GameState = {
      ...state,
      journey: {
        ...j,
        encounter: { kind: 'thugs', level: roadEncounterLevel(state, j.areaTier ?? 1), stretch: j.legsDone, dangerous: false, count: 2, want: 'a toll for the road', name: 'Elric Crane' },
      },
    };
    const chips = journeyPadChips(met);
    const talk = chips.find((c) => c.actionId === 'journey:meeting:thugs:talk');
    if (!talk) throw new Error(`fixture setup: no Talk chip on ${JSON.stringify(chips)}`);
    writerQueue.text = RPG_T10_BODY;
    writerQueue.recordedPacket = RPG_T10_PACKET;
    writerQueue.repairText = '';
    const before = writerQueue.payloads.length;
    pinDice(() => 0.01);
    const next = await resolveTurnHeadless(
      { ...met, offeredPad: { turn: met.turn ?? 0, choices: chips.map((c) => c.label), chips } },
      settings,
      talk.actionId,
      { dryRun: false },
    );
    pinDice(null);
    expect(writerQueue.payloads[before] ?? '', "fixture setup: the walk's meeting rows").toMatch(/^t\d+\s+road:elric-crane\s+meeting\s/m);
    const page = lastGmPage(next);
    expect(page, 'fixture setup: the turn committed the recorded page').toMatch(/The tall man spoke first, civil and calm\./);
    expect(quoteMarks(page) % 2, page).toBe(0);
    const whole = page.includes(
      '"Name\'s Elric Crane," he said. "The road ahead runs through our camp. That costs. Coin, goods, or a favor owed. Pay the toll, and you and your sword pass on through."',
    );
    const none = !/Name's Elric Crane|The road ahead runs|That costs|pass on through/.test(page);
    expect(whole || none, page).toBe(true);
  }, 120_000);
});
