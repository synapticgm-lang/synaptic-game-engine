import { expect, test } from '@playwright/test';
import {
  MODE_PAD_COUNT,
  assertCleanProbe,
  assertNoHorizontalOverflow,
  assertReachable,
  bootToHub,
  closeByTitle,
  dismissQuestUnlockIfNeeded,
  dismissTransientTips,
  openHubShop,
  openHudPanel,
  preparePage,
  startQuickGame,
  waitForScenePads,
  type EngineModeLabel,
} from './helpers/qa';

const MODES: EngineModeLabel[] = ['LitRPG', 'Story RPG', 'Tabletop Fantasy'];

test.describe('Synaptic GM smoke', () => {
  test('boots with no uncaught page errors or console errors', async ({ page }) => {
    const probe = await preparePage(page);
    await bootToHub(page);
    await assertNoHorizontalOverflow(page);
    await assertReachable(page, page.getByRole('button', { name: 'Start New Game' }), 'Start New Game');
    await openHubShop(page);
    await assertNoHorizontalOverflow(page);
    await page.getByRole('button', { name: 'Play', exact: true }).click();
    await page.getByRole('button', { name: 'Settings' }).click();
    await expect(page.getByRole('heading', { name: 'Settings' })).toBeVisible();
    await assertReachable(page, page.getByRole('button', { name: 'Close settings' }), 'Close settings');
    await assertNoHorizontalOverflow(page);
    await page.getByRole('button', { name: 'Close settings' }).click();
    assertCleanProbe(probe);
  });

  for (const mode of MODES) {
    test(`Quick Start ${mode} shows ${MODE_PAD_COUNT[mode]} action pads and usable panels`, async ({ page }) => {
      const probe = await preparePage(page);
      await bootToHub(page);
      await startQuickGame(page, mode);
      await dismissTransientTips(page);
      const pads = await waitForScenePads(page, MODE_PAD_COUNT[mode]);
      await expect(pads.first()).toBeVisible();
      await assertReachable(page, page.getByRole('textbox', { name: 'Player action input' }), 'Player action input');
      await assertNoHorizontalOverflow(page);

      await openHudPanel(page, 'Inventory and character', 'Inventory');
      await expect(page.getByRole('tab', { name: 'Character', exact: true })).toBeVisible();
      await page.getByRole('tab', { name: 'Bags', exact: true }).click();
      await assertNoHorizontalOverflow(page);
      await assertReachable(page, page.getByTitle('Close').first(), 'Close inventory');
      await closeByTitle(page);

      await openHudPanel(page, 'Inventory and character', 'Inventory');
      if (mode === 'Tabletop Fantasy') {
        await page.getByRole('tab', { name: 'Tabletop Sheet', exact: true }).click();
        await expect(page.getByTestId('tabletop-sheet-layout')).toBeVisible();
      } else {
        await page.getByRole('tab', { name: 'Status', exact: true }).click();
      }
      await assertNoHorizontalOverflow(page);
      await closeByTitle(page);

      if (mode !== 'Tabletop Fantasy') {
        await openHudPanel(page, 'Salvage — System sell / salvage', 'Salvage');
        await expect(page.getByRole('button', { name: 'Buy', exact: true })).toBeVisible();
        await page.getByRole('button', { name: 'Buy', exact: true }).click();
        await page.getByRole('button', { name: 'Sell', exact: true }).click();
        await assertNoHorizontalOverflow(page);
        await assertReachable(page, page.getByTitle('Close').first(), 'Close merchant');
        await closeByTitle(page);
      } else {
        const salvage = page.getByTitle('Salvage — System sell / salvage');
        await expect(salvage).toHaveCount(0);
      }

      await openHudPanel(page, 'Quest journal', 'Quest journal');
      await expect(page.getByRole('heading', { name: 'Quest Journal' })).toBeVisible();
      await page.getByRole('tab', { name: /^active \(\d+\)/i }).click();
      const choicesTab = page.getByTestId('choice-journal-tab');
      if (await choicesTab.isVisible().catch(() => false)) {
        await choicesTab.click();
      }
      await assertNoHorizontalOverflow(page);
      await assertReachable(page, page.getByRole('button', { name: 'Close quest journal' }), 'Close quest journal');
      await page.getByRole('button', { name: 'Close quest journal' }).click();

      await openHudPanel(page, 'Settings', 'Settings');
      await expect(page.getByRole('heading', { name: 'Settings' })).toBeVisible();
      await expect(page.getByRole('button', { name: /Export Save/i })).toBeVisible();
      await assertReachable(page, page.getByRole('button', { name: /Export Save/i }), 'Export Save');
      await assertNoHorizontalOverflow(page);
      await page.getByRole('button', { name: 'Close settings' }).click();

      assertCleanProbe(probe);
    });
  }

  test('local save survives reload and Continue', async ({ page }) => {
    const probe = await preparePage(page);
    await bootToHub(page);
    await startQuickGame(page, 'LitRPG');
    await waitForScenePads(page, 4);
    await dismissQuestUnlockIfNeeded(page);
    await expect(page.getByRole('banner')).toBeVisible();

    await page.waitForTimeout(800);
    await page.reload();
    await bootToHub(page);
    const cont = page.getByRole('button', { name: 'Continue Journey' });
    await expect(cont).toBeEnabled();
    await cont.click();
    await waitForScenePads(page, 4);
    await dismissQuestUnlockIfNeeded(page);
    await assertNoHorizontalOverflow(page);
    await openHudPanel(page, 'Quest journal', 'Quest journal');
    await expect(page.getByRole('heading', { name: 'Quest Journal' })).toBeVisible();
    await page.getByRole('button', { name: 'Close quest journal' }).click();
    assertCleanProbe(probe);
  });
});
