export type DelaySubdivision = '1/16' | '1/8' | '1/8D' | '1/4';

export interface VocalFxConfig {
  gate: {
    enabled: boolean;
    thresholdDb: number; // -60 .. -12 dB
    releaseMs: number; // 30 .. 300 ms
  };
  hpf: {
    enabled: boolean;
    frequencyHz: number; // 40 .. 250 Hz
  };
  comp: {
    enabled: boolean;
    thresholdDb: number; // -36 .. -6 dB
    ratio: number; // 1.5 .. 10
    presenceDb: number; // 0 .. 6 dB
  };
  doubler: {
    enabled: boolean;
    mix: number; // 0 .. 100 %
    width: number; // 0 .. 100 %
  };
  delay: {
    enabled: boolean;
    mix: number; // 0 .. 100 %
    subdivision: DelaySubdivision;
    feedback: number; // 0 .. 70 %
  };
  reverb: {
    enabled: boolean;
    mix: number; // 0 .. 100 %
    decaySec: number; // 0.6 .. 3.0 s
  };
}

export type VocalPresetId = 'raw' | 'rap-vocals' | 'loud-clear' | 'wide-pop' | 'custom';

export interface VocalPresetMeta {
  id: Exclude<VocalPresetId, 'custom'>;
  name: string;
  description: string;
  fx: VocalFxConfig;
}

export const VOCAL_PRESETS: VocalPresetMeta[] = [
  {
    id: 'raw',
    name: 'Raw',
    description: 'エフェクトなし（生音）',
    fx: {
      gate: { enabled: false, thresholdDb: -42, releaseMs: 100 },
      hpf: { enabled: false, frequencyHz: 80 },
      comp: { enabled: false, thresholdDb: -18, ratio: 3, presenceDb: 0 },
      doubler: { enabled: false, mix: 0, width: 60 },
      delay: { enabled: false, mix: 0, subdivision: '1/8', feedback: 22 },
      reverb: { enabled: false, mix: 0, decaySec: 1.2 },
    },
  },
  {
    id: 'rap-vocals',
    name: 'Rap Vocals',
    description: 'タイトなゲート + パンチ強めコンプ + 控えめ空間',
    fx: {
      gate: { enabled: true, thresholdDb: -38, releaseMs: 85 },
      hpf: { enabled: true, frequencyHz: 95 },
      comp: { enabled: true, thresholdDb: -22, ratio: 5.0, presenceDb: 3.0 },
      doubler: { enabled: false, mix: 20, width: 65 },
      delay: { enabled: true, mix: 12, subdivision: '1/16', feedback: 15 },
      reverb: { enabled: true, mix: 12, decaySec: 0.9 },
    },
  },
  {
    id: 'loud-clear',
    name: 'Loud & Clear',
    description: '抜けの良い明瞭ボーカル + 安定コンプ',
    fx: {
      gate: { enabled: true, thresholdDb: -44, releaseMs: 120 },
      hpf: { enabled: true, frequencyHz: 110 },
      comp: { enabled: true, thresholdDb: -20, ratio: 4.0, presenceDb: 4.2 },
      doubler: { enabled: false, mix: 15, width: 55 },
      delay: { enabled: false, mix: 14, subdivision: '1/8', feedback: 20 },
      reverb: { enabled: true, mix: 16, decaySec: 1.25 },
    },
  },
  {
    id: 'wide-pop',
    name: 'Wide Pop',
    description: 'ダブラー + BPM同期ディレイ + 広がりリバーブ',
    fx: {
      gate: { enabled: true, thresholdDb: -44, releaseMs: 130 },
      hpf: { enabled: true, frequencyHz: 90 },
      comp: { enabled: true, thresholdDb: -18, ratio: 3.5, presenceDb: 2.8 },
      doubler: { enabled: true, mix: 36, width: 85 },
      delay: { enabled: true, mix: 22, subdivision: '1/8D', feedback: 28 },
      reverb: { enabled: true, mix: 28, decaySec: 1.85 },
    },
  },
];

export function cloneFxConfig(fx: VocalFxConfig): VocalFxConfig {
  return {
    gate: { ...fx.gate },
    hpf: { ...fx.hpf },
    comp: { ...fx.comp },
    doubler: { ...fx.doubler },
    delay: { ...fx.delay },
    reverb: { ...fx.reverb },
  };
}

export type BuiltinBeatId = 'boombap-90' | 'night-trap-128';

export interface BeatMetadata {
  id: string;
  name: string;
  bpm: number;
  bars: number;
  source: 'builtin' | 'local';
  genre: string;
}

export const BUILTIN_BEATS: BeatMetadata[] = [
  {
    id: 'boombap-90',
    name: 'Midnight Boom-Bap (Test Beat)',
    bpm: 90,
    bars: 8,
    source: 'builtin',
    genre: '90s Hip-Hop',
  },
  {
    id: 'night-trap-128',
    name: 'Tokyo Late Night (Test Beat)',
    bpm: 128,
    bars: 8,
    source: 'builtin',
    genre: 'Dark Trap',
  },
];

export interface MeterData {
  rms: number;
  peak: number;
  clipped: boolean;
}

export interface LatencyInfo {
  baseLatencyMs: number;
  outputLatencyMs: number;
  autoOffsetMs: number;
}

export interface VocalTake {
  /** Raw un-effected mono PCM samples at `sampleRate` */
  samples: Float32Array;
  sampleRate: number;
  recordedStartSec: number;
  autoOffsetMs: number;
  durationSec: number;
}

export interface MixSettings {
  beatVolume: number; // 0..1.2
  beatMuted: boolean;
  vocalVolume: number; // 0..1.5
  vocalMuted: boolean;
  vocalSolo: boolean;
  vocalPan: number; // -1..1
  vocalPreset: VocalPresetId;
  fx: VocalFxConfig;
  manualOffsetMs: number; // -200..+200
}

export type TransportState = 'stopped' | 'playing' | 'recording';
