import { useState } from 'react';
import { Baby, Shield, ChevronRight } from 'lucide-react';
import type { ContentMode, AiProvider, EngineMode, GameState } from '@/game/types';
import { isStoreDistribution } from '@/game/distributionChannel';
import { LegalLinks } from './LegalLinks';
import { TERMS_DOC, PRIVACY_DOC } from '@/legal/legalDocs';
import { GENDER_PRESETS } from '@/game/playerProfile';
import { pickPcDesignation, pickPcGivenName } from '@/game/pcNamePicker';
import { CLASSES, SPECIES } from '@/game/tabletop/characterBuild';
import { LITRPG_CLASS } from '@/game/litrpgClassNames';
import { hashUnit } from '@/game/seededRng';

interface Props {
  initialContentMode: ContentMode;
  /** Kept for call-site compatibility; keys are not collected here anymore. */
  onComplete: (contentMode: ContentMode, apiKey: string, provider: AiProvider, model: string, baseUrl: string) => void;
}

/**
 * First-run content profile only.
 * Player AI keys are Admin (BYOK) website tier only — never on store builds or Free/Mid/High.
 */
export function SetupScreen({ initialContentMode, onComplete }: Props) {
  const [contentMode, setContentMode] = useState<ContentMode>(initialContentMode);
  const [acceptedLegal, setAcceptedLegal] = useState(false);
  const store = isStoreDistribution();

  return (
    <div className="sgm-scroll-page relative flex min-h-0 flex-col items-center bg-slate-950 px-4 py-8">
      <BackgroundFx />

      <div className="relative z-10 my-auto w-full max-w-md">
        <div className="mb-6 flex flex-col items-center gap-2 text-center">
          <img src="/game-logo.jpg" alt="Game logo" className="w-24 h-24 object-cover mix-blend-screen rounded-full drop-shadow-lg mb-4" />
          <h1 className="font-serif text-2xl font-bold tracking-tight text-slate-100">Prepare Your Adventure</h1>
          <p className="text-sm text-slate-500">
            {store
              ? 'Choose your content profile. AI is provided by SynapticGM — no API keys in the store app.'
              : 'Choose your content profile. Hosted AI is included; Admin (BYOK) keys are set later in Settings if you have that tier.'}
          </p>
        </div>

        <div className="space-y-5 rounded-xl border border-slate-800 bg-slate-900/70 p-5 backdrop-blur-sm">
          <div>
            <label className="mb-3 flex items-center gap-2 text-sm font-medium text-slate-300">
              <Shield size={16} className="text-crimson-400" />
              Content Profile
            </label>
            <div className="grid grid-cols-1 gap-2">
              <ProfileCard
                icon={<Baby size={18} />}
                title="Kid / Safe Mode"
                description="Family-friendly. Meets store child-safety expectations — no swearing, gore, or mature themes. A parent must set a PIN in Settings to lock exits and purchases; keep that PIN private."
                selected={contentMode === 'kid'}
                onClick={() => setContentMode('kid')}
              />
              <ProfileCard
                icon={<Shield size={18} />}
                title="Standard / Adult Mode"
                description={
                  store
                    ? 'Mature fantasy OK. No pornography — intimacy fades to black (Google Play & App Store rules).'
                    : 'Mature themes enabled. Website NSFW/Admin options unlock later where allowed.'
                }
                selected={contentMode === 'adult'}
                onClick={() => setContentMode('adult')}
              />
            </div>
          </div>

          <label className="flex items-start gap-2 rounded-lg border border-slate-700 bg-slate-950/40 px-3 py-2.5 text-[11px] leading-snug text-slate-400 cursor-pointer">
            <input
              type="checkbox"
              checked={acceptedLegal}
              onChange={(e) => setAcceptedLegal(e.target.checked)}
              className="mt-0.5 rounded border-slate-600"
            />
            <span>
              I agree to the{' '}
              <a href={TERMS_DOC.path} target="_blank" rel="noopener noreferrer" className="text-cyan-400 hover:underline">
                Terms of Service
              </a>{' '}
              and{' '}
              <a href={PRIVACY_DOC.path} target="_blank" rel="noopener noreferrer" className="text-cyan-400 hover:underline">
                Privacy Policy
              </a>
              .
            </span>
          </label>

          <button
            type="button"
            disabled={!acceptedLegal}
            onClick={() => onComplete(contentMode, '', 'openrouter', '', '')}
            className="flex w-full items-center justify-center gap-2 rounded-lg bg-crimson-600 px-4 py-3 text-sm font-semibold text-white hover:bg-crimson-500 transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
          >
            Continue
            <ChevronRight size={16} />
          </button>

          <LegalLinks />
        </div>
      </div>
    </div>
  );
}

function ProfileCard({
  icon,
  title,
  description,
  selected,
  onClick,
}: {
  icon: React.ReactNode;
  title: string;
  description: string;
  selected: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`flex w-full items-start gap-3 rounded-lg border p-3 text-left transition-colors ${
        selected
          ? 'border-crimson-500 bg-crimson-950/40'
          : 'border-slate-700 bg-slate-800/40 hover:border-slate-600'
      }`}
    >
      <span className={selected ? 'text-crimson-400' : 'text-slate-500'}>{icon}</span>
      <span>
        <span className="block text-sm font-medium text-slate-100">{title}</span>
        <span className="mt-0.5 block text-[11px] text-slate-400">{description}</span>
      </span>
    </button>
  );
}

export type NewGameProgressStep = 'system' | 'presentation' | 'character';

export const WIZARD_STEP_TITLES: Record<NewGameProgressStep, string> = {
  system: 'Game System',
  presentation: 'Presentation',
  character: 'Character / Origin',
};

export function newGameProgressSteps(opts: { skipPresentation: boolean }): NewGameProgressStep[] {
  const steps: NewGameProgressStep[] = ['system'];
  if (!opts.skipPresentation) steps.push('presentation');
  steps.push('character');
  return steps;
}

export function labelWizardSteps(steps: readonly NewGameProgressStep[]): string[] {
  return steps.map((s, i) => `${i + 1} · ${WIZARD_STEP_TITLES[s]}`);
}

export interface CharacterSetupAnswers {
  name: string;
  gender: string;
  folk: string;
  classTitle: string;
  appearance: string;
  backstory: string;
}

export const EMPTY_CHARACTER_SETUP: CharacterSetupAnswers = {
  name: '',
  gender: '',
  folk: '',
  classTitle: '',
  appearance: '',
  backstory: '',
};

function classLabel(engineMode: EngineMode, classId: (typeof CLASSES)[number]['id']): string {
  if (engineMode === 'litrpg') return LITRPG_CLASS[classId]?.name ?? CLASSES.find((c) => c.id === classId)?.name ?? classId;
  return CLASSES.find((c) => c.id === classId)?.name ?? classId;
}

export function quickStartCharacterAnswers(
  seed: { seed?: string; campaignArchetype?: string; campaignBibleId?: string },
  engineMode: EngineMode = 'litrpg',
): CharacterSetupAnswers {
  const stub = seed as GameState;
  const n = CLASSES.length;
  const idx = n ? Math.floor(hashUnit(`setup-class|${seed.seed ?? '0'}`) * n) % n : 0;
  const classId = CLASSES[idx]?.id ?? CLASSES[0]!.id;
  const folkIdx = SPECIES.length
    ? Math.floor(hashUnit(`setup-folk|${seed.seed ?? '0'}`) * SPECIES.length) % SPECIES.length
    : 0;
  return {
    name: pickPcDesignation(stub),
    gender: '',
    folk: SPECIES[folkIdx]?.name ?? '',
    classTitle: classLabel(engineMode, classId),
    appearance: '',
    backstory: '',
  };
}

function namePicks(seed: GameState): string[] {
  const skip = new Set<string>();
  const out: string[] = [];
  for (const salt of ['setup-a', 'setup-b', 'setup-c']) {
    const n = pickPcGivenName(seed, salt, skip);
    skip.add(n.toLowerCase());
    out.push(n);
  }
  return out;
}

export function CharacterSetupPage({
  answers,
  onChange,
  engineMode,
  nameSeed,
  savedSummary,
  onQuickStart,
  onUseSaved,
}: {
  answers: CharacterSetupAnswers;
  onChange: (next: CharacterSetupAnswers) => void;
  engineMode: EngineMode;
  nameSeed: { seed?: string; campaignArchetype?: string; campaignBibleId?: string };
  savedSummary: string | null;
  onQuickStart: () => void;
  onUseSaved: (() => void) | null;
}) {
  const [open, setOpen] = useState<Partial<Record<keyof CharacterSetupAnswers, boolean>>>({});
  const set = (patch: Partial<CharacterSetupAnswers>) => onChange({ ...answers, ...patch });
  const stub = nameSeed as GameState;
  const names = namePicks(stub);
  const classes = CLASSES.slice(0, 4).map((c) => classLabel(engineMode, c.id));
  const folks = SPECIES.slice(0, 4).map((s) => s.name);
  const genders = GENDER_PRESETS.filter((g) => g.id !== 'custom');

  return (
    <div className="space-y-3" data-testid="character-setup">
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={onQuickStart}
          className="rounded-lg border border-crimson-500 bg-crimson-950/35 px-3 py-1.5 text-xs font-semibold text-crimson-100 hover:bg-crimson-950/55"
          data-testid="character-setup-quick-start"
        >
          Quick start
        </button>
        {onUseSaved ? (
          <button
            type="button"
            onClick={onUseSaved}
            className="rounded-lg border border-slate-600 bg-slate-800/50 px-3 py-1.5 text-xs font-medium text-slate-100 hover:border-slate-400"
            data-testid="character-setup-saved"
          >
            Use my saved character
            {savedSummary ? <span className="mt-0.5 block text-[10px] font-normal text-slate-400">{savedSummary}</span> : null}
          </button>
        ) : null}
      </div>

      <SetupQuestion
        title="Name"
        open={!!open.name}
        onExpand={() => setOpen((o) => ({ ...o, name: !o.name }))}
      >
        <div className="flex flex-wrap gap-1.5">
          {names.map((n) => (
            <Tap key={n} selected={answers.name === n} onClick={() => set({ name: n })}>
              {n}
            </Tap>
          ))}
        </div>
        {open.name ? (
          <input
            type="text"
            value={answers.name}
            onChange={(e) => set({ name: e.target.value })}
            placeholder="Type a name"
            className="mt-2 w-full rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs text-slate-100 focus:border-crimson-500 focus:outline-none"
          />
        ) : null}
      </SetupQuestion>

      <SetupQuestion
        title="Gender"
        open={!!open.gender}
        onExpand={() => setOpen((o) => ({ ...o, gender: !o.gender }))}
      >
        <div className="flex flex-wrap gap-1.5">
          {genders.map((g) => (
            <Tap key={g.id || 'ask'} selected={answers.gender === g.id} onClick={() => set({ gender: g.id })}>
              {g.label}
            </Tap>
          ))}
        </div>
        {open.gender ? (
          <input
            type="text"
            value={answers.gender}
            onChange={(e) => set({ gender: e.target.value })}
            placeholder="Write my own"
            className="mt-2 w-full rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs text-slate-100 focus:border-crimson-500 focus:outline-none"
          />
        ) : null}
      </SetupQuestion>

      <SetupQuestion
        title="Folk"
        open={!!open.folk}
        onExpand={() => setOpen((o) => ({ ...o, folk: !o.folk }))}
      >
        <div className="flex flex-wrap gap-1.5">
          {folks.map((n) => (
            <Tap key={n} selected={answers.folk === n} onClick={() => set({ folk: n })}>
              {n}
            </Tap>
          ))}
        </div>
        {open.folk ? (
          <input
            type="text"
            value={answers.folk}
            onChange={(e) => set({ folk: e.target.value })}
            placeholder="Folk or species"
            className="mt-2 w-full rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs text-slate-100 focus:border-crimson-500 focus:outline-none"
          />
        ) : null}
      </SetupQuestion>

      <SetupQuestion
        title="Class / role"
        open={!!open.classTitle}
        onExpand={() => setOpen((o) => ({ ...o, classTitle: !o.classTitle }))}
      >
        <div className="flex flex-wrap gap-1.5">
          {classes.map((n) => (
            <Tap key={n} selected={answers.classTitle === n} onClick={() => set({ classTitle: n })}>
              {n}
            </Tap>
          ))}
        </div>
        {open.classTitle ? (
          <input
            type="text"
            value={answers.classTitle}
            onChange={(e) => set({ classTitle: e.target.value })}
            placeholder="Class or role"
            className="mt-2 w-full rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs text-slate-100 focus:border-crimson-500 focus:outline-none"
          />
        ) : null}
      </SetupQuestion>

      <SetupQuestion
        title="Look"
        open={!!open.appearance}
        onExpand={() => setOpen((o) => ({ ...o, appearance: !o.appearance }))}
      >
        <div className="flex flex-wrap gap-1.5">
          <Tap selected={!answers.appearance.trim()} onClick={() => set({ appearance: '' })}>
            Decide in play
          </Tap>
        </div>
        {open.appearance ? (
          <input
            type="text"
            value={answers.appearance}
            onChange={(e) => set({ appearance: e.target.value })}
            placeholder="Look, kit, bearing"
            className="mt-2 w-full rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs text-slate-100 focus:border-crimson-500 focus:outline-none"
          />
        ) : null}
      </SetupQuestion>
    </div>
  );
}

function SetupQuestion({
  title,
  open,
  onExpand,
  children,
}: {
  title: string;
  open: boolean;
  onExpand: () => void;
  children: React.ReactNode;
}) {
  return (
    <div className="rounded-lg border border-slate-700 bg-slate-800/40 p-2.5">
      <div className="mb-1.5 flex items-center justify-between gap-2">
        <span className="font-medium text-slate-200">{title}</span>
        <button type="button" onClick={onExpand} className="text-[10px] text-crimson-300 hover:underline">
          {open ? 'Hide' : 'Expand'}
        </button>
      </div>
      {children}
    </div>
  );
}

function Tap({
  selected,
  onClick,
  children,
}: {
  selected: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`rounded-full border px-2 py-1 text-[11px] ${
        selected
          ? 'border-crimson-500 bg-crimson-950/40 text-crimson-100'
          : 'border-slate-600 bg-slate-900/40 text-slate-300 hover:border-slate-400'
      }`}
    >
      {children}
    </button>
  );
}

function BackgroundFx() {
  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden">
      <div className="absolute -left-24 top-10 h-64 w-64 rounded-full bg-crimson-900/20 blur-3xl" />
      <div className="absolute -right-16 bottom-20 h-72 w-72 rounded-full bg-slate-700/20 blur-3xl" />
    </div>
  );
}
