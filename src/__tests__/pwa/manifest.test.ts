import { existsSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');
const MANIFEST_PATH = resolve(ROOT, 'public/manifest.webmanifest');

type ManifestIcon = {
  src: string;
  sizes: string;
  type: string;
  purpose?: string;
};

type WebManifest = {
  name: string;
  short_name: string;
  description: string;
  lang: string;
  start_url: string;
  scope: string;
  display: string;
  orientation: string;
  background_color: string;
  theme_color: string;
  icons: ManifestIcon[];
};

function loadManifest(): WebManifest {
  return JSON.parse(readFileSync(MANIFEST_PATH, 'utf8')) as WebManifest;
}

describe('PWA manifest', () => {
  it('is valid JSON with UK English install metadata', () => {
    const manifest = loadManifest();
    expect(manifest.name).toBe('Synaptic GM');
    expect(manifest.short_name).toBe('Synaptic GM');
    expect(manifest.lang).toBe('en-GB');
    expect(manifest.description.toLowerCase()).toContain('tabletop');
    expect(manifest.description.toLowerCase()).toContain('litrpg');
    expect(manifest.start_url.startsWith('/')).toBe(true);
    expect(manifest.scope).toBe('/');
  });

  it('asks for a standalone portrait install using the existing app palette', () => {
    const manifest = loadManifest();
    expect(manifest.display).toBe('standalone');
    expect(manifest.orientation).toBe('portrait-primary');
    expect(manifest.theme_color).toBe('#020617');
    expect(manifest.background_color).toBe('#020617');
  });

  it('lists crisp PNG and SVG icons, including a maskable pair', () => {
    const manifest = loadManifest();
    const purposes = manifest.icons.map((icon) => icon.purpose ?? 'any');
    expect(purposes).toContain('any');
    expect(purposes).toContain('maskable');
    expect(manifest.icons.some((icon) => icon.sizes === '192x192' && icon.type === 'image/png')).toBe(true);
    expect(manifest.icons.some((icon) => icon.sizes === '512x512' && icon.type === 'image/png')).toBe(true);
    expect(manifest.icons.some((icon) => icon.type === 'image/svg+xml')).toBe(true);

    for (const icon of manifest.icons) {
      const file = resolve(ROOT, 'public', icon.src.replace(/^\//, ''));
      expect(existsSync(file), `${icon.src} should exist`).toBe(true);
    }
  });
});
