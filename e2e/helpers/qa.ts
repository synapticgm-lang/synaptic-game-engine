import { expect, type Locator, type Page } from '@playwright/test';
import { E2E_STORAGE_KEY, fakeSession } from './session';
import { installNetworkStubs } from './network';

export type EngineModeLabel = 'LitRPG' | 'Story RPG' | 'Tabletop Fantasy';

export const MODE_PAD_COUNT: Record<EngineModeLabel, number> = {
  LitRPG: 4,
  'Story RPG': 4,
  'Tabletop Fantasy': 3,
};

export interface PageProbe {
  pageErrors: string[];
  consoleErrors: string[];
}

const IGNORED_CONSOLE = [
  /Download the React DevTools/i,
  /React Router Future Flag/i,
];

export function attachProbe(page: Page): PageProbe {
  const probe: PageProbe = { pageErrors: [], consoleErrors: [] };
  page.on('pageerror', (err) => {
    probe.pageErrors.push(err.message);
  });
  page.on('console', (msg) => {
    if (msg.type() !== 'error') return;
    const text = msg.text();
    if (IGNORED_CONSOLE.some((re) => re.test(text))) return;
    probe.consoleErrors.push(text);
  });
  return probe;
}

export function assertCleanProbe(probe: PageProbe): void {
  expect(probe.pageErrors, `uncaught page errors:\n${probe.pageErrors.join('\n')}`).toEqual([]);
  expect(probe.consoleErrors, `console errors:\n${probe.consoleErrors.join('\n')}`).toEqual([]);
}

export async function preparePage(page: Page): Promise<PageProbe> {
  const probe = attachProbe(page);
  await installNetworkStubs(page);
  await page.addInitScript(
    ({ key, session }) => {
      localStorage.setItem(key, JSON.stringify(session));
      localStorage.setItem(
        'tactical-litrpg-settings',
        JSON.stringify({
          contentMode: 'adult',
          visualMode: 'classic',
          artStylePreset: 'classic-book',
          classicMemorableImages: false,
          ttsEnabled: false,
          postLoginBehavior: 'MAIN_MENU',
        }),
      );
      localStorage.setItem('synapticgm-autofight-tip-dismissed', '1');
      localStorage.setItem('synapticgm-show-player-lines-tip-dismissed', '1');
    },
    { key: E2E_STORAGE_KEY, session: fakeSession() },
  );
  return probe;
}

export async function bootToHub(page: Page): Promise<void> {
  await page.goto('/');
  const hub = page.getByRole('button', { name: 'Start New Game' });
  const splashTap = page.getByText(/Press any key or tap to continue/i);
  await Promise.race([
    hub.waitFor({ state: 'visible', timeout: 25_000 }),
    splashTap.waitFor({ state: 'visible', timeout: 25_000 }),
  ]);
  if (await splashTap.isVisible().catch(() => false)) {
    await splashTap.click();
  }
  await expect(hub).toBeVisible({ timeout: 25_000 });
}

export async function assertNoHorizontalOverflow(page: Page): Promise<void> {
  const metrics = await page.evaluate(() => {
    const doc = document.documentElement;
    const body = document.body;
    return {
      scrollWidth: Math.max(doc.scrollWidth, body.scrollWidth),
      clientWidth: doc.clientWidth,
    };
  });
  expect(
    metrics.scrollWidth,
    `horizontal overflow: scrollWidth ${metrics.scrollWidth} > clientWidth ${metrics.clientWidth}`,
  ).toBeLessThanOrEqual(metrics.clientWidth + 1);
}

export async function assertReachable(page: Page, locator: Locator, label: string): Promise<void> {
  await locator.scrollIntoViewIfNeeded();
  await expect(locator, `${label} should be visible`).toBeVisible();
  const box = await locator.boundingBox();
  expect(box, `${label} should have a layout box`).toBeTruthy();
  const vp = page.viewportSize();
  expect(vp).toBeTruthy();
  const left = box!.x;
  const top = box!.y;
  const right = box!.x + box!.width;
  const bottom = box!.y + box!.height;
  expect(right, `${label} clipped on the left`).toBeGreaterThan(0);
  expect(bottom, `${label} clipped on the top`).toBeGreaterThan(0);
  expect(left, `${label} clipped on the right`).toBeLessThan(vp!.width);
  expect(top, `${label} clipped on the bottom`).toBeLessThan(vp!.height);
}

export async function dismissQuestUnlockIfNeeded(page: Page): Promise<void> {
  const unlocked = page.getByRole('heading', { name: /Quest unlocked|Quests unlocked/i });
  try {
    await unlocked.waitFor({ state: 'visible', timeout: 1500 });
  } catch {
    return;
  }
  await page.getByRole('button', { name: 'Continue', exact: true }).click();
  await expect(unlocked).toBeHidden();
}

export async function openHudPanel(page: Page, desktopTitle: string, mobileLabel: string): Promise<void> {
  await dismissQuestUnlockIfNeeded(page);
  const width = page.viewportSize()?.width ?? 1280;
  if (width >= 768) {
    await page.getByRole('button', { name: desktopTitle, exact: true }).click();
    return;
  }
  const toggle = page.getByRole('button', { name: 'Toggle menu' });
  await expect(toggle).toBeVisible();
  const item = page.getByRole('button', { name: mobileLabel, exact: true });
  if (!(await item.isVisible().catch(() => false))) {
    await toggle.click();
  }
  await expect(item).toBeVisible();
  await item.scrollIntoViewIfNeeded();
  await item.click();
}

export async function closeByTitle(page: Page, title = 'Close'): Promise<void> {
  const titled = page.getByTitle(title, { exact: true });
  if (await titled.first().isVisible().catch(() => false)) {
    await titled.first().click();
    return;
  }
  const named = page.getByRole('button', { name: title, exact: true });
  if (await named.first().isVisible().catch(() => false)) {
    await named.first().click();
    return;
  }
  await page.getByTitle('Close').first().click();
}

async function clickIfVisible(locator: Locator): Promise<boolean> {
  if (await locator.isVisible().catch(() => false)) {
    await locator.click();
    return true;
  }
  return false;
}

export async function finishTabletopCreationIfNeeded(page: Page): Promise<void> {
  const heading = page.getByText('Who are you on the road?');
  try {
    await heading.waitFor({ state: 'visible', timeout: 4_000 });
  } catch {
    return;
  }
  await page.getByRole('button', { name: 'Quick start', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Begin play' })).toBeVisible({ timeout: 15_000 });
  await page.getByRole('button', { name: 'Begin play' }).click();
}

export async function finishStoryRpgOriginIfNeeded(page: Page): Promise<void> {
  const heading = page.getByText('Where do you come from?');
  try {
    await heading.waitFor({ state: 'visible', timeout: 8_000 });
  } catch {
    return;
  }
  await dismissQuestUnlockIfNeeded(page);
  await page.getByRole('button', { name: 'Quick start', exact: true }).click();
  await expect(heading).toBeHidden({ timeout: 15_000 });
}

export async function finishOpeningCoversIfNeeded(page: Page): Promise<void> {
  for (let i = 0; i < 8; i++) {
    await dismissQuestUnlockIfNeeded(page);
    if (await page.getByText('Who are you on the road?').isVisible().catch(() => false)) return;
    if (await page.getByText('Where do you come from?').isVisible().catch(() => false)) return;
    const fates = page.getByTitle(/Fate's Pick/i);
    if (await fates.isVisible().catch(() => false)) return;
    const chips = page.locator('button.sgm-choice-btn');
    const count = await chips.count();
    if (count === 0) {
      await page.waitForTimeout(250);
      continue;
    }
    await chips.first().click();
    await page.waitForTimeout(400);
  }
}

export async function waitForScenePads(page: Page, expected: number): Promise<Locator> {
  await dismissQuestUnlockIfNeeded(page);
  await finishTabletopCreationIfNeeded(page);
  await finishOpeningCoversIfNeeded(page);
  await dismissQuestUnlockIfNeeded(page);
  await finishStoryRpgOriginIfNeeded(page);
  const fates = page.getByTitle(/Fate's Pick/i);
  await expect(fates).toBeVisible({ timeout: 30_000 });
  const padRow = fates.locator('xpath=..');
  const pads = padRow.locator('button.sgm-choice-btn').filter({ hasNotText: "Fate's Pick" });
  await expect(pads).toHaveCount(expected, { timeout: 20_000 });
  await dismissQuestUnlockIfNeeded(page);
  return pads;
}

export async function startQuickGame(page: Page, mode: EngineModeLabel): Promise<void> {
  await page.getByRole('button', { name: 'Start New Game' }).click();
  await expect(page.getByRole('heading', { name: 'Begin New Journey' })).toBeVisible();
  await page.getByRole('button', { name: /Quick Start \/ Pre-Made/i }).click();
  await expect(page.getByRole('heading', { name: /Game System/i })).toBeVisible();
  await page.getByRole('button', { name: new RegExp(`^${mode}\\b`) }).click();
  await page.getByRole('button', { name: 'Continue', exact: true }).click();
  const presentation = page.getByRole('heading', { name: /Presentation/i });
  if (await presentation.isVisible().catch(() => false)) {
    await page.getByRole('button', { name: 'Continue', exact: true }).click();
  }
  await expect(page.getByTestId('character-setup')).toBeVisible();
  await page.getByTestId('character-setup-quick-start').click();
  await expect(page.getByTitle('Settings')).toBeVisible({ timeout: 30_000 }).catch(async () => {
    await expect(page.getByRole('button', { name: 'Toggle menu' })).toBeVisible({ timeout: 15_000 });
  });
}

export async function dismissTransientTips(page: Page): Promise<void> {
  await clickIfVisible(page.getByRole('button', { name: /Got it|Dismiss|Close tip|Not now/i }));
  const welcome = page.getByTestId('welcome-back-dismiss');
  await clickIfVisible(welcome);
}

export async function openHubShop(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Shop', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Shop', exact: true })).toBeVisible();
}
