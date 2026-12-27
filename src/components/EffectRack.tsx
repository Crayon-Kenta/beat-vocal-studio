import { useState } from 'react';
import { ChevronDown, ChevronRight, Lock } from 'lucide-react';
import {
  VOCAL_PRESETS,
  type DelaySubdivision,
  type VocalFxConfig,
  type VocalPresetId,
} from '../audio/types';
import { LOCKED_PRO_FEATURES, type LockedProFeature } from '../config/ctaConfig';

interface EffectRackProps {
  preset: VocalPresetId;
  fx: VocalFxConfig;
  onSelectPreset: (presetId: Exclude<VocalPresetId, 'custom'>) => void;
  onChangeFx: (updater: (prev: VocalFxConfig) => VocalFxConfig) => void;
  onOpenProFeature: (feature: LockedProFeature) => void;
}

type InsertKey = 'gate' | 'hpf' | 'comp' | 'doubler' | 'delay' | 'reverb';

const DELAY_SUBDIVISIONS: DelaySubdivision[] = ['1/16', '1/8', '1/8D', '1/4'];

export function EffectRack({
  preset,
  fx,
  onSelectPreset,
  onChangeFx,
  onOpenProFeature,
}: EffectRackProps) {
  const [expanded, setExpanded] = useState<InsertKey | null>(null);

  const toggleExpand = (key: InsertKey) => {
    setExpanded((prev) => (prev === key ? null : key));
  };

  const activePresetMeta = VOCAL_PRESETS.find((p) => p.id === preset);

  return (
    <div className="space-y-3">
      {/* Section 1: VOCAL PRESETS */}
      <section className="rounded-lg border border-[#2d323b] bg-[#1c2026] p-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-[10px] font-bold tracking-wider text-zinc-300">
            VOCAL PRESETS <span className="font-normal text-zinc-500">/ ボーカルプリセット</span>
          </h2>
          <span className="truncate text-[10px] text-zinc-400">
            {preset === 'custom' ? 'カスタム設定' : activePresetMeta?.description}
          </span>
        </div>

        <div className="mt-2.5 grid grid-cols-2 gap-1.5 sm:grid-cols-4">
          {VOCAL_PRESETS.map((item) => {
            const isActive = item.id === preset;
            return (
              <button
                key={item.id}
                id={`preset-btn-${item.id}`}
                type="button"
                onClick={() => onSelectPreset(item.id)}
                className={`rounded-md px-2.5 py-2 text-xs font-semibold transition ${
                  isActive
                    ? 'border border-[#63b8e6]/80 bg-[#253240] text-sky-100 shadow-[inset_0_1px_0_rgba(255,255,255,0.12)]'
                    : 'daw-btn text-zinc-300'
                }`}
              >
                {item.name}
              </button>
            );
          })}
        </div>
      </section>

      {/* Section 2: INSERTS (Modular 6-Slot Pro Tools Style FX Rack) */}
      <section className="rounded-lg border border-[#2d323b] bg-[#1c2026] p-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-[10px] font-bold tracking-wider text-zinc-300">
            INSERTS A-F <span className="font-normal text-zinc-500">/ ボーカルエフェクト</span>
          </h2>
          <span className="text-[10px] text-zinc-500">LEDでON/OFF・右端で詳細</span>
        </div>

        <div className="mt-2.5 space-y-1.5">
          {/* Insert A: Noise Gate */}
          <InsertSlot
            id="insert-gate"
            label="Gate"
            enabled={fx.gate.enabled}
            readout={`${fx.gate.thresholdDb} dB`}
            expanded={expanded === 'gate'}
            onToggleEnabled={() =>
              onChangeFx((p) => ({ ...p, gate: { ...p.gate, enabled: !p.gate.enabled } }))
            }
            onToggleExpand={() => toggleExpand('gate')}
            slider={
              <input
                type="range"
                min={-60}
                max={-12}
                step={1}
                value={fx.gate.thresholdDb}
                disabled={!fx.gate.enabled}
                onChange={(e) =>
                  onChangeFx((p) => ({
                    ...p,
                    gate: { ...p.gate, thresholdDb: Number(e.target.value) },
                  }))
                }
                aria-label="Noise Gate Threshold"
                className="daw-fader w-full"
              />
            }
          >
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <DetailSlider
                label="Threshold"
                valueText={`${fx.gate.thresholdDb} dB`}
                min={-60}
                max={-12}
                step={1}
                value={fx.gate.thresholdDb}
                onChange={(v) =>
                  onChangeFx((p) => ({ ...p, gate: { ...p.gate, thresholdDb: v } }))
                }
              />
              <DetailSlider
                label="Release"
                valueText={`${fx.gate.releaseMs} ms`}
                min={30}
                max={300}
                step={5}
                value={fx.gate.releaseMs}
                onChange={(v) =>
                  onChangeFx((p) => ({ ...p, gate: { ...p.gate, releaseMs: v } }))
                }
              />
            </div>
          </InsertSlot>

          {/* Insert B: High-Pass Filter */}
          <InsertSlot
            id="insert-hpf"
            label="HPF"
            enabled={fx.hpf.enabled}
            readout={`${fx.hpf.frequencyHz} Hz`}
            expanded={expanded === 'hpf'}
            onToggleEnabled={() =>
              onChangeFx((p) => ({ ...p, hpf: { ...p.hpf, enabled: !p.hpf.enabled } }))
            }
            onToggleExpand={() => toggleExpand('hpf')}
            slider={
              <input
                type="range"
                min={40}
                max={250}
                step={5}
                value={fx.hpf.frequencyHz}
                disabled={!fx.hpf.enabled}
                onChange={(e) =>
                  onChangeFx((p) => ({
                    ...p,
                    hpf: { ...p.hpf, frequencyHz: Number(e.target.value) },
                  }))
                }
                aria-label="High-Pass Cutoff Frequency"
                className="daw-fader w-full"
              />
            }
          >
            <DetailSlider
              label="Low-Cut Frequency"
              valueText={`${fx.hpf.frequencyHz} Hz`}
              min={40}
              max={250}
              step={5}
              value={fx.hpf.frequencyHz}
              onChange={(v) =>
                onChangeFx((p) => ({ ...p, hpf: { ...p.hpf, frequencyHz: v } }))
              }
            />
          </InsertSlot>

          {/* Insert C: Compressor */}
          <InsertSlot
            id="insert-comp"
            label="Comp"
            enabled={fx.comp.enabled}
            readout={`${fx.comp.ratio.toFixed(1)}:1 / ${fx.comp.thresholdDb} dB`}
            expanded={expanded === 'comp'}
            onToggleEnabled={() =>
              onChangeFx((p) => ({ ...p, comp: { ...p.comp, enabled: !p.comp.enabled } }))
            }
            onToggleExpand={() => toggleExpand('comp')}
            slider={
              <input
                type="range"
                min={-36}
                max={-6}
                step={1}
                value={fx.comp.thresholdDb}
                disabled={!fx.comp.enabled}
                onChange={(e) =>
                  onChangeFx((p) => ({
                    ...p,
                    comp: { ...p.comp, thresholdDb: Number(e.target.value) },
                  }))
                }
                aria-label="Compressor Threshold"
                className="daw-fader w-full"
              />
            }
          >
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
              <DetailSlider
                label="Threshold"
                valueText={`${fx.comp.thresholdDb} dB`}
                min={-36}
                max={-6}
                step={1}
                value={fx.comp.thresholdDb}
                onChange={(v) =>
                  onChangeFx((p) => ({ ...p, comp: { ...p.comp, thresholdDb: v } }))
                }
              />
              <DetailSlider
                label="Ratio"
                valueText={`${fx.comp.ratio.toFixed(1)}:1`}
                min={1.5}
                max={10}
                step={0.5}
                value={fx.comp.ratio}
                onChange={(v) =>
                  onChangeFx((p) => ({ ...p, comp: { ...p.comp, ratio: v } }))
                }
              />
              <DetailSlider
                label="Presence (3.6kHz)"
                valueText={`+${fx.comp.presenceDb.toFixed(1)} dB`}
                min={0}
                max={6}
                step={0.2}
                value={fx.comp.presenceDb}
                onChange={(v) =>
                  onChangeFx((p) => ({ ...p, comp: { ...p.comp, presenceDb: v } }))
                }
              />
            </div>
          </InsertSlot>

          {/* Insert D: Doubler */}
          <InsertSlot
            id="insert-doubler"
            label="Doubler"
            enabled={fx.doubler.enabled}
            readout={`${fx.doubler.mix}%`}
            expanded={expanded === 'doubler'}
            onToggleEnabled={() =>
              onChangeFx((p) => ({
                ...p,
                doubler: { ...p.doubler, enabled: !p.doubler.enabled },
              }))
            }
            onToggleExpand={() => toggleExpand('doubler')}
            slider={
              <input
                type="range"
                min={0}
                max={100}
                step={1}
                value={fx.doubler.mix}
                disabled={!fx.doubler.enabled}
                onChange={(e) =>
                  onChangeFx((p) => ({
                    ...p,
                    doubler: { ...p.doubler, mix: Number(e.target.value) },
                  }))
                }
                aria-label="Doubler Mix"
                className="daw-fader w-full"
              />
            }
          >
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <DetailSlider
                label="Double Mix"
                valueText={`${fx.doubler.mix}%`}
                min={0}
                max={100}
                step={1}
                value={fx.doubler.mix}
                onChange={(v) =>
                  onChangeFx((p) => ({ ...p, doubler: { ...p.doubler, mix: v } }))
                }
              />
              <DetailSlider
                label="Stereo Width"
                valueText={`${fx.doubler.width}%`}
                min={15}
                max={100}
                step={1}
                value={fx.doubler.width}
                onChange={(v) =>
                  onChangeFx((p) => ({ ...p, doubler: { ...p.doubler, width: v } }))
                }
              />
            </div>
          </InsertSlot>

          {/* Insert E: BPM-Synced Delay */}
          <InsertSlot
            id="insert-delay"
            label="Delay"
            enabled={fx.delay.enabled}
            readout={`${fx.delay.subdivision} / ${fx.delay.mix}%`}
            expanded={expanded === 'delay'}
            onToggleEnabled={() =>
              onChangeFx((p) => ({ ...p, delay: { ...p.delay, enabled: !p.delay.enabled } }))
            }
            onToggleExpand={() => toggleExpand('delay')}
            slider={
              <input
                type="range"
                min={0}
                max={100}
                step={1}
                value={fx.delay.mix}
                disabled={!fx.delay.enabled}
                onChange={(e) =>
                  onChangeFx((p) => ({
                    ...p,
                    delay: { ...p.delay, mix: Number(e.target.value) },
                  }))
                }
                aria-label="Delay Mix"
                className="daw-fader w-full"
              />
            }
          >
            <div className="space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[10px] font-medium text-zinc-400">Sync Time</span>
                <div className="flex gap-1">
                  {DELAY_SUBDIVISIONS.map((sub) => (
                    <button
                      key={sub}
                      type="button"
                      onClick={() =>
                        onChangeFx((p) => ({ ...p, delay: { ...p.delay, subdivision: sub } }))
                      }
                      className={`rounded px-2 py-0.5 font-mono-tabular text-[10px] font-semibold transition ${
                        fx.delay.subdivision === sub
                          ? 'bg-sky-500/25 text-sky-200 border border-sky-400/60'
                          : 'border border-[#363d48] bg-[#252a33] text-zinc-400 hover:text-zinc-200'
                      }`}
                    >
                      {sub}
                    </button>
                  ))}
                </div>
              </div>
              <DetailSlider
                label="Feedback"
                valueText={`${fx.delay.feedback}%`}
                min={0}
                max={70}
                step={1}
                value={fx.delay.feedback}
                onChange={(v) =>
                  onChangeFx((p) => ({ ...p, delay: { ...p.delay, feedback: v } }))
                }
              />
            </div>
          </InsertSlot>

          {/* Insert F: Studio Reverb */}
          <InsertSlot
            id="insert-reverb"
            label="Reverb"
            enabled={fx.reverb.enabled}
            readout={`${fx.reverb.mix}% / ${fx.reverb.decaySec.toFixed(1)}s`}
            expanded={expanded === 'reverb'}
            onToggleEnabled={() =>
              onChangeFx((p) => ({
                ...p,
                reverb: { ...p.reverb, enabled: !p.reverb.enabled },
              }))
            }
            onToggleExpand={() => toggleExpand('reverb')}
            slider={
              <input
                type="range"
                min={0}
                max={100}
                step={1}
                value={fx.reverb.mix}
                disabled={!fx.reverb.enabled}
                onChange={(e) =>
                  onChangeFx((p) => ({
                    ...p,
                    reverb: { ...p.reverb, mix: Number(e.target.value) },
                  }))
                }
                aria-label="Reverb Mix"
                className="daw-fader w-full"
              />
            }
          >
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <DetailSlider
                label="Wet Mix"
                valueText={`${fx.reverb.mix}%`}
                min={0}
                max={100}
                step={1}
                value={fx.reverb.mix}
                onChange={(v) =>
                  onChangeFx((p) => ({ ...p, reverb: { ...p.reverb, mix: v } }))
                }
              />
              <DetailSlider
                label="Decay Time"
                valueText={`${fx.reverb.decaySec.toFixed(1)} s`}
                min={0.6}
                max={3.0}
                step={0.1}
                value={fx.reverb.decaySec}
                onChange={(v) =>
                  onChangeFx((p) => ({ ...p, reverb: { ...p.reverb, decaySec: v } }))
                }
              />
            </div>
          </InsertSlot>

          {/* Locked Pro Slots */}
          <div className="pt-1.5 space-y-1">
            {LOCKED_PRO_FEATURES.map((feat) => (
              <button
                key={feat.id}
                id={`pro-feature-${feat.id}`}
                type="button"
                onClick={() => onOpenProFeature(feat)}
                className="flex w-full items-center justify-between gap-2 rounded-md border border-[#2a2f38] bg-[#14171c] px-2.5 py-2 text-left transition hover:border-amber-500/40 hover:bg-[#1a1e25]"
              >
                <div className="flex min-w-0 items-center gap-2">
                  <Lock className="h-3.5 w-3.5 shrink-0 text-zinc-500" />
                  <span className="truncate text-xs font-medium text-zinc-400">
                    PRO — {feat.name}
                  </span>
                </div>
                <span className="shrink-0 font-mono-tabular text-[10px] font-semibold text-amber-400/90">
                  STUDIO
                </span>
              </button>
            ))}
          </div>
        </div>
      </section>
    </div>
  );
}

interface InsertSlotProps {
  id: string;
  label: string;
  enabled: boolean;
  readout: string;
  expanded: boolean;
  onToggleEnabled: () => void;
  onToggleExpand: () => void;
  slider: React.ReactNode;
  children: React.ReactNode;
}

function InsertSlot({
  id,
  label,
  enabled,
  readout,
  expanded,
  onToggleEnabled,
  onToggleExpand,
  slider,
  children,
}: InsertSlotProps) {
  return (
    <div
      id={id}
      className={`rounded-md border transition ${
        enabled
          ? 'border-[#383f4c] bg-[#242932]'
          : 'border-[#282d36] bg-[#171a20]'
      }`}
    >
      <div className="flex items-center gap-2 px-2.5 py-2">
        {/* Green Power LED Toggle */}
        <button
          type="button"
          onClick={onToggleEnabled}
          aria-pressed={enabled}
          aria-label={`${label} ON/OFF`}
          className="flex items-center gap-2 min-w-[74px] text-left"
        >
          <span
            className={`h-2.5 w-2.5 shrink-0 rounded-full transition ${
              enabled
                ? 'bg-emerald-400 shadow-[0_0_6px_rgba(52,211,153,0.75)]'
                : 'bg-zinc-600'
            }`}
          />
          <span
            className={`text-xs font-semibold ${
              enabled ? 'text-zinc-100' : 'text-zinc-500'
            }`}
          >
            {label}
          </span>
        </button>

        {/* Main Horizontal DAW Fader */}
        <div className="flex-1">{slider}</div>

        {/* Readout + Expand Chevron */}
        <button
          type="button"
          onClick={onToggleExpand}
          aria-expanded={expanded}
          className="flex items-center gap-1 pl-1 text-right"
        >
          <span
            className={`min-w-[68px] font-mono-tabular text-[10px] ${
              enabled ? 'text-zinc-300' : 'text-zinc-600'
            }`}
          >
            {readout}
          </span>
          {expanded ? (
            <ChevronDown className="h-3.5 w-3.5 text-zinc-400" />
          ) : (
            <ChevronRight className="h-3.5 w-3.5 text-zinc-500" />
          )}
        </button>
      </div>

      {expanded && (
        <div className="border-t border-[#2d333d] bg-[#16191f] px-3 py-2.5">
          {children}
        </div>
      )}
    </div>
  );
}

interface DetailSliderProps {
  label: string;
  valueText: string;
  min: number;
  max: number;
  step: number;
  value: number;
  onChange: (val: number) => void;
}

function DetailSlider({
  label,
  valueText,
  min,
  max,
  step,
  value,
  onChange,
}: DetailSliderProps) {
  return (
    <div>
      <div className="flex items-center justify-between text-[10px]">
        <span className="text-zinc-400">{label}</span>
        <span className="font-mono-tabular text-zinc-200">{valueText}</span>
      </div>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="daw-fader mt-1 w-full"
      />
    </div>
  );
}
