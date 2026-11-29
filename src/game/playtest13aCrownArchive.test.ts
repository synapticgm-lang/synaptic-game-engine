/**
 * Batch 13a — Crown archive: prose face, play-session thumbs, retire drought stubs.
 * Sign/read/outline the page is a card act, not Look/Wait Silent settle.
 * Mid writer OFF. No SNAPSHOT/CRAFT.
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
  readFileSync,
} from 'node:fs';
import {
  resolve,
} from 'node:path';
import {
  HUD_BUILD_STAMP,
} from '../components/Hud';
import {
  BUILD_STAMP,
} from './runManifest';
import {
  STAGNATION_MID_WRITER_ENABLED,
} from './writerPolicy';
import {
  shopItemById,
} from './cosmeticCatalog';
import {
  PLAY_PROSE_FONT_STACK,
  readablePlayStoryStack,
} from './uiTheme';

describe('playtest13a — Crown archive', () => {
  it('HUD/BUILD are 13a+, Mid writer OFF', () => {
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

  it('Ashrise play story is Libre Baskerville; display faces are stripped from story stacks', () => {
    const theme = shopItemById('theme.phoenix-ashrise');
    expect(theme?.preview?.fontStory).toMatch(/Libre Baskerville|Georgia/i);
    expect(readablePlayStoryStack(theme?.preview?.fontStory)).toMatch(/Libre Baskerville|Georgia/i);
    expect(readablePlayStoryStack('"Playfair Display", Georgia, serif')).toBe(PLAY_PROSE_FONT_STACK);
    expect(readablePlayStoryStack('"Cinzel Decorative", Cinzel, Georgia, serif')).toBe(PLAY_PROSE_FONT_STACK);
    const css = readFileSync(resolve(__dirname, '../index.css'), 'utf8');
    expect(css).toMatch(/\.sgm-prose-face/);
    expect(css).toMatch(/html\[data-sgm-theme='phoenix-ashrise'\] \.sgm-play-story-panel/);
    const ashBlock = css.slice(css.indexOf("html[data-sgm-theme='phoenix-ashrise'] .sgm-play-story-panel"));
    expect(ashBlock).toMatch(/Libre Baskerville/);
    expect(ashBlock.slice(0, 400)).not.toMatch(/Playfair Display|Cinzel Decorative/);
  });

  it('feedback uses the play session JWT and a clear signed-out line', () => {
    const src = readFileSync(resolve(__dirname, '../services/gmFeedbackService.ts'), 'utf8');
    expect(src).toContain('getSession');
    expect(src).toContain('Sign in on the home screen to leave thumbs');
    expect(src).not.toContain('You must be signed in to submit feedback.');
    const ui = readFileSync(resolve(__dirname, '../components/GmResponseFeedback.tsx'), 'utf8');
    expect(ui).toContain('data-sgm-feedback');
  });
});
