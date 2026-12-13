import type { GameState } from '@/game/types';
import { pickupChips } from '@/game/looseItems';

interface Props {
  state: GameState;
  busy: boolean;
  /** Sends the typed pick-up chip id (D-100). */
  onPickUp: (actionId: string) => void;
}

export function LooseItemsBar({ state, busy, onPickUp }: Props) {
  const chips = pickupChips(state);
  if (!chips.length) return null;

  return (
    <div className="mb-2 flex flex-wrap gap-2 rounded-lg border border-slate-800 bg-slate-900/60 px-3 py-2">
      <span className="w-full text-[10px] font-mono uppercase tracking-wider text-slate-500">
        On the floor
      </span>
      {chips.map((chip) => (
        <button
          key={chip.actionId}
          type="button"
          disabled={busy}
          onClick={() => onPickUp(chip.actionId)}
          className="rounded-md border border-amber-700/40 bg-amber-950/30 px-3 py-1.5 text-xs font-medium text-amber-100 hover:bg-amber-900/40 disabled:opacity-40"
        >
          {chip.label}
        </button>
      ))}
    </div>
  );
}
