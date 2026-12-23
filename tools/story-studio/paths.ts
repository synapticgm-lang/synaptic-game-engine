import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));

/** Repository root (tools/story-studio → ../..). */
export const REPO_ROOT = resolve(HERE, '../..');

export const STUDIO_ROOT = HERE;

/** Authored story is never written. Callers use this as a hard guard. */
export function isForbiddenWritePath(targetPath: string, repoRoot = REPO_ROOT): boolean {
  const resolved = resolve(targetPath);
  const srcRoot = resolve(repoRoot, 'src');
  const contentRoot = resolve(repoRoot, 'content');
  return resolved === srcRoot
    || resolved.startsWith(srcRoot + '/')
    || resolved === contentRoot
    || resolved.startsWith(contentRoot + '/');
}
