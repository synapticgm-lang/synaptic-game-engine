import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import type { Page, TestInfo } from '@playwright/test';

const ROOT = join(process.cwd(), 'qa-screenshots');

export function screenshotDir(testInfo: TestInfo): string {
  const dir = join(ROOT, testInfo.project.name);
  mkdirSync(dir, { recursive: true });
  return dir;
}

export async function captureQaShot(page: Page, testInfo: TestInfo, name: string): Promise<string> {
  const file = join(screenshotDir(testInfo), `${name}.png`);
  await page.screenshot({ path: file, fullPage: false });
  return file;
}
