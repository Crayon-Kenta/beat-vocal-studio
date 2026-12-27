import { Circle, Play, SkipBack, Square } from 'lucide-react';
import type { TransportState } from '../audio/types';

interface TransportBarProps {
  transport: TransportState;
  currentTimeSec: number;
  durationSec: number;
  bpm: number;
  disabled: boolean;
  onRewind: () => void;
  onTogglePlay: () => void;
  onToggleRecord: () => void;
}

function formatBarBeat(sec: number, bpm: number): string {
  const beatsTotal = (sec * Math.max(40, bpm)) / 60;
  const bar = Math.floor(beatsTotal / 4) + 1;
  const beat = Math.floor(beatsTotal % 4) + 1;
  const sub = Math.floor((beatsTotal % 1) * 4) + 1;
  return `${String(bar).padStart(2, '0')}.${beat}.${sub}`;
}

function formatTime(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  const tenth = Math.floor((sec % 1) * 10);
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}.${tenth}`;
}

export function TransportBar({
  transport,
  currentTimeSec,
  durationSec,
  bpm,
  disabled,
  onRewind,
  onTogglePlay,
  onToggleRecord,
}: TransportBarProps) {
  const isPlaying = transport === 'playing';
  const isRecording = transport === 'recording';

  return (
    <footer className="fixed inset-x-0 bottom-0 z-40 border-t border-zinc-800/90 bg-[#0d1015]/95 backdrop-blur-md pb-[env(safe-area-inset-bottom)]">
      <div className="mx-auto flex max-w-2xl items-center justify-between gap-3 px-4 py-3">
        {/* Bar.Beat & Time Readout */}
        <div className="min-w-[92px]">
          <div className="font-mono-tabular text-sm font-semibold text-zinc-100">
            {formatBarBeat(currentTimeSec, bpm)}
          </div>
          <div className="font-mono-tabular text-[11px] text-zinc-400">
            {formatTime(currentTimeSec)} / {formatTime(durationSec)}
          </div>
        </div>

        {/* Thumb-friendly Transport Controls */}
        <div className="flex items-center gap-2.5">
          <button
            id="transport-rewind-btn"
            type="button"
            onClick={onRewind}
            disabled={disabled}
            aria-label="先頭に戻る"
            className="flex h-11 w-11 items-center justify-center rounded-full border border-zinc-700/80 bg-zinc-900 text-zinc-200 transition hover:bg-zinc-800 active:scale-95 disabled:opacity-40"
          >
            <SkipBack className="h-4 w-4" />
          </button>

          <button
            id="transport-play-btn"
            type="button"
            onClick={onTogglePlay}
            disabled={disabled || isRecording}
            aria-label={isPlaying ? '停止' : '再生'}
            className={`flex h-12 w-12 items-center justify-center rounded-full border transition active:scale-95 disabled:opacity-40 ${
              isPlaying
                ? 'border-amber-400/70 bg-amber-500 text-zinc-950'
                : 'border-zinc-700 bg-zinc-800 text-zinc-100 hover:bg-zinc-700'
            }`}
          >
            {isPlaying ? (
              <Square className="h-4 w-4 fill-current" />
            ) : (
              <Play className="ml-0.5 h-5 w-5 fill-current" />
            )}
          </button>

          <button
            id="transport-record-btn"
            type="button"
            onClick={onToggleRecord}
            disabled={disabled}
            aria-label={isRecording ? '録音停止' : '録音開始'}
            className={`flex h-12 items-center gap-2 rounded-full px-5 text-sm font-semibold transition active:scale-95 disabled:opacity-40 ${
              isRecording
                ? 'bg-red-600 text-white shadow-[0_0_20px_rgba(239,68,68,0.45)]'
                : 'border border-red-500/50 bg-red-600/90 text-white hover:bg-red-500'
            }`}
          >
            {isRecording ? (
              <>
                <Square className="h-3.5 w-3.5 fill-current" />
                <span>STOP</span>
              </>
            ) : (
              <>
                <Circle className="h-3.5 w-3.5 fill-current" />
                <span>REC</span>
              </>
            )}
          </button>
        </div>
      </div>
    </footer>
  );
}
