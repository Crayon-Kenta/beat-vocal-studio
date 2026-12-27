import type { MeterData } from '../audio/types';

interface InputMeterProps {
  micArmed: boolean;
  meter: MeterData;
  onArmMic: () => void;
}

export function InputMeter({ micArmed, meter, onArmMic }: InputMeterProps) {
  const db = meter.peak > 0.0001 ? 20 * Math.log10(meter.peak) : -60;
  const normalized = Math.max(0, Math.min(100, ((db + 60) / 60) * 100));
  const segments = 24;
  const activeSegments = micArmed ? Math.round((normalized / 100) * segments) : 0;

  return (
    <div className="rounded-lg border border-[#2d323b] bg-[#1c2026] p-2.5">
      <div className="flex items-center justify-between gap-2">
        <span className="text-[10px] font-bold tracking-wider text-zinc-300">
          INPUT METER <span className="font-normal text-zinc-500">/ マイク入力</span>
        </span>
        <div className="flex items-center gap-1.5">
          {micArmed && meter.clipped && (
            <span className="rounded bg-red-600 px-1.5 py-0.5 font-mono-tabular text-[9px] font-bold text-white">
              CLIP
            </span>
          )}
          <button
            type="button"
            onClick={onArmMic}
            className={`rounded px-1.5 py-0.5 text-[10px] font-semibold transition ${
              micArmed
                ? 'bg-emerald-500/20 text-emerald-300'
                : 'border border-[#3b424e] bg-[#2a2f38] text-zinc-300 hover:bg-[#353b46]'
            }`}
          >
            {micArmed ? (db <= -58 ? '-∞ dB' : `${db.toFixed(0)} dB`) : 'マイクON'}
          </button>
        </div>
      </div>

      {/* Pro Tools style segmented LED meter */}
      <div className="mt-2 flex items-center gap-[2px] rounded bg-[#0d1014] p-1 border border-[#282d36]">
        {Array.from({ length: segments }).map((_, idx) => {
          const isLit = idx < activeSegments;
          const color =
            idx >= segments - 3
              ? isLit
                ? 'bg-red-500'
                : 'bg-[#2a1a1d]'
              : idx >= segments - 7
                ? isLit
                  ? 'bg-amber-400'
                  : 'bg-[#2b2517]'
                : isLit
                  ? 'bg-emerald-400'
                  : 'bg-[#17281e]';
          return <div key={idx} className={`h-2.5 flex-1 rounded-[1px] ${color}`} />;
        })}
      </div>

      <div className="mt-1 flex justify-between font-mono-tabular text-[9px] text-zinc-500">
        <span>-60</span>
        <span>-40</span>
        <span>-20</span>
        <span>-10</span>
        <span>0</span>
      </div>
    </div>
  );
}
