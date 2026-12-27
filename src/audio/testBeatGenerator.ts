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
  osc.frequency.setValueAtTime(138, time);
  osc.frequency.exponentialRampToValueAtTime(48, time + 0.065);
  osc.frequency.exponentialRampToValueAtTime(36, time + subDecay);

  gain.gain.setValueAtTime(0.0001, time);
  gain.gain.linearRampToValueAtTime(0.56 * velocity, time + 0.005);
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
  const noise = ctx.createBufferSource();
  noise.buffer = noiseBuffer;
  const hp = ctx.createBiquadFilter();
  hp.type = 'highpass';
  hp.frequency.setValueAtTime(1200, time);
  const lp = ctx.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.setValueAtTime(7800, time);

  const noiseGain = ctx.createGain();
  noiseGain.gain.setValueAtTime(0.0001, time);
  noiseGain.gain.linearRampToValueAtTime(0.28 * velocity, time + 0.004);
  noiseGain.gain.exponentialRampToValueAtTime(0.0001, time + 0.15);

  noise.connect(hp);
  hp.connect(lp);
  lp.connect(noiseGain);
  noiseGain.connect(dest);
  noise.start(time);
  noise.stop(time + 0.17);

  const body = ctx.createOscillator();
  const bodyGain = ctx.createGain();
  body.type = 'triangle';
  body.frequency.setValueAtTime(210, time);
  body.frequency.exponentialRampToValueAtTime(135, time + 0.075);
  bodyGain.gain.setValueAtTime(0.21 * velocity, time);
  bodyGain.gain.exponentialRampToValueAtTime(0.0001, time + 0.1);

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
  const decay = open ? 0.16 : 0.042;
  gain.gain.setValueAtTime(0.0001, time);
  gain.gain.linearRampToValueAtTime(0.11 * velocity, time + 0.002);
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
  velocity = 0.1
) {
  const lp = ctx.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.setValueAtTime(1350, time);
  lp.frequency.exponentialRampToValueAtTime(580, time + duration);

  const chordGain = ctx.createGain();
  const perVoiceGain = velocity / Math.max(1, freqs.length);
  chordGain.gain.setValueAtTime(0.0001, time);
  chordGain.gain.linearRampToValueAtTime(perVoiceGain, time + 0.03);
  chordGain.gain.setValueAtTime(perVoiceGain * 0.8, time + duration * 0.65);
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
  velocity = 0.18
) {
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(freq, time);

  gain.gain.setValueAtTime(0.0001, time);
  gain.gain.linearRampToValueAtTime(velocity, time + 0.018);
  gain.gain.exponentialRampToValueAtTime(0.0001, time + duration);

  osc.connect(gain);
  gain.connect(dest);
  osc.start(time);
  osc.stop(time + duration + 0.02);
}

/**
 * Normalizes an AudioBuffer peak ceiling to -2.5 dBFS (~0.75) with gentle
 * soft-limiting so playback never clips on any browser or mobile DAC.
 */
function normalizeBeatHeadroom(buffer: AudioBuffer, targetPeak = 0.75): AudioBuffer {
  let maxAbs = 0;
  for (let ch = 0; ch < buffer.numberOfChannels; ch++) {
    const data = buffer.getChannelData(ch);
    for (let i = 0; i < data.length; i++) {
      const a = Math.abs(data[i]);
      if (a > maxAbs) maxAbs = a;
    }
  }

  if (maxAbs <= 0.0001) return buffer;
  const scale = maxAbs > targetPeak ? targetPeak / maxAbs : Math.min(1.0, targetPeak / maxAbs);

  for (let ch = 0; ch < buffer.numberOfChannels; ch++) {
    const data = buffer.getChannelData(ch);
    for (let i = 0; i < data.length; i++) {
      // Scale to safe headroom & apply transparent soft ceiling
      const s = data[i] * scale;
      data[i] = Math.abs(s) > 0.88 ? Math.sign(s) * (0.88 + 0.08 * Math.tanh((Math.abs(s) - 0.88) / 0.08)) : s;
    }
  }

  return buffer;
}

/**
 * Generates an 8-bar stereo test beat AudioBuffer at the exact runtime sampleRate
 * with clean headroom (-2.5 dBFS peak) so it never distorts on any device/browser.
 */
export async function generateTestBeatBuffer(
  beatId: BuiltinBeatId,
  sampleRate: number
): Promise<AudioBuffer> {
  const bpm = beatId === 'boombap-90' ? 90 : 128;
  const bars = 8;
  const secondsPerBeat = 60 / bpm;
  const stepSec = secondsPerBeat / 4;
  const totalDuration = bars * 4 * secondsPerBeat;
  const frameCount = Math.ceil(totalDuration * sampleRate);

  const offline = new OfflineAudioContext(2, frameCount, sampleRate);
  const master = offline.createGain();
  master.gain.value = 0.75;

  const busComp = offline.createDynamicsCompressor();
  busComp.threshold.value = -12;
  busComp.knee.value = 8;
  busComp.ratio.value = 3;
  busComp.attack.value = 0.003;
  busComp.release.value = 0.12;

  master.connect(busComp);
  busComp.connect(offline.destination);

  const noiseBuffer = createNoiseBuffer(offline, 0.25);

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
      triggerWarmChord(offline, master, chords[chordIdx], barStart, 14 * stepSec, 0.22);
      triggerSubBass(offline, master, bassRoots[chordIdx], barStart, 7 * stepSec, 0.18);
      triggerSubBass(offline, master, bassRoots[chordIdx], barStart + 10 * stepSec, 5 * stepSec, 0.15);

      for (let step = 0; step < 16; step++) {
        const swingOffset = step % 2 === 1 ? stepSec * 0.14 : 0;
        const t = barStart + step * stepSec + swingOffset;

        if (step === 0 || step === 7 || step === 10 || (bar % 2 === 1 && step === 15)) {
          triggerKick(offline, master, t, step === 0 ? 0.95 : 0.82, 0.24);
        }
        if (step === 4 || step === 12) {
          triggerSnare(offline, master, noiseBuffer, t, 0.9);
        }
        if (step % 2 === 0 || step === 11) {
          const isOpen = step === 14 && bar % 2 === 1;
          const vel = step % 4 === 0 ? 0.65 : 0.4;
          triggerHat(offline, master, noiseBuffer, t, vel, isOpen);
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
      triggerWarmChord(offline, master, chords[chordIdx], barStart, 12 * stepSec, 0.18);
      triggerSubBass(offline, master, bassRoots[chordIdx], barStart, 6 * stepSec, 0.2);
      triggerSubBass(offline, master, bassRoots[chordIdx], barStart + 10 * stepSec, 5 * stepSec, 0.17);

      for (let step = 0; step < 16; step++) {
        const t = barStart + step * stepSec;

        if (step === 0 || step === 6 || step === 10 || (bar % 2 === 1 && step === 14)) {
          triggerKick(offline, master, t, 0.9, 0.3);
        }
        if (step === 8) {
          triggerSnare(offline, master, noiseBuffer, t, 0.88);
        }
        if (step % 2 === 0 || (bar % 2 === 1 && step >= 12)) {
          triggerHat(offline, master, noiseBuffer, t, step % 4 === 0 ? 0.6 : 0.36, false);
        }
      }
    }
  }

  const rendered = await offline.startRendering();
  return normalizeBeatHeadroom(rendered, 0.74);
}
