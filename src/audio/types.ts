export type VocalPresetId = 'raw' | 'clean' | 'lofi';

export interface VocalPresetMeta {
  id: VocalPresetId;
  name: string;
  tag: string;
  description: string;
  defaultAmount: number;
}

export const VOCAL_PRESETS: VocalPresetMeta[] = [
  {
    id: 'raw',
    name: 'Raw',
    tag: 'DRY',
    description: 'エフェクトなし（マイク生音）',
    defaultAmount: 0,
  },
  {
    id: 'clean',
    name: 'Clean',
    tag: 'STUDIO',
    description: 'ハイパス + 軽めのコンプ + 微リバーブ',
    defaultAmount: 65,
  },
  {
    id: 'lofi',
    name: '90s Lo-Fi',
    tag: 'RADIO',
    description: 'バンドパス + サチュレーション感',
    defaultAmount: 75,
  },
];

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
  /** Timeline start position in seconds where recording began (before auto latency shift) */
  recordedStartSec: number;
  /** Auto latency compensation applied at recording finish (ms) */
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
  vocalFxAmount: number; // 0..100
  manualOffsetMs: number; // -200..+200
}

export type TransportState = 'stopped' | 'playing' | 'recording';
