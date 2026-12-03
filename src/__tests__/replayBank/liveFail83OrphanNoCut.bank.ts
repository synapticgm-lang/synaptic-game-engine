/**
 * Brief 83 S2 — a bound-id fault whose display is on no span of the page put nothing wrong on the page, so it cuts
 * no span. Recorded real-writer bodies (DeepSeek):
 * - 83v all-mode RPG salt-road-heist 56001 T4 Wait (`83v-real-prose-all.md`): `place:salt-road-waystation` is bound
 *   but never named; its fault was pinned on the first narration span and "Jax stood still and listened." was cut.
 * - 80v all-mode RPG 56001 T1 Quick start (`80v-real-prose-all.md`): `place:safehouse-alley` is bound but never
 *   named; its fault was pinned on "Jax stood inside the Salt Road Waystation …" (80 C1).
 */
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { ORIGIN_QUICK_START_CHIP } from '../../game/rules/rpgOrigin';
import { baseSettings, installNodeShims, lastGmPage, newRpg56001, playRecorded, RPG_56001_83V } from './rpg56001Walk83v';

vi.mock('../../game/aiService', async (orig) => (await import('./writerQueue')).mockAiService(await orig()));

const T1_80V_PACKET = [
  't1  place:consul-caravan-camp  place  "Consul Caravan Camp"',
  't2  place:safehouse-alley  place  "Safehouse Alley"',
  't3  place:harbor-fence  place  "Harbor Fence"',
  't4  place:bribe-market  place  "Bribe Market"',
  't5  here  place  "Salt Road Waystation"',
  't6  cast:vessa  person  "Vessa"',
  't7  kit:road-clothes  kit  "road clothes"',
].join('\n');
const T1_80V_BODY = '{"lines":[{"fn":"action","speaker_tok":null,"text":"Jax stood inside the Salt Road Waystation and chose what kind of person to be. The choice settled on them like a coat, and it had a name: acolyte of a faith they had carried a long way from home."},{"fn":"react","speaker_tok":"t6","text":"@t6 said nothing. She looked at Jax across the waystation floor and waited, one hand loose at her side."},{"fn":"hook","speaker_tok":null,"text":"On the bench between them sat a small cloth-wrapped package. Near the door, the road outside was quiet, and the sign toward @t1 still pointed north."}],"newPlaces":[] , "proposals":[] , "refs":[{"id":"place:safehouse-alley","tok":"t2","use":"place"},{"id":"here","tok":"t5","use":"place"},{"id":"cast:vessa","tok":"t6","use":"actor"}]}';
const T1_80V_REPAIR = "Jax lingered in the shadowed mouth of the alley behind the Salt Road Waystation, weighing what kind of person to be.\nthe waystation's rear door stood barred, and the sign toward Consul Caravan Camp still pointed north.";

describe('brief 83 S2 — a fault with no span on the page cuts no span', () => {
  beforeAll(() => {
    installNodeShims();
  });

  it('must-fail-first: 83v RPG 56001 T4 Wait keeps its action line "Jax stood still and listened."', async () => {
    const { t1, t2, t3, t4 } = RPG_56001_83V;
    const page = lastGmPage(await playRecorded(newRpg56001(), baseSettings(), [t1, t2, t3, t4]));
    expect(page, page).toContain('Jax stood still and listened.');
  }, 120_000);

  it('must-fail-first: 80v RPG 56001 T1 Quick start keeps its first sentence "Jax stood inside the Salt Road Waystation"', async () => {
    const page = lastGmPage(
      await playRecorded(newRpg56001(), baseSettings(), [
        { pick: () => ORIGIN_QUICK_START_CHIP, packet: T1_80V_PACKET, body: T1_80V_BODY, repair: T1_80V_REPAIR },
      ]),
    );
    expect(page, page).toContain('Jax stood inside the Salt Road Waystation and chose what kind of person to be.');
  }, 120_000);
});
