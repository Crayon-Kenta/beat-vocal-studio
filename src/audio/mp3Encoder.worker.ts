import { Mp3Encoder } from '@breezystack/lamejs';

interface EncodeMp3Request {
  left: Float32Array;
  right: Float32Array;
  sampleRate: number;
  kbps: number;
}

function floatToInt16(input: Float32Array, start: number, end: number): Int16Array {
  const len = end - start;
  const out = new Int16Array(len);
  for (let i = 0; i < len; i++) {
    const s = Math.max(-1, Math.min(1, input[start + i]));
    out[i] = s < 0 ? Math.round(s * 0x8000) : Math.round(s * 0x7fff);
  }
  return out;
}

self.onmessage = (event: MessageEvent<EncodeMp3Request>) => {
  try {
    const { left, right, sampleRate, kbps } = event.data;
    const encoder = new Mp3Encoder(2, sampleRate, kbps);
    const blockSize = 1152;
    const chunks: Uint8Array[] = [];
    let totalBytes = 0;
    let lastPercent = -1;

    for (let i = 0; i < left.length; i += blockSize) {
      const end = Math.min(left.length, i + blockSize);
      const leftChunk = floatToInt16(left, i, end);
      const rightChunk = floatToInt16(right, i, end);
      const encoded = encoder.encodeBuffer(leftChunk, rightChunk);
      if (encoded.length > 0) {
        const copy = new Uint8Array(encoded);
        chunks.push(copy);
        totalBytes += copy.byteLength;
      }

      const percent = Math.min(99, Math.floor((end / left.length) * 100));
      if (percent !== lastPercent && percent % 5 === 0) {
        lastPercent = percent;
        self.postMessage({ type: 'progress', percent });
      }
    }

    const flushed = encoder.flush();
    if (flushed.length > 0) {
      const copy = new Uint8Array(flushed);
      chunks.push(copy);
      totalBytes += copy.byteLength;
    }

    const merged = new Uint8Array(totalBytes);
    let offset = 0;
    for (const chunk of chunks) {
      merged.set(chunk, offset);
      offset += chunk.byteLength;
    }

    self.postMessage(
      { type: 'done', mp3Buffer: merged.buffer },
      [merged.buffer] as unknown as WindowPostMessageOptions
    );
  } catch (err) {
    self.postMessage({
      type: 'error',
      message: err instanceof Error ? err.message : 'MP3エンコードに失敗しました。',
    });
  }
};
