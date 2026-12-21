/**
 * UI screenshot comparison (D-149). Compares two PNG screenshots with pixelmatch
 * and, when they differ, writes a diff PNG that marks the changed pixels.
 *
 *   node scripts/ui-shots/compare.mjs <baseline.png> <candidate.png> [diff.png] [--threshold=0.1] [--max-diff=0]
 *
 * Exit code 0 when the number of differing pixels is at most --max-diff, 1 otherwise.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import pixelmatch from 'pixelmatch';
import { PNG } from 'pngjs';

function readPng(file) {
  return PNG.sync.read(fs.readFileSync(file));
}

/**
 * Compare two PNG files. Returns the differing pixel count, the share of pixels that
 * differ, the image size, and whether the sizes matched. A diff image is written to
 * diffPath when one is given.
 */
export function compareScreenshots(baselinePath, candidatePath, { diffPath, threshold = 0.1, includeAA = false } = {}) {
  const a = readPng(baselinePath);
  const b = readPng(candidatePath);
  if (a.width !== b.width || a.height !== b.height) {
    return {
      sameSize: false,
      width: a.width,
      height: a.height,
      candidateWidth: b.width,
      candidateHeight: b.height,
      diffPixels: a.width * a.height,
      diffRatio: 1,
    };
  }
  const { width, height } = a;
  const diff = diffPath ? new PNG({ width, height }) : null;
  const diffPixels = pixelmatch(a.data, b.data, diff ? diff.data : null, width, height, { threshold, includeAA });
  if (diff && diffPath) {
    fs.mkdirSync(path.dirname(path.resolve(diffPath)), { recursive: true });
    fs.writeFileSync(diffPath, PNG.sync.write(diff));
  }
  return { sameSize: true, width, height, diffPixels, diffRatio: diffPixels / (width * height) };
}

function flag(args, name, fallback) {
  const hit = args.find((a) => a.startsWith(`--${name}=`));
  return hit ? Number(hit.slice(name.length + 3)) : fallback;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const files = args.filter((a) => !a.startsWith('--'));
  if (files.length < 2) {
    console.error('Usage: node scripts/ui-shots/compare.mjs <baseline.png> <candidate.png> [diff.png] [--threshold=0.1] [--max-diff=0]');
    process.exit(2);
  }
  const result = compareScreenshots(files[0], files[1], {
    diffPath: files[2],
    threshold: flag(args, 'threshold', 0.1),
  });
  console.log(JSON.stringify(result));
  process.exit(result.diffPixels <= flag(args, 'max-diff', 0) ? 0 : 1);
}
