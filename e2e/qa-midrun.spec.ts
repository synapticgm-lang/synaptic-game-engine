import { expect, test, type Page, type TestInfo } from '@playwright/test';
import {
  MODE_PAD_COUNT,
  assertCleanProbe,
  assertNoHorizontalOverflow,
  bootToHub,
  dismissTransientTips,
  preparePage,
  startQuickGame,
  waitForScenePads,
} from './helpers/qa';
import {
  assertInventoryMatchesSave,
  assertLocalMapMatchesSave,
  assertWorldMapMatchesSave,
  closeInventory,
  closeLocalMap,
  closeWorldMap,
  continueSavedGame,
  openInventory,
  openMenuChrome,
  sendPlayerTurn,
} from './helpers/panels';
import { readLiveSave, seedInteriorSave, seedLocalAreaSave } from './helpers/save';
import { captureQaShot } from './helpers/screenshots';

async function captureInventoryBags(page: Page, testInfo: TestInfo, name: string) {
  await openInventory(page);
  await page.getByRole('tab', { name: 'Bags', exact: true }).click();
  await captureQaShot(page, testInfo, name);
  await closeInventory(page);
}

test.describe('Menu, map, and inventory mid-run', () => {
  test('LitRPG run opens menu, maps, and inventory twice and matches live state', async ({ page }, testInfo) => {
    const probe = await preparePage(page);
    await bootToHub(page);
    await startQuickGame(page, 'LitRPG');
    await dismissTransientTips(page);
    await waitForScenePads(page, MODE_PAD_COUNT.LitRPG);
    await assertNoHorizontalOverflow(page);

    await openMenuChrome(page, testInfo, '01-menu-open');
    await assertWorldMapMatchesSave(page);
    await captureQaShot(page, testInfo, '02-world-map');
    await closeWorldMap(page);

    let live = await readLiveSave(page);
    if (live.activeDungeon?.blueprintId !== 'local-area') {
      await seedLocalAreaSave(page);
      await continueSavedGame(page);
      await waitForScenePads(page, MODE_PAD_COUNT.LitRPG);
      live = await readLiveSave(page);
    }
    expect(live.activeDungeon?.blueprintId).toBe('local-area');
    await assertLocalMapMatchesSave(page, 'local');
    await captureQaShot(page, testInfo, '03-local-map');
    await closeLocalMap(page);

    if (live.activeDungeon?.blueprintId !== 'interior-plan') {
      await seedInteriorSave(page);
      await continueSavedGame(page);
      await waitForScenePads(page, MODE_PAD_COUNT.LitRPG);
      live = await readLiveSave(page);
    }
    expect(live.activeDungeon?.blueprintId).toBe('interior-plan');
    await assertLocalMapMatchesSave(page, 'interior');
    await captureQaShot(page, testInfo, '04-interior-map');
    await closeLocalMap(page);

    await assertInventoryMatchesSave(page);
    await closeInventory(page);
    await captureInventoryBags(page, testInfo, '05-inventory');

    await sendPlayerTurn(page, 'Look around the hall and take stock of the kit.', MODE_PAD_COUNT.LitRPG);
    await openMenuChrome(page, testInfo, '06-menu-after-turn');
    await assertWorldMapMatchesSave(page);
    await captureQaShot(page, testInfo, '07-world-map-after-turn');
    await closeWorldMap(page);
    await assertLocalMapMatchesSave(page, 'interior');
    await captureQaShot(page, testInfo, '08-interior-map-after-turn');
    await closeLocalMap(page);
    await assertInventoryMatchesSave(page);
    await closeInventory(page);
    await captureInventoryBags(page, testInfo, '09-inventory-after-turn');

    await seedLocalAreaSave(page);
    await continueSavedGame(page);
    await waitForScenePads(page, MODE_PAD_COUNT.LitRPG);
    await assertLocalMapMatchesSave(page, 'local');
    await captureQaShot(page, testInfo, '10-local-map-late');
    await closeLocalMap(page);

    await sendPlayerTurn(page, 'Wait and listen.', MODE_PAD_COUNT.LitRPG);
    await openMenuChrome(page, testInfo, '11-menu-late');
    await assertWorldMapMatchesSave(page);
    await captureQaShot(page, testInfo, '12-world-map-late');
    await closeWorldMap(page);
    await assertLocalMapMatchesSave(page, 'local');
    await captureQaShot(page, testInfo, '13-local-map-after-second-turn');
    await closeLocalMap(page);
    await assertInventoryMatchesSave(page);
    await closeInventory(page);
    await captureInventoryBags(page, testInfo, '14-inventory-late');

    assertCleanProbe(probe);
  });
});
