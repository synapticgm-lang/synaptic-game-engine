/**
 * Permanent committed-pad walk from the live opening page (queue l, job l1).
 *
 * The temporary k3 and k6 harnesses painted the opening page without a liveOpeningWriter.
 * Under vitest, writeLiveOpening then uses mockLiveOpeningStructuredReply, so the opening
 * page showed the test mock while later turns used the real writer.
 * When SGM_WALK_REAL_WRITER=1 this harness hands the live opening seam, callOpeningGm,
 * to the headless host and to resolveTurnHeadless, as the j15 harness did.
 *
 * The walk itself runs only when SGM_COMMITTED_PAD_WALK=1.
 * SGM_COMMITTED_PAD_TURNS limits the turns per mode (default 13).
 * SGM_WALK_PROSE_OUT sets the output file.
 */
import { getCampaignBibleById } from '@/data/campaigns';
import { beforeAll, describe, it, vi } from 'vitest';
import { readFileSync, writeFileSync } from 'node:fs';
import { createDefaultSettings } from '../../game/defaults';
import { buildNewGameState, stampOpening } from '../../game/fateAutoplay';
import { resolveOpeningHookPick } from '../../game/openingEstablishment';
import { attachOpeningInstance, snapshotFromPickedHook } from '../../game/openingInstance';
import { callOpeningGm } from '../../game/aiService';
import { mockLiveOpeningStructuredReply, type LiveOpeningWriter } from '../../game/liveOpening';
import { presentNpcRecords } from '../../game/npcRecords';
import { presentNpcNames } from '../../game/npcRelationships';
import { createHeadlessTurnHost, resolveTurnHeadless } from '../../game/resolveTurn';
import { resolveOfferedChoices } from '../../game/playTranscript';
import { ORIGIN_QUICK_START_CHIP } from '../../game/rules/rpgOrigin';
import { isStorytellerRetryPage } from '../../game/openingWriterNotes';
import { enableAutoplayTestLab } from '../../game/testLab';
import { setActiveSubscriptionTier } from '../../game/subscriptionTiers';
import { clearAutoplayWriterOverride, OPENROUTER_BASE, setAutoplayWriterOverride } from '../../game/autoplayWriter';
import { FREE_WRITER_OPENROUTER_MODEL } from '../../game/openRouterChat';
import { pinDice } from '../../game/seededRng';
import { mulberry32 } from '../../game/fatePick';
import type { EngineMode, GameState, Settings } from '../../game/types';
import { resetWriterQueue, writerQueue } from './writerQueue';

vi.mock('../../game/aiService', async (orig) => (await import('./writerQueue')).mockAiService(await orig()));

const REAL_WRITER = process.env.SGM_WALK_REAL_WRITER === '1';
const RUN_WALK = process.env.SGM_COMMITTED_PAD_WALK === '1';
const TURNS = process.env.SGM_COMMITTED_PAD_TURNS === undefined
  ? 13
  : Math.max(0, Number(process.env.SGM_COMMITTED_PAD_TURNS) || 0);
const OUT = process.env.SGM_WALK_PROSE_OUT || 'C:\\Users\\littl\\synapticgm-run-logs\\committed-pad-walk.md';
const RUN_KEY_FILE = 'C:\\Users\\littl\\synapticgm-run-logs\\.openrouter-run';

/** Opening writer for the committed-pad walk. Real-writer runs use the live opening call. */
export function committedPadOpeningWriter(realWriter: boolean): LiveOpeningWriter {
  if (realWriter) return callOpeningGm;
  return async (s) => mockLiveOpeningStructuredReply(s);
}

/** Headless options shared by the opening paint and every later turn, including the Story RPG opening after Quick start. */
export function committedPadHostOptions(realWriter: boolean): { dryRun: false; liveOpeningWriter: LiveOpeningWriter } {
  return { dryRun: false, liveOpeningWriter: committedPadOpeningWriter(realWriter) };
}

function installNodeShims(): void {
  const g = globalThis as unknown as { localStorage?: Storage; window?: { localStorage: Storage } };
  if (g.localStorage) return;
  const store = new Map<string, string>();
  const ls = {
    getItem: (k: string) => (store.has(k) ? store.get(k)! : null),
    setItem: (k: string, v: string) => void store.set(k, String(v)),
    removeItem: (k: string) => void store.delete(k),
    clear: () => store.clear(),
    key: (i: number) => [...store.keys()][i] ?? null,
    get length() { return store.size; },
  } as Storage;
  g.localStorage = ls;
  if (!g.window) g.window = { localStorage: ls };
}

const settings = (): Settings =>
  ({ ...createDefaultSettings(), subscriptionTier: 'free', classicMemorableImages: false, visualMode: 'classic' }) as Settings;

type Plan = { id: string; label: string };
type Case = { mode: EngineMode; bibleId: string; seed: number; title: string; picks: Plan[] };

export const COMMITTED_PAD_CASES: Case[] = [
  {
    mode: 'litrpg', bibleId: 'summoned-pact', seed: 56000, title: 'litrpg summoned-pact seed 56000',
    picks: [
      { id: 'opening:accept', label: 'Sign the pact' },
      { id: 'object:place:Selkham Foundation:search', label: 'Search the area' },
      { id: 'exit:sp-hub-lowmarket:travel', label: 'Travel toward Lowmarket' },
      { id: 'object:place:On the road between places:search', label: 'Search the area' },
      { id: 'journey:onward', label: 'Walk on' },
      { id: 'INTENT_STATUS', label: 'Reach into the pocket' },
      { id: 'INTENT_LOOK_AROUND', label: 'Look around' },
      { id: 'person:town-dara-tew:talk', label: 'Talk to Dara Tew' },
      { id: 'person:town-dara-tew:talk', label: 'Talk to Dara Tew' },
      { id: 'INTENT_STATUS', label: 'Reach into the pocket' },
      { id: 'fight:foe:Integration Rat Pack:attack', label: 'Press the attack' },
      { id: 'person:town-dara-tew:talk', label: 'Talk to Dara Tew' },
      { id: 'person:town-dara-tew:talk', label: 'Talk to Dara Tew' },
    ],
  },
  {
    mode: 'rpg', bibleId: 'salt-road-heist', seed: 56001, title: 'rpg salt-road-heist seed 56001',
    picks: [
      { id: 'setup:quick-start', label: ORIGIN_QUICK_START_CHIP },
      { id: 'object:place:Yaleham Road:search', label: 'Look the waystation over before he sits down' },
      { id: 'exit:sr-hub-caravan:travel', label: 'Travel toward Consul Caravan Camp' },
      { id: 'object:place:On the road between places:search', label: 'Search the area' },
      { id: 'journey:onward', label: 'Walk on' },
      { id: 'quest-route:salt-road-heist-quest-1:salt-road-heist-quest-1-obj-1:salt-scout-place', label: 'Scout the caravan camp from cover' },
      { id: 'quest-route:salt-road-heist-quest-1:salt-road-heist-quest-1-obj-1:salt-scout-place', label: 'Scout the caravan camp from cover' },
      { id: 'INTENT_LOOK_AROUND', label: 'Look around' },
      { id: 'quest-route:salt-road-heist-quest-1:salt-road-heist-quest-1-obj-1:salt-scout-place', label: 'Scout the caravan camp from cover' },
      { id: 'INTENT_LOOK_AROUND', label: 'Look around' },
      { id: 'quest-route:salt-road-heist-quest-1:salt-road-heist-quest-1-obj-1:salt-scout-place', label: 'Scout the caravan camp from cover' },
      { id: 'exit:sr-hub-waystation:travel', label: 'Travel toward Salt Road Waystation' },
      { id: 'journey:onward', label: 'Walk on' },
    ],
  },
  {
    mode: 'dnd', bibleId: 'cursed-keep', seed: 56002, title: 'dnd cursed-keep seed 56002',
    picks: [
      { id: 'person:name:alden:talk', label: 'Tell Alden Aske who sent you.' },
      { id: 'object:place:Quenmere Keep:search', label: 'Search the area' },
      { id: 'exit:ck-hub-inn:travel', label: 'Travel toward Greyhollow Inn' },
      { id: 'object:place:On the road between places:search', label: 'Search the area' },
      { id: 'journey:onward', label: 'Walk on' },
      { id: 'quest-route:ck-quest-1:ck-quest-1-obj-1:ck-quest-1-s1-place', label: 'Search Greyhollow Inn for signs' },
      { id: 'exit:ck-hub-gate:travel', label: 'Travel toward Keep Gate' },
      { id: 'INTENT_LOOK_AROUND', label: 'Look around' },
      { id: 'journey:onward', label: 'Walk on' },
      { id: 'person:town-piers-oakley:talk', label: 'Talk to Piers Oakley' },
      { id: 'exit:ck-hub-inn:travel', label: 'Travel toward Greyhollow Inn' },
      { id: 'journey:onward', label: 'Walk on' },
      { id: 'quest-route:ck-quest-1:ck-quest-1-obj-1:ck-quest-1-s1-place', label: 'Search Greyhollow Inn for signs' },
    ],
  },
];

export async function committedPadNewGame(c: Pick<Case, 'mode' | 'bibleId' | 'seed'>, stamped = false): Promise<GameState> {
  resetWriterQueue();
  enableAutoplayTestLab('free');
  setActiveSubscriptionTier('free');
  pinDice(mulberry32(c.seed ^ 0xd1ce5));
  const { state: raw, bible } = buildNewGameState({
    bibleId: c.bibleId, characterName: 'Jax', seed: c.seed,
    personality: c.mode === 'dnd' ? 'chilled-gm' : 'cold-system', engineMode: c.mode, tabletopCreation: c.mode === 'dnd',
  });
  if (stamped) return stampOpening(raw);
  const picked = resolveOpeningHookPick(getCampaignBibleById(bible.id)!, raw.seed);
  const attached = attachOpeningInstance(raw, snapshotFromPickedHook(picked), picked?.text);
  return { ...attached, openingEstablishment: { ...attached.openingEstablishment!, sceneWritten: false } };
}

function chipsOf(s: GameState): { label: string; actionId?: string }[] {
  return (s.offeredPad?.chips ?? []).map((c) => ({ label: c.label, actionId: c.actionId }));
}

function questsOf(s: GameState): string {
  return (s.quests ?? []).map((q) => {
    const steps = (q.objectives ?? []).map((o) => `[${o.completed ? 'x' : ' '}] ${o.description}`).join('; ');
    return `${q.name} [${q.status}] (${steps})`;
  }).join(' || ');
}

function hereRows(payload: string): string {
  return payload.split('\n').filter((l) => /^t\d+\s+here\s+/.test(l)).join(' ; ') || '(none)';
}

function snapshot(s: GameState, heading: string, lines: string[]): void {
  const gm = [...(s.log ?? [])].reverse().find((e) => e.role === 'gm');
  const chips = chipsOf(s);
  const committed = chips.map((c) => c.label);
  let shown: string[] = [];
  try { shown = resolveOfferedChoices(s); } catch (e) { shown = [`(error ${String(e)})`]; }
  const j = s.journey;
  const payload = writerQueue.payloads[writerQueue.payloads.length - 1] ?? '';
  const inv = (s.inventory ?? []).map((i) => (typeof i === 'string' ? i : (i as { name?: string }).name ?? JSON.stringify(i)));
  lines.push(`### ${heading}`);
  lines.push(`- HERE: ${s.currentLocation ?? '(none)'}`);
  lines.push(`- state.turn: ${s.turn}; offeredPad.turn: ${s.offeredPad?.turn ?? '(none)'}`);
  lines.push(`- journey: ${j ? JSON.stringify({ from: (j as { from?: string }).from, to: (j as { to?: string }).to, ground: (j as { ground?: string }).ground }) : 'none'}`);
  lines.push(`- presentNpcNames: ${JSON.stringify(presentNpcNames(s))}`);
  lines.push(`- presentNpcRecords: ${JSON.stringify(presentNpcRecords(s).map((m) => `${m.npcName}@${(m as { location?: string }).location ?? ''}`))}`);
  lines.push(`- sceneFacts.present: ${JSON.stringify(s.sceneFacts?.present ?? [])}`);
  lines.push(`- sceneFacts.props: ${JSON.stringify(s.sceneFacts?.props ?? [])}`);
  lines.push(`- committed options (${chips.length}): ${chips.map((c) => `${c.label} <${c.actionId ?? 'no-id'}>`).join(' | ') || '(none)'}`);
  lines.push(`- shown by resolveOfferedChoices (${shown.length}): ${shown.join(' | ') || '(none)'}`);
  lines.push(`- shown labels equal committed labels: ${JSON.stringify(shown) === JSON.stringify(committed) ? 'yes' : 'NO'}`);
  lines.push(`- writer packet HERE row: ${hereRows(payload)}`);
  lines.push(`- level ${s.character?.level ?? '?'}; gold ${s.gold ?? '?'}`);
  lines.push(`- inventory (${inv.length}): ${inv.join(', ')}`);
  lines.push(`- quests: ${questsOf(s)}`);
  lines.push(`- status/system lines: ${(gm?.systemLog ?? []).join(' / ') || '(none)'}`);
  lines.push(`- retry page: ${isStorytellerRetryPage(s) || s.pendingWriterRetry?.act ? 'YES' : 'no'}`);
  lines.push(`- prose: ${(gm?.content ?? '(no gm)').replace(/\s+/g, ' ')}`);
  lines.push('');
}

describe.skipIf(!RUN_WALK)('committed-pad walk', () => {
  beforeAll(() => {
    installNodeShims();
    if (REAL_WRITER) {
      const key = (process.env.OPENROUTER_API_KEY_SYNAPTICGM_RUN ?? '').trim() || readFileSync(RUN_KEY_FILE, 'utf8').trim();
      setAutoplayWriterOverride({
        kind: 'openrouter',
        model: FREE_WRITER_OPENROUTER_MODEL,
        baseUrl: OPENROUTER_BASE,
        apiKey: key,
        route: 'openrouter-paid',
        note: 'Committed-pad walk real writer, DeepSeek only.',
      });
    }
  });

  it('turns from the live opening page in three modes', async () => {
    const opts = committedPadHostOptions(REAL_WRITER);
    const lines = [
      `# Committed-pad walk, writer ${REAL_WRITER ? FREE_WRITER_OPENROUTER_MODEL : 'offline double'}, SGM_WALK_REAL_WRITER=${process.env.SGM_WALK_REAL_WRITER ?? ''}`,
      '',
      `Opening writer: ${REAL_WRITER ? 'callOpeningGm (live opening seam)' : 'mockLiveOpeningStructuredReply (offline)'}.`,
      'Each pick sends the typed id of a chip on the committed pad.',
      '',
    ];
    try {
      for (const c of COMMITTED_PAD_CASES) {
        lines.push(`## ${c.title}`);
        lines.push('');
        let state = await committedPadNewGame(c);
        if (c.mode !== 'rpg') {
          const host = createHeadlessTurnHost(state, settings(), opts);
          const painted = await host.paintLiveOpeningPage(state, settings());
          state = painted.state;
          lines.push(`- opening paint failed: ${painted.failed ? 'YES' : 'no'}`);
        }
        snapshot(state, `${c.mode} opening page`, lines);
        writeFileSync(OUT, lines.join('\n'), 'utf8');
        const picks = c.picks.slice(0, TURNS);
        for (let i = 0; i < picks.length; i++) {
          const plan = picks[i]!;
          const chips = chipsOf(state);
          const setup = c.mode === 'rpg' && i === 0;
          let input = plan.id;
          let note = '';
          if (setup) {
            input = ORIGIN_QUICK_START_CHIP;
            note = ' (origin setup row)';
          } else {
            const byId = chips.find((ch) => ch.actionId === plan.id);
            const byLabel = chips.find((ch) => ch.label.replace(/[.]$/, '').toLowerCase() === plan.label.replace(/[.]$/, '').toLowerCase());
            if (byId?.actionId) {
              input = byId.actionId;
            } else if (byLabel?.actionId) {
              input = byLabel.actionId;
              note = ` (planned id ${plan.id} absent; same label has id ${byLabel.actionId})`;
            } else {
              const fallback = chips.find((ch) => ch.actionId && !ch.actionId.startsWith('opening:refuse')) ?? chips[0];
              input = fallback?.actionId ?? fallback?.label ?? plan.label;
              note = ` (planned pick ${plan.label} <${plan.id}> not on committed pad; used committed chip ${fallback?.label} <${fallback?.actionId ?? 'no-id'}>)`;
            }
          }
          const pickedLabel = chips.find((ch) => ch.actionId === input)?.label ?? input;
          writerQueue.payloads = [];
          state = await resolveTurnHeadless(state, settings(), input, opts);
          snapshot(state, `${c.mode} turn ${i + 1}: picked "${pickedLabel}" <${input}>${note}`, lines);
          writeFileSync(OUT, lines.join('\n'), 'utf8');
        }
      }
    } finally {
      writeFileSync(OUT, lines.join('\n'), 'utf8');
      clearAutoplayWriterOverride();
    }
  }, 1_500_000);
});
