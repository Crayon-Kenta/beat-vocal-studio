/**
 * Generates a natural stereo algorithmic reverb Impulse Response (IR)
 * directly at the active AudioContext / OfflineAudioContext sampleRate.
 * Zero external audio assets required.
 */
export function createReverbImpulseResponse(
  context: BaseAudioContext,
  durationSec = 1.4,
  decay = 2.6
): AudioBuffer {
  const sampleRate = context.sampleRate;
  const length = Math.max(1, Math.floor(sampleRate * durationSec));
  const buffer = context.createBuffer(2, length, sampleRate);

  // Deterministic pseudo-random generator so live playback and offline export match identically
  let seed = 0x51a7c3d9;
  const nextRandom = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return (seed / 0xffffffff) * 2 - 1;
  };

  const preDelaySamples = Math.floor(sampleRate * 0.018);

  for (let ch = 0; ch < 2; ch++) {
    const data = buffer.getChannelData(ch);
    let lpState = 0;
    const lpCoeff = 0.35; // gentle high-frequency damping for warm vocal tail

    for (let i = 0; i < length; i++) {
      if (i < preDelaySamples) {
        data[i] = 0;
        continue;
      }
      const t = (i - preDelaySamples) / (length - preDelaySamples);
      const envelope = Math.pow(1 - t, decay);
      const white = nextRandom();
      lpState = lpState + lpCoeff * (white - lpState);
      data[i] = lpState * envelope;
    }
  }

  return buffer;
}
