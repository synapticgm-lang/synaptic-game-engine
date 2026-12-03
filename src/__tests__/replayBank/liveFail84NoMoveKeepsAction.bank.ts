/**
 * Brief 84 P1 — a place ref on a no-move beat is not a fault, and a fault with no span on the page cuts no span.
 * Recorded real-writer bodies and repair replies (DeepSeek), replayed on the live path (`resolveTurnHeadless`):
 * - 83 default LitRPG summoned-pact 56000 T1–T4 (`83-real-prose-walk-default.md`): T4 Wait lost its action line
 *   "Jax stood still in the wide open space…" and the Contract Hall hook.
 * - 84v all-mode LitRPG 56000 T1–T2 (`84v-real-prose-all.md`): T2 Reach into the pocket ended on Try again.
 * - 83 RPG-only salt-road-heist 56001 T1–T2 (`83-real-prose-walk-rpg.md`): the T2 hook was cut after the place name.
 */
import { beforeAll, describe, expect, it, vi } from 'vitest';
import {
  baseSettings,
  chip,
  installNodeShims,
  lastGmPage,
  LITRPG_56000_82,
  newLitrpg56000,
  newRpg56001,
  playRecorded,
  RPG_56001_83V,
  type RecordedTurn,
} from './rpg56001Walk83v';

vi.mock('../../game/aiService', async (orig) => (await import('./writerQueue')).mockAiService(await orig()));

const ROAD = LITRPG_56000_82.t1.packet;
const CLOSE = LITRPG_56000_82.t3.packet;

/** 83-real-prose-walk-default.md litrpg turns 1–4: Call 1 raw body, Call 2 (repair) raw body where recorded. */
const DEFAULT_83: RecordedTurn[] = [
  {
    pick: (s) => chip(s, 'Travel toward Cathedral Close'),
    packet: ROAD,
    body: String.raw`{"lines":[{"fn":"place","speaker_tok":"t2","text":"The back streets ran narrow between tall stone walls. Old boards covered some of the windows, and a broken cart sat tipped against a curb. Weeds grew up through the cracks in the paving."},{"fn":"action","speaker_tok":"t2","text":"Jax walked on from the stone outline of the building that was gone, heading for @t1. They stayed in their own thin clothes, and each bare footstep on the cold road told them staying still was worse than moving."},{"fn":"react","speaker_tok":"t2","text":"Nothing answered. No door opened, and no face looked out from the dark windows as they passed."},{"fn":"hook","speaker_tok":"t1","text":"Ahead, the tops of tall towers stood over the rooftops, and a thin thread of pale light hung in the air above the road, thin and steady, like a waiting sign."}],"newPlaces":[] ,"proposals":[] ,"refs":[{"id":"place:cathedral-close","tok":"t1","use":"place"},{"id":"here","tok":"t2","use":"place"}]}`,
  },
  {
    pick: (s) => chip(s, 'Reach into the pocket'),
    packet: ROAD,
    body: String.raw`{"lines":[{"fn":"place","speaker_tok":null,"text":"Jax stood on @t2, between the stone outline of a building that is gone and @t1."},{"fn":"action","speaker_tok":null,"text":"Jax reached into the empty air at their side and found the pocket waiting there. The pocket was still empty. The readout showed the same thin lines as before and no new ones."},{"fn":"react","speaker_tok":null,"text":"The pocket was the only part of this world that answered to Jax at all. That was why they kept reaching for it. It held nothing, and it had held nothing since the light dropped Jax on this road."},{"fn":"hook","speaker_tok":null,"text":"Down the road, past the outline of the lost building, the broken towers of @t1 caught the grey morning light, and somewhere under them a bell must once have rung for people who lived here."},{"fn":"hook","speaker_tok":null,"text":"The pact was still open. The rite waited on a decision Jax had not made."}] , "newPlaces": [] , "refs":[{"id":"here","tok":"t2","use":"place"},{"id":"place:cathedral-close","tok":"t1","use":"place"} ,{"id":"kit:the-clothes-you-had-on-when-the-light-to","tok":"t3","use":"worn"} ] }`,
    repair:
      'Jax stood still on the back streets, between the stone outline of a building that is gone and Cathedral Close.\nAhead, past the outline of the lost building, the broken towers of Cathedral Close caught the grey morning light,',
  },
  {
    pick: (s) => chip(s, 'Walk on'),
    packet: CLOSE,
    body: String.raw`{"lines":[{"fn":"place","speaker_tok":null,"text":"@t5 opened around Jax. Broken pillars stood in tired rows, and an empty road ran through the middle of it."},{"fn":"action","speaker_tok":null,"text":"Jax walked in and stopped. Their shoes made a soft sound on the stone, and then it was quiet again."},{"fn":"react","speaker_tok":null,"text":"Nothing moved. No wind came up the empty street, and no one called out."},{"fn":"hook","speaker_tok":null,"text":"Ahead, a narrow stair led down under the ground, and letters over it read Undercroft. Two other roads met here too. One was a short walk to the @t1."}] ,"newPlaces":[{"exitsTo":["Contract Hall"],"kind":"landmark","name":"Cathedral Undercroft"}] ,"proposals":[] ,"refs":[{"id":"place:cathedral-undercroft","tok":"t4","use":"place"},{"id":"here","tok":"t5","use":"place"},{"id":"place:contract-hall","tok":"t1","use":"place"}]}`,
  },
  {
    pick: (s) => chip(s, 'Wait'),
    packet: CLOSE,
    body: String.raw`{"lines":[{"fn":"action","speaker_tok":null,"text":"Jax stood still in the wide open space between the great doors and the street, and the morning crept in around them."},{"fn":"react","speaker_tok":null,"text":"The @t5 sat quiet. Wind moved a loose stone back and forth on the flagstones, and somewhere behind the tall walls a bell rope creaked."},{"fn":"hook","speaker_tok":null,"text":"Ahead of Jax the great doors of @t1 stood open, and a line of light from inside fell across the threshold like a hand laid down."}],"newPlaces":[],"proposals":[] ,"refs":[{"id":"place:cathedral-undercroft","tok":"t4","use":"place"},{"id":"here","tok":"t5","use":"place"},{"id":"place:contract-hall","tok":"t1","use":"place"}]}`,
    repair:
      'Jax hung in the wide open space between the great doors, feet rooted, taking the measure of the ruin around them.\nAhead of Jax the great doors of Contract Hall gaped open, and Jax did not move toward them.',
  },
];

/** 84v-real-prose-all.md litrpg turns 1–2: Call 1 raw body, Call 2 (repair) raw body. */
const ALL_84V: RecordedTurn[] = [
  {
    pick: (s) => chip(s, 'Travel toward Cathedral Close'),
    packet: ROAD,
    body: String.raw`{"lines":[{"fn":"place","speaker_tok":null,"text":"@t2 ran behind the fallen stone outline, where the road bent away from the empty plot. Loose stones sat in the dirt, and dry weeds pushed up between them."},{"fn":"action","speaker_tok":null,"text":"Jax walked on toward @t1, keeping to the middle of the road. Their @t3 flapped around them in the cold wind."},{"fn":"react","speaker_tok":null,"text":"The wind dragged a torn scrap of paper across the ground. It caught on a stone and tore in half."},{"fn":"hook","speaker_tok":null,"text":"A square of white light hung in the air ahead of Jax, low over the road, and its letters were clear and bright."},{"fn":"speech","speaker_tok":null,"text":"The pact is drawn and waiting at @t1. Will you sign the pact, Jax?"}],"newPlaces":[],"proposals":[]  ,"refs":[{"id":"here","tok":"t2","use":"place"},{"id":"place:cathedral-close","tok":"t1","use":"place"},{"id":"kit:the-clothes-you-had-on-when-the-light-to","tok":"t3","use":"worn"}]}`,
    repair: 'He kept to the back streets between the stone outline of a building that was gone and Cathedral Close, and nobody met him on the road.',
  },
  {
    pick: (s) => chip(s, 'Reach into the pocket'),
    packet: ROAD,
    body: String.raw`{"lines":[{"fn":"action","speaker_tok":null,"text":"Jax's hand went into his pocket — the pocket of @t3, the clothes he had on when the light took him. He felt nothing new in there. It was just as empty as it was the last time he checked."},{"fn":"react","speaker_tok":null,"text":"He pulled his hand back out with nothing in it. He was still standing on @t2, and there was still no money, no tools, and no answers."},{"fn":"hook","speaker_tok":null,"text":"Not far off, past the dead outline of the building beside him, the high dark shape of @t1 stood against the morning sky."}] ,"newPlaces":[] ,"refs":[{"id":"place:cathedral-close","tok":"t1","use":"place"},{"id":"here","tok":"t2","use":"place"},{"id":"kit:the-clothes-you-had-on-when-the-light-to","tok":"t3","use":"worn"}]}`,
    repair:
      'Jax\'s hand went into their pocket — the pocket of the clothes they had on when the light took them. They felt nothing new in there. It was just as empty as it was the last time they checked. They pulled their hand back out with nothing in it. They were still standing on the back streets, and there was still no money, no tools, and no answers. Not far off, past the dead outline of the building beside them, the high dark shape of Cathedral Close stood against the morning sky.',
  },
];

/** 83-real-prose-walk-rpg.md rpg turns 1–2: Call 1 raw body, Call 2 (repair) raw body. */
const RPG_83: RecordedTurn[] = [
  {
    pick: RPG_56001_83V.t1.pick,
    packet: RPG_56001_83V.t1.packet,
    body: String.raw`{"lines":[{"fn":"action","speaker_tok":null,"text":"Jax held the Crew Token flat in one bare hand over the scarred counter and set it down between them. The token was the little iron swoop-and-anchor the temple kitchen staff gave runners who carried messages between the docks. It lay there on the wood, dark and simple. Jax kept both hands in view on the counter, the way the temple had taught them to move through other people's rooms: slowly, and without surprising anyone."},{"fn":"react","speaker_tok":null,"text":"@t6 looked at the token, then at Jax, and did not touch it. Her shoulders stayed tight under her coat. She said nothing, so the quiet of @t5 grew longer than it needed to be, and the lamp above the counter buzzed on its hook."},{"fn":"hook","speaker_tok":null,"text":"@t6 drew her hand back inside her sleeve and left the token where Jax had set it, eyes now fixed on the road-side door behind Jax as if she were counting who else might walk in before she spoke."}] , "newPlaces": [] , "proposals": [] , "refs": [{"id":"place:safehouse-alley","tok":"t2","use":"place"},{"id":"place:bribe-market","tok":"t4","use":"place"},{"id":"here","tok":"t5","use":"place"},{"id":"cast:vessa","tok":"t6","use":"actor"}]}`,
    repair:
      'Jax held the Crew Token flat in one bare hand over the scarred counter, the same hand that had once poured temple offerings, and set it down between them.',
  },
  {
    pick: RPG_56001_83V.t2.pick,
    packet: RPG_56001_83V.t2.packet,
    body: String.raw`{"lines":[{"fn":"action","speaker_tok":null,"text":"Jax ran their hands along the underside of the bench near the back wall, and their fingers closed on a leather strap. A Longsword was tucked there, blade wrapped in cloth, hilt worn smooth by someone's grip."},{"fn":"react","speaker_tok":null,"text":"@t6 watched from a few steps away. Vessa stayed where she was, arms crossed tight."},{"fn":"speech","speaker_tok":"t6","text":"\"That's been under there a while. Whoever left it isn't missing it yet. It's yours to carry — or to trade. Your call.\""},{"fn":"hook","speaker_tok":null,"text":"Rain ticked against @t5's shutter boards, and beyond the door the @t4 road stayed gray and empty toward @t1."}],"newPlaces":[],
"proposals":[{"strategy":"investigate","summary":"Trace who left the Longsword tucked under the waystation bench and what it has to do with the caravan.","techLevel":0,"title":"The Hidden Blade"}],
"refs":[{"id":"cast:vessa","tok":"t6","use":"actor"},
{"id":"here","tok":"t5","use":"place"},
{"id":"place:consul-caravan-camp","tok":"t1","use":"place"},
{"id":"place:bribe-market","tok":"t4","use":"place"}]}`,
    repair: 'Beyond the door the Bribe Market road stayed gray and empty, and Jax did not step onto it.',
  },
];

describe('brief 84 P1 — a no-move beat keeps its action line and its hook', () => {
  beforeAll(() => {
    installNodeShims();
  });

  it('must-fail-first: 83 default LitRPG 56000 T4 Wait prints its action line', async () => {
    const state = await playRecorded(newLitrpg56000(), baseSettings(), DEFAULT_83);
    const page = lastGmPage(state);
    expect(page, page).toContain('Jax stood still in the wide open space');
  }, 180_000);

  it('must-fail-first: 84v LitRPG 56000 T2 Reach into the pocket is a page, not Try again', async () => {
    const state = await playRecorded(newLitrpg56000(), baseSettings(), ALL_84V);
    const page = lastGmPage(state);
    expect(page, page).not.toMatch(/Try again/);
    expect(page, page).toContain("Jax's hand went into");
  }, 180_000);

  it('must-fail-first: 83 RPG 56001 T2 Search keeps the hook past the place name', async () => {
    const state = await playRecorded(newRpg56001(), baseSettings(), RPG_83);
    const page = lastGmPage(state);
    expect(page, page).toContain('beyond the door');
  }, 180_000);
});
