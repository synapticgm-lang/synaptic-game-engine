import { expect, test } from '@playwright/test';
import {
  MODE_PAD_COUNT,
  assertCleanProbe,
  assertNoHorizontalOverflow,
  bootToHub,
  dismissTransientTips,
  preparePage,
  startQuickGame,
  waitForScenePads,
  type EngineModeLabel,
} from './helpers/qa';
import {
  closeCodexDrawer,
  closeInventory,
  closeQuestBook,
  openCodexDrawer,
  openInventory,
  openQuestBook,
} from './helpers/panels';
import { readLiveSave } from './helpers/save';
import { captureQaShot } from './helpers/screenshots';

const MODES: EngineModeLabel[] = ['LitRPG', 'Story RPG', 'Tabletop Fantasy'];

test.describe('Mode chrome, quests, codex, and themes', () => {
  for (const mode of MODES) {
    test(`${mode} HUD bars, quest book, and codex stay usable`, async ({ page }, testInfo) => {
      const probe = await preparePage(page);
      await bootToHub(page);
      await startQuickGame(page, mode);
      await dismissTransientTips(page);
      await waitForScenePads(page, MODE_PAD_COUNT[mode]);

      const live = await readLiveSave(page);
      const hud = page.getByRole('banner');
      const hp = `${live.character?.hp}/${live.character?.maxHp}`;
      await expect(hud.getByText(hp, { exact: true }).filter({ visible: true }).first()).toBeVisible();
      if (live.character?.mp !== undefined) {
        await expect(hud.getByText('MP', { exact: true }).filter({ visible: true }).first()).toBeVisible();
        await expect(hud.getByText(`${live.character.mp}/${live.character.maxMp}`, { exact: true }).filter({ visible: true }).first()).toBeVisible();
      } else if (live.character?.sp !== undefined) {
        await expect(hud.getByText('SP', { exact: true }).filter({ visible: true }).first()).toBeVisible();
      }
      await captureQaShot(page, testInfo, `hud-${mode.replace(/\s+/g, '-').toLowerCase()}`);
      await assertNoHorizontalOverflow(page);

      await openQuestBook(page);
      await captureQaShot(page, testInfo, `quests-${mode.replace(/\s+/g, '-').toLowerCase()}`);
      await assertNoHorizontalOverflow(page);
      await closeQuestBook(page);

      await openCodexDrawer(page);
      await captureQaShot(page, testInfo, `codex-${mode.replace(/\s+/g, '-').toLowerCase()}`);
      await assertNoHorizontalOverflow(page);
      await closeCodexDrawer(page);

      await openInventory(page);
      if (mode === 'Tabletop Fantasy') {
        await page.getByRole('tab', { name: 'Tabletop Sheet', exact: true }).click();
        await expect(page.getByTestId('tabletop-sheet-layout')).toBeVisible();
      } else {
        await page.getByRole('tab', { name: 'Status', exact: true }).click();
      }
      await captureQaShot(page, testInfo, `sheet-${mode.replace(/\s+/g, '-').toLowerCase()}`);
      await closeInventory(page);

      assertCleanProbe(probe);
    });
  }

  test('v2 theme switch updates the equipped set with no console errors', async ({ page }, testInfo) => {
    const probe = await preparePage(page);
    await bootToHub(page);
    await page.getByRole('button', { name: 'Themes', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Save look' })).toBeVisible();
    await page.getByText('Wood Elf Grove', { exact: true }).click();
    await page.getByRole('button', { name: 'Save look' }).click();
    await expect(page.getByRole('button', { name: 'Saved' })).toBeVisible();
    await page.getByRole('button', { name: 'Play', exact: true }).click();
    await startQuickGame(page, 'LitRPG');
    await dismissTransientTips(page);
    await waitForScenePads(page, MODE_PAD_COUNT.LitRPG);
    await expect(page.getByTitle('equipped set: Wood Elf Grove').filter({ visible: true }).first()).toBeVisible();
    await captureQaShot(page, testInfo, 'theme-wood-elf-grove');
    await assertNoHorizontalOverflow(page);
    assertCleanProbe(probe);
  });
});
