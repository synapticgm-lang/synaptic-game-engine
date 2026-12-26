import { expect, test } from '@playwright/test';
import {
  MODE_PAD_COUNT,
  assertCleanProbe,
  bootToHub,
  dismissTransientTips,
  preparePage,
  startQuickGame,
  waitForScenePads,
} from './helpers/qa';
import { continueSavedGame } from './helpers/panels';
import { grantLitRpgStatPoint, readLiveSave } from './helpers/save';
import { captureQaShot } from './helpers/screenshots';

test.describe('Manual stat-point spend', () => {
  test('LitRPG spend persists across Continue', async ({ page }, testInfo) => {
    const probe = await preparePage(page);
    await bootToHub(page);
    await startQuickGame(page, 'LitRPG');
    await dismissTransientTips(page);
    await waitForScenePads(page, MODE_PAD_COUNT.LitRPG);

    const before = await readLiveSave(page);
    const strBefore = before.character?.attributes?.STR ?? 10;
    await grantLitRpgStatPoint(page);
    await continueSavedGame(page);
    await waitForScenePads(page, MODE_PAD_COUNT.LitRPG);
    const afterContinue = await readLiveSave(page);
    expect(afterContinue.character?.level ?? 1).toBeGreaterThanOrEqual(2);

    const ask = page.getByTestId('stat-spend-ask');
    try {
      await ask.waitFor({ state: 'visible', timeout: 8_000 });
      await ask.getByRole('button', { name: 'Yes', exact: true }).click();
    } catch {
      /* Picker may already be open. */
    }
    const chip = page.getByRole('button', { name: '+1 STR', exact: true });
    await expect(chip).toBeVisible({ timeout: 20_000 });
    await chip.scrollIntoViewIfNeeded();
    await captureQaShot(page, testInfo, 'stat-spend-chips');
    await chip.click();
    const classOffer = page.getByText('System — choose a class');
    try {
      await classOffer.waitFor({ state: 'visible', timeout: 20_000 });
      await page.getByRole('button', { name: 'Quick start', exact: true }).click();
      await expect(classOffer).toBeHidden({ timeout: 30_000 });
    } catch {
      /* Class offer is not always on the pad after a granted point. */
    }
    await waitForScenePads(page, MODE_PAD_COUNT.LitRPG);

    const spent = await readLiveSave(page);
    expect(spent.character?.attributes?.STR).toBe(strBefore + 1);

    await continueSavedGame(page);
    await waitForScenePads(page, MODE_PAD_COUNT.LitRPG);
    const persisted = await readLiveSave(page);
    expect(persisted.character?.attributes?.STR).toBe(strBefore + 1);
    await captureQaShot(page, testInfo, 'stat-spend-persisted');
    assertCleanProbe(probe);
  });
});
