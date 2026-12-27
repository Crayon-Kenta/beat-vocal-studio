import { Mic, MicOff } from 'lucide-react';
import type { MeterData } from '../audio/types';

interface InputMeterProps {
  micArmed: boolean;
  meter: MeterData;
  onArmMic: () => void;
}

export function InputMeter({ micArmed, meter, onArmMic }: InputMeterProps) {
  // Convert linear peak (0..1) into perceptual percentage for LED bar
  const db = meter.peak > 0.0001 ? 20 * Math.log10(meter.peak) : -60;
  const normalized = Math.max(0, Math.min(100, ((db + 54) / 54) * 100));
  const segments = 18;
  const activeSegments = micArmed ? Math.round((normalized / 100) * segments) : 0;

  return (
    <div className="rounded-xl border border-zinc-800/80 bg-[#14171c] p-3">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="text-xs font-medium text-zinc-300">マイク入力レベル</span>
          {micArmed ? (
            <span className="font-mono-tabular text-[11px] text-zinc-400">
              {db <= -55 ? '-∞ dB' : `${db.toFixed(1)} dB`}
            </span>
          ) : (
            <span className="text-[11px] text-zinc-500">待機中</span>
          )}
        </div>

        <div className="flex items-center gap-2">
          {micArmed && meter.clipped && (
            <span className="rounded bg-red-500/20 px-1.5 py-0.5 font-mono-tabular text-[10px] font-bold text-red-400">
              CLIP
            </span>
          )}
          <button
            id="arm-mic-btn"
            type="button"
            onClick={onArmMic}
            className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-medium transition ${
              micArmed
                ? 'bg-emerald-500/15 text-emerald-300'
                : 'bg-zinc-800 text-zinc-200 hover:bg-zinc-700'
            }`}
          >
            {micArmed ? <Mic className="h-3.5 w-3.5" /> : <MicOff className="h-3.5 w-3.5" />}
            {micArmed ? 'マイク準備OK' : 'マイクテスト'}
          </button>
        </div>
      </div>

      <div className="mt-2.5 flex items-center gap-1" aria-hidden="true">
        {Array.from({ length: segments }).map((_, idx) => {
          const isLit = idx < activeSegments;
          const color =
            idx >= segments - 2
              ? isLit
                ? 'bg-red-500'
                : 'bg-zinc-800/80'
              : idx >= segments - 5
                ? isLit
                  ? 'bg-amber-400'
                  : 'bg-zinc-800/80'
                : isLit
                  ? 'bg-emerald-400'
                  : 'bg-zinc-800/80';

          return <div key={idx} className={`h-2 flex-1 rounded-xs transition-colors ${color}`} />;
        })}
      </div>
    </div>
  );
}
