/**
 * Brief 83 N5 — Quick start carries what was chosen.
 * All three real runs narrated RPG 56001 T1 Quick start as an abstract "choice" ("Nothing about the room changed").
 * The writer was told "Jax chose." with ENGINE RESULT "Vessa said nothing.": the origin the pick settled never
 * reached the packet. The red reads the writer packet on the live path for the recorded 83v T1 body.
 */
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { backgroundDef } from '../../game/tabletop/characterBuild';
import { baseSettings, installNodeShims, newRpg56001, playRecorded, RPG_56001_83V } from './rpg56001Walk83v';
import { writerQueue } from './writerQueue';

vi.mock('../../game/aiService', async (orig) => (await import('./writerQueue')).mockAiService(await orig()));

beforeAll(() => installNodeShims());

describe('brief 83 N5 — the Quick start packet names the settled origin', () => {
  it('must-fail-first: 83v RPG T1 Quick start tells the writer the origin it settled', async () => {
    writerQueue.payloads = [];
    const after = await playRecorded(newRpg56001(), baseSettings(), [RPG_56001_83V.t1]);
    const origin = after.character?.origin;
    expect(origin, 'fixture setup: Quick start settled no origin').toBeTruthy();
    const packet = writerQueue.payloads.find((p) => p.includes('COMPLETED EVENT:')) ?? '';
    expect(packet, 'fixture setup: no writer packet').not.toBe('');
    const engineLine = packet.split('\n').find((l) => l.startsWith('ENGINE RESULT:')) ?? '';
    expect(engineLine, packet).toContain(`Origin: ${backgroundDef(origin!).name}`);
  }, 120_000);
});
