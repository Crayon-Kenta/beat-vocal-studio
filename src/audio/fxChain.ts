import type { DelaySubdivision, VocalFxConfig } from './types';
import { createReverbImpulseResponse } from './impulseResponse';

export interface VocalFxChainHandle {
  input: GainNode;
  output: GainNode;
  update: (fx: VocalFxConfig, bpm: number) => void;
  dispose: () => void;
}

/**
 * Applies a smooth, zero-click Noise Gate directly to a copy of the mono vocal PCM
 * so both live playback and OfflineAudioContext MP3 export behave identically
 * across all iOS Safari / Android Chrome versions.
 */
export function applyNoiseGateToSamples(
  source: Float32Array,
  sampleRate: number,
  gate: VocalFxConfig['gate']
): Float32Array<ArrayBuffer> {
  const out = new Float32Array(new ArrayBuffer(source.length * 4));
  if (!gate.enabled) {
    out.set(source);
    return out;
  }

  const thresholdLin = Math.pow(10, gate.thresholdDb / 20);
  const attackSamples = Math.max(1, Math.floor(sampleRate * 0.004)); // 4ms fast attack
  const releaseSamples = Math.max(1, Math.floor(sampleRate * (gate.releaseMs / 1000)));
  const holdSamples = Math.floor(sampleRate * 0.035); // 35ms hold to avoid chattering

  const attackCoeff = 1 / attackSamples;
  const releaseCoeff = 1 / releaseSamples;
  const envSmooth = 0.04;

  let env = 0;
  let gain = 0;
  let holdCounter = 0;

  for (let i = 0; i < source.length; i++) {
    const abs = Math.abs(source[i]);
    env = abs > env ? abs : env + envSmooth * (abs - env);

    if (env >= thresholdLin) {
      holdCounter = holdSamples;
      gain = Math.min(1, gain + attackCoeff);
    } else if (holdCounter > 0) {
      holdCounter--;
    } else {
      gain = Math.max(0.02, gain - releaseCoeff);
    }

    out[i] = source[i] * gain;
  }

  return out;
}

function subdivisionToSeconds(sub: DelaySubdivision, bpm: number): number {
  const quarter = 60 / Math.max(40, bpm);
  switch (sub) {
    case '1/16':
      return quarter * 0.25;
    case '1/8':
      return quarter * 0.5;
    case '1/8D':
      return quarter * 0.75;
    case '1/4':
    default:
      return quarter;
  }
}

/**
 * Builds a modular 6-insert studio vocal FX chain (HPF -> Comp + Presence -> Doubler + BPM Delay + Reverb)
 * compatible with both real-time AudioContext and OfflineAudioContext.
 * (Noise Gate is applied cleanly at the buffer stage via applyNoiseGateToSamples.)
 */
export function createVocalFxChain(
  context: BaseAudioContext,
  initialFx: VocalFxConfig,
  initialBpm: number
): VocalFxChainHandle {
  const input = context.createGain();
  const output = context.createGain();

  // 1. HPF (High-Pass Filter)
  const hpf = context.createBiquadFilter();
  hpf.type = 'highpass';
  hpf.Q.value = 0.707;

  // 2. Presence EQ + DynamicsCompressor + Makeup
  const presenceEq = context.createBiquadFilter();
  presenceEq.type = 'peaking';
  presenceEq.frequency.value = 3600;
  presenceEq.Q.value = 1.1;

  const compDry = context.createGain();
  const compWet = context.createGain();
  const compressor = context.createDynamicsCompressor();
  compressor.attack.value = 0.006;
  compressor.release.value = 0.14;
  compressor.knee.value = 10;

  const coreBus = context.createGain();

  // Wire Input -> HPF -> Split(Comp Dry / Presence+Comp Wet) -> CoreBus
  input.connect(hpf);
  hpf.connect(compDry);
  compDry.connect(coreBus);

  hpf.connect(presenceEq);
  presenceEq.connect(compressor);
  compressor.connect(compWet);
  compWet.connect(coreBus);

  // Direct vocal to output
  const directGain = context.createGain();
  directGain.gain.value = 1.0;
  coreBus.connect(directGain);
  directGain.connect(output);

  // 3. Stereo ADT Doubler (L/R modulated micro-delays)
  const doublerSend = context.createGain();
  const doublerHpf = context.createBiquadFilter();
  doublerHpf.type = 'highpass';
  doublerHpf.frequency.value = 220;

  const dblDelayL = context.createDelay(0.1);
  dblDelayL.delayTime.value = 0.015;
  const dblDelayR = context.createDelay(0.1);
  dblDelayR.delayTime.value = 0.024;

  const dblPanL = context.createStereoPanner();
  const dblPanR = context.createStereoPanner();

  const lfoL = context.createOscillator();
  const lfoR = context.createOscillator();
  const lfoDepthL = context.createGain();
  const lfoDepthR = context.createGain();
  lfoL.frequency.value = 0.45;
  lfoR.frequency.value = 0.57;
  lfoDepthL.gain.value = 0.0014;
  lfoDepthR.gain.value = 0.0016;

  lfoL.connect(lfoDepthL);
  lfoDepthL.connect(dblDelayL.delayTime);
  lfoR.connect(lfoDepthR);
  lfoDepthR.connect(dblDelayR.delayTime);
  lfoL.start();
  lfoR.start();

  coreBus.connect(doublerSend);
  doublerSend.connect(doublerHpf);
  doublerHpf.connect(dblDelayL);
  doublerHpf.connect(dblDelayR);
  dblDelayL.connect(dblPanL);
  dblDelayR.connect(dblPanR);
  dblPanL.connect(output);
  dblPanR.connect(output);

  // 4. BPM-Synced Filtered Delay
  const delaySend = context.createGain();
  const delayNode = context.createDelay(2.0);
  const delayFeedback = context.createGain();
  const delayHpf = context.createBiquadFilter();
  delayHpf.type = 'highpass';
  delayHpf.frequency.value = 320;
  const delayLpf = context.createBiquadFilter();
  delayLpf.type = 'lowpass';
  delayLpf.frequency.value = 3800;
  const delayReturn = context.createGain();

  coreBus.connect(delaySend);
  delaySend.connect(delayNode);
  delayNode.connect(delayHpf);
  delayHpf.connect(delayLpf);
  delayLpf.connect(delayFeedback);
  delayFeedback.connect(delayNode);
  delayLpf.connect(delayReturn);
  delayReturn.connect(output);

  // 5. Studio Reverb (ConvolverNode with damped IR)
  const reverbSend = context.createGain();
  const reverbHpf = context.createBiquadFilter();
  reverbHpf.type = 'highpass';
  reverbHpf.frequency.value = 260;
  const convolver = context.createConvolver();
  const reverbReturn = context.createGain();

  let lastDecaySec = -1;

  coreBus.connect(reverbSend);
  reverbSend.connect(reverbHpf);
  reverbHpf.connect(convolver);
  convolver.connect(reverbReturn);
  reverbReturn.connect(output);

  const applySettings = (fx: VocalFxConfig, bpm: number) => {
    const now = context.currentTime;

    // HPF
    hpf.frequency.setValueAtTime(fx.hpf.enabled ? fx.hpf.frequencyHz : 12, now);

    // Compressor + Presence + auto makeup
    if (fx.comp.enabled) {
      presenceEq.gain.setValueAtTime(fx.comp.presenceDb, now);
      compressor.threshold.setValueAtTime(fx.comp.thresholdDb, now);
      compressor.ratio.setValueAtTime(fx.comp.ratio, now);
      // Gentle makeup gain proportional to threshold depth
      const depth = Math.max(0, -fx.comp.thresholdDb - 10);
      const makeup = 1 + depth * 0.022;
      compDry.gain.setValueAtTime(0, now);
      compWet.gain.setValueAtTime(makeup, now);
    } else {
      presenceEq.gain.setValueAtTime(0, now);
      compDry.gain.setValueAtTime(1, now);
      compWet.gain.setValueAtTime(0, now);
    }

    // Doubler
    if (fx.doubler.enabled && fx.doubler.mix > 0) {
      const mixNorm = Math.min(1, fx.doubler.mix / 100);
      const panAmt = Math.min(1, Math.max(0.15, fx.doubler.width / 100));
      doublerSend.gain.setValueAtTime(mixNorm * 0.55, now);
      dblPanL.pan.setValueAtTime(-panAmt, now);
      dblPanR.pan.setValueAtTime(panAmt, now);
    } else {
      doublerSend.gain.setValueAtTime(0, now);
    }

    // Delay
    if (fx.delay.enabled && fx.delay.mix > 0) {
      const delaySec = Math.min(1.8, Math.max(0.04, subdivisionToSeconds(fx.delay.subdivision, bpm)));
      delayNode.delayTime.setValueAtTime(delaySec, now);
      delayFeedback.gain.setValueAtTime(Math.min(0.72, fx.delay.feedback / 100), now);
      delaySend.gain.setValueAtTime(Math.min(1, fx.delay.mix / 100) * 0.65, now);
      delayReturn.gain.setValueAtTime(0.9, now);
    } else {
      delaySend.gain.setValueAtTime(0, now);
      delayFeedback.gain.setValueAtTime(0, now);
      delayReturn.gain.setValueAtTime(0, now);
    }

    // Reverb
    if (fx.reverb.enabled && fx.reverb.mix > 0) {
      const targetDecay = Math.round(fx.reverb.decaySec * 10) / 10;
      if (Math.abs(targetDecay - lastDecaySec) >= 0.15) {
        convolver.buffer = createReverbImpulseResponse(context, Math.max(0.6, targetDecay), 2.5);
        lastDecaySec = targetDecay;
      }
      reverbSend.gain.setValueAtTime(Math.min(1, fx.reverb.mix / 100) * 0.6, now);
      reverbReturn.gain.setValueAtTime(0.85, now);
    } else {
      reverbSend.gain.setValueAtTime(0, now);
      reverbReturn.gain.setValueAtTime(0, now);
    }
  };

  applySettings(initialFx, initialBpm);

  return {
    input,
    output,
    update: applySettings,
    dispose: () => {
      try {
        lfoL.stop();
        lfoR.stop();
      } catch {
        // Ignore
      }
      try {
        input.disconnect();
        hpf.disconnect();
        presenceEq.disconnect();
        compressor.disconnect();
        compDry.disconnect();
        compWet.disconnect();
        coreBus.disconnect();
        directGain.disconnect();
        doublerSend.disconnect();
        doublerHpf.disconnect();
        dblDelayL.disconnect();
        dblDelayR.disconnect();
        dblPanL.disconnect();
        dblPanR.disconnect();
        delaySend.disconnect();
        delayNode.disconnect();
        delayFeedback.disconnect();
        delayHpf.disconnect();
        delayLpf.disconnect();
        delayReturn.disconnect();
        reverbSend.disconnect();
        reverbHpf.disconnect();
        convolver.disconnect();
        reverbReturn.disconnect();
        output.disconnect();
      } catch {
        // Ignore
      }
    },
  };
}
