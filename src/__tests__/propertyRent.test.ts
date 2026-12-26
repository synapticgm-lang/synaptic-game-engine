import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { createInitialState } from '../game/defaults';
import { applySaveRepair } from '../game/saveMigration';
import {
  buyPropertyFromAuthority,
  collectPropertyRent,
  fairRentFor,
  grantPropertyFromMajorQuest,
  listingsForSettlement,
  propertiesOf,
  requiredTrades,
  resaleValue,
  resolveSettlementAuthority,
  sellProperty,
  setPropertyRent,
  surveyAndRestoreRuin,
  type PropertyListing,
} from '../game/propertyRent';
import { PropertyLedgerModal } from '../components/PropertyLedgerModal';
import { LeftDrawer } from '../components/LeftDrawer';
import type { GameState } from '../game/types';

const SETTLEMENT = 'Greyhollow';

function townState(gold = 400): GameState {
  const state = createInitialState('Property Test', 'litrpg', undefined, 'prop-seed');
  return {
    ...state,
    gold,
    currentLocation: SETTLEMENT,
    turn: 4,
    places: [
      {
        id: 'greyhollow',
        name: SETTLEMENT,
        kind: 'town',
        settlementKind: 'town',
        discovered: true,
      },
    ],
    npcMemories: [
      {
        npcId: 'mayor-helga',
        npcName: 'Mayor Helga Brask',
        disposition: 'neutral',
        facts: [],
        lastSeenTurn: 1,
        roleHint: 'mayor',
        location: SETTLEMENT,
      },
    ],
    properties: [],
  };
}

function ruinListing(overrides: Partial<PropertyListing> = {}): PropertyListing {
  return {
    id: 'ruin-1',
    name: 'Greyhollow ruin',
    settlement: SETTLEMENT,
    placeId: 'greyhollow',
    size: 'medium',
    category: 'ruin',
    condition: 'ruined',
    builtType: 'house',
    material: 'mixed',
    purchaseCost: 40,
    ...overrides,
  };
}

function buyRuin(state: GameState, listing = ruinListing()): GameState {
  const authority = resolveSettlementAuthority(state, SETTLEMENT);
  const bought = buyPropertyFromAuthority(state, listing, authority.name);
  expect(bought.ok, bought.reason).toBe(true);
  return bought.state;
}

function restoreOwned(
  state: GameState,
  propertyId: string,
  plan: 'restore-as-was' | 'rebuild-as-new' = 'restore-as-was',
  rebuildAs?: PropertyListing['builtType'],
): GameState {
  const surveyed = surveyAndRestoreRuin(state, {
    propertyId,
    hiredTrades: [],
    surveyOnly: true,
  });
  expect(surveyed.ok, surveyed.reason).toBe(true);
  const owned = propertiesOf(surveyed.state).find((p) => p.id === propertyId)!;
  const targetType = plan === 'rebuild-as-new' && rebuildAs ? rebuildAs : (owned.surpriseRevealType ?? owned.builtType);
  const trades = requiredTrades({
    ...owned,
    builtType: targetType,
    category: owned.category,
    surpriseRevealType: owned.surpriseRevealType,
  });
  const restored = surveyAndRestoreRuin(surveyed.state, {
    propertyId,
    hiredTrades: trades,
    plan,
    rebuildAs: plan === 'rebuild-as-new' ? rebuildAs : undefined,
  });
  expect(restored.ok, restored.reason).toBe(true);
  return restored.state;
}

describe('Property & Rent v1', () => {
  it('requires asking the settlement authority before a purchase', () => {
    const state = townState();
    const listing = ruinListing();
    const refused = buyPropertyFromAuthority(state, listing, '');
    expect(refused.ok).toBe(false);
    expect(refused.reason).toMatch(/Ask Mayor Helga Brask/i);
    expect(propertiesOf(refused.state)).toHaveLength(0);

    const wrong = buyPropertyFromAuthority(state, listing, 'a passing merchant');
    expect(wrong.ok).toBe(false);

    const authority = resolveSettlementAuthority(state, SETTLEMENT);
    expect(authority.kind).toBe('town-mayor');
    const bought = buyPropertyFromAuthority(state, listing, authority.name);
    expect(bought.ok).toBe(true);
    expect(propertiesOf(bought.state)).toHaveLength(1);
    expect(bought.state.gold).toBe(state.gold - listing.purchaseCost);
  });

  it('uses the village leader in a village and the local ruler in an abandoned place', () => {
    const village = {
      ...townState(),
      currentLocation: 'Millbrook',
      places: [{ id: 'millbrook', name: 'Millbrook', kind: 'town' as const, settlementKind: 'village', discovered: true }],
      npcMemories: [],
    };
    expect(resolveSettlementAuthority(village, 'Millbrook').kind).toBe('village-leader');

    const abandoned = {
      ...townState(),
      currentLocation: 'Ash Ruin',
      places: [{ id: 'ash-ruin', name: 'Ash Ruin', kind: 'dungeon' as const, discovered: true }],
      npcMemories: [],
    };
    expect(resolveSettlementAuthority(abandoned, 'Ash Ruin').kind).toBe('local-ruler');
  });

  it('rejects buying bare land unless it comes with a building or farm, or a major-quest grant', () => {
    const state = townState();
    const authority = resolveSettlementAuthority(state, SETTLEMENT);
    const bare: PropertyListing = {
      id: 'bare-1',
      name: 'Empty lot',
      settlement: SETTLEMENT,
      placeId: 'greyhollow',
      size: 'small',
      category: 'ruin',
      condition: 'ruined',
      builtType: 'land',
      material: 'mixed',
      purchaseCost: 20,
      bareLand: true,
    };
    const refused = buyPropertyFromAuthority(state, bare, authority.name);
    expect(refused.ok).toBe(false);
    expect(refused.reason).toMatch(/Land alone is not for sale/i);

    const farm = buyPropertyFromAuthority(
      state,
      {
        ...bare,
        id: 'farm-1',
        name: 'Mill farm',
        category: 'farm',
        builtType: 'farm',
        bareLand: false,
        condition: 'damaged',
      },
      authority.name,
    );
    expect(farm.ok).toBe(true);

    const smallQuest = grantPropertyFromMajorQuest(state, bare, {
      id: 'side-1',
      type: 'side',
      name: 'Fetch water',
    });
    expect(smallQuest.ok).toBe(false);

    const granted = grantPropertyFromMajorQuest(state, bare, {
      id: 'main-1',
      type: 'main',
      name: 'Save the valley',
    });
    expect(granted.ok).toBe(true);
    expect(propertiesOf(granted.state)[0]?.purchaseCost).toBe(0);
  });

  it('enforces carpenter, stonemason, and smith trades on restore', () => {
    const bought = buyRuin(townState());
    const surveyed = surveyAndRestoreRuin(bought, {
      propertyId: 'ruin-1',
      hiredTrades: [],
      surveyOnly: true,
    });
    expect(surveyed.ok).toBe(true);
    const missing = surveyAndRestoreRuin(surveyed.state, {
      propertyId: 'ruin-1',
      hiredTrades: [],
      plan: 'restore-as-was',
    });
    expect(missing.ok).toBe(false);
    expect(missing.reason).toMatch(/Hire a /i);

    const owned = propertiesOf(surveyed.state)[0]!;
    const needed = requiredTrades({
      ...owned,
      builtType: owned.surpriseRevealType ?? owned.builtType,
    });
    expect(needed.length).toBeGreaterThan(0);
    const restored = surveyAndRestoreRuin(surveyed.state, {
      propertyId: 'ruin-1',
      hiredTrades: needed,
      plan: 'restore-as-was',
    });
    expect(restored.ok, restored.reason).toBe(true);
    expect(propertiesOf(restored.state)[0]?.condition).toBe('restored');
  });

  it('reveals a surprise ruin type, including a possible fort on a large hall listing', () => {
    const medium = buyRuin(townState(), ruinListing({ size: 'medium' }));
    const surveyed = surveyAndRestoreRuin(medium, {
      propertyId: 'ruin-1',
      hiredTrades: [],
      surveyOnly: true,
    });
    const reveal = propertiesOf(surveyed.state)[0]?.surpriseRevealType;
    expect(reveal).toBeTruthy();
    expect(['house', 'bakery', 'smithy', 'tavern', 'workshop', 'hall']).toContain(reveal);

    let sawFort = false;
    for (let i = 0; i < 40; i++) {
      const state = { ...townState(), seed: `fort-seed-${i}` };
      const bought = buyRuin(
        state,
        ruinListing({ id: `large-${i}`, size: 'large', builtType: 'mansion', material: 'stone' }),
      );
      const next = surveyAndRestoreRuin(bought, {
        propertyId: `large-${i}`,
        hiredTrades: [],
        surveyOnly: true,
      });
      if (propertiesOf(next.state)[0]?.surpriseRevealType === 'fort') {
        sawFort = true;
        break;
      }
    }
    expect(sawFort).toBe(true);
  });

  it('supports restore-as-was and rebuild-as-new, with businesses valued above homes', () => {
    const bought = buyRuin(townState(500), ruinListing({ size: 'medium', purchaseCost: 40 }));
    const asWas = restoreOwned(bought, 'ruin-1', 'restore-as-was');
    const restored = propertiesOf(asWas)[0]!;
    expect(restored.condition).toBe('restored');
    expect(restored.builtType).toBe(restored.surpriseRevealType);

    const rebuilt = restoreOwned(bought, 'ruin-1', 'rebuild-as-new', 'bakery');
    const bakery = propertiesOf(rebuilt)[0]!;
    expect(bakery.builtType).toBe('bakery');
    expect(bakery.category).toBe('business');
    expect(bakery.rebuiltAsNew).toBe(true);

    const home = {
      ...bakery,
      category: 'home' as const,
      builtType: 'house' as const,
      rebuiltAsNew: false,
    };
    expect(resaleValue(bakery)).toBeGreaterThan(resaleValue(home));
    expect(fairRentFor(bakery)).toBeGreaterThan(fairRentFor(home));
  });

  it('lets a restored ruin resell for a small profit over purchase plus repair, never capped at half', () => {
    const start = townState(500);
    const bought = buyRuin(start, ruinListing({ purchaseCost: 40 }));
    const restoredState = restoreOwned(bought, 'ruin-1');
    const owned = propertiesOf(restoredState)[0]!;
    const invested = owned.purchaseCost + owned.repairSpend;
    const sale = resaleValue(owned);
    expect(sale).toBeGreaterThan(invested);
    expect(sale).toBeGreaterThan(owned.purchaseCost * 0.5);

    const sold = sellProperty(restoredState, 'ruin-1');
    expect(sold.ok).toBe(true);
    expect(sold.goldDelta).toBe(sale);
    expect(propertiesOf(sold.state)).toHaveLength(0);
    expect(sold.state.gold).toBe(restoredState.gold + sale);
    expect(sold.state.gold).toBeGreaterThan(start.gold - invested + invested);
  });

  it('collects fair rent and leaves a gouged property vacant with no rent', () => {
    const restoredState = restoreOwned(buyRuin(townState(500)), 'ruin-1');
    const owned = propertiesOf(restoredState)[0]!;
    const fair = fairRentFor(owned);
    expect(fair).toBeGreaterThan(0);

    const fairSet = setPropertyRent(restoredState, 'ruin-1', fair);
    expect(fairSet.ok).toBe(true);
    expect(propertiesOf(fairSet.state)[0]?.tenantStatus).toBe('occupied');
    const collected = collectPropertyRent(fairSet.state, 'ruin-1');
    expect(collected.ok).toBe(true);
    expect(collected.goldDelta).toBe(fair);
    expect(collected.state.gold).toBe(fairSet.state.gold + fair);

    const gouged = setPropertyRent(restoredState, 'ruin-1', fair * 3);
    expect(gouged.ok).toBe(true);
    expect(propertiesOf(gouged.state)[0]?.tenantStatus).toBe('driven-away');
    expect(propertiesOf(gouged.state)[0]!.localGoodwill).toBeLessThan(owned.localGoodwill);
    const empty = collectPropertyRent(gouged.state, 'ruin-1');
    expect(empty.ok).toBe(true);
    expect(empty.goldDelta).toBe(0);
    expect(empty.state.gold).toBe(gouged.state.gold);
  });

  it('defaults older saves to an empty properties ledger', () => {
    const fresh = townState();
    const legacy = { ...fresh };
    delete legacy.properties;
    const loaded = applySaveRepair(legacy).state;
    expect(loaded.properties).toEqual([]);
    const again = applySaveRepair(loaded).state;
    expect(again.properties).toEqual([]);
  });

  it('lists settlement offerings that are buildings or farms, never bare land', () => {
    const listings = listingsForSettlement(townState(), SETTLEMENT);
    expect(listings.length).toBeGreaterThan(0);
    expect(listings.every((row) => !row.bareLand && row.builtType !== 'land')).toBe(true);
    expect(listings.some((row) => row.category === 'ruin')).toBe(true);
    expect(listings.some((row) => row.category === 'farm')).toBe(true);
  });
});

describe('Property Ledger UI', () => {
  it('renders owned properties, repair, rent, and resale on the ledger', () => {
    const restored = restoreOwned(buyRuin(townState(500)), 'ruin-1');
    const html = renderToStaticMarkup(
      createElement(PropertyLedgerModal, {
        isOpen: true,
        onClose: () => undefined,
        state: restored,
        onStateChange: () => undefined,
        onToast: () => undefined,
      }),
    );
    expect(html).toContain('Property Ledger');
    expect(html).toContain('Owned (1)');
    expect(html).toContain('Ask authority');
    expect(html).toContain('Resale');
    expect(html).toContain('Set rent');
    expect(html).toContain('Buyer offer');
    expect(html).toMatch(/Mayor Helga Brask/);
  });

  it('shows the empty ledger prompt and journal property section', () => {
    const state = townState();
    const ledger = renderToStaticMarkup(
      createElement(PropertyLedgerModal, {
        isOpen: true,
        onClose: () => undefined,
        state,
        onStateChange: () => undefined,
        onToast: () => undefined,
      }),
    );
    expect(ledger).toContain('No properties yet');
    expect(ledger).toContain('Ask Mayor Helga Brask');

    const drawer = renderToStaticMarkup(
      createElement(LeftDrawer, {
        state,
        open: true,
        onClose: () => undefined,
      }),
    );
    expect(drawer).toContain('Property');
    expect(drawer).toContain('No owned properties yet');
  });

  it('puts a Property Ledger control on desktop and mobile HUD chrome', () => {
    const hud = readFileSync(resolve(__dirname, '../components/Hud.tsx'), 'utf8');
    expect(hud).toContain('onOpenPropertyLedger');
    expect(hud).toContain('Property Ledger');
    expect(hud).toContain('>Property<');
  });
});
