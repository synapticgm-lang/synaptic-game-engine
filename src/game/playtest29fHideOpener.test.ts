import { describe, expect, it } from 'vitest';
import { HUD_BUILD_STAMP } from '../components/Hud';
import { BUILD_STAMP } from './runManifest';
import { STAGNATION_MID_WRITER_ENABLED } from './writerPolicy';

describe('playtest29f — hide/show chrome + stitch opener variety', () => {
  it('stamp is 2026-08-29 and Mid writer stays OFF', () => {
    expect(BUILD_STAMP >= '2026-08-29f').toBe(true);
    expect(HUD_BUILD_STAMP >= '2026-08-29f').toBe(true);
    expect(STAGNATION_MID_WRITER_ENABLED).toBe(false);
  });
});
