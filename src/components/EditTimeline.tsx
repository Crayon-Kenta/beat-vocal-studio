import { useEffect, useRef } from 'react';
import { Trash2 } from 'lucide-react';
import type { MixSettings, VocalTake } from '../audio/types';

interface EditTimelineProps {
  beatBuffer: AudioBuffer | null;
  vocalTake: VocalTake | null;
  bpm: number;
  currentTimeSec: number;
  mix: MixSettings;
  micArmed: boolean;
  isRecording: boolean;
  onSeek: (timeSec: number) => void;
  onArmMic: () => void;
  onChangeMix: (updater: (prev: MixSettings) => MixSettings) => void;
  onClearVocal: () => void;
}

/**
 * Pro Tools Edit-window inspired multi-track timeline:
 * Left side: compact track headers (color strip, track #, R/S/M buttons, fader)
 * Right side: Canvas 2D bar/beat ruler + dual-lane waveform + seekable playhead
 */
export function EditTimeline({
  beatBuffer,
  vocalTake,
  bpm,
  currentTimeSec,
  mix,
  micArmed,
  isRecording,
  onSeek,
  onArmMic,
  onChangeMix,
  onClearVocal,
}: EditTimelineProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const waveContainerRef = useRef<HTMLDivElement | null>(null);

  const beatPeaksRef = useRef<Float32Array | null>(null);
  const vocalPeaksRef = useRef<Float32Array | null>(null);

  useEffect(() => {
    if (!beatBuffer) {
      beatPeaksRef.current = null;
      return;
    }
    const numBins = 320;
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
    const numBins = 280;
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
    const container = waveContainerRef.current;
    if (!canvas || !container) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const width = container.clientWidth;
    const rulerHeight = 22;
    const laneHeight = 76;
    const height = rulerHeight + laneHeight * 2;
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

    const duration = beatBuffer?.duration ?? 16;

    // Ruler
    ctx.fillStyle = '#181c22';
    ctx.fillRect(0, 0, width, rulerHeight);

    // Beat lane tinted dark amber background (Pro Tools clip region look)
    ctx.fillStyle = mix.beatMuted || mix.vocalSolo ? '#15181d' : '#251e13';
    ctx.fillRect(0, rulerHeight, width, laneHeight);

    // Vocal lane dark slate background
    ctx.fillStyle = '#13171d';
    ctx.fillRect(0, rulerHeight + laneHeight, width, laneHeight);

    // Center zero-lines
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.06)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, rulerHeight + laneHeight / 2);
    ctx.lineTo(width, rulerHeight + laneHeight / 2);
    ctx.moveTo(0, rulerHeight + laneHeight + laneHeight / 2);
    ctx.lineTo(width, rulerHeight + laneHeight + laneHeight / 2);
    ctx.stroke();

    // Horizontal dividers
    ctx.strokeStyle = '#2d323b';
    ctx.beginPath();
    ctx.moveTo(0, rulerHeight);
    ctx.lineTo(width, rulerHeight);
    ctx.moveTo(0, rulerHeight + laneHeight);
    ctx.lineTo(width, rulerHeight + laneHeight);
    ctx.stroke();

    // Bar & beat grid
    const secondsPerBeat = 60 / Math.max(40, bpm);
    const secondsPerBar = secondsPerBeat * 4;
    const totalBars = Math.ceil(duration / secondsPerBar);

    ctx.font = '500 10px "JetBrains Mono", monospace';
    ctx.textBaseline = 'middle';

    for (let bar = 0; bar <= totalBars; bar++) {
      const barTime = bar * secondsPerBar;
      const x = (barTime / duration) * width;
      if (x > width + 1) break;

      ctx.strokeStyle = 'rgba(255, 255, 255, 0.1)';
      ctx.beginPath();
      ctx.moveTo(x, rulerHeight);
      ctx.lineTo(x, height);
      ctx.stroke();

      // Tick mark on ruler
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.28)';
      ctx.beginPath();
      ctx.moveTo(x, rulerHeight - 6);
      ctx.lineTo(x, rulerHeight);
      ctx.stroke();

      if (x < width - 14) {
        ctx.fillStyle = '#9aa3b2';
        ctx.fillText(`${bar + 1}`, x + 4, rulerHeight / 2 - 1);
      }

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

    // Track 1: Beat Waveform
    const beatCenterY = rulerHeight + laneHeight / 2;
    const beatMaxAmp = laneHeight * 0.42;
    const beatPeaks = beatPeaksRef.current;

    if (beatPeaks) {
      const barW = width / beatPeaks.length;
      ctx.fillStyle = mix.beatMuted || mix.vocalSolo ? 'rgba(148, 163, 184, 0.25)' : '#d99b26';
      for (let i = 0; i < beatPeaks.length; i++) {
        const amp = Math.max(1.2, beatPeaks[i] * beatMaxAmp);
        ctx.fillRect(i * barW, beatCenterY - amp, Math.max(1, barW - 0.5), amp * 2);
      }
    }

    // Track 2: Main Vocal Waveform
    const vocalCenterY = rulerHeight + laneHeight + laneHeight / 2;
    const vocalMaxAmp = laneHeight * 0.42;
    const vocalPeaks = vocalPeaksRef.current;

    if (vocalTake && vocalPeaks && duration > 0) {
      const effectiveStartSec =
        vocalTake.recordedStartSec -
        vocalTake.autoOffsetMs / 1000 +
        mix.manualOffsetMs / 1000;
      const startX = (effectiveStartSec / duration) * width;
      const takeWidth = (vocalTake.durationSec / duration) * width;

      // Pro Tools blue clip box
      ctx.fillStyle = mix.vocalMuted ? 'rgba(100, 116, 139, 0.14)' : 'rgba(79, 163, 209, 0.16)';
      ctx.fillRect(startX, rulerHeight + laneHeight + 2, takeWidth, laneHeight - 4);
      ctx.strokeStyle = mix.vocalMuted ? 'rgba(148, 163, 184, 0.25)' : 'rgba(79, 163, 209, 0.5)';
      ctx.strokeRect(startX, rulerHeight + laneHeight + 2, takeWidth, laneHeight - 4);

      const binW = takeWidth / vocalPeaks.length;
      ctx.fillStyle = mix.vocalMuted ? 'rgba(148, 163, 184, 0.35)' : '#63b8e6';
      for (let i = 0; i < vocalPeaks.length; i++) {
        const amp = Math.max(1.2, Math.min(1, vocalPeaks[i] * 1.35) * vocalMaxAmp);
        const x = startX + i * binW;
        if (x + binW < 0 || x > width) continue;
        ctx.fillRect(x, vocalCenterY - amp, Math.max(1, binW - 0.35), amp * 2);
      }
    } else {
      ctx.fillStyle = isRecording ? '#ef4444' : 'rgba(154, 163, 178, 0.5)';
      ctx.font = '500 11px Inter, sans-serif';
      ctx.fillText(
        isRecording ? '● RECORDING VOCAL...' : 'RECボタンでボーカルを録音',
        10,
        vocalCenterY
      );
    }

    // Playhead cursor
    const playheadX = Math.max(0, Math.min(width, (currentTimeSec / duration) * width));
    ctx.strokeStyle = isRecording ? '#ef4444' : '#e4e7ec';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(playheadX, 0);
    ctx.lineTo(playheadX, height);
    ctx.stroke();

    ctx.fillStyle = isRecording ? '#ef4444' : '#cbd5e1';
    ctx.beginPath();
    ctx.moveTo(playheadX - 4.5, 0);
    ctx.lineTo(playheadX + 4.5, 0);
    ctx.lineTo(playheadX, 7);
    ctx.closePath();
    ctx.fill();

    ctx.restore();
  }, [beatBuffer, vocalTake, bpm, currentTimeSec, mix, isRecording]);

  const handlePointer = (clientX: number) => {
    const container = waveContainerRef.current;
    if (!container || !beatBuffer) return;
    const rect = container.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
    onSeek(ratio * beatBuffer.duration);
  };

  return (
    <section className="overflow-hidden rounded-lg border border-[#2d323b] bg-[#1c2026]">
      <div className="grid grid-cols-[124px_1fr] sm:grid-cols-[152px_1fr]">
        {/* Left Column: Pro Tools Track Headers */}
        <div className="border-r border-[#2d323b] bg-[#21252d]">
          {/* Ruler Header Corner */}
          <div className="flex h-[22px] items-center justify-between border-b border-[#2d323b] bg-[#181c22] px-2 text-[9px] font-semibold tracking-wider text-zinc-400">
            <span>TRACKS</span>
            <span>BARS</span>
          </div>

          {/* Track 1 Header: BEAT */}
          <div className="relative flex h-[76px] flex-col justify-between border-b border-[#2d323b] py-2 pl-3 pr-2">
            <span className="absolute inset-y-0 left-0 w-1.5 bg-[#d99b26]" />
            <div className="flex items-center justify-between gap-1">
              <div className="min-w-0">
                <div className="truncate text-[11px] font-bold tracking-wide text-zinc-100">
                  1. BEAT
                </div>
                <div className="text-[9px] text-zinc-400">ビート</div>
              </div>
              <button
                id="beat-mute-btn"
                type="button"
                onClick={() => onChangeMix((p) => ({ ...p, beatMuted: !p.beatMuted }))}
                className={`h-5 w-6 rounded text-[10px] font-bold transition ${
                  mix.beatMuted
                    ? 'border border-amber-400/70 bg-amber-500 text-zinc-950'
                    : 'border border-[#3b424e] bg-[#2a2f38] text-zinc-300 hover:bg-[#353b46]'
                }`}
              >
                M
              </button>
            </div>
            <div className="flex items-center gap-1.5">
              <input
                id="beat-volume-slider"
                type="range"
                min={0}
                max={1.2}
                step={0.01}
                value={mix.beatVolume}
                onChange={(e) => onChangeMix((p) => ({ ...p, beatVolume: Number(e.target.value) }))}
                aria-label="ビート音量"
                className="daw-fader w-full"
              />
              <span className="w-7 text-right font-mono-tabular text-[9px] text-zinc-400">
                {Math.round(mix.beatVolume * 100)}
              </span>
            </div>
          </div>

          {/* Track 2 Header: MAIN VOCAL */}
          <div className="relative flex h-[76px] flex-col justify-between overflow-hidden py-1.5 pl-3 pr-2">
            <span className="absolute inset-y-0 left-0 w-1.5 bg-[#4fa3d1]" />
            <div className="flex items-center justify-between gap-1">
              <div className="truncate text-[11px] font-bold tracking-wide text-zinc-100">
                2. VOCAL
              </div>
              {vocalTake && (
                <button
                  id="vocal-clear-btn"
                  type="button"
                  onClick={onClearVocal}
                  aria-label="録音テイクを削除"
                  className="rounded p-0.5 text-zinc-400 transition hover:bg-red-500/20 hover:text-red-300"
                >
                  <Trash2 className="h-3 w-3" />
                </button>
              )}
            </div>

            <div className="flex items-center gap-1">
              <button
                id="arm-mic-btn"
                type="button"
                onClick={onArmMic}
                title="マイク録音待機 / レベルチェック"
                className={`h-4.5 w-6 rounded text-[9px] font-bold transition ${
                  micArmed || isRecording
                    ? 'border border-red-400/80 bg-red-600 text-white'
                    : 'border border-[#3b424e] bg-[#2a2f38] text-zinc-300 hover:bg-[#353b46]'
                }`}
              >
                R
              </button>
              <button
                id="vocal-solo-btn"
                type="button"
                onClick={() => onChangeMix((p) => ({ ...p, vocalSolo: !p.vocalSolo }))}
                className={`h-4.5 w-6 rounded text-[9px] font-bold transition ${
                  mix.vocalSolo
                    ? 'border border-amber-300/80 bg-amber-400 text-zinc-950'
                    : 'border border-[#3b424e] bg-[#2a2f38] text-zinc-300 hover:bg-[#353b46]'
                }`}
              >
                S
              </button>
              <button
                id="vocal-mute-btn"
                type="button"
                onClick={() => onChangeMix((p) => ({ ...p, vocalMuted: !p.vocalMuted }))}
                className={`h-4.5 w-6 rounded text-[9px] font-bold transition ${
                  mix.vocalMuted
                    ? 'border border-sky-400/70 bg-sky-500 text-zinc-950'
                    : 'border border-[#3b424e] bg-[#2a2f38] text-zinc-300 hover:bg-[#353b46]'
                }`}
              >
                M
              </button>
            </div>

            <div className="flex items-center gap-1.5">
              <input
                id="vocal-volume-slider"
                type="range"
                min={0}
                max={1.5}
                step={0.01}
                value={mix.vocalVolume}
                onChange={(e) => onChangeMix((p) => ({ ...p, vocalVolume: Number(e.target.value) }))}
                aria-label="ボーカル音量"
                className="daw-fader w-full"
              />
              <span className="w-7 text-right font-mono-tabular text-[9px] text-zinc-400">
                {Math.round(mix.vocalVolume * 100)}
              </span>
            </div>
          </div>
        </div>

        {/* Right Column: Canvas 2D Waveform & Bar Ruler */}
        <div
          ref={waveContainerRef}
          onClick={(e) => handlePointer(e.clientX)}
          className="cursor-pointer select-none overflow-hidden"
          aria-label="マルチトラック波形タイムライン（タップして再生位置を移動）"
        >
          <canvas ref={canvasRef} className="block w-full" />
        </div>
      </div>
    </section>
  );
}
