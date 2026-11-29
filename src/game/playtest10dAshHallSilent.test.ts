/**
 * 2026-09-10d — Ash hall: hall questions stay on the card stitch.
 * Silent settle stubs and quest XP must not fire on name-lock talk.
 */
import {
  publicStampIdentityHolds,
  readPublicStampIdentity,
} from './publicStampFiles';
import {
  describe,
  expect,
  it,
} from 'vitest';
import {
  HUD_BUILD_STAMP,
} from '../components/Hud';
import {
  BUILD_STAMP,
} from './runManifest';
import {
  STAGNATION_MID_WRITER_ENABLED,
} from './writerPolicy';

describe('playtest10d — ash hall Silent break', () => {
  it('HUD/BUILD stay on the 10 line, Mid writer OFF', () => {
    expect(readPublicStampIdentity().build.length).toBeGreaterThan(0);
    expect(publicStampIdentityHolds()).toBe(true);
    expect(readPublicStampIdentity()).toMatchObject({
      hud: HUD_BUILD_STAMP,
      build: BUILD_STAMP,
      htmlComment: BUILD_STAMP,
      htmlMeta: BUILD_STAMP,
      versionHud: BUILD_STAMP,
      versionBuild: BUILD_STAMP,
    });
    expect(STAGNATION_MID_WRITER_ENABLED).toBe(false);
  });
});

