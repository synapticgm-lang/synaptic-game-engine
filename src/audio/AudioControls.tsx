/**
 * Compact mixer controls for a later HUD / settings mount.
 * Uses existing --sgm-* theme variables; does not restyle the play shell.
 */

import { useSyncExternalStore } from 'react';
import { unlockAudioRuntime } from './audioRuntime';
import {
  getAudioMixer,
  setAmbienceVolume,
  setMasterVolume,
  setMuted,
  setSfxVolume,
  subscribeAudioStore,
} from './audioStore';
import type { AudioMixerState } from './types';

function useMixer(): AudioMixerState {
  return useSyncExternalStore(subscribeAudioStore, getAudioMixer, getAudioMixer);
}

function pct(value: number): number {
  return Math.round(value * 100);
}

export function AudioControls() {
  const mixer = useMixer();

  const onGesture = () => {
    void unlockAudioRuntime();
  };

  return (
    <section
      className="sgm-audio-controls"
      aria-label="Sound"
      onPointerDown={onGesture}
      style={{
        display: 'grid',
        gap: '0.45rem',
        padding: '0.55rem 0.65rem',
        color: 'var(--sgm-text, inherit)',
        fontFamily: 'var(--sgm-font-ui, inherit)',
        fontSize: '0.8rem',
        background: 'var(--sgm-panel, transparent)',
        border: '1px solid color-mix(in srgb, var(--sgm-accent, #94a3b8) 35%, transparent)',
        borderRadius: '0.4rem',
        maxWidth: '16rem',
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem' }}>
        <strong style={{ fontWeight: 600 }}>Sound</strong>
        <button
          type="button"
          aria-pressed={mixer.muted}
          aria-label={mixer.muted ? 'Unmute sound' : 'Mute sound'}
          onClick={() => {
            onGesture();
            setMuted(!mixer.muted);
          }}
          style={{
            minHeight: '2rem',
            minWidth: '4.2rem',
            padding: '0.2rem 0.55rem',
            color: 'inherit',
            background: 'transparent',
            border: '1px solid color-mix(in srgb, var(--sgm-accent, #94a3b8) 45%, transparent)',
            borderRadius: '0.3rem',
            cursor: 'pointer',
          }}
        >
          {mixer.muted ? 'Unmute' : 'Mute'}
        </button>
      </div>

      {!mixer.available && (
        <p style={{ margin: 0, opacity: 0.75 }}>Sound is unavailable in this browser.</p>
      )}

      <VolumeSlider
        id="sgm-audio-master"
        label="Master"
        value={mixer.master}
        disabled={mixer.muted || !mixer.available}
        onChange={setMasterVolume}
      />
      <VolumeSlider
        id="sgm-audio-sfx"
        label="Sound effects"
        value={mixer.sfx}
        disabled={mixer.muted || !mixer.available}
        onChange={setSfxVolume}
      />
      <VolumeSlider
        id="sgm-audio-ambience"
        label="Ambience"
        value={mixer.ambience}
        disabled={mixer.muted || !mixer.available}
        onChange={setAmbienceVolume}
      />
    </section>
  );
}

function VolumeSlider({
  id,
  label,
  value,
  disabled,
  onChange,
}: {
  id: string;
  label: string;
  value: number;
  disabled: boolean;
  onChange: (value: number) => void;
}) {
  return (
    <label htmlFor={id} style={{ display: 'grid', gap: '0.15rem' }}>
      <span style={{ display: 'flex', justifyContent: 'space-between' }}>
        <span>{label}</span>
        <span aria-hidden="true">{pct(value)}%</span>
      </span>
      <input
        id={id}
        type="range"
        min={0}
        max={100}
        step={1}
        value={pct(value)}
        disabled={disabled}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={pct(value)}
        aria-label={`${label} volume`}
        onChange={(event) => onChange(Number(event.target.value) / 100)}
      />
    </label>
  );
}
