import { expect, type Page, type TestInfo } from '@playwright/test';
import {
  assertNoHorizontalOverflow,
  bootToHub,
  closeByTitle,
  dismissQuestUnlockIfNeeded,
  openHudPanel,
  waitForScenePads,
} from './qa';
import {
  currentMapNode,
  readLiveSave,
  waitForSaveIdle,
  visitedMapNodes,
  visitedPlaceNames,
  type LiveSave,
} from './save';
import { captureQaShot } from './screenshots';

export async function openMobileMenu(page: Page): Promise<void> {
  const width = page.viewportSize()?.width ?? 1280;
  if (width >= 768) return;
  const toggle = page.getByRole('button', { name: 'Toggle menu' });
  await expect(toggle).toBeVisible();
  const inventory = page.getByRole('button', { name: 'Inventory', exact: true });
  if (!(await inventory.isVisible().catch(() => false))) {
    await toggle.click();
  }
  await expect(inventory).toBeVisible();
}

export async function openMenuChrome(page: Page, testInfo: TestInfo, shot: string): Promise<void> {
  await dismissQuestUnlockIfNeeded(page);
  const width = page.viewportSize()?.width ?? 1280;
  if (width < 768) {
    await openMobileMenu(page);
    await expect(page.getByRole('button', { name: 'Map', exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Inventory', exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Quests', exact: true })).toBeVisible();
  } else {
    await expect(page.getByTitle('Map Engine', { exact: true })).toBeVisible();
    await expect(page.getByTitle('Inventory & Character', { exact: true })).toBeVisible();
    await expect(page.getByTitle('Quests', { exact: true })).toBeVisible();
    await expect(page.getByTitle('Settings', { exact: true })).toBeVisible();
  }
  await captureQaShot(page, testInfo, shot);
  if (width < 768) {
    await page.getByRole('button', { name: 'Toggle menu' }).click();
  }
}

export async function openInventory(page: Page): Promise<void> {
  await openHudPanel(page, 'Inventory & Character', 'Inventory');
  await expect(page.getByRole('tab', { name: 'Character', exact: true })).toBeVisible();
}

export async function closeInventory(page: Page): Promise<void> {
  await closeByTitle(page);
}

export async function assertInventoryMatchesSave(page: Page, save?: LiveSave): Promise<LiveSave> {
  const live = save ?? (await readLiveSave(page));
  await openInventory(page);
  const sheet = page.getByTestId('character-window');
  await sheet.getByRole('tab', { name: 'Bags', exact: true }).click();
  const items = live.inventory ?? [];
  if (items.length === 0) {
    await expect(sheet.getByText('Nothing carried.')).toBeVisible();
  } else {
    for (const item of items) {
      await expect(sheet.getByText(item.name, { exact: true }).filter({ visible: true }).first()).toBeVisible();
      if (!item.equipped) {
        await expect(sheet.getByText(`x${item.quantity}`, { exact: true }).filter({ visible: true }).first()).toBeVisible();
      }
    }
  }
  await sheet.getByRole('tab', { name: 'Character', exact: true }).click();
  const showStats = sheet.getByRole('button', { name: 'Show stats' }).first();
  if (await showStats.isVisible().catch(() => false)) {
    await showStats.click();
  }
  const wealth = sheet.getByTestId('wealth-line');
  await expect(wealth).toBeVisible();
  const wealthText = (await wealth.innerText()).replace(/\s+/g, ' ').trim();
  if (live.engineMode === 'dnd') {
    expect(wealthText.length).toBeGreaterThan(0);
  } else {
    expect(wealthText).toContain(String(live.gold ?? 0));
  }
  await assertNoHorizontalOverflow(page);
  return live;
}

export async function openWorldMap(page: Page): Promise<void> {
  await dismissQuestUnlockIfNeeded(page);
  const width = page.viewportSize()?.width ?? 1280;
  if (width >= 768) {
    await page.getByTestId('world-map-button').click();
  } else {
    await openMobileMenu(page);
    await page.getByRole('button', { name: 'World map', exact: true }).click();
  }
  await expect(page.getByTestId('world-map')).toBeVisible();
}

export async function closeWorldMap(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Close map' }).click();
  await expect(page.getByTestId('world-map')).toBeHidden();
}

export async function assertWorldMapMatchesSave(page: Page, save?: LiveSave): Promise<LiveSave> {
  const live = save ?? (await readLiveSave(page));
  expect(live.worldAtlas, 'Quick Start should seed a world atlas').toBeTruthy();
  await openWorldMap(page);
  await expect(page.getByRole('img', { name: 'World map' })).toBeVisible();
  await expect(page.getByTestId('world-map-marker')).toBeVisible();
  const map = page.getByTestId('world-map');
  const mapText = ((await map.textContent()) ?? '').toLowerCase();
  const visited = new Set(visitedPlaceNames(live).map((n) => n.toLowerCase()));
  const here = (live.currentLocation ?? '').toLowerCase();
  for (const settlement of live.worldAtlas?.settlements ?? []) {
    const names = [settlement.name, ...(settlement.aliases ?? [])];
    const isVisited = names.some((n) => visited.has(n.toLowerCase()) || here.includes(n.toLowerCase()));
    if (!isVisited) continue;
    if (!mapText.includes(settlement.name.toLowerCase())) continue;
    await expect(map.getByText(settlement.name, { exact: true }).first()).toBeVisible();
  }
  const currentRegion = live.worldAtlas?.regions?.find((r) => r.id === live.worldAtlas?.currentRegionId);
  if (currentRegion?.revealed !== false && currentRegion?.name) {
    await expect(map.getByText(currentRegion.name, { exact: true }).first()).toBeVisible();
  }
  await assertNoHorizontalOverflow(page);
  return live;
}

export async function openLocalMap(page: Page): Promise<void> {
  await openHudPanel(page, 'Map Engine', 'Map');
  const pending = page.getByTestId('local-map-pending');
  const ready = page.getByTestId('local-map');
  await Promise.race([
    pending.waitFor({ state: 'visible', timeout: 20_000 }),
    ready.waitFor({ state: 'visible', timeout: 20_000 }),
  ]);
}

export async function closeLocalMap(page: Page): Promise<void> {
  const close = page.getByRole('button', { name: 'Close', exact: true });
  if (await close.first().isVisible().catch(() => false)) {
    await close.first().click();
  } else {
    await closeByTitle(page);
  }
  await expect(page.getByTestId('local-map')).toHaveCount(0);
  await expect(page.getByTestId('local-map-pending')).toHaveCount(0);
}

export async function assertLocalMapMatchesSave(
  page: Page,
  expectedScale: 'local' | 'interior' | 'either',
  save?: LiveSave,
): Promise<LiveSave> {
  await openLocalMap(page);
  const pending = page.getByTestId('local-map-pending');
  if (await pending.isVisible().catch(() => false)) {
    throw new Error('Local map stayed pending; live save has no drawable map');
  }
  const live = (await readLiveSave(page)) ?? save;
  if (!live) throw new Error('Live save missing after opening the local map');
  const scale = (await page.getByTestId('map-scale').innerText()).trim();
  if (expectedScale === 'local') {
    expect(scale).toMatch(/Local area/i);
  } else if (expectedScale === 'interior') {
    expect(scale).toMatch(/Interior floor plan|Tactical interior/i);
  }
  const map = page.getByTestId('local-map');
  const here = currentMapNode(live);
  if (here?.name) {
    await expect(page.getByTestId('map-here-name')).toHaveText(here.name);
  } else if (live.currentLocation) {
    await expect(page.getByTestId('map-here-name')).toContainText(live.currentLocation.split(',')[0]!.trim());
  }
  const mapText = ((await map.textContent()) ?? '').toLowerCase();
  for (const node of visitedMapNodes(live)) {
    expect(mapText, `visited node ${node.name} should appear on the open map`).toContain(node.name.toLowerCase());
  }
  await assertNoHorizontalOverflow(page);
  return live;
}

export async function openQuestBook(page: Page): Promise<void> {
  await openHudPanel(page, 'Quests', 'Quests');
  await expect(page.getByRole('heading', { name: 'Quest Journal' })).toBeVisible();
}

export async function closeQuestBook(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Close quest journal' }).click();
}

export async function openCodexDrawer(page: Page): Promise<void> {
  await dismissQuestUnlockIfNeeded(page);
  const width = page.viewportSize()?.width ?? 1280;
  if (width >= 1024) {
    await expect(page.getByText('Adventurer Panel')).toBeVisible();
  } else if (width >= 768) {
    await page.getByTitle('Adventurer panel').click();
  } else {
    await openMobileMenu(page);
    await page.getByRole('button', { name: 'Adventurer', exact: true }).click();
  }
  await page.getByRole('button', { name: 'codex', exact: true }).click();
  await expect(page.getByPlaceholder('Search codex...')).toBeVisible();
}

export async function closeCodexDrawer(page: Page): Promise<void> {
  const width = page.viewportSize()?.width ?? 1280;
  if (width >= 1024) return;
  const drawer = page.locator('aside.sgm-mobile-drawer[data-open="true"]');
  if (await drawer.isVisible().catch(() => false)) {
    await drawer.locator('button').first().click();
    await expect(drawer).toBeHidden();
  }
}

export async function sendPlayerTurn(page: Page, text: string, padCount: number): Promise<void> {
  const input = page.getByRole('textbox', { name: 'Player action input' });
  await expect(input).toBeEnabled({ timeout: 20_000 });
  await input.fill(text);
  await input.press('Enter');
  await waitForScenePads(page, padCount);
}

export async function continueSavedGame(page: Page): Promise<void> {
  await waitForSaveIdle(page);
  await page.reload();
  await bootToHub(page);
  const cont = page.getByRole('button', { name: 'Continue Journey' });
  await expect(cont).toBeEnabled();
  await cont.click();
}
