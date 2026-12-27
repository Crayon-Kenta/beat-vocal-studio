import type { MixSettings, VocalTake } from './types';
import { applyNoiseGateToSamples, createVocalFxChain } from './fxChain';
import Mp3EncoderWorker from './mp3Encoder.worker?worker&inline';

export interface RenderMixParams {
  beatBuffer: AudioBuffer;
  vocalTake: VocalTake | null;
  mix: MixSettings;
  bpm: number;
  sampleRate: number;
}

export interface ExportResult {
  blob: Blob;
  durationSec: number;
  sampleRate: number;
  kbps: number;
}

/**
 * OfflineAudioContext mixdown renderer applying the exact same 6-insert vocal FX chain
 * (Noise Gate, HPF, Comp, Doubler, BPM Delay, Reverb), latency offset, and master limiter.
 */
export async function renderMixAudioBuffer(params: RenderMixParams): Promise<AudioBuffer> {
  const { beatBuffer, vocalTake, mix, bpm, sampleRate } = params;

  let totalDuration = beatBuffer.duration;
  if (vocalTake) {
    const vocalEffectiveStart =
      vocalTake.recordedStartSec -
      vocalTake.autoOffsetMs / 1000 +
      mix.manualOffsetMs / 1000;
    const tailSec = mix.fx.reverb.enabled ? Math.max(1.5, mix.fx.reverb.decaySec) : 1.0;
    const vocalEnd = Math.max(0, vocalEffectiveStart) + vocalTake.durationSec + tailSec;
    totalDuration = Math.max(totalDuration, vocalEnd);
  }

  const totalFrames = Math.ceil(totalDuration * sampleRate);
  const offline = new OfflineAudioContext(2, totalFrames, sampleRate);

  const masterLimiter = offline.createDynamicsCompressor();
  masterLimiter.threshold.value = -2.0;
  masterLimiter.knee.value = 4;
  masterLimiter.ratio.value = 14;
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
    const gatedSamples = applyNoiseGateToSamples(
      vocalTake.samples,
      vocalTake.sampleRate,
      mix.fx.gate
    );
    const vocalBuffer = offline.createBuffer(1, gatedSamples.length, vocalTake.sampleRate);
    vocalBuffer.copyToChannel(gatedSamples, 0);

    const vocalSrc = offline.createBufferSource();
    vocalSrc.buffer = vocalBuffer;

    const fxChain = createVocalFxChain(offline, mix.fx, bpm);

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

/**
 * Renders the mix with OfflineAudioContext and encodes stereo MP3 (192 kbps)
 * inside a dedicated inline Web Worker so mobile UI stays completely responsive.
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
    kbps,
  };
}
