import type { BuiltinBeatId } from './types';

export interface SynthesizedBeatData {
  left: Float32Array<ArrayBuffer>;
  right: Float32Array<ArrayBuffer>;
  sampleRate: number;
  durationSec: number;
  peaks: Float32Array;
}

/**
 * Extracts downsampled waveform peaks safely using copyFromChannel()
 * (never getChannelData()) so Safari's Advanced Fingerprinting Protection
 * does not mutate the underlying playback AudioBuffer.
 */
export function extractPeaksSafely(buffer: AudioBuffer, numBins = 320): Float32Array {
  const peaks = new Float32Array(numBins);
  const totalLen = buffer.length;
  if (totalLen === 0) return peaks;

  const step = Math.max(1, Math.floor(totalLen / numBins));
  const scratch0 = new Float32Array(step);
  const scratch1 = buffer.numberOfChannels > 1 ? new Float32Array(step) : null;

  for (let i = 0; i < numBins; i++) {
    const start = i * step;
    if (start >= totalLen) break;
    const len = Math.min(step, totalLen - start);
    const slice0 = len === step ? scratch0 : scratch0.subarray(0, len);
    buffer.copyFromChannel(slice0, 0, start);

    let max = 0;
    if (scratch1) {
      const slice1 = len === step ? scratch1 : scratch1.subarray(0, len);
      buffer.copyFromChannel(slice1, 1, start);
      for (let j = 0; j < len; j += 4) {
        const v = Math.max(Math.abs(slice0[j]), Math.abs(slice1[j]));
        if (v > max) max = v;
      }
    } else {
      for (let j = 0; j < len; j += 4) {
        const v = Math.abs(slice0[j]);
        if (v > max) max = v;
      }
    }
    peaks[i] = max;
  }

  return peaks;
}

function computePeaksFromStereo(
  left: Float32Array,
  right: Float32Array,
  numBins = 320
): Float32Array {
  const peaks = new Float32Array(numBins);
  const step = Math.max(1, Math.floor(left.length / numBins));
  for (let i = 0; i < numBins; i++) {
    const start = i * step;
    const end = Math.min(left.length, start + step);
    let max = 0;
    for (let j = start; j < end; j += 4) {
      const v = Math.max(Math.abs(left[j]), Math.abs(right[j]));
      if (v > max) max = v;
    }
    peaks[i] = max;
  }
  return peaks;
}

/**
 * Pure-JS stereo test beat synthesizer (zero OfflineAudioContext, zero getChannelData).
 * Completely immune to Safari Private Browsing / iOS 26 AudioBuffer fingerprinting noise
 * and normalizes cleanly to -2.5 dBFS headroom.
 */
export function synthesizeTestBeatPcm(
  beatId: BuiltinBeatId,
  sampleRate: number
): SynthesizedBeatData {
  const bpm = beatId === 'boombap-90' ? 90 : 128;
  const bars = 8;
  const secondsPerBeat = 60 / bpm;
  const stepSec = secondsPerBeat / 4;
  const totalDuration = bars * 4 * secondsPerBeat;
  const totalSamples = Math.ceil(totalDuration * sampleRate);

  const left = new Float32Array(new ArrayBuffer(totalSamples * 4));
  const right = new Float32Array(new ArrayBuffer(totalSamples * 4));

  let seed = 0x13579bdf;
  const nextNoise = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return (seed / 0xffffffff) * 2 - 1;
  };

  const addKick = (startSec: number, vel: number, decaySec: number) => {
    const startIdx = Math.floor(startSec * sampleRate);
    const len = Math.floor(decaySec * sampleRate);
    let phase = 0;
    for (let i = 0; i < len; i++) {
      const idx = startIdx + i;
      if (idx >= totalSamples) break;
      const t = i / sampleRate;
      const freq = 42 + 105 * Math.exp(-t * 28);
      phase += (2 * Math.PI * freq) / sampleRate;
      const attack = Math.min(1, t / 0.004);
      const env = attack * Math.exp(-t / (decaySec * 0.36));
      const s = Math.sin(phase) * env * 0.58 * vel;
      left[idx] += s;
      right[idx] += s;
    }
  };

  const addSnare = (startSec: number, vel: number) => {
    const startIdx = Math.floor(startSec * sampleRate);
    const len = Math.floor(0.16 * sampleRate);
    let phase = 0;
    let prevNoise = 0;
    for (let i = 0; i < len; i++) {
      const idx = startIdx + i;
      if (idx >= totalSamples) break;
      const t = i / sampleRate;
      const n = nextNoise();
      // Simple high-pass character for crisp snare wire
      const hpNoise = n - prevNoise * 0.72;
      prevNoise = n;
      const noiseEnv = Math.exp(-t / 0.048);

      const bodyFreq = 145 + 70 * Math.exp(-t * 35);
      phase += (2 * Math.PI * bodyFreq) / sampleRate;
      const bodyEnv = Math.exp(-t / 0.032);

      const s = (hpNoise * noiseEnv * 0.24 + Math.sin(phase) * bodyEnv * 0.22) * vel;
      left[idx] += s;
      right[idx] += s;
    }
  };

  const addHat = (startSec: number, vel: number, open: boolean) => {
    const startIdx = Math.floor(startSec * sampleRate);
    const decay = open ? 0.14 : 0.038;
    const len = Math.floor(decay * sampleRate);
    let prev1 = 0;
    let prev2 = 0;
    for (let i = 0; i < len; i++) {
      const idx = startIdx + i;
      if (idx >= totalSamples) break;
      const t = i / sampleRate;
      const n = nextNoise();
      const hp = n - 1.4 * prev1 + 0.45 * prev2;
      prev2 = prev1;
      prev1 = n;
      const env = Math.exp(-t / (decay * 0.35));
      const s = hp * env * 0.075 * vel;
      // Subtle stereo spread on hats
      left[idx] += s * 0.9;
      right[idx] += s * 1.1;
    }
  };

  const addSubBass = (startSec: number, freq: number, durSec: number, vel: number) => {
    const startIdx = Math.floor(startSec * sampleRate);
    const len = Math.floor(durSec * sampleRate);
    const twoPiF = (2 * Math.PI * freq) / sampleRate;
    for (let i = 0; i < len; i++) {
      const idx = startIdx + i;
      if (idx >= totalSamples) break;
      const t = i / sampleRate;
      const attack = Math.min(1, t / 0.016);
      const release = Math.min(1, (durSec - t) / 0.06);
      const env = attack * Math.max(0, release) * Math.exp(-t * 0.8);
      const s = Math.sin(i * twoPiF) * env * vel;
      left[idx] += s;
      right[idx] += s;
    }
  };

  const addWarmChord = (startSec: number, freqs: number[], durSec: number, vel: number) => {
    const startIdx = Math.floor(startSec * sampleRate);
    const len = Math.floor(durSec * sampleRate);
    const perVoice = vel / freqs.length;
    for (let i = 0; i < len; i++) {
      const idx = startIdx + i;
      if (idx >= totalSamples) break;
      const t = i / sampleRate;
      const attack = Math.min(1, t / 0.03);
      const release = Math.min(1, (durSec - t) / 0.12);
      const env = attack * Math.max(0, release) * Math.exp(-t * 0.55);

      let sumL = 0;
      let sumR = 0;
      for (let v = 0; v < freqs.length; v++) {
        const f = freqs[v];
        // Warm sine + gentle 2nd harmonic Rhodes-like timbre
        const p = 2 * Math.PI * f * t;
        const sample = (Math.sin(p) + 0.18 * Math.sin(p * 2)) * perVoice * env;
        const pan = v % 2 === 0 ? 0.85 : 1.15;
        sumL += sample * pan;
        sumR += sample * (2 - pan);
      }
      left[idx] += sumL;
      right[idx] += sumR;
    }
  };

  if (beatId === 'boombap-90') {
    const chords = [
      [146.83, 220.0, 261.63, 329.63],
      [196.0, 233.08, 293.66, 349.23],
      [116.54, 174.61, 220.0, 293.66],
      [110.0, 164.81, 196.0, 277.18],
    ];
    const bassRoots = [73.42, 98.0, 58.27, 55.0];

    for (let bar = 0; bar < bars; bar++) {
      const barStart = bar * 16 * stepSec;
      const chordIdx = bar % chords.length;
      addWarmChord(barStart, chords[chordIdx], 14 * stepSec, 0.22);
      addSubBass(barStart, bassRoots[chordIdx], 7 * stepSec, 0.19);
      addSubBass(barStart + 10 * stepSec, bassRoots[chordIdx], 5 * stepSec, 0.15);

      for (let step = 0; step < 16; step++) {
        const swing = step % 2 === 1 ? stepSec * 0.14 : 0;
        const t = barStart + step * stepSec + swing;
        if (step === 0 || step === 7 || step === 10 || (bar % 2 === 1 && step === 15)) {
          addKick(t, step === 0 ? 0.95 : 0.82, 0.24);
        }
        if (step === 4 || step === 12) {
          addSnare(t, 0.92);
        }
        if (step % 2 === 0 || step === 11) {
          addHat(t, step % 4 === 0 ? 0.72 : 0.44, step === 14 && bar % 2 === 1);
        }
      }
    }
  } else {
    const chords = [
      [130.81, 155.56, 196.0, 233.08],
      [103.83, 155.56, 196.0, 246.94],
      [87.31, 130.81, 155.56, 207.65],
      [98.0, 146.83, 196.0, 246.94],
    ];
    const bassRoots = [65.41, 51.91, 43.65, 49.0];

    for (let bar = 0; bar < bars; bar++) {
      const barStart = bar * 16 * stepSec;
      const chordIdx = bar % chords.length;
      addWarmChord(barStart, chords[chordIdx], 12 * stepSec, 0.18);
      addSubBass(barStart, bassRoots[chordIdx], 6 * stepSec, 0.21);
      addSubBass(barStart + 10 * stepSec, bassRoots[chordIdx], 5 * stepSec, 0.17);

      for (let step = 0; step < 16; step++) {
        const t = barStart + step * stepSec;
        if (step === 0 || step === 6 || step === 10 || (bar % 2 === 1 && step === 14)) {
          addKick(t, 0.92, 0.3);
        }
        if (step === 8) {
          addSnare(t, 0.88);
        }
        if (step % 2 === 0 || (bar % 2 === 1 && step >= 12)) {
          addHat(t, step % 4 === 0 ? 0.65 : 0.4, false);
        }
      }
    }
  }

  // Peak normalize cleanly to -2.5 dBFS (~0.74)
  let maxAbs = 0;
  for (let i = 0; i < totalSamples; i++) {
    const a = Math.max(Math.abs(left[i]), Math.abs(right[i]));
    if (a > maxAbs) maxAbs = a;
  }
  if (maxAbs > 0.0001) {
    const scale = 0.74 / maxAbs;
    for (let i = 0; i < totalSamples; i++) {
      left[i] *= scale;
      right[i] *= scale;
    }
  }

  return {
    left,
    right,
    sampleRate,
    durationSec: totalDuration,
    peaks: computePeaksFromStereo(left, right, 320),
  };
}
