import { useMemo, useState } from 'react';
import type { GameState } from '@/game/types';
import {
  buyPropertyFromAuthority,
  categoryForBuiltType,
  collectPropertyRent,
  fairRentFor,
  labelBuiltType,
  listingsForSettlement,
  materialForBuiltType,
  propertiesOf,
  rebuildChoicesFor,
  repairCostFor,
  requiredTrades,
  resaleValue,
  resolveSettlementAuthority,
  sellProperty,
  setPropertyRent,
  surveyAndRestoreRuin,
  type OwnedProperty,
  type PropertyBuiltType,
  type PropertyTrade,
  type RestorePlan,
} from '@/game/propertyRent';
import { SgmIcon } from './icons/SgmIcon';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  state: GameState;
  onStateChange: (newState: GameState) => void;
  onToast: (message: string, type?: 'info' | 'success' | 'error') => void;
}

type Tab = 'owned' | 'buy';

const TRADES: PropertyTrade[] = ['carpenter', 'stonemason', 'smith'];

export function PropertyLedgerModal({ isOpen, onClose, state, onStateChange, onToast }: Props) {
  const [tab, setTab] = useState<Tab>('owned');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const owned = propertiesOf(state);
  const settlement = state.currentLocation ?? '';
  const authority = resolveSettlementAuthority(state, settlement);
  const listings = useMemo(() => listingsForSettlement(state, settlement), [state, settlement]);
  const selected = owned.find((p) => p.id === selectedId) ?? owned[0] ?? null;

  if (!isOpen) return null;

  const apply = (result: { ok: boolean; reason?: string; state: GameState }, success: string) => {
    if (!result.ok) {
      onToast(result.reason ?? 'That property action failed.', 'error');
      return;
    }
    onStateChange(result.state);
    onToast(result.reason ?? success, result.reason ? 'info' : 'success');
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-3 backdrop-blur-sm sm:p-4">
      <div
        className="sgm-turn-frame sgm-info-panel relative flex h-[min(86vh,100dvh)] min-h-0 w-full max-w-4xl flex-col overflow-hidden rounded-xl shadow-2xl"
        data-testid="property-ledger"
        role="dialog"
        aria-labelledby="property-ledger-title"
      >
        <div className="sgm-turn-frame-bar h-1 w-full shrink-0" />
        <div className="flex items-center justify-between border-b border-slate-800/80 bg-black/20 px-4 py-3 sm:px-6 sm:py-4">
          <div className="min-w-0">
            <span className="sgm-info-accent font-mono text-[10px] uppercase tracking-[0.2em]">System</span>
            <h2 id="property-ledger-title" className="sgm-modal-header sgm-info-heading text-lg font-bold uppercase tracking-wide sm:text-xl">
              Property Ledger
            </h2>
            <p className="mt-1 text-xs text-slate-400">
              Ask {authority.name} before buying. Rent goes to whoever is in charge until you own the place.
            </p>
          </div>
          <button
            data-dismiss=""
            onClick={onClose}
            className="sgm-modal-close rounded-lg p-2 text-slate-400 transition-colors hover:text-white"
            aria-label="Close property ledger"
          >
            <SgmIcon lucide="close" size={18} />
          </button>
        </div>

        <div className="flex gap-2 border-b border-slate-800/80 bg-black/10 px-4 pt-2 sm:px-6" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'owned'}
            onClick={() => setTab('owned')}
            className={`border-b-2 px-3 py-2 text-sm font-semibold sm:px-4 ${tab === 'owned' ? 'sgm-info-tab-on' : 'border-transparent text-slate-400 hover:text-slate-200'}`}
          >
            Owned ({owned.length})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'buy'}
            onClick={() => setTab('buy')}
            className={`border-b-2 px-3 py-2 text-sm font-semibold sm:px-4 ${tab === 'buy' ? 'sgm-info-tab-on' : 'border-transparent text-slate-400 hover:text-slate-200'}`}
          >
            Ask authority
          </button>
        </div>

        <div className="sgm-modal-body min-h-0 flex-1 overflow-y-auto p-4 sm:p-6">
          {tab === 'buy' ? (
            <BuyPanel
              listings={listings}
              authorityName={authority.name}
              gold={state.gold}
              onBuy={(listingId) => {
                const listing = listings.find((row) => row.id === listingId);
                if (!listing) return;
                apply(
                  buyPropertyFromAuthority(state, listing, authority.name),
                  `Bought ${listing.name} from ${authority.name}.`,
                );
              }}
            />
          ) : owned.length === 0 ? (
            <p className="text-sm text-slate-400">
              No properties yet. Ask {authority.name} at {settlement || 'a settlement'} if you want to buy a house, farm, or ruin.
            </p>
          ) : (
            <div className="grid gap-4 lg:grid-cols-[minmax(0,14rem)_1fr]">
              <ul className="space-y-2">
                {owned.map((property) => (
                  <li key={property.id}>
                    <button
                      type="button"
                      onClick={() => setSelectedId(property.id)}
                      className={`w-full rounded-md border px-3 py-2 text-left text-sm ${
                        selected?.id === property.id
                          ? 'border-amber-600/60 bg-slate-900 text-amber-100'
                          : 'border-slate-800 bg-slate-950 text-slate-200'
                      }`}
                    >
                      <div className="font-medium">{property.name}</div>
                      <div className="text-xs capitalize text-slate-500">
                        {property.condition} · {property.category} · {property.size}
                      </div>
                    </button>
                  </li>
                ))}
              </ul>
              {selected ? (
                <OwnedDetail
                  property={selected}
                  onSurvey={() =>
                    apply(
                      surveyAndRestoreRuin(state, {
                        propertyId: selected.id,
                        hiredTrades: [],
                        surveyOnly: true,
                      }),
                      `Surveyed ${selected.name}.`,
                    )
                  }
                  onRestore={(plan, rebuildAs, hiredTrades) =>
                    apply(
                      surveyAndRestoreRuin(state, {
                        propertyId: selected.id,
                        hiredTrades,
                        plan,
                        rebuildAs,
                      }),
                      `Restored ${selected.name}.`,
                    )
                  }
                  onSetRent={(rate) =>
                    apply(setPropertyRent(state, selected.id, rate), `Rent set on ${selected.name}.`)
                  }
                  onCollect={() =>
                    apply(collectPropertyRent(state, selected.id), `Collected rent from ${selected.name}.`)
                  }
                  onSell={() =>
                    apply(sellProperty(state, selected.id), `Sold ${selected.name} for ${resaleValue(selected)} gold.`)
                  }
                />
              ) : null}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function BuyPanel({
  listings,
  authorityName,
  gold,
  onBuy,
}: {
  listings: ReturnType<typeof listingsForSettlement>;
  authorityName: string;
  gold: number;
  onBuy: (listingId: string) => void;
}) {
  if (!listings.length) {
    return <p className="text-sm text-slate-400">Nothing is offered here. Land alone is never listed for sale.</p>;
  }
  return (
    <ul className="space-y-3">
      {listings.map((listing) => (
        <li key={listing.id} className="rounded-lg border border-slate-800 bg-slate-950/70 p-3">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
            <div>
              <div className="font-medium text-slate-100">{listing.name}</div>
              <div className="text-xs capitalize text-slate-400">
                {listing.size} {listing.category} · {listing.condition} · {listing.purchaseCost} gold
              </div>
              <p className="mt-1 text-xs text-slate-500">
                Ask {authorityName} to buy. Purse: {gold} gold.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onBuy(listing.id)}
              className="rounded-md border border-amber-700/50 bg-amber-950/40 px-3 py-1.5 text-sm text-amber-100 hover:bg-amber-900/50"
            >
              Ask {authorityName} to buy
            </button>
          </div>
        </li>
      ))}
    </ul>
  );
}

function OwnedDetail({
  property,
  onSurvey,
  onRestore,
  onSetRent,
  onCollect,
  onSell,
}: {
  property: OwnedProperty;
  onSurvey: () => void;
  onRestore: (plan: RestorePlan, rebuildAs: PropertyBuiltType | undefined, hired: PropertyTrade[]) => void;
  onSetRent: (rate: number) => void;
  onCollect: () => void;
  onSell: () => void;
}) {
  const [rentDraft, setRentDraft] = useState(String(property.rentRate || fairRentFor(property) || 0));
  const [plan, setPlan] = useState<RestorePlan>('restore-as-was');
  const [rebuildAs, setRebuildAs] = useState<PropertyBuiltType>(rebuildChoicesFor(property.size)[0]!);
  const [hired, setHired] = useState<PropertyTrade[]>([]);
  const fair = fairRentFor(property);
  const targetType = plan === 'rebuild-as-new' ? rebuildAs : (property.surpriseRevealType ?? property.builtType);
  const trades = requiredTrades({
    builtType: targetType,
    material: materialForBuiltType(targetType),
    category: categoryForBuiltType(targetType),
    surpriseRevealType: property.surpriseRevealType,
  });
  const isRuin = property.category === 'ruin' || property.condition === 'ruined';
  const sale = resaleValue(property);

  const toggleTrade = (trade: PropertyTrade) => {
    setHired((prev) => (prev.includes(trade) ? prev.filter((t) => t !== trade) : [...prev, trade]));
  };

  return (
    <div className="space-y-4 rounded-lg border border-slate-800 bg-slate-950/60 p-4" data-testid="property-detail">
      <div>
        <h3 className="text-base font-semibold text-slate-100">{property.name}</h3>
        <p className="text-xs capitalize text-slate-400">
          {property.settlement} · {property.size} · {property.category} · {property.condition}
        </p>
        <p className="mt-1 text-xs text-slate-500">Bought from {property.authorityName}.</p>
      </div>

      {property.condition !== 'restored' ? (
        <section className="space-y-2">
          <h4 className="text-xs font-semibold uppercase tracking-wide text-slate-400">Repair</h4>
          {isRuin && (!property.surveyed || !property.surpriseRevealType) ? (
            <button
              type="button"
              onClick={onSurvey}
              className="rounded-md border border-slate-700 bg-slate-900 px-3 py-1.5 text-sm text-slate-200"
            >
              Survey the ruin
            </button>
          ) : isRuin && property.surpriseRevealType ? (
            <p className="text-sm text-amber-200">
              Survey: this ruin is a {labelBuiltType(property.surpriseRevealType)}.
            </p>
          ) : (
            <p className="text-sm text-slate-400">Hire the listed trades, then restore the damaged building.</p>
          )}
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setPlan('restore-as-was')}
              className={`rounded-md border px-2 py-1 text-xs ${plan === 'restore-as-was' ? 'border-amber-600 text-amber-100' : 'border-slate-700 text-slate-300'}`}
            >
              Restore as it was
            </button>
            <button
              type="button"
              onClick={() => setPlan('rebuild-as-new')}
              className={`rounded-md border px-2 py-1 text-xs ${plan === 'rebuild-as-new' ? 'border-amber-600 text-amber-100' : 'border-slate-700 text-slate-300'}`}
            >
              Rebuild as something new
            </button>
          </div>
          {plan === 'rebuild-as-new' ? (
            <label className="block text-xs text-slate-400">
              Rebuild as
              <select
                className="mt-1 w-full rounded-md border border-slate-700 bg-slate-900 px-2 py-1.5 text-sm text-slate-100"
                value={rebuildAs}
                onChange={(e) => setRebuildAs(e.target.value as PropertyBuiltType)}
              >
                {rebuildChoicesFor(property.size).map((choice) => (
                  <option key={choice} value={choice}>
                    {labelBuiltType(choice)}
                  </option>
                ))}
              </select>
            </label>
          ) : null}
          <p className="text-xs text-slate-500">
            Needs {trades.join(', ')} · {repairCostFor(property)} gold
          </p>
          <div className="flex flex-wrap gap-2">
            {TRADES.map((trade) => (
              <label key={trade} className="flex items-center gap-1 text-xs text-slate-300">
                <input
                  type="checkbox"
                  checked={hired.includes(trade)}
                  onChange={() => toggleTrade(trade)}
                />
                Hire {trade}
              </label>
            ))}
          </div>
          <button
            type="button"
            onClick={() => onRestore(plan, plan === 'rebuild-as-new' ? rebuildAs : undefined, hired)}
            className="rounded-md border border-emerald-800/60 bg-emerald-950/40 px-3 py-1.5 text-sm text-emerald-100"
          >
            Restore ({repairCostFor(property)} gold)
          </button>
        </section>
      ) : (
        <section className="space-y-2">
          <h4 className="text-xs font-semibold uppercase tracking-wide text-slate-400">Rent</h4>
          <p className="text-xs text-slate-500">
            Fair rent is {fair} gold. High rent sours locals; gouging empties the property.
          </p>
          <p className="text-xs capitalize text-slate-400">Tenants: {property.tenantStatus.replace('-', ' ')}</p>
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="number"
              min={0}
              value={rentDraft}
              onChange={(e) => setRentDraft(e.target.value)}
              className="w-24 rounded-md border border-slate-700 bg-slate-900 px-2 py-1.5 text-sm text-slate-100"
              aria-label="Rent rate"
            />
            <button
              type="button"
              onClick={() => onSetRent(Number(rentDraft) || 0)}
              className="rounded-md border border-slate-700 bg-slate-900 px-3 py-1.5 text-sm text-slate-200"
            >
              Set rent
            </button>
            <button
              type="button"
              onClick={onCollect}
              className="rounded-md border border-amber-800/50 bg-amber-950/30 px-3 py-1.5 text-sm text-amber-100"
            >
              Collect rent
            </button>
          </div>
        </section>
      )}

      <section className="space-y-2">
        <h4 className="text-xs font-semibold uppercase tracking-wide text-slate-400">Resale</h4>
        <p className="text-sm text-slate-300">
          Buyer offer: {sale} gold
          {property.condition === 'restored'
            ? ` (small profit over ${property.purchaseCost + property.repairSpend} gold invested)`
            : ''}
        </p>
        <button
          type="button"
          onClick={onSell}
          className="rounded-md border border-rose-900/50 bg-rose-950/30 px-3 py-1.5 text-sm text-rose-100"
        >
          Sell for {sale} gold
        </button>
      </section>
    </div>
  );
}
