import { Circle, Headphones, Play, SkipBack, Square } from 'lucide-react';
import type { TransportState } from '../audio/types';

interface TransportBarProps {
  transport: TransportState;
  disabled: boolean;
  onRewind: () => void;
  onPlay: () => void;
  onStop: () => void;
  onToggleRecord: () => void;
  onOpenEarphoneGuide: () => void;
}

export function TransportBar({
  transport,
  disabled,
  onRewind,
  onPlay,
  onStop,
  onToggleRecord,
  onOpenEarphoneGuide,
}: TransportBarProps) {
  const isPlaying = transport === 'playing';
  const isRecording = transport === 'recording';

  return (
    <footer className="fixed inset-x-0 bottom-0 z-40 border-t border-[#2d323b] bg-[#181b21]/95 backdrop-blur-md pb-[env(safe-area-inset-bottom)]">
      <div className="mx-auto flex max-w-2xl items-center justify-between gap-2 px-3 py-2.5">
        {/* Pro Tools Metallic Square-Rounded Transport Cluster */}
        <div className="flex items-center gap-2">
          <button
            id="transport-rewind-btn"
            type="button"
            onClick={onRewind}
            disabled={disabled}
            aria-label="先頭に戻る"
            className="daw-btn flex h-10 w-11 items-center justify-center rounded-md text-zinc-200 disabled:opacity-40"
          >
            <SkipBack className="h-4 w-4" />
          </button>

          <button
            id="transport-play-btn"
            type="button"
            onClick={isPlaying ? onStop : onPlay}
            disabled={disabled || isRecording}
            aria-label={isPlaying ? '停止' : '再生'}
            className={`flex h-10 w-12 items-center justify-center rounded-md transition disabled:opacity-40 ${
              isPlaying
                ? 'border border-emerald-400/70 bg-emerald-600/80 text-white'
                : 'daw-btn text-zinc-100'
            }`}
          >
            <Play className="ml-0.5 h-4 w-4 fill-current" />
          </button>

          <button
            id="transport-stop-btn"
            type="button"
            onClick={onStop}
            disabled={disabled || transport === 'stopped'}
            aria-label="停止"
            className="daw-btn flex h-10 w-11 items-center justify-center rounded-md text-zinc-200 disabled:opacity-40"
          >
            <Square className="h-3.5 w-3.5 fill-current" />
          </button>

          <button
            id="transport-record-btn"
            type="button"
            onClick={onToggleRecord}
            disabled={disabled}
            aria-label={isRecording ? '録音停止' : '録音開始'}
            className={`flex h-10 items-center gap-1.5 rounded-md px-4 text-xs font-bold tracking-wider transition disabled:opacity-40 ${
              isRecording
                ? 'border border-red-400 bg-red-600 text-white shadow-[0_0_16px_rgba(220,38,38,0.55)]'
                : 'border border-red-700/80 bg-[#7f1d1d] text-red-100 hover:bg-[#991b1b]'
            }`}
          >
            <Circle className="h-3 w-3 fill-current" />
            <span>{isRecording ? 'REC中' : 'REC'}</span>
          </button>
        </div>

        {/* Utility Right Cluster */}
        <button
          type="button"
          onClick={onOpenEarphoneGuide}
          aria-label="イヤホンガイドを表示"
          className="daw-btn flex h-10 items-center gap-1.5 rounded-md px-3 text-[11px] font-medium text-zinc-300"
        >
          <Headphones className="h-4 w-4" />
          <span className="hidden sm:inline">GUIDE</span>
        </button>
      </div>
    </footer>
  );
}
