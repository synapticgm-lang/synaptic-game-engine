/**
 * Minimal Web Audio stand-in for Node vitest (environment: node).
 * Tracks created nodes so tests can assert synthesis without a real device.
 */

export interface MockParam {
  value: number;
  setValueAtTime: (value: number, time: number) => MockParam;
  linearRampToValueAtTime: (value: number, time: number) => MockParam;
  exponentialRampToValueAtTime: (value: number, time: number) => MockParam;
  cancelScheduledValues: (time: number) => MockParam;
  setTargetAtTime: (value: number, time: number, constant: number) => MockParam;
}

export interface MockNode {
  kind: string;
  connections: MockNode[];
  connect: (dest: MockNode) => MockNode;
  disconnect: () => void;
}

function param(initial: number): MockParam {
  const p: MockParam = {
    value: initial,
    setValueAtTime(value) {
      p.value = value;
      return p;
    },
    linearRampToValueAtTime(value) {
      p.value = value;
      return p;
    },
    exponentialRampToValueAtTime(value) {
      p.value = value;
      return p;
    },
    cancelScheduledValues() {
      return p;
    },
    setTargetAtTime(value) {
      p.value = value;
      return p;
    },
  };
  return p;
}

function node(kind: string): MockNode {
  const n: MockNode = {
    kind,
    connections: [],
    connect(dest) {
      n.connections.push(dest);
      return dest;
    },
    disconnect() {
      n.connections = [];
    },
  };
  return n;
}

export interface MockAudioStats {
  oscillators: number;
  gains: number;
  filters: number;
  buffers: number;
  sources: number;
  starts: number;
  stops: number;
  resumes: number;
  suspends: number;
  closes: number;
}

export class MockAudioContext {
  currentTime = 0;
  sampleRate = 44100;
  state: AudioContextState = 'suspended';
  destination: MockNode;
  stats: MockAudioStats = {
    oscillators: 0,
    gains: 0,
    filters: 0,
    buffers: 0,
    sources: 0,
    starts: 0,
    stops: 0,
    resumes: 0,
    suspends: 0,
    closes: 0,
  };

  constructor() {
    this.destination = node('destination');
  }

  createGain(): GainNode {
    this.stats.gains += 1;
    const n = node('gain') as MockNode & { gain: MockParam };
    n.gain = param(1);
    return n as unknown as GainNode;
  }

  createOscillator(): OscillatorNode {
    this.stats.oscillators += 1;
    const n = node('oscillator') as MockNode & {
      type: OscillatorType;
      frequency: MockParam;
      detune: MockParam;
      start: (when?: number) => void;
      stop: (when?: number) => void;
    };
    n.type = 'sine';
    n.frequency = param(440);
    n.detune = param(0);
    n.start = () => {
      this.stats.starts += 1;
    };
    n.stop = () => {
      this.stats.stops += 1;
    };
    return n as unknown as OscillatorNode;
  }

  createBiquadFilter(): BiquadFilterNode {
    this.stats.filters += 1;
    const n = node('filter') as MockNode & {
      type: BiquadFilterType;
      frequency: MockParam;
      Q: MockParam;
    };
    n.type = 'lowpass';
    n.frequency = param(350);
    n.Q = param(1);
    return n as unknown as BiquadFilterNode;
  }

  createBuffer(channels: number, length: number, sampleRate: number): AudioBuffer {
    this.stats.buffers += 1;
    const data = new Float32Array(length);
    return {
      numberOfChannels: channels,
      length,
      sampleRate,
      duration: length / sampleRate,
      getChannelData: () => data,
      copyFromChannel: () => undefined,
      copyToChannel: () => undefined,
    } as unknown as AudioBuffer;
  }

  createBufferSource(): AudioBufferSourceNode {
    this.stats.sources += 1;
    const n = node('source') as MockNode & {
      buffer: AudioBuffer | null;
      loop: boolean;
      start: (when?: number) => void;
      stop: (when?: number) => void;
    };
    n.buffer = null;
    n.loop = false;
    n.start = () => {
      this.stats.starts += 1;
    };
    n.stop = () => {
      this.stats.stops += 1;
    };
    return n as unknown as AudioBufferSourceNode;
  }

  async resume(): Promise<void> {
    this.stats.resumes += 1;
    this.state = 'running';
  }

  async suspend(): Promise<void> {
    this.stats.suspends += 1;
    this.state = 'suspended';
  }

  async close(): Promise<void> {
    this.stats.closes += 1;
    this.state = 'closed';
  }
}

export function installMemoryStorage(): Map<string, string> {
  const store = new Map<string, string>();
  const memory = {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => {
      store.set(key, String(value));
    },
    removeItem: (key: string) => {
      store.delete(key);
    },
    clear: () => {
      store.clear();
    },
    key: (i: number) => [...store.keys()][i] ?? null,
    get length() {
      return store.size;
    },
  };
  Object.defineProperty(globalThis, 'localStorage', { value: memory, configurable: true });
  return store;
}

export function installMockDocument(): {
  visibilityState: DocumentVisibilityState;
  listeners: Map<string, Set<() => void>>;
  setHidden: (hidden: boolean) => void;
} {
  const listeners = new Map<string, Set<() => void>>();
  const doc = {
    visibilityState: 'visible' as DocumentVisibilityState,
    addEventListener: (type: string, listener: () => void) => {
      const set = listeners.get(type) ?? new Set();
      set.add(listener);
      listeners.set(type, set);
    },
    removeEventListener: (type: string, listener: () => void) => {
      listeners.get(type)?.delete(listener);
    },
  };
  Object.defineProperty(globalThis, 'document', { value: doc, configurable: true });
  return {
    get visibilityState() {
      return doc.visibilityState;
    },
    listeners,
    setHidden(hidden: boolean) {
      doc.visibilityState = hidden ? 'hidden' : 'visible';
      for (const listener of listeners.get('visibilitychange') ?? []) listener();
    },
  };
}
