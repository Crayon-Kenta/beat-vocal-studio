import type { VocalPresetId } from './types';
import { createReverbImpulseResponse } from './impulseResponse';

export interface VocalFxChainHandle {
  input: GainNode;
  output: GainNode;
  update: (preset: VocalPresetId, amount: number) => void;
  dispose: () => void;
}

function makeSaturationCurve(drive: number, samples = 2048): Float32Array<ArrayBuffer> {
  const curve = new Float32Array(new ArrayBuffer(samples * 4));
  const k = Math.max(0.01, drive);
  const norm = Math.tanh(k);
  for (let i = 0; i < samples; i++) {
    const x = (i * 2) / (samples - 1) - 1;
    curve[i] = Math.tanh(k * x) / norm;
  }
  return curve;
}

/**
 * Builds a non-destructive vocal FX chain compatible with both
 * real-time AudioContext and OfflineAudioContext so live playback
 * and exported WAV files match 1:1.
 */
export function createVocalFxChain(
  context: BaseAudioContext,
  initialPreset: VocalPresetId,
  initialAmount: number
): VocalFxChainHandle {
  const input = context.createGain();
  const output = context.createGain();

  // Parallel Dry path (used for Raw bypass & wet/dry blending)
  const dryGain = context.createGain();

  // Wet processing path: HPF -> Band/Presence EQ -> WaveShaper -> Compressor -> Split(DryWet + Reverb)
  const hpf = context.createBiquadFilter();
  hpf.type = 'highpass';

  const lpf = context.createBiquadFilter();
  lpf.type = 'lowpass';

  const midPresence = context.createBiquadFilter();
  midPresence.type = 'peaking';

  const shaper = context.createWaveShaper();
  shaper.oversample = '2x';

  const compressor = context.createDynamicsCompressor();
  compressor.attack.value = 0.008;
  compressor.release.value = 0.14;
  compressor.knee.value = 12;

  const wetDirectGain = context.createGain();
  const reverbSend = context.createGain();
  const convolver = context.createConvolver();
  convolver.buffer = createReverbImpulseResponse(context, 1.35, 2.8);
  const reverbReturn = context.createGain();

  // Wire dry path
  input.connect(dryGain);
  dryGain.connect(output);

  // Wire processed path
  input.connect(hpf);
  hpf.connect(lpf);
  lpf.connect(midPresence);
  midPresence.connect(shaper);
  shaper.connect(compressor);

  compressor.connect(wetDirectGain);
  wetDirectGain.connect(output);

  compressor.connect(reverbSend);
  reverbSend.connect(convolver);
  convolver.connect(reverbReturn);
  reverbReturn.connect(output);

  const applySettings = (preset: VocalPresetId, amountPercent: number) => {
    const amt = Math.min(1, Math.max(0, amountPercent / 100));
    const now = context.currentTime;

    if (preset === 'raw' || amt === 0) {
      dryGain.gain.setValueAtTime(1, now);
      wetDirectGain.gain.setValueAtTime(0, now);
      reverbSend.gain.setValueAtTime(0, now);
      reverbReturn.gain.setValueAtTime(0, now);
      return;
    }

    if (preset === 'clean') {
      // High-pass rumble removal + smooth air + gentle vocal compression + subtle studio room
      hpf.frequency.setValueAtTime(75 + amt * 45, now); // 75Hz .. 120Hz
      hpf.Q.setValueAtTime(0.7, now);

      lpf.frequency.setValueAtTime(18500, now);
      lpf.Q.setValueAtTime(0.7, now);

      midPresence.frequency.setValueAtTime(3400, now);
      midPresence.Q.setValueAtTime(1.1, now);
      midPresence.gain.setValueAtTime(amt * 3.2, now);

      shaper.curve = makeSaturationCurve(1.0 + amt * 0.35);

      compressor.threshold.setValueAtTime(-12 - amt * 12, now); // -12dB .. -24dB
      compressor.ratio.setValueAtTime(2.0 + amt * 2.5, now); // 2:1 .. 4.5:1

      // Makeup gain & wet/dry balance
      dryGain.gain.setValueAtTime(1 - amt * 0.85, now);
      wetDirectGain.gain.setValueAtTime(amt * (1.05 + amt * 0.25), now);
      reverbSend.gain.setValueAtTime(amt * 0.26, now);
      reverbReturn.gain.setValueAtTime(0.8, now);
      return;
    }

    if (preset === 'lofi') {
      // 90s Lo-Fi: bandpass radio/telephone character + warm tape saturation + tighter compression
      hpf.frequency.setValueAtTime(220 + amt * 240, now); // 220Hz .. 460Hz
      hpf.Q.setValueAtTime(1.2, now);

      lpf.frequency.setValueAtTime(5200 - amt * 2400, now); // 5200Hz .. 2800Hz
      lpf.Q.setValueAtTime(1.4, now);

      midPresence.frequency.setValueAtTime(1350, now);
      midPresence.Q.setValueAtTime(1.6, now);
      midPresence.gain.setValueAtTime(amt * 4.8, now);

      shaper.curve = makeSaturationCurve(1.4 + amt * 3.8);

      compressor.threshold.setValueAtTime(-16 - amt * 12, now);
      compressor.ratio.setValueAtTime(3.5 + amt * 3.0, now);

      dryGain.gain.setValueAtTime(1 - amt * 0.92, now);
      wetDirectGain.gain.setValueAtTime(amt * 1.15, now);
      reverbSend.gain.setValueAtTime(amt * 0.14, now);
      reverbReturn.gain.setValueAtTime(0.65, now);
    }
  };

  applySettings(initialPreset, initialAmount);

  return {
    input,
    output,
    update: applySettings,
    dispose: () => {
      try {
        input.disconnect();
        dryGain.disconnect();
        hpf.disconnect();
        lpf.disconnect();
        midPresence.disconnect();
        shaper.disconnect();
        compressor.disconnect();
        wetDirectGain.disconnect();
        reverbSend.disconnect();
        convolver.disconnect();
        reverbReturn.disconnect();
        output.disconnect();
      } catch {
        // Ignore already disconnected nodes
      }
    },
  };
}
