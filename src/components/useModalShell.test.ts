import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  __modalStackIdsForTests,
  __resetModalStackForTests,
  closeTopModal,
  handleModalEscapeKey,
  popModal,
  pushModal,
} from './useModalShell';

afterEach(() => {
  __resetModalStackForTests();
});

describe('useModalShell — Escape closes the top modal only', () => {
  it('closes the top entry and leaves the one under it', () => {
    const lower = vi.fn();
    const upper = vi.fn();
    pushModal(lower);
    pushModal(upper);
    expect(__modalStackIdsForTests()).toHaveLength(2);

    expect(closeTopModal()).toBe(true);
    expect(upper).toHaveBeenCalledTimes(1);
    expect(lower).not.toHaveBeenCalled();
  });

  it('Escape key closes only the top modal', () => {
    const lower = vi.fn();
    const upper = vi.fn();
    pushModal(lower);
    const upperId = pushModal(upper);

    const event = {
      key: 'Escape',
      preventDefault: vi.fn(),
      stopPropagation: vi.fn(),
      target: null,
      defaultPrevented: false,
    } as unknown as KeyboardEvent;

    expect(handleModalEscapeKey(event)).toBe(true);
    expect(event.preventDefault).toHaveBeenCalled();
    expect(upper).toHaveBeenCalledTimes(1);
    expect(lower).not.toHaveBeenCalled();

    // Caller still owns unmount → pop; simulate that.
    popModal(upperId);
    expect(handleModalEscapeKey(event)).toBe(true);
    expect(lower).toHaveBeenCalledTimes(1);
  });

  it('Escape does nothing when the stack is empty', () => {
    const event = {
      key: 'Escape',
      preventDefault: vi.fn(),
      stopPropagation: vi.fn(),
      target: null,
      defaultPrevented: false,
    } as unknown as KeyboardEvent;
    expect(handleModalEscapeKey(event)).toBe(false);
    expect(event.preventDefault).not.toHaveBeenCalled();
  });
});

describe('brief 34 — one shell / tab strip / staff chrome', () => {
  const root = resolve(__dirname, '..');
  const shell = readFileSync(resolve(root, 'components/useModalShell.ts'), 'utf8');
  const settings = readFileSync(resolve(root, 'components/SettingsModal.tsx'), 'utf8');
  const debug = readFileSync(resolve(root, 'components/DebugModal.tsx'), 'utf8');
  const character = readFileSync(resolve(root, 'components/CharacterWindow.tsx'), 'utf8');
  const hud = readFileSync(resolve(root, 'components/Hud.tsx'), 'utf8');

  it('Settings and Debug adopt useModalShell; Adventurer uses ModalTabStrip', () => {
    expect(shell).toMatch(/export function useModalShell/);
    expect(shell).toMatch(/export function ModalTabStrip/);
    expect(settings).toMatch(/from ['"]\.\/useModalShell['"]/);
    expect(settings).toMatch(/useModalShell\(/);
    expect(settings).toMatch(/ModalTabStrip/);
    expect(settings).not.toMatch(/overflow-x-auto border-b border-slate-700 bg-slate-950\/60/);
    expect(debug).toMatch(/from ['"]\.\/useModalShell['"]/);
    expect(debug).toMatch(/useModalShell\(/);
    expect(character).toMatch(/ModalTabStrip/);
    expect(character).not.toMatch(/overflow-x-auto border-t border-slate-800 bg-slate-950/);
  });

  it('Hud gates Debug and build id behind the existing staff check', () => {
    expect(hud).toMatch(/isFounderPlayAccount/);
    expect(hud).toMatch(/showStaffChrome/);
    // Build id and Debug button must not render unconditionally.
    expect(hud).toMatch(/showStaffChrome &&[\s\S]*HUD_BUILD_ID/);
    expect(hud).toMatch(/showStaffChrome &&[\s\S]*onOpenDebug|showStaffChrome &&[\s\S]*Debug/);
  });
});
