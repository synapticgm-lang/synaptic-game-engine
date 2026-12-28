// @ts-nocheck
/**
 * Icon stub. Azgaar's SVG icon library is excluded from this bundle.
 * Generation only needs glyph/reference strings, not the artwork.
 */
const GLYPH_PREFIX = 'glyph-';

class IconLibrary {
  glyph(text: string): string {
    if (!text) return '';
    return GLYPH_PREFIX + Array.from(text, (char) => char.codePointAt(0)!.toString(16)).join('-');
  }

  kind(value: string): string | null {
    if (!value) return null;
    if (value.startsWith(GLYPH_PREFIX)) return 'glyph';
    return null;
  }

  reference(icon: unknown): string {
    const value = typeof icon === 'string' ? icon.trim() : '';
    if (!value) throw new Error('The icon must not be empty');
    return this.kind(value) ? value : this.glyph(value);
  }

  parseFrame(_viewBox: string): { width: number; height: number } | null {
    return { width: 1, height: 1 };
  }
}

export const Icons = new IconLibrary();
