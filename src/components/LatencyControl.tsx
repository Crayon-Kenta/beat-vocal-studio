import { RotateCcw, SlidersHorizontal } from 'lucide-react';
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
    <section className="rounded-xl border border-zinc-800/80 bg-[#14171c] p-3.5">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <SlidersHorizontal className="h-4 w-4 text-sky-400" />
          <h2 className="text-xs font-semibold tracking-wide text-zinc-200">
            タイミング微調整（レイテンシ補正）
          </h2>
        </div>
        <span className="font-mono-tabular text-xs font-semibold text-sky-300">
          {formattedManual}
        </span>
      </div>

      <p className="mt-1 text-[11px] text-zinc-400">
        自動補正:{' '}
        <span className="font-mono-tabular text-zinc-300">
          -{latencyInfo.autoOffsetMs}ms
        </span>
        （base {latencyInfo.baseLatencyMs}ms / out {latencyInfo.outputLatencyMs}ms）
      </p>

      <div className="mt-3 flex items-center gap-2">
        <span className="font-mono-tabular text-[10px] text-zinc-500">-200</span>
        <input
          id="latency-offset-slider"
          type="range"
          min={-200}
          max={200}
          step={1}
          value={manualOffsetMs}
          onChange={(e) => onChangeOffset(Number(e.target.value))}
          aria-label="ボーカルのタイミング微調整（ミリ秒）"
          className="studio-slider sky w-full"
        />
        <span className="font-mono-tabular text-[10px] text-zinc-500">+200</span>
      </div>

      <div className="mt-2.5 flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => onChangeOffset(clamp(manualOffsetMs - 10))}
            className="rounded-md bg-zinc-800/90 px-2 py-1 font-mono-tabular text-[11px] text-zinc-300 transition hover:bg-zinc-700"
          >
            -10ms
          </button>
          <button
            type="button"
            onClick={() => onChangeOffset(clamp(manualOffsetMs - 5))}
            className="rounded-md bg-zinc-800/90 px-2 py-1 font-mono-tabular text-[11px] text-zinc-300 transition hover:bg-zinc-700"
          >
            -5ms
          </button>
          <button
            type="button"
            onClick={() => onChangeOffset(clamp(manualOffsetMs + 5))}
            className="rounded-md bg-zinc-800/90 px-2 py-1 font-mono-tabular text-[11px] text-zinc-300 transition hover:bg-zinc-700"
          >
            +5ms
          </button>
          <button
            type="button"
            onClick={() => onChangeOffset(clamp(manualOffsetMs + 10))}
            className="rounded-md bg-zinc-800/90 px-2 py-1 font-mono-tabular text-[11px] text-zinc-300 transition hover:bg-zinc-700"
          >
            +10ms
          </button>
        </div>

        <button
          type="button"
          onClick={() => onChangeOffset(0)}
          disabled={manualOffsetMs === 0}
          className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] text-zinc-400 transition hover:bg-zinc-800 hover:text-zinc-200 disabled:opacity-40"
        >
          <RotateCcw className="h-3 w-3" />
          0ms
        </button>
      </div>
    </section>
  );
}
