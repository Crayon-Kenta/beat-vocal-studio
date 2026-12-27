import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Download,
  FolderOpen,
  Headphones,
  Loader2,
  Music2,
  ShieldCheck,
  Trash2,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { BeatVocalAudioEngine } from './audio/audioEngine';
import {
  BUILTIN_BEATS,
  VOCAL_PRESETS,
  type BeatMetadata,
  type BuiltinBeatId,
  type LatencyInfo,
  type MeterData,
  type MixSettings,
  type TransportState,
  type VocalPresetId,
  type VocalTake,
} from './audio/types';
import { CTA_CONFIG, type LockedProFeature } from './config/ctaConfig';
import { detectBrowserEnvironment } from './platform/environment';
import { InAppBrowserBanner } from './components/InAppBrowserBanner';
import { WaveformCanvas } from './components/WaveformCanvas';
import { InputMeter } from './components/InputMeter';
import { LatencyControl } from './components/LatencyControl';
import { EffectRack } from './components/EffectRack';
import { TransportBar } from './components/TransportBar';
import { EarphoneGuideModal } from './components/EarphoneGuideModal';
import { ProServiceModal } from './components/ProServiceModal';
import { ExportModal } from './components/ExportModal';

const INITIAL_MIX: MixSettings = {
  beatVolume: 0.85,
  beatMuted: false,
  vocalVolume: 1.0,
  vocalMuted: false,
  vocalSolo: false,
  vocalPan: 0,
  vocalPreset: 'clean',
  vocalFxAmount: 65,
  manualOffsetMs: 0,
};

const EARPHONE_GUIDE_KEY = 'bvs_earphone_guide_seen_v1';

export function App() {
  const env = useMemo(() => detectBrowserEnvironment(), []);
  const engineRef = useRef<BeatVocalAudioEngine | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [activeBeat, setActiveBeat] = useState<BeatMetadata>(BUILTIN_BEATS[0]);
  const [beatBuffer, setBeatBuffer] = useState<AudioBuffer | null>(null);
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

  // Modals
  const [earphoneGuideOpen, setEarphoneGuideOpen] = useState(false);
  const [exportModalOpen, setExportModalOpen] = useState(false);
  const [proFeature, setProFeature] = useState<LockedProFeature | null>(null);

  // Initialize AudioEngine & synthesize default BPM 90 test beat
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

    let cancelled = false;
    setLoadingBeat(true);
    engine
      .loadBuiltinBeat('boombap-90')
      .then((buf) => {
        if (!cancelled) {
          setBeatBuffer(buf);
          setSampleRate(engine.getSampleRate());
        }
      })
      .catch(() => {
        if (!cancelled) setErrorMsg('テストビートの生成に失敗しました。');
      })
      .finally(() => {
        if (!cancelled) setLoadingBeat(false);
      });

    return () => {
      cancelled = true;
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

  const handleSelectBuiltinBeat = async (beatId: BuiltinBeatId) => {
    const engine = engineRef.current;
    if (!engine) return;
    // Synchronous unlock inside user click handler
    engine.unlockContextSync();
    const meta = BUILTIN_BEATS.find((b) => b.id === beatId) ?? BUILTIN_BEATS[0];
    setActiveBeat(meta);
    setLoadingBeat(true);
    setErrorMsg(null);
    try {
      const buf = await engine.loadBuiltinBeat(beatId);
      setBeatBuffer(buf);
      setCurrentTimeSec(0);
    } catch {
      setErrorMsg('ビートの読み込みに失敗しました。');
    } finally {
      setLoadingBeat(false);
    }
  };

  const handleLocalBeatUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    const engine = engineRef.current;
    if (!file || !engine) return;
    engine.unlockContextSync();
    setLoadingBeat(true);
    setErrorMsg(null);
    try {
      const buf = await engine.loadLocalBeatFile(file);
      setBeatBuffer(buf);
      setActiveBeat({
        id: `local-${Date.now()}`,
        name: file.name.replace(/\.[^.]+$/, ''),
        bpm: activeBeat.bpm,
        bars: Math.max(4, Math.round((buf.duration * activeBeat.bpm) / 240)),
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

  const handleTogglePlay = () => {
    const engine = engineRef.current;
    if (!engine || !beatBuffer) return;
    engine.unlockContextSync();
    if (transport === 'playing') {
      void engine.stop();
    } else {
      engine.play();
    }
  };

  const beginRecordingFlow = async () => {
    const engine = engineRef.current;
    if (!engine || !beatBuffer) return;
    engine.unlockContextSync();
    setErrorMsg(null);
    const started = await engine.startRecording();
    if (started) {
      setMicArmed(true);
    }
  };

  const handleToggleRecord = () => {
    const engine = engineRef.current;
    if (!engine || !beatBuffer) return;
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

  const handleSelectPreset = (preset: VocalPresetId) => {
    const meta = VOCAL_PRESETS.find((p) => p.id === preset);
    updateMix((prev) => ({
      ...prev,
      vocalPreset: preset,
      vocalFxAmount:
        preset === 'raw'
          ? 0
          : prev.vocalPreset === 'raw'
            ? (meta?.defaultAmount ?? 65)
            : prev.vocalFxAmount,
    }));
  };

  const handleExportMp3 = async (onProgress: (percent: number) => void) => {
    const engine = engineRef.current;
    if (!engine) throw new Error('音声エンジンが初期化されていません。');
    return engine.exportMp3(192, onProgress);
  };

  const handleExportWav = async () => {
    const engine = engineRef.current;
    if (!engine) throw new Error('音声エンジンが初期化されていません。');
    return engine.exportWav();
  };

  return (
    <div className="min-h-dvh bg-[#0b0d10] text-zinc-100 pb-28">
      <InAppBrowserBanner env={env} />

      {/* Top Studio Header */}
      <header className="sticky top-0 z-30 border-b border-zinc-800/80 bg-[#0b0d10]/90 backdrop-blur-md">
        <div className="mx-auto flex max-w-2xl items-center justify-between gap-2 px-4 py-3">
          <div className="min-w-0">
            <h1 className="truncate text-sm font-bold tracking-wider text-zinc-100">
              {CTA_CONFIG.brandName}
            </h1>
            <div className="mt-0.5 flex items-center gap-2 text-[11px] text-zinc-400">
              <span className="inline-flex items-center gap-1 text-emerald-400">
                <ShieldCheck className="h-3 w-3" />
                完全ブラウザ処理
              </span>
              <span className="text-zinc-600">•</span>
              <span className="font-mono-tabular">{(sampleRate / 1000).toFixed(1)}kHz</span>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setEarphoneGuideOpen(true)}
              aria-label="イヤホンガイドを表示"
              className="flex h-9 w-9 items-center justify-center rounded-lg border border-zinc-800 bg-[#14171c] text-zinc-300 transition hover:bg-zinc-800"
            >
              <Headphones className="h-4 w-4" />
            </button>
            <button
              id="open-export-modal-btn"
              type="button"
              onClick={() => setExportModalOpen(true)}
              disabled={!beatBuffer || transport === 'recording'}
              className="inline-flex items-center gap-1.5 rounded-lg bg-amber-500 px-3 py-2 text-xs font-semibold text-zinc-950 transition hover:bg-amber-400 disabled:opacity-40"
            >
              <Download className="h-3.5 w-3.5" />
              <span>書き出し</span>
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-2xl space-y-3.5 px-4 pt-3.5">
        {errorMsg && (
          <div
            role="alert"
            className="flex items-center justify-between gap-2 rounded-xl border border-red-500/40 bg-red-950/50 px-3.5 py-2.5 text-xs text-red-200"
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

        {/* Beat Selector & Local File Import */}
        <section className="rounded-xl border border-zinc-800/80 bg-[#14171c] p-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex min-w-0 flex-1 items-center gap-2">
              <Music2 className="h-4 w-4 shrink-0 text-amber-400" />
              <select
                id="beat-selector"
                value={activeBeat.source === 'builtin' ? activeBeat.id : 'custom'}
                onChange={(e) => {
                  const val = e.target.value;
                  if (val === 'boombap-90' || val === 'night-trap-128') {
                    void handleSelectBuiltinBeat(val);
                  }
                }}
                aria-label="ビート選択"
                className="min-w-0 flex-1 truncate rounded-lg border border-zinc-800 bg-[#0e1116] px-2.5 py-1.5 text-xs font-medium text-zinc-100 outline-none focus:border-amber-500/60"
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
            </div>

            <div className="flex items-center gap-2">
              <span className="rounded-md bg-zinc-800/90 px-2 py-1 font-mono-tabular text-[11px] font-medium text-amber-300">
                {activeBeat.bpm} BPM
              </span>
              <button
                id="load-local-beat-btn"
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-1 rounded-lg border border-zinc-700/80 bg-zinc-900 px-2.5 py-1.5 text-xs font-medium text-zinc-200 transition hover:bg-zinc-800"
              >
                <FolderOpen className="h-3.5 w-3.5" />
                <span>ビート読込</span>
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
        </section>

        {/* Multi-Track Waveform Timeline */}
        {loadingBeat ? (
          <div className="flex h-[168px] items-center justify-center rounded-xl border border-zinc-800/90 bg-[#0e1116] text-xs text-zinc-400">
            <Loader2 className="mr-2 h-4 w-4 animate-spin text-amber-400" />
            テストビートを生成中...
          </div>
        ) : (
          <WaveformCanvas
            beatBuffer={beatBuffer}
            vocalTake={vocalTake}
            bpm={activeBeat.bpm}
            currentTimeSec={currentTimeSec}
            manualOffsetMs={mix.manualOffsetMs}
            isRecording={transport === 'recording'}
            onSeek={(t) => engineRef.current?.seek(t)}
          />
        )}

        {/* Track Mixer Strip (Beat + Main Vocal) */}
        <section className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
          {/* Beat Track Strip */}
          <div className="rounded-xl border border-zinc-800/80 bg-[#14171c] p-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-amber-400">1. BEAT TRACK</span>
              <button
                id="beat-mute-btn"
                type="button"
                onClick={() => updateMix((p) => ({ ...p, beatMuted: !p.beatMuted }))}
                className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-semibold transition ${
                  mix.beatMuted
                    ? 'bg-red-500/20 text-red-300'
                    : 'bg-zinc-800 text-zinc-300 hover:bg-zinc-700'
                }`}
              >
                {mix.beatMuted ? <VolumeX className="h-3 w-3" /> : <Volume2 className="h-3 w-3" />}
                M
              </button>
            </div>
            <div className="mt-2.5 flex items-center gap-2.5">
              <span className="w-8 text-[11px] text-zinc-400">VOL</span>
              <input
                id="beat-volume-slider"
                type="range"
                min={0}
                max={1.2}
                step={0.01}
                value={mix.beatVolume}
                onChange={(e) => updateMix((p) => ({ ...p, beatVolume: Number(e.target.value) }))}
                aria-label="ビート音量"
                className="studio-slider amber flex-1"
              />
              <span className="w-9 text-right font-mono-tabular text-[11px] text-zinc-300">
                {Math.round(mix.beatVolume * 100)}%
              </span>
            </div>
          </div>

          {/* Main Vocal Track Strip */}
          <div className="rounded-xl border border-zinc-800/80 bg-[#14171c] p-3">
            <div className="flex items-center justify-between gap-1.5">
              <span className="text-xs font-semibold text-sky-400">2. MAIN VOCAL</span>
              <div className="flex items-center gap-1">
                <button
                  id="vocal-mute-btn"
                  type="button"
                  onClick={() => updateMix((p) => ({ ...p, vocalMuted: !p.vocalMuted }))}
                  className={`rounded-md px-2 py-0.5 text-[11px] font-semibold transition ${
                    mix.vocalMuted
                      ? 'bg-red-500/20 text-red-300'
                      : 'bg-zinc-800 text-zinc-300 hover:bg-zinc-700'
                  }`}
                >
                  M
                </button>
                <button
                  id="vocal-solo-btn"
                  type="button"
                  onClick={() => updateMix((p) => ({ ...p, vocalSolo: !p.vocalSolo }))}
                  className={`rounded-md px-2 py-0.5 text-[11px] font-semibold transition ${
                    mix.vocalSolo
                      ? 'bg-amber-500/25 text-amber-300'
                      : 'bg-zinc-800 text-zinc-300 hover:bg-zinc-700'
                  }`}
                >
                  S
                </button>
                {vocalTake && (
                  <button
                    id="vocal-clear-btn"
                    type="button"
                    onClick={() => engineRef.current?.clearVocalTake()}
                    aria-label="録音テイクを削除"
                    className="rounded-md bg-zinc-800 p-1 text-zinc-400 transition hover:bg-red-500/20 hover:text-red-300"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            </div>
            <div className="mt-2.5 flex items-center gap-2.5">
              <span className="w-8 text-[11px] text-zinc-400">VOL</span>
              <input
                id="vocal-volume-slider"
                type="range"
                min={0}
                max={1.5}
                step={0.01}
                value={mix.vocalVolume}
                onChange={(e) => updateMix((p) => ({ ...p, vocalVolume: Number(e.target.value) }))}
                aria-label="ボーカル音量"
                className="studio-slider sky flex-1"
              />
              <span className="w-9 text-right font-mono-tabular text-[11px] text-zinc-300">
                {Math.round(mix.vocalVolume * 100)}%
              </span>
            </div>
          </div>
        </section>

        {/* Microphone Input Meter (Pre-rec clipping check) */}
        <InputMeter micArmed={micArmed} meter={meter} onArmMic={handleArmMic} />

        {/* Timing / Latency Fine-Tuning (-200ms to +200ms) */}
        <LatencyControl
          latencyInfo={latencyInfo}
          manualOffsetMs={mix.manualOffsetMs}
          onChangeOffset={(ms) => updateMix((p) => ({ ...p, manualOffsetMs: ms }))}
        />

        {/* Non-Destructive Vocal FX Rack & Locked Pro Items */}
        <EffectRack
          preset={mix.vocalPreset}
          amount={mix.vocalFxAmount}
          onSelectPreset={handleSelectPreset}
          onChangeAmount={(amount) => updateMix((p) => ({ ...p, vocalFxAmount: amount }))}
          onOpenProFeature={(feat) => setProFeature(feat)}
        />
      </main>

      {/* Bottom Sticky Transport Bar */}
      <TransportBar
        transport={transport}
        currentTimeSec={currentTimeSec}
        durationSec={beatBuffer?.duration ?? 0}
        bpm={activeBeat.bpm}
        disabled={loadingBeat || !beatBuffer}
        onRewind={() => engineRef.current?.seek(0)}
        onTogglePlay={handleTogglePlay}
        onToggleRecord={handleToggleRecord}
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
        onExportWav={handleExportWav}
        onClose={() => setExportModalOpen(false)}
      />
    </div>
  );
}

export default App;
