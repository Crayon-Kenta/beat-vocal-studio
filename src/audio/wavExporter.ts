import type { MixSettings, VocalTake } from './types';
import { createVocalFxChain } from './fxChain';
import Mp3EncoderWorker from './mp3Encoder.worker?worker&inline';

export interface RenderMixParams {
  beatBuffer: AudioBuffer;
  vocalTake: VocalTake | null;
  mix: MixSettings;
  sampleRate: number;
}

export interface ExportResult {
  blob: Blob;
  durationSec: number;
  sampleRate: number;
  format: 'mp3' | 'wav';
  kbps?: number;
}

/**
 * Encodes an AudioBuffer (stereo or mono) into a standard 16-bit PCM WAV Blob.
 */
export function encodeWavFromAudioBuffer(buffer: AudioBuffer): Blob {
  const numChannels = Math.min(2, buffer.numberOfChannels);
  const sampleRate = buffer.sampleRate;
  const numFrames = buffer.length;
  const bytesPerSample = 2;
  const blockAlign = numChannels * bytesPerSample;
  const dataByteLength = numFrames * blockAlign;
  const totalByteLength = 44 + dataByteLength;

  const arrayBuffer = new ArrayBuffer(totalByteLength);
  const view = new DataView(arrayBuffer);

  const writeString = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  writeString(0, 'RIFF');
  view.setUint32(4, 36 + dataByteLength, true);
  writeString(8, 'WAVE');
  writeString(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * blockAlign, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, 16, true);
  writeString(36, 'data');
  view.setUint32(40, dataByteLength, true);

  const channels: Float32Array[] = [];
  for (let ch = 0; ch < numChannels; ch++) {
    channels.push(buffer.getChannelData(ch));
  }

  let offset = 44;
  for (let i = 0; i < numFrames; i++) {
    for (let ch = 0; ch < numChannels; ch++) {
      const sample = Math.max(-1, Math.min(1, channels[ch][i]));
      const int16 = sample < 0 ? sample * 0x8000 : sample * 0x7fff;
      view.setInt16(offset, int16, true);
      offset += 2;
    }
  }

  return new Blob([arrayBuffer], { type: 'audio/wav' });
}

/**
 * Shared OfflineAudioContext mixdown renderer used by both MP3 and WAV exporters.
 */
export async function renderMixAudioBuffer(params: RenderMixParams): Promise<AudioBuffer> {
  const { beatBuffer, vocalTake, mix, sampleRate } = params;

  let totalDuration = beatBuffer.duration;
  if (vocalTake) {
    const vocalEffectiveStart =
      vocalTake.recordedStartSec -
      vocalTake.autoOffsetMs / 1000 +
      mix.manualOffsetMs / 1000;
    const vocalEnd = Math.max(0, vocalEffectiveStart) + vocalTake.durationSec + 1.2;
    totalDuration = Math.max(totalDuration, vocalEnd);
  }

  const totalFrames = Math.ceil(totalDuration * sampleRate);
  const offline = new OfflineAudioContext(2, totalFrames, sampleRate);

  const masterLimiter = offline.createDynamicsCompressor();
  masterLimiter.threshold.value = -1.5;
  masterLimiter.knee.value = 3;
  masterLimiter.ratio.value = 12;
  masterLimiter.attack.value = 0.002;
  masterLimiter.release.value = 0.08;
  masterLimiter.connect(offline.destination);

  // 1. Beat Track
  const beatAudible = !mix.beatMuted && !mix.vocalSolo;
  if (beatAudible) {
    const beatSrc = offline.createBufferSource();
    beatSrc.buffer = beatBuffer;
    const beatGain = offline.createGain();
    beatGain.gain.value = mix.beatVolume;
    beatSrc.connect(beatGain);
    beatGain.connect(masterLimiter);
    beatSrc.start(0);
  }

  // 2. Main Vocal Track
  const vocalAudible = vocalTake !== null && !mix.vocalMuted;
  if (vocalAudible && vocalTake) {
    const vocalBuffer = offline.createBuffer(1, vocalTake.samples.length, vocalTake.sampleRate);
    vocalBuffer.copyToChannel(new Float32Array(vocalTake.samples), 0);

    const vocalSrc = offline.createBufferSource();
    vocalSrc.buffer = vocalBuffer;

    const fxChain = createVocalFxChain(offline, mix.vocalPreset, mix.vocalFxAmount);

    const vocalGain = offline.createGain();
    vocalGain.gain.value = mix.vocalVolume;

    const panner = offline.createStereoPanner();
    panner.pan.value = mix.vocalPan;

    vocalSrc.connect(fxChain.input);
    fxChain.output.connect(vocalGain);
    vocalGain.connect(panner);
    panner.connect(masterLimiter);

    const effectiveStartSec =
      vocalTake.recordedStartSec -
      vocalTake.autoOffsetMs / 1000 +
      mix.manualOffsetMs / 1000;

    if (effectiveStartSec >= 0) {
      vocalSrc.start(effectiveStartSec, 0);
    } else {
      const trimOffset = Math.min(vocalTake.durationSec, -effectiveStartSec);
      if (trimOffset < vocalTake.durationSec) {
        vocalSrc.start(0, trimOffset);
      }
    }
  }

  return offline.startRendering();
}

export async function renderMixToWav(params: RenderMixParams): Promise<ExportResult> {
  const rendered = await renderMixAudioBuffer(params);
  const blob = encodeWavFromAudioBuffer(rendered);
  return {
    blob,
    durationSec: rendered.duration,
    sampleRate: rendered.sampleRate,
    format: 'wav',
  };
}

/**
 * Renders the mix with OfflineAudioContext and encodes stereo MP3 (default 192 kbps)
 * inside a dedicated Web Worker so mobile UI stays completely responsive.
 */
export async function renderMixToMp3(
  params: RenderMixParams,
  kbps = 192,
  onProgress?: (percent: number) => void
): Promise<ExportResult> {
  onProgress?.(5);
  const rendered = await renderMixAudioBuffer(params);
  onProgress?.(20);

  const left = new Float32Array(rendered.getChannelData(0));
  const right =
    rendered.numberOfChannels > 1
      ? new Float32Array(rendered.getChannelData(1))
      : new Float32Array(left);

  const mp3Buffer = await new Promise<ArrayBuffer>((resolve, reject) => {
    const worker = new Mp3EncoderWorker();

    worker.onmessage = (event: MessageEvent) => {
      const msg = event.data;
      if (!msg) return;
      if (msg.type === 'progress') {
        // Map worker 0..100% into overall 20..99%
        const overall = 20 + Math.round((msg.percent / 100) * 79);
        onProgress?.(overall);
      } else if (msg.type === 'done') {
        worker.terminate();
        onProgress?.(100);
        resolve(msg.mp3Buffer as ArrayBuffer);
      } else if (msg.type === 'error') {
        worker.terminate();
        reject(new Error(msg.message || 'MP3エンコードに失敗しました。'));
      }
    };

    worker.onerror = (err) => {
      console.error('MP3 Worker error:', err.message, err.filename, err.lineno);
      worker.terminate();
      const detail = err.message
        ? `${err.message} (${err.filename || ''}:${err.lineno || 0})`
        : 'MP3エンコードワーカーの読み込みに失敗しました。';
      reject(new Error(detail));
    };

    worker.postMessage(
      {
        left,
        right,
        sampleRate: rendered.sampleRate,
        kbps,
      },
      [left.buffer, right.buffer]
    );
  });

  return {
    blob: new Blob([mp3Buffer], { type: 'audio/mpeg' }),
    durationSec: rendered.duration,
    sampleRate: rendered.sampleRate,
    format: 'mp3',
    kbps,
  };
}
