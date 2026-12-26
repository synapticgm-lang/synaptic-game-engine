import { Sparkles, Dices } from 'lucide-react';
import { visibleActionChips } from '../../game/fourSlotPads';
import type { EngineMode, GameState } from '@/game/types';
import { isOpeningEstablishmentPending } from '@/game/openingEstablishment';
import { resolveOfferedChoices } from '@/game/playTranscript';
import { actionBarSceneActions, fatePickPool, pickFateChoice } from '@/game/fatePick';
import { isStorytellerRetryPage } from '@/game/openingWriterNotes';
import { classOfferPad } from '@/game/rules/characterClass';
import { statPointPad, systemPromptPad } from '@/game/rules/abilityPoints';
import { partyHeading, recruitPad } from '@/game/rules/companions';
import { stanceChips } from '@/game/rules/combatStance';
import { skillTreeChips } from '@/game/rules/skillTree';
import { titleChips } from '@/game/rules/achievements';
import { romanceAllowed, romancePad, rpgEndingChip, storyRpgContactPad } from '@/game/storyRpgProgress';
import { originPad } from '@/game/rules/rpgOrigin';
import { creationChips, tabletopCreationPending } from '@/game/tabletop/creationFlow';
import { loadSettings } from '@/game/db';

/** UI-4 — 44 px targets; disabled colour from `.sgm-choice-btn` (not opacity 0.4). */
const ROW_CHIP =
  'sgm-chip sgm-choice-btn flex min-h-[44px] w-full items-center rounded-lg border bg-slate-900/90 px-3 py-1.5 text-left text-xs font-medium transition-all hover:text-white disabled:cursor-not-allowed sm:w-auto sm:rounded-full sm:px-2.5';

function ChipRow({ testId, heading, chips, tone, busy, onAction }: {
  testId: string;
  heading: string;
  chips: string[];
  tone: string;
  busy: boolean;
  onAction: (action: string) => void;
}) {
  return (
    <div className={`sgm-info-panel rounded-lg border bg-slate-950/90 px-3 py-2 ${tone}`} data-testid={testId}>
      <div className="mb-1.5 text-[11px] font-medium">{heading}</div>
      <div className="flex flex-col gap-1.5 sm:flex-row sm:flex-wrap">
        {chips.map((label) => (
          <button key={label} disabled={busy} onClick={() => onAction(label)} className={`${ROW_CHIP} ${tone}`}>
            {label}
          </button>
        ))}
      </div>
    </div>
  );
}

interface ActionBarProps {
  state: GameState;
  busy: boolean;
  onAction: (action: string) => void;
  engineMode?: EngineMode;
  /** When true, choice buttons are collapsed (mobile screen space). */
  hidden?: boolean;
  /** D-127: Yes, Check System or the character sheet opened the existing stat-point picker. */
  statSpendPickerOpen?: boolean;
  /** D-127: No kept the unspent point; hide the ask and leave the scene options. */
  statSpendAskDismissed?: boolean;
  onStatSpendYes?: () => void;
  onStatSpendNo?: () => void;
}

export function ActionBar({
  state,
  busy,
  onAction,
  engineMode,
  hidden = false,
  statSpendPickerOpen = false,
  statSpendAskDismissed = false,
  onStatSpendYes,
  onStatSpendNo,
}: ActionBarProps) {
  // Free typing has its own box: no "Say something… / Do something else…" buttons.
  const actions = visibleActionChips(resolveOfferedChoices(state));
  // Miss page owns the bar alone (same idea as LitRPG System / #74) — no scene mix.
  const pageOwnsAlone = isStorytellerRetryPage(state);
  const classChips = classOfferPad(state);
  const waitingStatChips = classChips ? null : statPointPad(state);
  const showStatAsk = !!waitingStatChips && !statSpendPickerOpen && !statSpendAskDismissed;
  const showStatPicker = !!waitingStatChips && statSpendPickerOpen;
  const systemPrompt = pageOwnsAlone
    ? null
    : classChips
      ? systemPromptPad(state, classChips)
      : showStatPicker
        ? systemPromptPad(state, null)
        : waitingStatChips
          ? null
          : systemPromptPad(state, null);
  const party = pageOwnsAlone ? null : partyHeading(state);
  const recruits = pageOwnsAlone ? [] : (recruitPad(state) ?? []);
  const stances = pageOwnsAlone ? [] : stanceChips(state).map((c) => c.label);
  const treeChips = pageOwnsAlone ? [] : skillTreeChips(state).map((c) => c.label);
  const titles = pageOwnsAlone ? [] : titleChips(state).map((c) => c.label);
  const endingChip = pageOwnsAlone ? null : rpgEndingChip(state);
  const origins = pageOwnsAlone ? null : originPad(state);
  const creating = !pageOwnsAlone && tabletopCreationPending(state);
  const creation = creating ? creationChips(state) : [];
  // q42-OPT1m: contact favour chips come from sceneAffordances (engine offered list), not a parallel builder.
  const contactPad = pageOwnsAlone ? null : storyRpgContactPad(state);
  const romance = pageOwnsAlone ? null : romancePad(state, romanceAllowed(loadSettings()));
  const isDnd = engineMode === 'dnd' || state.engineMode === 'dnd';
  const openingCover = isOpeningEstablishmentPending(state);
  // Setup / System / origin / creation rows own their chips. Scene row is resolveOfferedChoices only (finalOptions).
  const systemChips = [...(systemPrompt?.chips ?? [])];
  const originChips = [...(origins ?? [])];
  const creationRow = [...creation];
  const offeredSet = new Set<string>();
  for (const c of actions) offeredSet.add(c.trim().toLowerCase());
  const contacts: string[] = [];
  for (const c of contactPad ?? []) if (offeredSet.has(c.trim().toLowerCase())) contacts.push(c);
  const promptSet = new Set<string>();
  for (const c of [...systemChips, ...originChips, ...creationRow, ...recruits, ...(endingChip ? [endingChip] : []), ...contacts, ...(romance ?? [])]) {
    promptSet.add(c.trim().toLowerCase());
  }
  // Session-zero creation / LitRPG System / miss page: that step owns the bar (no padded scene beside it).
  const mainActions = actionBarSceneActions(
    actions,
    systemPrompt?.chips,
    creating,
    promptSet,
    pageOwnsAlone
  );

  // D-99 / D-100: System, recruit, romance and ending rows send the committed chip's typed id.
  const sendRowChip = (label: string) => onAction((state.offeredPad?.chips ?? []).find((c) => c.label === label)?.actionId || label);

  const handleFatesPick = () => {
    const label = pickFateChoice(fatePickPool(
      actions,
      systemPrompt?.chips ?? (creationRow.length ? creationRow : null),
      pageOwnsAlone
    ));
    // Brief 14 — Fate's Pick sends the action id when the scene chip has one.
    const chip = (state.offeredPad?.chips ?? []).find((c) => c.label === label);
    onAction(chip?.actionId || label);
  };

  if (hidden || (actions.length === 0 && !systemPrompt && !showStatAsk && !party && !recruits.length && !stances.length && !treeChips.length && !titles.length && !origins && !creationRow.length && !contacts.length && !romance)) return null;

  return (
    <div className="flex flex-col gap-1.5 pb-2">
      {creationRow.length > 0 && (
        <ChipRow testId="tabletop-creation-row" heading="Who are you on the road?" chips={creationRow} tone="border-violet-500/40 text-violet-100" busy={busy} onAction={onAction} />
      )}
      {originChips.length > 0 && (
        <ChipRow testId="origin-row" heading="Where do you come from?" chips={originChips} tone="border-violet-500/40 text-violet-100" busy={busy} onAction={onAction} />
      )}
      {contacts.length > 0 && (
        <ChipRow testId="contact-row" heading="Another way through — someone here could see to it (it costs their goodwill)" chips={contacts} tone="border-teal-500/40 text-teal-100" busy={busy} onAction={onAction} />
      )}
      {romance && (
        <ChipRow testId="romance-row" heading="Someone close to you" chips={romance} tone="border-rose-500/40 text-rose-100" busy={busy} onAction={sendRowChip} />
      )}
      {stances.length > 0 && (
        <ChipRow testId="stance-row" heading="Combat stance" chips={stances} tone="border-orange-500/40 text-orange-100" busy={busy} onAction={onAction} />
      )}
      {treeChips.length > 0 && (
        <ChipRow testId="skill-tree-row" heading="Skill tree" chips={treeChips} tone="border-sky-500/40 text-sky-100" busy={busy} onAction={onAction} />
      )}
      {titles.length > 0 && (
        <ChipRow testId="title-row" heading="Titles" chips={titles} tone="border-amber-500/40 text-amber-100" busy={busy} onAction={onAction} />
      )}
      {(party || recruits.length > 0) && (
        <div className="sgm-info-panel rounded-lg border border-emerald-500/40 bg-slate-950/90 px-3 py-2" data-testid="party-row">
          <div className="text-[11px] font-medium text-emerald-200">{party ?? (state.engineMode === 'litrpg' ? 'System — party' : 'Companions')}</div>
          {recruits.length > 0 && (
            <div className="mt-1.5 flex flex-col gap-1.5 sm:flex-row sm:flex-wrap">
              {recruits.map((label) => (
                <button
                  key={label}
                  disabled={busy}
                  onClick={() => sendRowChip(label)}
                  className="sgm-chip sgm-choice-btn flex min-h-[44px] w-full items-center rounded-lg border border-emerald-500/50 bg-slate-900/90 px-3 py-1.5 text-left text-xs font-medium text-emerald-100 transition-all hover:bg-emerald-700 hover:text-white disabled:cursor-not-allowed sm:w-auto sm:rounded-full sm:px-2.5"
                >
                  {label}
                </button>
              ))}
            </div>
          )}
        </div>
      )}
      {endingChip && (
        <div className="sgm-info-panel rounded-lg border border-amber-500/40 bg-slate-950/90 px-3 py-2" data-testid="ending-row">
          <div className="mb-1.5 text-[11px] font-medium text-amber-200">Your main quest is done. Keep playing, or end the story.</div>
          <button
            disabled={busy}
            onClick={() => sendRowChip(endingChip)}
            className="sgm-chip sgm-choice-btn flex min-h-[44px] w-full items-center rounded-lg border border-amber-500/50 bg-slate-900/90 px-3 py-1.5 text-left text-xs font-medium text-amber-100 transition-all hover:bg-amber-700 hover:text-white disabled:cursor-not-allowed sm:w-auto sm:rounded-full sm:px-2.5"
          >
            {endingChip}
          </button>
        </div>
      )}
      {showStatAsk && (
        <div className="sgm-info-panel rounded-lg border border-sky-500/50 bg-slate-950/90 px-3 py-2" data-testid="stat-spend-ask">
          <div className="mb-1.5 font-mono text-[10px] uppercase tracking-[0.2em] text-sky-300">Spend stat points now?</div>
          <div className="flex flex-col gap-1.5 sm:flex-row sm:flex-wrap">
            <button
              type="button"
              disabled={busy}
              onClick={() => onStatSpendYes?.()}
              className="sgm-chip sgm-choice-btn flex min-h-[44px] w-full items-center rounded-lg border border-sky-500/50 bg-slate-900/90 px-3 py-1.5 text-left text-xs font-medium text-sky-100 transition-all hover:bg-sky-700 hover:text-white disabled:cursor-not-allowed sm:w-auto sm:rounded-full sm:px-2.5"
            >
              Yes
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => onStatSpendNo?.()}
              className="sgm-chip sgm-choice-btn flex min-h-[44px] w-full items-center rounded-lg border border-sky-500/50 bg-slate-900/90 px-3 py-1.5 text-left text-xs font-medium text-sky-100 transition-all hover:bg-sky-700 hover:text-white disabled:cursor-not-allowed sm:w-auto sm:rounded-full sm:px-2.5"
            >
              No
            </button>
          </div>
        </div>
      )}
      {systemPrompt && systemChips.length > 0 && (
        <div className="sgm-info-panel rounded-lg border border-sky-500/50 bg-slate-950/90 px-3 py-2" data-testid="system-prompt">
          <div className="mb-1.5 font-mono text-[10px] uppercase tracking-[0.2em] text-sky-300">{systemPrompt.heading}</div>
          <div className="flex flex-col gap-1.5 sm:flex-row sm:flex-wrap">
            {systemChips.map((label) => (
              <button
                key={label}
                disabled={busy}
                onClick={() => sendRowChip(label)}
                className="sgm-chip sgm-choice-btn flex min-h-[44px] w-full items-center rounded-lg border border-sky-500/50 bg-slate-900/90 px-3 py-1.5 text-left text-xs font-medium text-sky-100 transition-all hover:bg-sky-700 hover:text-white disabled:cursor-not-allowed sm:w-auto sm:rounded-full sm:px-2.5"
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      )}
      {mainActions.length > 0 && (
      <div className="flex flex-col gap-1.5 sm:flex-wrap sm:flex-row sm:items-stretch">
      {mainActions.map((action, idx) => {
        // Brief 14 — scene clicks send the chip action id; the button still shows the writer label.
        const chip = (state.offeredPad?.chips ?? []).find((c) => c.label === action);
        const send = chip?.actionId || action;
        return (
        <button
          key={idx}
          disabled={busy}
          onClick={() => onAction(send)}
          className="sgm-chip sgm-choice-btn flex min-h-[44px] w-full items-center gap-1 rounded-lg border border-amber-500/50 bg-slate-900/90 px-3 py-2 text-left text-xs font-medium text-slate-100 backdrop-blur-md transition-all hover:bg-amber-600 hover:text-white hover:border-amber-500 disabled:cursor-not-allowed disabled:hover:bg-slate-900/90 disabled:hover:text-slate-100 sm:w-auto sm:rounded-full sm:px-2.5 sm:py-1.5"
        >
          {action}
        </button>
        );
      })}
      {openingCover ? null : (
      <button
        disabled={busy || actions.length === 0}
        onClick={handleFatesPick}
        title="Fate's Pick — randomly selects one of the offered actions"
        className="sgm-chip sgm-choice-btn flex min-h-[44px] w-full items-center justify-center gap-1 rounded-lg border border-amber-500/50 bg-black/85 px-2.5 py-1.5 text-xs font-medium text-slate-100 backdrop-blur-md transition-all hover:bg-amber-600 hover:text-white hover:border-amber-500 disabled:cursor-not-allowed disabled:hover:bg-black/85 disabled:hover:text-slate-100 sm:w-auto sm:rounded-full"
      >
        {isDnd ? <Dices size={11} /> : <Sparkles size={11} className="text-amber-400" />}
        Fate's Pick
      </button>
      )}
      </div>
      )}
    </div>
  );
}
