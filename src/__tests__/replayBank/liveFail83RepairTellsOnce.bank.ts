/**
 * Brief 83 N2 — the repair replaces what it was asked to replace, and nothing is told twice.
 * Recorded real-writer bodies + repair replies (DeepSeek):
 * - 83v all-mode RPG salt-road-heist 56001 T2 Search (`83v-real-prose-all.md`): the page read "Jax searched along the
 *   dusty floorboards and found a Longsword. They pulled out a Longsword."
 * - 82 all-mode DnD cursed-keep 56002 T3 Sneak into the camp (`82-real-prose-walk.md`): the repair reply's "a dry
 *   branch snapped sharp under their boot" sat beside the original "The dry grass snapped under their boot".
 */
import { beforeAll, describe, expect, it, vi } from 'vitest';
import {
  baseSettings,
  chip,
  installNodeShims,
  lastGmPage,
  newRpg56001,
  newWalkGame,
  playRecorded,
  RPG_56001_83V,
} from './rpg56001Walk83v';

vi.mock('../../game/aiService', async (orig) => (await import('./writerQueue')).mockAiService(await orig()));

const DND_T1_PACKET = [
  't1  place:keep-gate  place  "Keep Gate"',
  't2  place:greyhollow-inn  place  "Greyhollow Inn"',
  't3  here  place  "the open road"',
  't4  present:edda-coyne  person  "Edda Coyne"',
  't5  present:col-tew  person  "Col Tew"',
  't6  present:tamsin-oakley  person  "Tamsin Oakley"',
  't7  present:jora-pike  person  "Jora Pike"',
].join('\n');
const DND_T1_BODY = '{"lines":[{"fn":"place","speaker_tok":null,"text":"The open road ran grey and rutted between hedges, and the wind smelled of wet stone. The Toll Stone stood at the roadside, worn smooth and tipped a little to one side."},{"fn":"action","speaker_tok":null,"text":"Jax walked on from the keep gate, spear resting easy in one hand, boots turning up pale dust as they set their eyes ahead toward Greyhollow Inn."},{"fn":"react","speaker_tok":"t4","text":"Edda Coyne watched them pass without a word, arms folded, as if she already knew the shape of this road."},{"fn":"hook","speaker_tok":null,"text":"Smoke curled up ahead from a low camp beside the way, and a figure at the cookfire looked straight at Jax and waited."}],"newPlaces":[],"proposals":[],"refs":[{"id":"place:keep-gate","tok":"t1","use":"place"},{"id":"place:greyhollow-inn","tok":"t2","use":"place"},{"id":"here","tok":"t3","use":"place"},{"id":"present:edda-coyne","tok":"t4","use":"actor"}]}';
const DND_T2_PACKET = [
  't1  place:keep-gate  place  "Keep Gate"',
  't2  place:greyhollow-inn  place  "Greyhollow Inn"',
  't3  here  place  "the open road"',
].join('\n');
const DND_T2_BODY = '{"lines":[{"fn":"place","speaker_tok":null,"text":"The road ran flat and pale between @t1 and @t2, and by midday the smell of woodsmoke cut across it."},{"fn":"action","speaker_tok":null,"text":"Jax stepped off the track toward the grey drift of it, spear easy in one hand, and five figures by a cookfire turned their heads."},{"fn":"react","speaker_tok":null,"text":"Nobody reached for a weapon. A woman Jax knew as @t8 looked up from the pot and nodded, and a thin man in a herald\'s coat stayed seated, watching."},{"fn":"hook","speaker_tok":null,"text":"Sorrel Dale lifted a folded square of salt fish from a crate and held it toward the fire, and beside it sat a bundle of good arrows she had not put away."}] ,"newPlaces":[] ,"refs":[{"id":"place:keep-gate","tok":"t1","use":"place"},{"id":"place:greyhollow-inn","tok":"t2","use":"place"},{"id":"here","tok":"t3","use":"place"}]}';
const DND_T2_REPAIR = 'The road ran flat and pale between Keep Gate and Greyhollow Inn, and by midday the smell of woodsmoke cut across it from a camp of five just off the verge, sixty feet ahead.';
const DND_T3_PACKET = [
  't1  place:keep-gate  place  "Keep Gate"',
  't2  place:greyhollow-inn  place  "Greyhollow Inn"',
  't3  here  place  "the open road"',
  't4  encounter:the-camp-s-champion  person  "the camp\'s champion"',
].join('\n');
const DND_T3_BODY = '{"lines":[{"fn":"action","speaker_tok":null,"text":"Jax crept low toward the fire, spear steady in hand. The dry grass snapped under their boot, and a dog began to bark."},{"fn":"react","speaker_tok":"t4","text":"The camp\'s champion lurched up from the bedroll and grabbed for a weapon."},{"fn":"hook","speaker_tok":null,"text":"The champion now stood between Jax and the fire, eyes fixed on them."}] ,"newPlaces":[] ,"refs":[{"id":"place:keep-gate","tok":"t1","use":"place"},{"id":"place:greyhollow-inn","tok":"t2","use":"place"},{"id":"here","tok":"t3","use":"place"},{"id":"encounter:the-camp-s-champion","tok":"t4","use":"actor"}]}';
const DND_T3_REPAIR = "Jax darted from the road's edge toward the fire and made it only halfway before a dry branch snapped sharp under their boot; spear steady, they froze in the open as the camp's champion rose to its feet.";

const count = (page: string, word: RegExp) => (page.match(word) ?? []).length;

describe('brief 83 N2 — the repair replaces what it was asked to replace; nothing is told twice', () => {
  beforeAll(() => {
    installNodeShims();
  });

  it('must-fail-first: 83v RPG 56001 T2 Search tells the Longsword find once', async () => {
    const { t1, t2 } = RPG_56001_83V;
    const page = lastGmPage(await playRecorded(newRpg56001(), baseSettings(), [t1, t2]));
    expect(count(page, /\bLongsword\b/g), page).toBe(1);
  }, 120_000);

  it('must-fail-first: 82 DnD 56002 T3 Sneak into the camp tells the snap underfoot once', async () => {
    const page = lastGmPage(
      await playRecorded(newWalkGame('cursed-keep', 56002, 'dnd'), baseSettings(), [
        { pick: (s) => chip(s, 'Travel toward Greyhollow Inn'), packet: DND_T1_PACKET, body: DND_T1_BODY },
        { pick: (s) => chip(s, 'Approach the camp'), packet: DND_T2_PACKET, body: DND_T2_BODY, repair: DND_T2_REPAIR },
        { pick: (s) => chip(s, 'Sneak into the camp'), packet: DND_T3_PACKET, body: DND_T3_BODY, repair: DND_T3_REPAIR },
      ]),
    );
    expect(count(page, /\bsnapped\b/g), page).toBe(1);
  }, 120_000);
});
