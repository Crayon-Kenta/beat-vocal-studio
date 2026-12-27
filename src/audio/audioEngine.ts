import {
  applyNoiseGateToSamples,
  createVocalFxChain,
  type VocalFxChainHandle,
} from './fxChain';
import {
  extractPeaksSafely,
  synthesizeTestBeatPcm,
  type SynthesizedBeatData,
} from './testBeatGenerator';
import { renderMixToMp3, type ExportResult } from './wavExporter';
import type {
  BuiltinBeatId,
  LatencyInfo,
  MeterData,
  MixSettings,
  TransportState,
  VocalTake,
} from './types';
import { setAudioSessionMode } from '../platform/audioSession';
import { wakeLockManager } from '../platform/wakeLock';

export interface LoadedBeatSummary {
  durationSec: number;
  peaks: Float32Array;
  sampleRate: number;
}

export interface AudioEngineCallbacks {
  onMeter?: (meter: MeterData) => void;
  onTransportChange?: (state: TransportState) => void;
  onTimeUpdate?: (positionSec: number) => void;
  onTakeRecorded?: (take: VocalTake) => void;
  onLatencyInfo?: (info: LatencyInfo) => void;
  onSampleRateChange?: (sampleRate: number) => void;
  onError?: (message: string) => void;
}

export class BeatVocalAudioEngine {
  private ctx: AudioContext | null = null;
  private workletLoaded = false;

  // Mic / Recording graph
  private mediaStream: MediaStream | null = null;
  private micSource: MediaStreamAudioSourceNode | null = null;
  private recorderWorklet: AudioWorkletNode | null = null;
  private silentSink: GainNode | null = null;
  private recordedChunks: Float32Array[] = [];
  private recordedSampleCount = 0;
  private recordingStartTimelineSec = 0;
  private stopResolve: ((take: VocalTake | null) => void) | null = null;

  // Beat storage (pending builtin synth until first user gesture unlocks AudioContext on Safari)
  private pendingBuiltinBeatId: BuiltinBeatId | null = 'boombap-90';
  private cachedSynth: SynthesizedBeatData | null = null;
  private beatBuffer: AudioBuffer | null = null;
  private beatDurationSec = 0;

  // Playback graph
  private vocalTake: VocalTake | null = null;
  private activeBeatSource: AudioBufferSourceNode | null = null;
  private activeVocalSource: AudioBufferSourceNode | null = null;
  private beatGainNode: GainNode | null = null;
  private vocalGainNode: GainNode | null = null;
  private vocalPannerNode: StereoPannerNode | null = null;
  private vocalFxChain: VocalFxChainHandle | null = null;
  private masterLimiter: DynamicsCompressorNode | null = null;

  // Transport state
  private transport: TransportState = 'stopped';
  private playbackOriginCtxTime = 0;
  private playbackOriginTimelineSec = 0;
  private currentPositionSec = 0;
  private rafId: number | null = null;
  private mix: MixSettings;
  private bpm = 90;
  private callbacks: AudioEngineCallbacks;

  constructor(initialMix: MixSettings, callbacks: AudioEngineCallbacks) {
    this.mix = { ...initialMix };
    this.callbacks = callbacks;
  }

  /**
   * Creates and unlocks AudioContext strictly inside a user gesture handler.
   * Sets iOS audioSession to 'playback' BEFORE constructing AudioContext and
   * omits latencyHint:'interactive' so Safari never suffers HAL buffer crackling.
   */
  public unlockContextSync(): AudioContext {
    if (!this.ctx) {
      setAudioSessionMode('playback');

      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.ctx = new AudioCtx();

      this.masterLimiter = this.ctx.createDynamicsCompressor();
      this.masterLimiter.threshold.value = -2.0;
      this.masterLimiter.knee.value = 4;
      this.masterLimiter.ratio.value = 14;
      this.masterLimiter.attack.value = 0.002;
      this.masterLimiter.release.value = 0.08;
      this.masterLimiter.connect(this.ctx.destination);

      this.beatGainNode = this.ctx.createGain();
      this.beatGainNode.connect(this.masterLimiter);

      this.vocalFxChain = createVocalFxChain(this.ctx, this.mix.fx, this.bpm);
      this.vocalGainNode = this.ctx.createGain();
      this.vocalPannerNode = this.ctx.createStereoPanner();

      this.vocalFxChain.output.connect(this.vocalGainNode);
      this.vocalGainNode.connect(this.vocalPannerNode);
      this.vocalPannerNode.connect(this.masterLimiter);

      this.applyMixNodes();
      this.callbacks.onSampleRateChange?.(this.ctx.sampleRate);
      this.emitLatencyInfo();
    }

    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }

    this.ensureBeatBufferReady(this.ctx);
    return this.ctx;
  }

  /**
   * Prepares a built-in test beat in pure JS WITHOUT creating an AudioContext yet.
   * This allows the waveform to display immediately on page load while respecting
   * Safari's strict user-gesture AudioContext initialization rule.
   */
  public prepareBuiltinBeat(beatId: BuiltinBeatId): LoadedBeatSummary {
    this.stop();
    this.bpm = beatId === 'boombap-90' ? 90 : 128;
    this.pendingBuiltinBeatId = beatId;
    const sr = this.ctx?.sampleRate ?? 48000;
    const synth = synthesizeTestBeatPcm(beatId, sr);
    this.cachedSynth = synth;
    this.beatDurationSec = synth.durationSec;
    this.beatBuffer = null;

    if (this.ctx) {
      this.ensureBeatBufferReady(this.ctx);
      this.vocalFxChain?.update(this.mix.fx, this.bpm);
    }

    this.currentPositionSec = 0;
    this.callbacks.onTimeUpdate?.(0);

    return {
      durationSec: synth.durationSec,
      peaks: synth.peaks,
      sampleRate: sr,
    };
  }

  private ensureBeatBufferReady(ctx: AudioContext): AudioBuffer | null {
    if (this.beatBuffer) return this.beatBuffer;
    if (!this.pendingBuiltinBeatId) return null;

    // Re-synthesize cleanly at the exact runtime ctx.sampleRate if needed
    if (!this.cachedSynth || this.cachedSynth.sampleRate !== ctx.sampleRate) {
      this.cachedSynth = synthesizeTestBeatPcm(this.pendingBuiltinBeatId, ctx.sampleRate);
    }

    const buf = ctx.createBuffer(2, this.cachedSynth.left.length, ctx.sampleRate);
    buf.copyToChannel(this.cachedSynth.left, 0);
    buf.copyToChannel(this.cachedSynth.right, 1);
    this.beatBuffer = buf;
    this.beatDurationSec = buf.duration;
    return buf;
  }

  public setBpm(bpm: number): void {
    this.bpm = Math.max(40, Math.min(240, bpm));
    this.vocalFxChain?.update(this.mix.fx, this.bpm);
  }

  public getSampleRate(): number {
    return this.ctx?.sampleRate ?? this.cachedSynth?.sampleRate ?? 48000;
  }

  public getDurationSec(): number {
    return this.beatBuffer?.duration ?? this.beatDurationSec;
  }

  public getLatencyInfo(): LatencyInfo {
    const baseMs = Math.round((this.ctx?.baseLatency ?? 0) * 1000 * 10) / 10;
    const outputMs = Math.round((this.ctx?.outputLatency ?? 0) * 1000 * 10) / 10;
    const autoOffsetMs = Math.round(baseMs + outputMs);
    return {
      baseLatencyMs: baseMs,
      outputLatencyMs: outputMs,
      autoOffsetMs,
    };
  }

  private emitLatencyInfo() {
    this.callbacks.onLatencyInfo?.(this.getLatencyInfo());
  }

  /**
   * Decodes a user-provided local audio file (WAV/MP3/M4A/OGG) and extracts
   * waveform peaks via copyFromChannel() so Safari never mutates the playback AudioBuffer.
   */
  public async loadLocalBeatFile(file: File): Promise<LoadedBeatSummary> {
    const ctx = this.unlockContextSync();
    this.stop();
    const arrayBuffer = await file.arrayBuffer();
    const decoded = await ctx.decodeAudioData(arrayBuffer);
    this.pendingBuiltinBeatId = null;
    this.cachedSynth = null;
    this.beatBuffer = decoded;
    this.beatDurationSec = decoded.duration;
    this.currentPositionSec = 0;
    this.callbacks.onTimeUpdate?.(0);

    return {
      durationSec: decoded.duration,
      peaks: extractPeaksSafely(decoded, 320),
      sampleRate: decoded.sampleRate,
    };
  }

  public async armMicrophone(): Promise<boolean> {
    const ctx = this.unlockContextSync();
    setAudioSessionMode('play-and-record');

    if (this.recorderWorklet && this.mediaStream?.active) {
      return true;
    }

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      this.callbacks.onError?.(
        'このブラウザはマイク録音に対応していません。HTTPS環境のSafariまたはChromeで開いてください。'
      );
      return false;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: false,
          noiseSuppression: false,
          autoGainControl: false,
          channelCount: 1,
        },
        video: false,
      });

      if (!this.workletLoaded) {
        await ctx.audioWorklet.addModule('/worklets/pcm-recorder-processor.js');
        this.workletLoaded = true;
      }

      this.mediaStream = stream;
      this.micSource = ctx.createMediaStreamSource(stream);
      this.recorderWorklet = new AudioWorkletNode(ctx, 'pcm-recorder-processor', {
        numberOfInputs: 1,
        numberOfOutputs: 1,
        channelCount: 1,
      });

      this.silentSink = ctx.createGain();
      this.silentSink.gain.value = 0;

      this.recorderWorklet.port.onmessage = (event: MessageEvent) => {
        const msg = event.data;
        if (!msg || typeof msg !== 'object') return;

        if (msg.type === 'meter') {
          this.callbacks.onMeter?.({
            rms: msg.rms,
            peak: msg.peak,
            clipped: msg.clipped,
          });
        } else if (msg.type === 'pcm' && msg.samples instanceof Float32Array) {
          this.recordedChunks.push(msg.samples);
          this.recordedSampleCount += msg.samples.length;
        } else if (msg.type === 'stopped') {
          this.finalizeRecording();
        }
      };

      this.micSource.connect(this.recorderWorklet);
      this.recorderWorklet.connect(this.silentSink);
      this.silentSink.connect(ctx.destination);

      this.emitLatencyInfo();
      return true;
    } catch (err) {
      const message =
        err instanceof DOMException && err.name === 'NotAllowedError'
          ? 'マイクへのアクセスが拒否されました。ブラウザのサイト設定からマイクを許可してください。'
          : 'マイクの初期化に失敗しました。接続状態を確認してください。';
      this.callbacks.onError?.(message);
      return false;
    }
  }

  public play(startSec?: number): void {
    const ctx = this.unlockContextSync();
    const beat = this.ensureBeatBufferReady(ctx);
    if (!beat) return;

    if (ctx.state === 'suspended') {
      void ctx.resume();
    }

    this.stopSourcesOnly();
    setAudioSessionMode('playback');
    void wakeLockManager.acquire();

    const targetStart =
      typeof startSec === 'number'
        ? Math.max(0, Math.min(startSec, beat.duration))
        : this.currentPositionSec >= beat.duration - 0.05
          ? 0
          : this.currentPositionSec;

    this.startPlaybackGraph(ctx, beat, targetStart, true);
    this.transport = 'playing';
    this.callbacks.onTransportChange?.('playing');
    this.startPlayheadLoop();
  }

  public async startRecording(startSec?: number): Promise<boolean> {
    const ctx = this.unlockContextSync();
    const beat = this.ensureBeatBufferReady(ctx);
    if (!beat) return false;

    const armed = await this.armMicrophone();
    if (!armed || !this.recorderWorklet) return false;

    if (ctx.state === 'suspended') {
      await ctx.resume();
    }

    this.stopSourcesOnly();
    setAudioSessionMode('play-and-record');
    void wakeLockManager.acquire();

    const targetStart =
      typeof startSec === 'number'
        ? Math.max(0, Math.min(startSec, beat.duration))
        : this.currentPositionSec >= beat.duration - 0.05
          ? 0
          : this.currentPositionSec;

    this.recordedChunks = [];
    this.recordedSampleCount = 0;
    this.recordingStartTimelineSec = targetStart;

    this.startPlaybackGraph(ctx, beat, targetStart, false);
    this.recorderWorklet.port.postMessage({ type: 'start' });

    this.transport = 'recording';
    this.callbacks.onTransportChange?.('recording');
    this.startPlayheadLoop();
    return true;
  }

  public stop(): Promise<VocalTake | null> {
    const wasRecording = this.transport === 'recording';
    this.stopSourcesOnly();
    this.stopPlayheadLoop();
    void wakeLockManager.release();

    this.transport = 'stopped';
    this.callbacks.onTransportChange?.('stopped');

    if (wasRecording && this.recorderWorklet) {
      return new Promise((resolve) => {
        this.stopResolve = resolve;
        this.recorderWorklet?.port.postMessage({ type: 'stop' });
      });
    }

    setAudioSessionMode('playback');
    return Promise.resolve(null);
  }

  public seek(positionSec: number): void {
    const duration = this.getDurationSec();
    const clamped = Math.max(0, Math.min(positionSec, duration));
    this.currentPositionSec = clamped;
    this.callbacks.onTimeUpdate?.(clamped);

    if (this.transport === 'playing') {
      this.play(clamped);
    }
  }

  public clearVocalTake(): void {
    if (this.transport === 'playing') {
      void this.stop();
    }
    this.vocalTake = null;
    this.callbacks.onTakeRecorded?.(null as unknown as VocalTake);
  }

  public updateMix(next: MixSettings): void {
    const prevManualOffset = this.mix.manualOffsetMs;
    const prevGate = this.mix.fx.gate;
    const gateChanged =
      prevGate.enabled !== next.fx.gate.enabled ||
      prevGate.thresholdDb !== next.fx.gate.thresholdDb ||
      prevGate.releaseMs !== next.fx.gate.releaseMs;

    this.mix = { ...next };
    this.applyMixNodes();

    if (this.transport === 'playing' && (prevManualOffset !== next.manualOffsetMs || gateChanged)) {
      this.play(this.currentPositionSec);
    }
  }

  public async exportMp3(
    kbps = 192,
    onProgress?: (percent: number) => void
  ): Promise<ExportResult> {
    const ctx = this.unlockContextSync();
    const beat = this.ensureBeatBufferReady(ctx);
    if (!beat) {
      throw new Error('ビートが読み込まれていません。');
    }
    const sampleRate = this.getSampleRate();
    return renderMixToMp3(
      {
        beatBuffer: beat,
        vocalTake: this.vocalTake,
        mix: this.mix,
        bpm: this.bpm,
        sampleRate,
      },
      kbps,
      onProgress
    );
  }

  public dispose(): void {
    void this.stop();
    this.mediaStream?.getTracks().forEach((t) => t.stop());
    this.mediaStream = null;
    this.micSource?.disconnect();
    this.recorderWorklet?.disconnect();
    this.silentSink?.disconnect();
    this.vocalFxChain?.dispose();
    void this.ctx?.close();
    this.ctx = null;
  }

  private applyMixNodes(): void {
    if (!this.ctx || !this.beatGainNode || !this.vocalGainNode || !this.vocalPannerNode) return;
    const now = this.ctx.currentTime;

    const beatAudible = !this.mix.beatMuted && !this.mix.vocalSolo;
    this.beatGainNode.gain.setTargetAtTime(beatAudible ? this.mix.beatVolume : 0, now, 0.015);

    const vocalAudible = !this.mix.vocalMuted;
    this.vocalGainNode.gain.setTargetAtTime(vocalAudible ? this.mix.vocalVolume : 0, now, 0.015);
    this.vocalPannerNode.pan.setTargetAtTime(this.mix.vocalPan, now, 0.015);

    this.vocalFxChain?.update(this.mix.fx, this.bpm);
  }

  private startPlaybackGraph(
    ctx: AudioContext,
    beat: AudioBuffer,
    timelineStartSec: number,
    includeVocal: boolean
  ): void {
    if (!this.beatGainNode) return;

    const startAt = ctx.currentTime + 0.02;
    this.playbackOriginCtxTime = startAt;
    this.playbackOriginTimelineSec = timelineStartSec;

    const beatSrc = ctx.createBufferSource();
    beatSrc.buffer = beat;
    beatSrc.connect(this.beatGainNode);
    const beatRemaining = Math.max(0, beat.duration - timelineStartSec);
    beatSrc.start(startAt, timelineStartSec, beatRemaining);
    beatSrc.onended = () => {
      if (this.activeBeatSource === beatSrc) {
        this.activeBeatSource = null;
        if (this.transport === 'playing' || this.transport === 'recording') {
          this.currentPositionSec = 0;
          this.callbacks.onTimeUpdate?.(0);
          void this.stop();
        }
      }
    };
    this.activeBeatSource = beatSrc;

    if (includeVocal && this.vocalTake && this.vocalFxChain) {
      const gatedSamples = applyNoiseGateToSamples(
        this.vocalTake.samples,
        this.vocalTake.sampleRate,
        this.mix.fx.gate
      );
      const vocalBuffer = ctx.createBuffer(1, gatedSamples.length, this.vocalTake.sampleRate);
      vocalBuffer.copyToChannel(gatedSamples, 0);

      const vocalSrc = ctx.createBufferSource();
      vocalSrc.buffer = vocalBuffer;
      vocalSrc.connect(this.vocalFxChain.input);

      const effectiveStartSec =
        this.vocalTake.recordedStartSec -
        this.vocalTake.autoOffsetMs / 1000 +
        this.mix.manualOffsetMs / 1000;

      const deltaFromPlayhead = effectiveStartSec - timelineStartSec;

      if (deltaFromPlayhead >= 0) {
        vocalSrc.start(startAt + deltaFromPlayhead, 0);
        this.activeVocalSource = vocalSrc;
      } else {
        const bufferOffset = -deltaFromPlayhead;
        if (bufferOffset < this.vocalTake.durationSec) {
          vocalSrc.start(startAt, bufferOffset);
          this.activeVocalSource = vocalSrc;
        }
      }
    }
  }

  private finalizeRecording(): void {
    setAudioSessionMode('playback');

    if (this.recordedSampleCount === 0 || !this.ctx) {
      this.stopResolve?.(null);
      this.stopResolve = null;
      return;
    }

    const merged = new Float32Array(this.recordedSampleCount);
    let offset = 0;
    for (const chunk of this.recordedChunks) {
      merged.set(chunk, offset);
      offset += chunk.length;
    }
    this.recordedChunks = [];
    this.recordedSampleCount = 0;

    const latencyInfo = this.getLatencyInfo();
    const sampleRate = this.ctx.sampleRate;

    const take: VocalTake = {
      samples: merged,
      sampleRate,
      recordedStartSec: this.recordingStartTimelineSec,
      autoOffsetMs: latencyInfo.autoOffsetMs,
      durationSec: merged.length / sampleRate,
    };

    this.vocalTake = take;
    this.callbacks.onTakeRecorded?.(take);
    this.stopResolve?.(take);
    this.stopResolve = null;
  }

  private stopSourcesOnly(): void {
    if (this.activeBeatSource) {
      try {
        this.activeBeatSource.onended = null;
        this.activeBeatSource.stop();
        this.activeBeatSource.disconnect();
      } catch {
        // Ignore
      }
      this.activeBeatSource = null;
    }
    if (this.activeVocalSource) {
      try {
        this.activeVocalSource.stop();
        this.activeVocalSource.disconnect();
      } catch {
        // Ignore
      }
      this.activeVocalSource = null;
    }
  }

  private startPlayheadLoop(): void {
    this.stopPlayheadLoop();
    const tick = () => {
      if (!this.ctx || this.transport === 'stopped') return;
      const elapsed = Math.max(0, this.ctx.currentTime - this.playbackOriginCtxTime);
      const pos = Math.min(this.getDurationSec(), this.playbackOriginTimelineSec + elapsed);
      this.currentPositionSec = pos;
      this.callbacks.onTimeUpdate?.(pos);
      this.rafId = requestAnimationFrame(tick);
    };
    this.rafId = requestAnimationFrame(tick);
  }

  private stopPlayheadLoop(): void {
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  }
}
