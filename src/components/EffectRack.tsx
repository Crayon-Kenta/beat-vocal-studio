import { Lock, Sparkles } from 'lucide-react';
import { VOCAL_PRESETS, type VocalPresetId } from '../audio/types';
import { LOCKED_PRO_FEATURES, type LockedProFeature } from '../config/ctaConfig';

interface EffectRackProps {
  preset: VocalPresetId;
  amount: number;
  onSelectPreset: (preset: VocalPresetId) => void;
  onChangeAmount: (amount: number) => void;
  onOpenProFeature: (feature: LockedProFeature) => void;
}

export function EffectRack({
  preset,
  amount,
  onSelectPreset,
  onChangeAmount,
  onOpenProFeature,
}: EffectRackProps) {
  const activeMeta = VOCAL_PRESETS.find((p) => p.id === preset) ?? VOCAL_PRESETS[0];

  return (
    <section className="rounded-xl border border-zinc-800/80 bg-[#14171c] p-3.5">
      <div className="flex flex-col gap-1">
        <div className="flex items-center gap-2">
          <Sparkles className="h-4 w-4 shrink-0 text-amber-400" />
          <h2 className="text-xs font-semibold tracking-wide text-zinc-200">
            ボーカルエフェクト（非破壊）
          </h2>
        </div>
        <span className="text-[11px] text-zinc-400">{activeMeta.description}</span>
      </div>

      {/* Phase 1 Presets */}
      <div className="mt-3 grid grid-cols-3 gap-2">
        {VOCAL_PRESETS.map((item) => {
          const isActive = item.id === preset;
          return (
            <button
              key={item.id}
              id={`preset-btn-${item.id}`}
              type="button"
              onClick={() => onSelectPreset(item.id)}
              className={`flex flex-col items-start rounded-xl border px-3 py-2.5 text-left transition ${
                isActive
                  ? 'border-amber-500/60 bg-amber-500/12 text-amber-100'
                  : 'border-zinc-800 bg-[#0e1116] text-zinc-300 hover:border-zinc-700 hover:bg-zinc-900'
              }`}
            >
              <span className="font-mono-tabular text-[10px] tracking-wider text-zinc-400">
                {item.tag}
              </span>
              <span className="mt-0.5 text-sm font-semibold">{item.name}</span>
            </button>
          );
        })}
      </div>

      {/* Amount Macro Slider */}
      <div className="mt-3.5 rounded-lg bg-[#0e1116] px-3 py-2.5">
        <div className="flex items-center justify-between text-xs">
          <span className="font-medium text-zinc-300">エフェクトの強さ（Amount）</span>
          <span className="font-mono-tabular font-semibold text-amber-300">
            {preset === 'raw' ? 'OFF' : `${amount}%`}
          </span>
        </div>
        <input
          id="fx-amount-slider"
          type="range"
          min={0}
          max={100}
          step={1}
          value={preset === 'raw' ? 0 : amount}
          disabled={preset === 'raw'}
          onChange={(e) => onChangeAmount(Number(e.target.value))}
          aria-label="エフェクトの強さ"
          className="studio-slider amber mt-2 w-full disabled:opacity-35"
        />
      </div>

      {/* Locked Pro Features (CTA Entry Points) */}
      <div className="mt-4 border-t border-zinc-800/80 pt-3">
        <div className="mb-2 flex items-center justify-between">
          <span className="text-[11px] font-medium tracking-wide text-zinc-400">
            PRO STUDIO FINISH（エンジニア仕上げ）
          </span>
        </div>
        <div className="space-y-1.5">
          {LOCKED_PRO_FEATURES.map((feat) => (
            <button
              key={feat.id}
              id={`pro-feature-${feat.id}`}
              type="button"
              onClick={() => onOpenProFeature(feat)}
              className="flex w-full items-center justify-between gap-3 rounded-lg border border-zinc-800/80 bg-[#0e1116] px-3 py-2 text-left transition hover:border-amber-500/40 hover:bg-zinc-900/90"
            >
              <div className="min-w-0">
                <p className="truncate text-xs font-semibold text-zinc-200">{feat.name}</p>
                <p className="truncate text-[11px] text-zinc-500">{feat.subtitle}</p>
              </div>
              <span className="inline-flex shrink-0 items-center gap-1 rounded-md bg-zinc-800 px-2 py-1 text-[10px] font-semibold text-amber-300">
                <Lock className="h-3 w-3" />
                PRO
              </span>
            </button>
          ))}
        </div>
      </div>
    </section>
  );
}
