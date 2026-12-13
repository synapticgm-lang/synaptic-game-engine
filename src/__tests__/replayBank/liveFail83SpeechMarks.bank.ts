/**
 * Brief 83 N1 — a typed `fn:speech` line prints as written: its quote marks and its tag stay.
 * Recorded real-writer bodies (DeepSeek), 82 real RPG-only salt-road-heist 56001 (`82-real-prose-walk-rpg.md`):
 * - T2 Search: `Vessa leaned in … "That's a good find," she said. "Any idea who left it here?"` printed as
 *   "That's a good find. Any idea who left it here?" (no quote marks, no speaker).
 * - T5 Turn back: `"You want the caravan," Vessa said. "I could tell you …"` printed as
 *   "You want the caravan. I could tell you what the wagons look like."
 * Brief 84 P2 — 83 real RPG-only 56001 T2 Search (`83-real-prose-walk-rpg.md`): the whole line was one quote,
 *   `"That's been under there a while. … Your call."`, and printed with no marks.
 */
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { ORIGIN_QUICK_START_CHIP } from '../../game/rules/rpgOrigin';
import {
  baseSettings,
  chip,
  installNodeShims,
  lastGmPage,
  newRpg56001,
  playRecorded,
  RPG_56001_83RPG,
  type RecordedTurn,
} from './rpg56001Walk83v';

vi.mock('../../game/aiService', async (orig) => (await import('./writerQueue')).mockAiService(await orig()));

const WAYSTATION_PACKET = [
  't1  place:consul-caravan-camp  place  "Consul Caravan Camp"',
  't2  place:safehouse-alley  place  "Safehouse Alley"',
  't3  place:harbor-fence  place  "Harbor Fence"',
  't4  place:bribe-market  place  "Bribe Market"',
  't5  here  place  "Salt Road Waystation"',
  't6  cast:vessa  person  "Vessa"',
  't7  kit:road-clothes  kit  "road clothes"',
].join('\n');
const ROAD_PACKET = [
  't1  place:salt-road-waystation  place  "Salt Road Waystation"',
  't2  place:consul-caravan-camp  place  "Consul Caravan Camp"',
  't3  here  place  "the back streets"',
  't4  kit:road-clothes  kit  "road clothes"',
].join('\n');

const T1: RecordedTurn = {
  pick: () => ORIGIN_QUICK_START_CHIP,
  packet: WAYSTATION_PACKET,
  body: '{"lines":[{"fn":"action","speaker_tok":null,"text":"Jax stood at the table in the Salt Road Waystation and made the call, and the choice landed in the quiet of the room with nothing to soften it."},{"fn":"react","speaker_tok":null,"text":"Vessa said nothing at all — she just looked at Jax, wary and curt, her plain face giving away only that she had heard."},{"fn":"hook","speaker_tok":null,"text":"Her stillness stayed on the air of the waystation, one question sitting behind her eyes."}],"newPlaces":[],"proposals":[],"refs":[{"id":"place:safehouse-alley","tok":"t2","use":"place"},{"id":"cast:vessa","tok":"t6","use":"actor"}]}',
  repair: 'Jax stood at the table in the Salt Road Waystation, and the choice landed in the quiet of the room with nothing to soften it.',
};
const T2: RecordedTurn = {
  pick: (s) => chip(s, 'Search the area'),
  packet: `${WAYSTATION_PACKET}\nt8  kit:longsword  carried  "Longsword"`,
  body: '{"lines":[{"fn":"action","speaker_tok":null,"text":"Jax checked the waystation\'s corners and floorboards, and there under a loose plank they found a longsword. The blade was bare, plain, and clean enough to use."},{"fn":"speech","speaker_tok":"t6","text":"Vessa leaned in from the doorway and looked at what Jax was holding. \\"That\'s a good find,\\" she said. \\"Any idea who left it here?\\""},{"fn":"hook","speaker_tok":null,"text":"Vessa stayed watching Jax with the sword, waiting to hear the answer."}],"newPlaces":[],"proposals":[]	,"refs":[{"id":"place:safehouse-alley","tok":"t2","use":"place"},{"id":"place:bribe-market","tok":"t4","use":"place"},{"id":"place:consul-caravan-camp","tok":"t1","use":"place"},{"id":"here","tok":"t5","use":"place"},{"id":"cast:vessa","tok":"t6","use":"actor"},{"id":"kit:road-clothes","tok":"t7","use":"worn"},{"id":"kit:longsword","tok":"t8","use":"prop_used"},{"id":"place:harbor-fence","tok":"t3","use":"place"}]}',
  repair: "Jax found the longsword where it leaned against the waystation's wall.",
};
const T3: RecordedTurn = {
  pick: (s) => chip(s, 'Travel toward Consul Caravan Camp'),
  packet: ROAD_PACKET,
  body: '{"lines":[{"fn":"place","speaker_tok":null,"text":"The back streets ran narrow behind the waystation, walled on both sides by sagging sheds and crooked fences. Weeds pushed up through the cracks in the stones."},{"fn":"action","speaker_tok":null,"text":"Jax left @t1 behind and walked on toward @t2, their @t4 pulled tight against the cold, the longsword riding awkward on their back because their hands were empty."},{"fn":"react","speaker_tok":null,"text":"A stray dog nosed through a tipped-over barrel, looked up once, and went back to its business."},{"fn":"hook","speaker_tok":null,"text":"Ahead, a laundry line snapped in the wind between two buildings, and somewhere past it a low whistle drifted over the rooftops."}],"newPlaces":[]  ,"proposals":[]  ,"refs":[{"id":"here","tok":"t3","use":"place"},{"id":"place:consul-caravan-camp","tok":"t2","use":"place"},{"id":"place:salt-road-waystation","tok":"t1","use":"place"},{"id":"kit:road-clothes","tok":"t4","use":"worn"}]}',
};
const T4: RecordedTurn = {
  pick: (s) => chip(s, 'Wait'),
  packet: ROAD_PACKET,
  body: '{"lines":[{"fn":"action","speaker_tok":null,"text":"Jax stood still on the road between the waystation and the caravan camp and did not move. The morning was cool, and the ruts in the road were dry under their boots."},{"fn":"react","speaker_tok":null,"text":"Nothing changed. No one came along the road, and no sound came from either direction."},{"fn":"hook","speaker_tok":null,"text":"Far off, past the bend, the caravan camp\'s fires were still lit, and a single thin line of smoke went up into the pale sky."}],"newPlaces":[], "proposals":[] , "refs":[{"id":"place:salt-road-waystation","tok":"t1","use":"place"},{"id":"place:consul-caravan-camp","tok":"t2","use":"place"},{"id":"here","tok":"t3","use":"place"},{"id":"kit:road-clothes","tok":"t4","use":"worn"}]}',
  repair: 'Jax stood still on the back streets between the Salt Road Waystation and the Consul Caravan Camp in the morning, the camp still ahead.',
};
const T5: RecordedTurn = {
  pick: (s) => chip(s, 'Turn back toward Salt Road Waystation'),
  packet: WAYSTATION_PACKET,
  body: '{"lines":[{"fn":"action","speaker_tok":null,"text":"Jax walked the first stretch of the Salt Road out past the lampposts, then stopped where the road bent toward the caravan camp. The dark did not thin. A cold wind cut through Jax\'s road clothes. Nothing out there promised anything. Jax turned around and came back inside."},{"fn":"react","speaker_tok":"t6","text":"Vessa was still at the table where Jax had left them. They looked up when the door swung, and they did not look surprised. \\"Back already,\\" they said, and pushed the bench out with one foot."},{"fn":"speech","speaker_tok":"t6","text":"\\"You want the caravan,\\" Vessa said. \\"I could tell you what the wagons look like. What they roll under. What they smell like by morning.\\""},{"fn":"hook","speaker_tok":null,"text":"The fire was low in the grate, and there was still space on the bench beside Vessa."}],"newPlaces":[],"proposals":[]  ,"refs":[{"id":"place:safehouse-alley","tok":"t2","use":"place"},{"id":"place:harbor-fence","tok":"t3","use":"place"},{"id":"place:bribe-market","tok":"t4","use":"place"},{"id":"here","tok":"t5","use":"place"},{"id":"cast:vessa","tok":"t6","use":"actor"},{"id":"kit:road-clothes","tok":"t7","use":"worn"}]}',
};

describe('brief 83 N1 — typed speech keeps its quote marks and its tag', () => {
  beforeAll(() => {
    installNodeShims();
  });

  it('must-fail-first: 82 RPG-only T2 prints "That\'s a good find," in quote marks', async () => {
    const page = lastGmPage(await playRecorded(newRpg56001(), baseSettings(), [T1, T2]));
    expect(page, page).toContain('"That\'s a good find,"');
  }, 120_000);

  it('must-fail-first: 82 RPG-only T5 prints "You want the caravan," in quote marks', async () => {
    const page = lastGmPage(await playRecorded(newRpg56001(), baseSettings(), [T1, T2, T3, T4, T5]));
    expect(page, page).toContain('"You want the caravan,"');
  }, 120_000);

  it('must-fail-first: 83 RPG-only T2 whole-line quote keeps its opening mark', async () => {
    const page = lastGmPage(await playRecorded(newRpg56001(), baseSettings(), [RPG_56001_83RPG.t1, RPG_56001_83RPG.t2]));
    expect(page, page).toContain('"That\'s been under there a while.');
  }, 120_000);
});
