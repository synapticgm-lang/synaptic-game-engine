# Procedural audio (opt-in)

Standalone Web Audio engine for SynapticGM. Oscillators and noise only — no MP3/WAV, no network, no paid APIs.

This folder is **not wired** into `useGame`, the HUD, or Settings. Mount it later without changing themes.

## Drop-in

```ts
import {
  AudioControls,
  dispatchGameAudio,
  getAmbienceEngine,
  playSfx,
  unlockAudioRuntime,
} from '@/audio';

// First tap / key (also bound automatically on first runtime use):
void unlockAudioRuntime();

playSfx('ui.tap');
getAmbienceEngine().crossfadeTo('tavern');

dispatchGameAudio({
  type: 'turn',
  damage: 6,
  crit: false,
  lootRarity: 'Rare',
  mood: 'dungeon',
});
```

Mount `<AudioControls />` in the settings drawer when ready. It reads `--sgm-text`, `--sgm-panel`, `--sgm-accent`, and `--sgm-font-ui`.

## Mixer

Master, sound effects, and ambience sliders plus Mute persist under `localStorage` key `sgm-audio-mixer`. Defaults are gentle and unmuted when `AudioContext` exists. Headless / SSR starts muted and every play call is a no-op.

## Beds

`tavern` · `town` · `forest` · `dungeon` · `combat` · `rain`

Hidden tabs pause and duck ambience (`visibilitychange`) to spare mobile battery.

## Tests

```bash
npx vitest run src/__tests__/audio
```
