import { useEffect, useRef } from 'react';
import type { VocalTake } from '../audio/types';

interface WaveformCanvasProps {
  beatBuffer: AudioBuffer | null;
  vocalTake: VocalTake | null;
  bpm: number;
  currentTimeSec: number;
  manualOffsetMs: number;
  isRecording: boolean;
  onSeek: (timeSec: number) => void;
}

/**
 * Lightweight, high-FPS Canvas 2D multi-lane waveform & BPM bar grid renderer.
 * Displays Beat Track (top) and Main Vocal Track (bottom, shifted by auto + manual latency offset).
 */
export function WaveformCanvas({
  beatBuffer,
  vocalTake,
  bpm,
  currentTimeSec,
  manualOffsetMs,
  isRecording,
  onSeek,
}: WaveformCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);

  // Cache downsampled waveform peaks for fast 60fps playhead redraws
  const beatPeaksRef = useRef<Float32Array | null>(null);
  const vocalPeaksRef = useRef<Float32Array | null>(null);

  useEffect(() => {
    if (!beatBuffer) {
      beatPeaksRef.current = null;
      return;
    }
    const numBins = 420;
    const ch0 = beatBuffer.getChannelData(0);
    const ch1 = beatBuffer.numberOfChannels > 1 ? beatBuffer.getChannelData(1) : ch0;
    const step = Math.max(1, Math.floor(ch0.length / numBins));
    const peaks = new Float32Array(numBins);

    for (let i = 0; i < numBins; i++) {
      const start = i * step;
      const end = Math.min(ch0.length, start + step);
      let max = 0;
      for (let j = start; j < end; j += 4) {
        const v = Math.max(Math.abs(ch0[j]), Math.abs(ch1[j]));
        if (v > max) max = v;
      }
      peaks[i] = max;
    }
    beatPeaksRef.current = peaks;
  }, [beatBuffer]);

  useEffect(() => {
    if (!vocalTake || vocalTake.samples.length === 0) {
      vocalPeaksRef.current = null;
      return;
    }
    const numBins = 360;
    const data = vocalTake.samples;
    const step = Math.max(1, Math.floor(data.length / numBins));
    const peaks = new Float32Array(numBins);

    for (let i = 0; i < numBins; i++) {
      const start = i * step;
      const end = Math.min(data.length, start + step);
      let max = 0;
      for (let j = start; j < end; j += 2) {
        const v = Math.abs(data[j]);
        if (v > max) max = v;
      }
      peaks[i] = max;
    }
    vocalPeaksRef.current = peaks;
  }, [vocalTake]);

  useEffect(() => {
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const width = container.clientWidth;
    const height = 168;
    if (width <= 0) return;

    if (canvas.width !== Math.floor(width * dpr) || canvas.height !== Math.floor(height * dpr)) {
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
    }

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.save();
    ctx.scale(dpr, dpr);

    const rulerHeight = 24;
    const laneHeight = (height - rulerHeight) / 2;
    const duration = beatBuffer?.duration ?? 16;

    // Background
    ctx.fillStyle = '#0e1116';
    ctx.fillRect(0, 0, width, height);

    // Ruler background
    ctx.fillStyle = '#141820';
    ctx.fillRect(0, 0, width, rulerHeight);

    // Lane divider
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.08)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, rulerHeight);
    ctx.lineTo(width, rulerHeight);
    ctx.moveTo(0, rulerHeight + laneHeight);
    ctx.lineTo(width, rulerHeight + laneHeight);
    ctx.stroke();

    // BPM bar & beat grid
    const secondsPerBeat = 60 / Math.max(40, bpm);
    const secondsPerBar = secondsPerBeat * 4;
    const totalBars = Math.ceil(duration / secondsPerBar);

    ctx.font = '500 10px "JetBrains Mono", monospace';
    ctx.textBaseline = 'middle';

    for (let bar = 0; bar <= totalBars; bar++) {
      const barTime = bar * secondsPerBar;
      const x = (barTime / duration) * width;
      if (x > width + 1) break;

      // Bar vertical line
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.11)';
      ctx.beginPath();
      ctx.moveTo(x, rulerHeight);
      ctx.lineTo(x, height);
      ctx.stroke();

      // Bar number label
      if (x < width - 16) {
        ctx.fillStyle = '#9ca3af';
        ctx.fillText(`${bar + 1}`, x + 4, rulerHeight / 2);
      }

      // Subtle beat subdivisions
      for (let beat = 1; beat < 4; beat++) {
        const bx = ((barTime + beat * secondsPerBeat) / duration) * width;
        if (bx > width) break;
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.035)';
        ctx.beginPath();
        ctx.moveTo(bx, rulerHeight);
        ctx.lineTo(bx, height);
        ctx.stroke();
      }
    }

    // Track 1: Beat Waveform (Amber)
    const beatCenterY = rulerHeight + laneHeight / 2;
    const beatMaxAmp = laneHeight * 0.42;
    const beatPeaks = beatPeaksRef.current;

    if (beatPeaks) {
      const barWidth = width / beatPeaks.length;
      ctx.fillStyle = 'rgba(245, 158, 11, 0.65)';
      for (let i = 0; i < beatPeaks.length; i++) {
        const amp = Math.max(1.2, beatPeaks[i] * beatMaxAmp);
        const x = i * barWidth;
        ctx.fillRect(x, beatCenterY - amp, Math.max(1, barWidth - 0.6), amp * 2);
      }
    }

    // Track 2: Vocal Waveform (Sky Blue, shifted by auto + manual offset)
    const vocalCenterY = rulerHeight + laneHeight + laneHeight / 2;
    const vocalMaxAmp = laneHeight * 0.42;
    const vocalPeaks = vocalPeaksRef.current;

    if (vocalTake && vocalPeaks && duration > 0) {
      const effectiveStartSec =
        vocalTake.recordedStartSec -
        vocalTake.autoOffsetMs / 1000 +
        manualOffsetMs / 1000;
      const startX = (effectiveStartSec / duration) * width;
      const takeWidth = (vocalTake.durationSec / duration) * width;

      // Subtle vocal clip container pill
      ctx.fillStyle = 'rgba(56, 189, 248, 0.12)';
      ctx.fillRect(startX, rulerHeight + laneHeight + 4, takeWidth, laneHeight - 8);

      const binW = takeWidth / vocalPeaks.length;
      ctx.fillStyle = '#38bdf8';
      for (let i = 0; i < vocalPeaks.length; i++) {
        const amp = Math.max(1.2, Math.min(1, vocalPeaks[i] * 1.35) * vocalMaxAmp);
        const x = startX + i * binW;
        if (x + binW < 0 || x > width) continue;
        ctx.fillRect(x, vocalCenterY - amp, Math.max(1, binW - 0.4), amp * 2);
      }
    } else {
      ctx.fillStyle = 'rgba(161, 161, 170, 0.45)';
      ctx.font = '500 11px Inter, sans-serif';
      ctx.fillText(
        isRecording ? '● ボーカル録音中...' : 'Main Vocal — 下の録音ボタンで収録',
        10,
        vocalCenterY
      );
    }

    // Playhead
    const playheadX = Math.max(0, Math.min(width, (currentTimeSec / duration) * width));
    ctx.strokeStyle = isRecording ? '#ef4444' : '#f4f4f5';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(playheadX, 0);
    ctx.lineTo(playheadX, height);
    ctx.stroke();

    // Playhead cap on ruler
    ctx.fillStyle = isRecording ? '#ef4444' : '#f4f4f5';
    ctx.beginPath();
    ctx.moveTo(playheadX - 5, 0);
    ctx.lineTo(playheadX + 5, 0);
    ctx.lineTo(playheadX, 8);
    ctx.closePath();
    ctx.fill();

    ctx.restore();
  }, [beatBuffer, vocalTake, bpm, currentTimeSec, manualOffsetMs, isRecording]);

  const handlePointer = (clientX: number) => {
    const container = containerRef.current;
    if (!container || !beatBuffer) return;
    const rect = container.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
    onSeek(ratio * beatBuffer.duration);
  };

  return (
    <div
      ref={containerRef}
      onClick={(e) => handlePointer(e.clientX)}
      className="relative w-full cursor-pointer overflow-hidden rounded-xl border border-zinc-800/90 bg-[#0e1116] select-none"
      aria-label="マルチトラック波形タイムライン（タップして再生位置を移動）"
    >
      <canvas ref={canvasRef} className="block w-full" />
      <div className="pointer-events-none absolute top-[28px] left-2 rounded bg-black/55 px-1.5 py-0.5 text-[10px] font-semibold tracking-wider text-amber-400">
        BEAT
      </div>
      <div className="pointer-events-none absolute top-[100px] left-2 rounded bg-black/55 px-1.5 py-0.5 text-[10px] font-semibold tracking-wider text-sky-400">
        MAIN VOCAL
      </div>
    </div>
  );
}
