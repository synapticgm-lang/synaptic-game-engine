import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { deflateSync } from 'node:zlib';
import { afterAll, describe, expect, it } from 'vitest';
// @ts-expect-error plain JS helper without type declarations
import { compareScreenshots } from '../../scripts/ui-shots/compare.mjs';

const dir = mkdtempSync(join(tmpdir(), 'j13-shots-'));

const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});

function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (const byte of buf) c = CRC_TABLE[(c ^ byte) & 0xff]! ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type: string, data: Buffer): Buffer {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
}

/** A small 8-bit RGB PNG, written without a PNG library. */
function encodePng(width: number, height: number, paint: (x: number, y: number) => [number, number, number]): Buffer {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 2;
  const rows: Buffer[] = [];
  for (let y = 0; y < height; y++) {
    const row = Buffer.alloc(1 + width * 3);
    for (let x = 0; x < width; x++) {
      const [r, g, b] = paint(x, y);
      row[1 + x * 3] = r;
      row[2 + x * 3] = g;
      row[3 + x * 3] = b;
    }
    rows.push(row);
  }
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(Buffer.concat(rows))),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

function writePng(name: string, width: number, height: number, paint: (x: number, y: number) => [number, number, number]) {
  const file = join(dir, name);
  writeFileSync(file, encodePng(width, height, paint));
  return file;
}

afterAll(() => rmSync(dir, { recursive: true, force: true }));

describe('j13 screenshot comparison helper (D-149)', () => {
  const base = writePng('base.png', 8, 8, () => [20, 30, 40]);

  it('reports no difference between a screenshot and itself', () => {
    const copy = writePng('copy.png', 8, 8, () => [20, 30, 40]);
    expect(compareScreenshots(base, copy)).toMatchObject({ sameSize: true, diffPixels: 0, diffRatio: 0 });
  });

  it('counts changed pixels and writes a diff image', () => {
    const changed = writePng('changed.png', 8, 8, (x, y) => (x < 2 && y < 3 ? [240, 10, 10] : [20, 30, 40]));
    const diffPath = join(dir, 'diff', 'changed-diff.png');
    const result = compareScreenshots(base, changed, { diffPath });
    expect(result.diffPixels).toBe(6);
    expect(result.diffRatio).toBeCloseTo(6 / 64);
    const diff = readFileSync(diffPath);
    expect([...diff.subarray(0, 4)]).toEqual([0x89, 0x50, 0x4e, 0x47]);
    expect([diff.readUInt32BE(16), diff.readUInt32BE(20)]).toEqual([8, 8]);
  });

  it('reports screenshots of different sizes as different', () => {
    const small = writePng('small.png', 4, 4, () => [20, 30, 40]);
    expect(compareScreenshots(base, small)).toMatchObject({ sameSize: false, diffRatio: 1 });
  });

  it('keeps the helper inside the existing ui-shots tooling', () => {
    expect(readFileSync(resolve(__dirname, '../../scripts/ui-shots/README.md'), 'utf8')).toMatch(/pixelmatch/);
  });
});
