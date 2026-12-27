import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Download, FolderOpen, Loader2, Music2 } from 'lucide-react';
import { BeatVocalAudioEngine } from './audio/audioEngine';
import {
  BUILTIN_BEATS,
  VOCAL_PRESETS,
  cloneFxConfig,
  type BeatMetadata,
  type BuiltinBeatId,
  type LatencyInfo,
  type MeterData,
  type MixSettings,
  type TransportState,
  type VocalFxConfig,
  type VocalPresetId,
  type VocalTake,
} from './audio/types';
import { CTA_CONFIG, type LockedProFeature } from './config/ctaConfig';
import { detectBrowserEnvironment } from './platform/environment';
import { InAppBrowserBanner } from './components/InAppBrowserBanner';
import { EditTimeline } from './components/EditTimeline';
import { InputMeter } from './components/InputMeter';
import { LatencyControl } from './components/LatencyControl';
import { EffectRack } from './components/EffectRack';
import { TransportBar } from './components/TransportBar';
import { EarphoneGuideModal } from './components/EarphoneGuideModal';
import { ProServiceModal } from './components/ProServiceModal';
import { ExportModal } from './components/ExportModal';

const DEFAULT_PRESET = VOCAL_PRESETS.find((p) => p.id === 'rap-vocals') ?? VOCAL_PRESETS[0];

const INITIAL_MIX: MixSettings = {
  beatVolume: 0.85,
  beatMuted: false,
  vocalVolume: 1.0,
  vocalMuted: false,
  vocalSolo: false,
  vocalPan: 0,
  vocalPreset: DEFAULT_PRESET.id,
  fx: cloneFxConfig(DEFAULT_PRESET.fx),
  manualOffsetMs: 0,
};

const EARPHONE_GUIDE_KEY = 'bvs_earphone_guide_seen_v1';

function formatBarsBeatsTicks(sec: number, bpm: number): string {
  const beatsTotal = (sec * Math.max(40, bpm)) / 60;
  const bar = Math.floor(beatsTotal / 4) + 1;
  const beat = Math.floor(beatsTotal % 4) + 1;
  const ticks = Math.floor((beatsTotal % 1) * 960);
  return `${String(bar).padStart(2, '0')} | ${beat} | ${String(ticks).padStart(3, '0')}`;
}

export function App() {
  const env = useMemo(() => detectBrowserEnvironment(), []);
  const engineRef = useRef<BeatVocalAudioEngine | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [activeBeat, setActiveBeat] = useState<BeatMetadata>(BUILTIN_BEATS[0]);
  const [beatPeaks, setBeatPeaks] = useState<Float32Array | null>(null);
  const [beatDurationSec, setBeatDurationSec] = useState(0);
  const [loadingBeat, setLoadingBeat] = useState(true);

  const [vocalTake, setVocalTake] = useState<VocalTake | null>(null);
  const [mix, setMix] = useState<MixSettings>(INITIAL_MIX);
  const [transport, setTransport] = useState<TransportState>('stopped');
  const [currentTimeSec, setCurrentTimeSec] = useState(0);
  const [sampleRate, setSampleRate] = useState(48000);
  const [latencyInfo, setLatencyInfo] = useState<LatencyInfo>({
    baseLatencyMs: 0,
    outputLatencyMs: 0,
    autoOffsetMs: 0,
  });
  const [micArmed, setMicArmed] = useState(false);
  const [meter, setMeter] = useState<MeterData>({ rms: 0, peak: 0, clipped: false });
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [earphoneGuideOpen, setEarphoneGuideOpen] = useState(false);
  const [exportModalOpen, setExportModalOpen] = useState(false);
  const [proFeature, setProFeature] = useState<LockedProFeature | null>(null);

  useEffect(() => {
    const engine = new BeatVocalAudioEngine(INITIAL_MIX, {
      onMeter: (m) => setMeter(m),
      onTransportChange: (st) => setTransport(st),
      onTimeUpdate: (pos) => setCurrentTimeSec(pos),
      onTakeRecorded: (take) => setVocalTake(take ?? null),
      onLatencyInfo: (info) => setLatencyInfo(info),
      onSampleRateChange: (sr) => setSampleRate(sr),
      onError: (msg) => setErrorMsg(msg),
    });
    engineRef.current = engine;

    // Prepare test beat PCM in pure JS without creating AudioContext before user gesture
    try {
      const summary = engine.prepareBuiltinBeat('boombap-90');
      setBeatPeaks(summary.peaks);
      setBeatDurationSec(summary.durationSec);
      setSampleRate(summary.sampleRate);
    } catch {
      setErrorMsg('テストビートの生成に失敗しました。');
    } finally {
      setLoadingBeat(false);
    }

    return () => {
      engine.dispose();
      engineRef.current = null;
    };
  }, []);

  const updateMix = useCallback((updater: (prev: MixSettings) => MixSettings) => {
    setMix((prev) => {
      const next = updater(prev);
      engineRef.current?.updateMix(next);
      return next;
    });
  }, []);

  const handleSelectBuiltinBeat = (beatId: BuiltinBeatId) => {
    const engine = engineRef.current;
    if (!engine) return;
    engine.unlockContextSync();
    const meta = BUILTIN_BEATS.find((b) => b.id === beatId) ?? BUILTIN_BEATS[0];
    setActiveBeat(meta);
    engine.setBpm(meta.bpm);
    setErrorMsg(null);
    const summary = engine.prepareBuiltinBeat(beatId);
    setBeatPeaks(summary.peaks);
    setBeatDurationSec(summary.durationSec);
    setSampleRate(summary.sampleRate);
    setCurrentTimeSec(0);
  };

  const handleLocalBeatUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    const engine = engineRef.current;
    if (!file || !engine) return;
    engine.unlockContextSync();
    setLoadingBeat(true);
    setErrorMsg(null);
    try {
      const summary = await engine.loadLocalBeatFile(file);
      setBeatPeaks(summary.peaks);
      setBeatDurationSec(summary.durationSec);
      setSampleRate(summary.sampleRate);
      setActiveBeat({
        id: `local-${Date.now()}`,
        name: file.name.replace(/\.[^.]+$/, ''),
        bpm: activeBeat.bpm,
        bars: Math.max(4, Math.round((summary.durationSec * activeBeat.bpm) / 240)),
        source: 'local',
        genre: 'Local File',
      });
      setCurrentTimeSec(0);
    } catch {
      setErrorMsg('音声ファイルのデコードに失敗しました（WAV/MP3/M4A対応）。');
    } finally {
      setLoadingBeat(false);
      e.target.value = '';
    }
  };

  const handleArmMic = async () => {
    const engine = engineRef.current;
    if (!engine) return;
    engine.unlockContextSync();
    setErrorMsg(null);
    const ok = await engine.armMicrophone();
    setMicArmed(ok);
  };

  const handlePlay = () => {
    const engine = engineRef.current;
    if (!engine || beatDurationSec <= 0) return;
    engine.unlockContextSync();
    engine.play();
  };

  const handleStop = () => {
    const engine = engineRef.current;
    if (!engine) return;
    void engine.stop();
  };

  const beginRecordingFlow = async () => {
    const engine = engineRef.current;
    if (!engine || beatDurationSec <= 0) return;
    engine.unlockContextSync();
    setErrorMsg(null);
    const started = await engine.startRecording();
    if (started) {
      setMicArmed(true);
    }
  };

  const handleToggleRecord = () => {
    const engine = engineRef.current;
    if (!engine || beatDurationSec <= 0) return;
    engine.unlockContextSync();

    if (transport === 'recording') {
      void engine.stop();
      return;
    }

    const seenGuide = localStorage.getItem(EARPHONE_GUIDE_KEY) === '1';
    if (!seenGuide) {
      setEarphoneGuideOpen(true);
      return;
    }

    void beginRecordingFlow();
  };

  const handleConfirmEarphoneGuide = () => {
    localStorage.setItem(EARPHONE_GUIDE_KEY, '1');
    setEarphoneGuideOpen(false);
    void beginRecordingFlow();
  };

  const handleSelectPreset = (presetId: Exclude<VocalPresetId, 'custom'>) => {
    const meta = VOCAL_PRESETS.find((p) => p.id === presetId);
    if (!meta) return;
    updateMix((prev) => ({
      ...prev,
      vocalPreset: presetId,
      fx: cloneFxConfig(meta.fx),
    }));
  };

  const handleChangeFx = (updater: (prev: VocalFxConfig) => VocalFxConfig) => {
    updateMix((prev) => ({
      ...prev,
      vocalPreset: 'custom',
      fx: updater(prev.fx),
    }));
  };

  const handleExportMp3 = async (onProgress: (percent: number) => void) => {
    const engine = engineRef.current;
    if (!engine) throw new Error('音声エンジンが初期化されていません。');
    return engine.exportMp3(192, onProgress);
  };

  return (
    <div className="min-h-dvh bg-[#16191e] text-zinc-100 pb-24">
      <InAppBrowserBanner env={env} />

      {/* Pro Tools Style Top Transport & LCD Header */}
      <header className="sticky top-0 z-30 border-b border-[#2d323b] bg-[#1c2026]/95 backdrop-blur-md">
        <div className="mx-auto max-w-2xl px-3 py-2.5">
          <div className="flex items-center justify-between gap-2">
            {/* Brand + Session Label */}
            <div className="min-w-0 shrink">
              <h1 className="truncate text-[10px] font-bold tracking-[0.12em] text-zinc-200 sm:text-[11px]">
                {CTA_CONFIG.brandName}
              </h1>
              <p className="truncate text-[9px] text-zinc-500">SESSION</p>
            </div>

            {/* Recessed Green-White DAW LCD Counter */}
            <div className="daw-lcd flex shrink-0 items-center gap-2.5 rounded-md border border-[#2f3540] px-2.5 py-1">
              <div className="whitespace-nowrap">
                <div className="font-mono-tabular text-[11px] font-semibold tracking-wider text-emerald-200 sm:text-sm">
                  {formatBarsBeatsTicks(currentTimeSec, activeBeat.bpm)}
                </div>
                <div className="text-[7px] tracking-widest text-zinc-500 sm:text-[8px]">
                  BARS | BEATS | TICKS
                </div>
              </div>
              <div className="hidden border-l border-[#2a303a] pl-2.5 sm:block">
                <div className="font-mono-tabular text-[11px] font-medium text-zinc-300">
                  {activeBeat.bpm.toFixed(1)} BPM
                </div>
                <div className="font-mono-tabular text-[9px] text-zinc-500">
                  {(sampleRate / 1000).toFixed(1)} kHz
                </div>
              </div>
            </div>

            {/* Export MP3 Button */}
            <button
              id="open-export-modal-btn"
              type="button"
              onClick={() => setExportModalOpen(true)}
              disabled={beatDurationSec <= 0 || transport === 'recording'}
              className="daw-btn inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-md px-2 py-1.5 text-[10px] font-bold tracking-wide text-zinc-100 disabled:opacity-40 sm:px-2.5 sm:py-2 sm:text-[11px]"
            >
              <Download className="h-3.5 w-3.5 text-amber-400" />
              <span>MP3</span>
            </button>
          </div>

          {/* Compact Beat Selector Strip */}
          <div className="mt-2 flex items-center gap-2 border-t border-[#292e37] pt-2">
            <Music2 className="h-3.5 w-3.5 shrink-0 text-[#d99b26]" />
            <select
              id="beat-selector"
              value={activeBeat.source === 'builtin' ? activeBeat.id : 'custom'}
              onChange={(e) => {
                const val = e.target.value;
                if (val === 'boombap-90' || val === 'night-trap-128') {
                  handleSelectBuiltinBeat(val);
                }
              }}
              aria-label="ビート選択"
              className="min-w-0 flex-1 truncate rounded border border-[#323844] bg-[#12151a] px-2 py-1 text-[11px] font-medium text-zinc-200 outline-none focus:border-sky-500/60"
            >
              {BUILTIN_BEATS.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name} — {b.bpm} BPM
                </option>
              ))}
              {activeBeat.source === 'local' && (
                <option value="custom">📁 {activeBeat.name}</option>
              )}
            </select>
            <span className="font-mono-tabular text-[10px] text-zinc-400 sm:hidden">
              {activeBeat.bpm} BPM
            </span>
            <button
              id="load-local-beat-btn"
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="daw-btn inline-flex shrink-0 items-center gap-1 rounded px-2 py-1 text-[11px] font-medium text-zinc-200"
            >
              <FolderOpen className="h-3 w-3" />
              <span>読込</span>
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept="audio/*"
              onChange={handleLocalBeatUpload}
              className="hidden"
            />
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-2xl space-y-3 px-3 pt-3">
        {errorMsg && (
          <div
            role="alert"
            className="flex items-center justify-between gap-2 rounded-lg border border-red-500/40 bg-red-950/60 px-3 py-2 text-xs text-red-200"
          >
            <span>{errorMsg}</span>
            <button
              type="button"
              onClick={() => setErrorMsg(null)}
              className="shrink-0 text-red-300 underline"
            >
              閉じる
            </button>
          </div>
        )}

        {/* Pro Tools Edit-Window Multi-Track Timeline */}
        {loadingBeat ? (
          <div className="flex h-[176px] items-center justify-center rounded-lg border border-[#2d323b] bg-[#1c2026] text-xs text-zinc-400">
            <Loader2 className="mr-2 h-4 w-4 animate-spin text-amber-400" />
            セッションを準備中...
          </div>
        ) : (
          <EditTimeline
            beatPeaks={beatPeaks}
            beatDurationSec={beatDurationSec}
            vocalTake={vocalTake}
            bpm={activeBeat.bpm}
            currentTimeSec={currentTimeSec}
            mix={mix}
            micArmed={micArmed}
            isRecording={transport === 'recording'}
            onSeek={(t) => engineRef.current?.seek(t)}
            onArmMic={handleArmMic}
            onChangeMix={updateMix}
            onClearVocal={() => engineRef.current?.clearVocalTake()}
          />
        )}

        {/* Side-by-Side Input Meter & Timing Offset */}
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
          <InputMeter micArmed={micArmed} meter={meter} onArmMic={handleArmMic} />
          <LatencyControl
            latencyInfo={latencyInfo}
            manualOffsetMs={mix.manualOffsetMs}
            onChangeOffset={(ms) => updateMix((p) => ({ ...p, manualOffsetMs: ms }))}
          />
        </div>

        {/* Vocal Presets + Modular 6-Slot Inserts */}
        <EffectRack
          preset={mix.vocalPreset}
          fx={mix.fx}
          onSelectPreset={handleSelectPreset}
          onChangeFx={handleChangeFx}
          onOpenProFeature={(feat) => setProFeature(feat)}
        />
      </main>

      {/* Bottom Sticky Pro Tools Transport */}
      <TransportBar
        transport={transport}
        disabled={loadingBeat || beatDurationSec <= 0}
        onRewind={() => engineRef.current?.seek(0)}
        onPlay={handlePlay}
        onStop={handleStop}
        onToggleRecord={handleToggleRecord}
        onOpenEarphoneGuide={() => setEarphoneGuideOpen(true)}
      />

      {/* Modals */}
      <EarphoneGuideModal
        open={earphoneGuideOpen}
        onConfirm={handleConfirmEarphoneGuide}
        onClose={() => setEarphoneGuideOpen(false)}
      />
      <ProServiceModal feature={proFeature} onClose={() => setProFeature(null)} />
      <ExportModal
        open={exportModalOpen}
        beatName={activeBeat.name}
        hasVocal={vocalTake !== null}
        sampleRate={sampleRate}
        onExportMp3={handleExportMp3}
        onClose={() => setExportModalOpen(false)}
      />
    </div>
  );
}

export default App;
