import type { BuiltinBeatId } from './types';

function createNoiseBuffer(ctx: BaseAudioContext, durationSec: number): AudioBuffer {
  const length = Math.floor(ctx.sampleRate * durationSec);
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  let seed = 0x13579bdf;
  for (let i = 0; i < length; i++) {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    data[i] = (seed / 0xffffffff) * 2 - 1;
  }
  return buffer;
}

function triggerKick(
  ctx: OfflineAudioContext,
  dest: AudioNode,
  time: number,
  velocity = 1,
  subDecay = 0.24
) {
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(145, time);
  osc.frequency.exponentialRampToValueAtTime(46, time + 0.07);
  osc.frequency.exponentialRampToValueAtTime(34, time + subDecay);

  gain.gain.setValueAtTime(0.0001, time);
  gain.gain.linearRampToValueAtTime(0.88 * velocity, time + 0.004);
  gain.gain.exponentialRampToValueAtTime(0.0001, time + subDecay);

  osc.connect(gain);
  gain.connect(dest);
  osc.start(time);
  osc.stop(time + subDecay + 0.02);
}

function triggerSnare(
  ctx: OfflineAudioContext,
  dest: AudioNode,
  noiseBuffer: AudioBuffer,
  time: number,
  velocity = 1
) {
  // Crisp noise burst
  const noise = ctx.createBufferSource();
  noise.buffer = noiseBuffer;
  const hp = ctx.createBiquadFilter();
  hp.type = 'highpass';
  hp.frequency.setValueAtTime(1100, time);
  const lp = ctx.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.setValueAtTime(8500, time);

  const noiseGain = ctx.createGain();
  noiseGain.gain.setValueAtTime(0.0001, time);
  noiseGain.gain.linearRampToValueAtTime(0.42 * velocity, time + 0.003);
  noiseGain.gain.exponentialRampToValueAtTime(0.0001, time + 0.16);

  noise.connect(hp);
  hp.connect(lp);
  lp.connect(noiseGain);
  noiseGain.connect(dest);
  noise.start(time);
  noise.stop(time + 0.18);

  // Snare body tone
  const body = ctx.createOscillator();
  const bodyGain = ctx.createGain();
  body.type = 'triangle';
  body.frequency.setValueAtTime(215, time);
  body.frequency.exponentialRampToValueAtTime(135, time + 0.08);
  bodyGain.gain.setValueAtTime(0.32 * velocity, time);
  bodyGain.gain.exponentialRampToValueAtTime(0.0001, time + 0.11);

  body.connect(bodyGain);
  bodyGain.connect(dest);
  body.start(time);
  body.stop(time + 0.12);
}

function triggerHat(
  ctx: OfflineAudioContext,
  dest: AudioNode,
  noiseBuffer: AudioBuffer,
  time: number,
  velocity = 0.6,
  open = false
) {
  const noise = ctx.createBufferSource();
  noise.buffer = noiseBuffer;
  const hp = ctx.createBiquadFilter();
  hp.type = 'highpass';
  hp.frequency.setValueAtTime(6800, time);

  const gain = ctx.createGain();
  const decay = open ? 0.18 : 0.045;
  gain.gain.setValueAtTime(0.0001, time);
  gain.gain.linearRampToValueAtTime(0.16 * velocity, time + 0.002);
  gain.gain.exponentialRampToValueAtTime(0.0001, time + decay);

  noise.connect(hp);
  hp.connect(gain);
  gain.connect(dest);
  noise.start(time);
  noise.stop(time + decay + 0.01);
}

function triggerWarmChord(
  ctx: OfflineAudioContext,
  dest: AudioNode,
  freqs: number[],
  time: number,
  duration: number,
  velocity = 0.2
) {
  const lp = ctx.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.setValueAtTime(1500, time);
  lp.frequency.exponentialRampToValueAtTime(620, time + duration);

  const chordGain = ctx.createGain();
  chordGain.gain.setValueAtTime(0.0001, time);
  chordGain.gain.linearRampToValueAtTime(velocity, time + 0.025);
  chordGain.gain.setValueAtTime(velocity * 0.8, time + duration * 0.65);
  chordGain.gain.exponentialRampToValueAtTime(0.0001, time + duration);

  lp.connect(chordGain);
  chordGain.connect(dest);

  for (const f of freqs) {
    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(f, time);
    osc.connect(lp);
    osc.start(time);
    osc.stop(time + duration + 0.03);
  }
}

function triggerSubBass(
  ctx: OfflineAudioContext,
  dest: AudioNode,
  freq: number,
  time: number,
  duration: number,
  velocity = 0.28
) {
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(freq, time);

  gain.gain.setValueAtTime(0.0001, time);
  gain.gain.linearRampToValueAtTime(velocity, time + 0.015);
  gain.gain.exponentialRampToValueAtTime(0.0001, time + duration);

  osc.connect(gain);
  gain.connect(dest);
  osc.start(time);
  osc.stop(time + duration + 0.02);
}

/**
 * Generates an 8-bar stereo test beat AudioBuffer at the exact runtime sampleRate
 * using Web Audio synthesis, so recording/playback/export can be tested immediately
 * with zero external audio files.
 */
export async function generateTestBeatBuffer(
  beatId: BuiltinBeatId,
  sampleRate: number
): Promise<AudioBuffer> {
  const bpm = beatId === 'boombap-90' ? 90 : 128;
  const bars = 8;
  const secondsPerBeat = 60 / bpm;
  const stepSec = secondsPerBeat / 4; // 16th note
  const totalDuration = bars * 4 * secondsPerBeat;
  const frameCount = Math.ceil(totalDuration * sampleRate);

  const offline = new OfflineAudioContext(2, frameCount, sampleRate);
  const master = offline.createGain();
  master.gain.value = 0.85;

  // Subtle bus compressor to glue the synthetic drums + chords
  const busComp = offline.createDynamicsCompressor();
  busComp.threshold.value = -10;
  busComp.ratio.value = 3;
  busComp.attack.value = 0.01;
  busComp.release.value = 0.12;

  master.connect(busComp);
  busComp.connect(offline.destination);

  const noiseBuffer = createNoiseBuffer(offline, 0.25);

  if (beatId === 'boombap-90') {
    // Classic 90 BPM Boom-Bap progression (Dm9 -> Gm7 -> Bbmaj7 -> A7)
    const chords = [
      [146.83, 220.0, 261.63, 329.63], // Dm9
      [196.0, 233.08, 293.66, 349.23], // Gm7
      [116.54, 174.61, 220.0, 293.66], // Bbmaj7
      [110.0, 164.81, 196.0, 277.18], // A7
    ];
    const bassRoots = [73.42, 98.0, 58.27, 55.0];

    for (let bar = 0; bar < bars; bar++) {
      const barStart = bar * 16 * stepSec;
      const chordIdx = bar % chords.length;
      triggerWarmChord(offline, master, chords[chordIdx], barStart, 14 * stepSec, 0.14);
      triggerSubBass(offline, master, bassRoots[chordIdx], barStart, 7 * stepSec, 0.3);
      triggerSubBass(offline, master, bassRoots[chordIdx], barStart + 10 * stepSec, 5 * stepSec, 0.24);

      for (let step = 0; step < 16; step++) {
        // Gentle MPC swing on odd 16th notes
        const swingOffset = step % 2 === 1 ? stepSec * 0.14 : 0;
        const t = barStart + step * stepSec + swingOffset;

        // Kick pattern
        if (step === 0 || step === 7 || step === 10 || (bar % 2 === 1 && step === 15)) {
          triggerKick(offline, master, t, step === 0 ? 1.0 : 0.85, 0.26);
        }
        // Snare on 2 & 4
        if (step === 4 || step === 12) {
          triggerSnare(offline, master, noiseBuffer, t, 0.95);
        }
        // 8th-note hi-hats with occasional 16th ghost
        if (step % 2 === 0 || step === 11) {
          const isOpen = step === 14 && bar % 2 === 1;
          const vel = step % 4 === 0 ? 0.72 : 0.45;
          triggerHat(offline, master, noiseBuffer, t, vel, isOpen);
        }
      }
    }
  } else {
    // 128 BPM Dark Trap / Drill-inspired pulse (Cm -> Ab -> Fm -> G)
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
      triggerWarmChord(offline, master, chords[chordIdx], barStart, 12 * stepSec, 0.11);
      triggerSubBass(offline, master, bassRoots[chordIdx], barStart, 6 * stepSec, 0.34);
      triggerSubBass(offline, master, bassRoots[chordIdx], barStart + 10 * stepSec, 5 * stepSec, 0.3);

      for (let step = 0; step < 16; step++) {
        const t = barStart + step * stepSec;

        if (step === 0 || step === 6 || step === 10 || (bar % 2 === 1 && step === 14)) {
          triggerKick(offline, master, t, 0.95, 0.34);
        }
        // Half-time snare on beat 3 (step 8)
        if (step === 8) {
          triggerSnare(offline, master, noiseBuffer, t, 0.92);
        }
        // Fast trap hi-hats + roll on step 12..15
        if (step % 2 === 0 || (bar % 2 === 1 && step >= 12)) {
          triggerHat(offline, master, noiseBuffer, t, step % 4 === 0 ? 0.68 : 0.42, false);
        }
      }
    }
  }

  return offline.startRendering();
}
