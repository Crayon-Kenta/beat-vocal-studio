import { RotateCcw } from 'lucide-react';
import type { LatencyInfo } from '../audio/types';

interface LatencyControlProps {
  latencyInfo: LatencyInfo;
  manualOffsetMs: number;
  onChangeOffset: (ms: number) => void;
}

export function LatencyControl({
  latencyInfo,
  manualOffsetMs,
  onChangeOffset,
}: LatencyControlProps) {
  const clamp = (v: number) => Math.max(-200, Math.min(200, Math.round(v)));
  const formattedManual =
    manualOffsetMs > 0 ? `+${manualOffsetMs}ms` : `${manualOffsetMs}ms`;

  return (
    <div className="rounded-lg border border-[#2d323b] bg-[#1c2026] p-2.5">
      <div className="flex items-center justify-between gap-2">
        <span className="text-[10px] font-bold tracking-wider text-zinc-300">
          TIMING OFFSET <span className="font-normal text-zinc-500">/ 遅延補正</span>
        </span>
        <span className="font-mono-tabular text-[11px] font-semibold text-sky-300">
          {formattedManual}
        </span>
      </div>

      <div className="mt-2 flex items-center gap-2">
        <input
          id="latency-offset-slider"
          type="range"
          min={-200}
          max={200}
          step={1}
          value={manualOffsetMs}
          onChange={(e) => onChangeOffset(Number(e.target.value))}
          aria-label="ボーカルのタイミング微調整（ミリ秒）"
          className="daw-fader w-full"
        />
      </div>

      <div className="mt-1.5 flex items-center justify-between gap-1">
        <span className="font-mono-tabular text-[9px] text-zinc-500">
          AUTO -{latencyInfo.autoOffsetMs}ms
        </span>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => onChangeOffset(clamp(manualOffsetMs - 5))}
            className="rounded border border-[#363d48] bg-[#252a33] px-1.5 py-0.5 font-mono-tabular text-[9px] text-zinc-300 hover:bg-[#313844]"
          >
            -5
          </button>
          <button
            type="button"
            onClick={() => onChangeOffset(clamp(manualOffsetMs + 5))}
            className="rounded border border-[#363d48] bg-[#252a33] px-1.5 py-0.5 font-mono-tabular text-[9px] text-zinc-300 hover:bg-[#313844]"
          >
            +5
          </button>
          <button
            type="button"
            onClick={() => onChangeOffset(0)}
            disabled={manualOffsetMs === 0}
            aria-label="0msにリセット"
            className="rounded border border-[#363d48] bg-[#252a33] p-0.5 text-zinc-400 hover:text-zinc-200 disabled:opacity-40"
          >
            <RotateCcw className="h-2.5 w-2.5" />
          </button>
        </div>
      </div>
    </div>
  );
}
