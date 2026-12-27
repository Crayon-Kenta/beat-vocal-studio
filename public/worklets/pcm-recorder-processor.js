/**
 * AudioWorkletProcessor for zero-compression Float32 PCM vocal recording
 * and real-time input level metering (RMS / Peak / Clipping).
 *
 * Runs off the main thread in the audio rendering quantum (128 frames).
 * Does NOT forward microphone audio to outputs (monitoring is OFF by default).
 */
class PcmRecorderProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this._isRecording = false;
    this._chunkSize = 4096;
    this._buffer = new Float32Array(this._chunkSize);
    this._writeIndex = 0;

    // Input level metering accumulators (~21ms window at 48kHz)
    this._meterSamples = 0;
    this._meterWindow = 1024;
    this._sumSquares = 0;
    this._peak = 0;

    this.port.onmessage = (event) => {
      const data = event.data;
      if (!data || typeof data !== 'object') return;

      if (data.type === 'start') {
        this._isRecording = true;
        this._writeIndex = 0;
        this._buffer = new Float32Array(this._chunkSize);
      } else if (data.type === 'stop') {
        this._isRecording = false;
        if (this._writeIndex > 0) {
          const remaining = this._buffer.slice(0, this._writeIndex);
          this.port.postMessage(
            { type: 'pcm', samples: remaining },
            [remaining.buffer]
          );
          this._writeIndex = 0;
        }
        this.port.postMessage({ type: 'stopped' });
      }
    };
  }

  process(inputs) {
    const input = inputs[0];
    if (!input || input.length === 0) {
      return true;
    }

    const channelData = input[0];
    if (!channelData || channelData.length === 0) {
      return true;
    }

    const len = channelData.length;

    // Accumulate meter statistics even while idle (for pre-recording clip check)
    for (let i = 0; i < len; i++) {
      const sample = channelData[i];
      const abs = sample < 0 ? -sample : sample;
      if (abs > this._peak) this._peak = abs;
      this._sumSquares += sample * sample;

      if (this._isRecording) {
        this._buffer[this._writeIndex++] = sample;
        if (this._writeIndex >= this._chunkSize) {
          const outChunk = this._buffer;
          this.port.postMessage(
            { type: 'pcm', samples: outChunk },
            [outChunk.buffer]
          );
          this._buffer = new Float32Array(this._chunkSize);
          this._writeIndex = 0;
        }
      }
    }

    this._meterSamples += len;
    if (this._meterSamples >= this._meterWindow) {
      const rms = Math.sqrt(this._sumSquares / this._meterSamples);
      const peak = this._peak;
      this.port.postMessage({
        type: 'meter',
        rms,
        peak,
        clipped: peak >= 0.98,
      });
      this._meterSamples = 0;
      this._sumSquares = 0;
      this._peak = 0;
    }

    return true;
  }
}

registerProcessor('pcm-recorder-processor', PcmRecorderProcessor);
