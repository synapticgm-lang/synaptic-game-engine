import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { WorldMapModal } from '@/components/WorldMapModal';
import { QuestLogModal } from '@/components/QuestLogModal';
import { RightDrawer } from '@/components/RightDrawer';
import { LeftDrawer } from '@/components/LeftDrawer';
import { ActionBar } from '@/components/qol/ActionBar';
import {
  __resetModalStackForTests,
  handleModalEscapeKey,
  popModal,
  pushModal,
} from '@/components/useModalShell';
import { createInitialState } from './defaults';
import { instantiateWorldAtlas } from './worldAtlas';
import { getWorldOutlineById, WORLD_OUTLINES } from '@/data/worldOutlines';
import { worldMapViewFor } from './worldMapLayout';

const root = resolve(__dirname, '..');
const css = readFileSync(resolve(root, 'index.css'), 'utf8');
const worldMapSrc = readFileSync(resolve(root, 'components/WorldMapModal.tsx'), 'utf8');
const questSrc = readFileSync(resolve(root, 'components/QuestLogModal.tsx'), 'utf8');
const dungeonSrc = readFileSync(resolve(root, 'components/DungeonMapModal.tsx'), 'utf8');
const hudSrc = readFileSync(resolve(root, 'components/Hud.tsx'), 'utf8');
const actionSrc = readFileSync(resolve(root, 'components/qol/ActionBar.tsx'), 'utf8');
const rightSrc = readFileSync(resolve(root, 'components/RightDrawer.tsx'), 'utf8');
const leftSrc = readFileSync(resolve(root, 'components/LeftDrawer.tsx'), 'utf8');

afterEach(() => {
  __resetModalStackForTests();
});

describe('Wave G accessibility and mobile polish', () => {
  it('world map, quest journal, and adventure map use the shared modal shell', () => {
    expect(worldMapSrc).toMatch(/useModalShell\(/);
    expect(questSrc).toMatch(/useModalShell\(/);
    expect(dungeonSrc).toMatch(/useModalShell\(/);
    expect(worldMapSrc).toMatch(/aria-label="Close map"/);
    expect(questSrc).toMatch(/role="tablist"/);
    expect(questSrc).toMatch(/aria-label="Quest journal tabs"/);
  });

  it('world map markup exposes dialog labels, the pin, and 44px zoom targets', () => {
    const outline = (WORLD_OUTLINES as unknown as Array<{ id: string }>)[0]!;
    const state = createInitialState('A11y map', 'litrpg', undefined, 'wave-g-a11y');
    state.worldAtlas = instantiateWorldAtlas(getWorldOutlineById(outline.id)!);
    const start = (state.worldAtlas.settlements ?? []).find((s) => s.regionId === state.worldAtlas!.currentRegionId);
    state.currentLocation = start?.name ?? '';
    const html = renderToStaticMarkup(createElement(WorldMapModal, {
      isOpen: true,
      onClose: () => {},
      layout: worldMapViewFor(state),
      title: 'Test Reach',
    }));
    expect(html).toContain('role="dialog"');
    expect(html).toContain('aria-modal="true"');
    expect(html).toContain('aria-label="Close map"');
    expect(html).toContain('aria-label="Zoom in"');
    expect(html).toContain('data-testid="world-map-marker"');
    expect(html).toContain('h-11 w-11');
  });

  it('quest journal close control is labelled and tabs are real buttons', () => {
    const html = renderToStaticMarkup(createElement(QuestLogModal, {
      isOpen: true,
      onClose: () => {},
      quests: [],
    }));
    expect(html).toContain('role="dialog"');
    expect(html).toContain('aria-label="Close quest journal"');
    expect(html).toContain('role="tab"');
    expect(html).toContain('min-h-[44px]');
  });

  it('drawers expose names, close labels, and codex search', () => {
    const state = createInitialState('A11y drawers', 'litrpg', undefined, 'wave-g-drawers');
    const right = renderToStaticMarkup(createElement(RightDrawer, {
      state,
      open: true,
      onClose: () => {},
    }));
    expect(right).toContain('aria-label="Adventurer panel"');
    expect(right).toContain('aria-label="Close adventurer panel"');
    expect(right).toContain('role="tablist"');
    expect(rightSrc).toMatch(/aria-label="Search codex"/);
    expect(rightSrc).toMatch(/useDrawerEscape\(/);
    expect(leftSrc).toMatch(/useDrawerEscape\(/);
    const left = renderToStaticMarkup(createElement(LeftDrawer, {
      state,
      open: true,
      onClose: () => {},
    }));
    expect(left).toContain('aria-label="Journal"');
    expect(left).toContain('aria-label="Close journal"');
  });

  it('choice buttons keep 44px targets and HUD phone controls are labelled', () => {
    expect(actionSrc).toMatch(/min-h-\[44px\]/);
    expect(css).toMatch(/button\.sgm-choice-btn \{[\s\S]*min-height: 44px/);
    expect(hudSrc).toMatch(/aria-label="Toggle menu"/);
    expect(hudSrc).toMatch(/aria-label="World map"/);
    expect(hudSrc).toMatch(/min-h-\[44px\]/);
    const state = createInitialState('A11y choices', 'litrpg', undefined, 'wave-g-choices');
    state.choices = ['Look around', 'Wait'];
    const html = renderToStaticMarkup(createElement(ActionBar, {
      state,
      busy: false,
      onAction: () => {},
    }));
    expect(html).toContain('min-h-[44px]');
  });

  it('Escape closes the top map or drawer and leaves the one under it', () => {
    const drawer = vi.fn();
    const map = vi.fn();
    pushModal(drawer);
    const mapId = pushModal(map);
    const event = {
      key: 'Escape',
      preventDefault: vi.fn(),
      stopPropagation: vi.fn(),
      target: null,
      defaultPrevented: false,
    } as unknown as KeyboardEvent;
    expect(handleModalEscapeKey(event)).toBe(true);
    expect(map).toHaveBeenCalledTimes(1);
    expect(drawer).not.toHaveBeenCalled();
    popModal(mapId);
    expect(handleModalEscapeKey(event)).toBe(true);
    expect(drawer).toHaveBeenCalledTimes(1);
  });

  it('phone CSS blocks sideways overflow on 360–430px viewports', () => {
    expect(css).toMatch(/@media \(max-width: 430px\)/);
    expect(css).toMatch(/overflow-x: hidden/);
    expect(css).toMatch(/max-width: 100vw/);
  });
});
