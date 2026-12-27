import { createVocalFxChain, type VocalFxChainHandle } from './fxChain';
import { generateTestBeatBuffer } from './testBeatGenerator';
import { renderMixToMp3, renderMixToWav, type ExportResult } from './wavExporter';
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

export interface AudioEngineCallbacks {
  onMeter?: (meter: MeterData) => void;
  onTransportChange?: (state: TransportState) => void;
  onTimeUpdate?: (positionSec: number) => void;
  onTakeRecorded?: (take: VocalTake) => void;
  onLatencyInfo?: (info: LatencyInfo) => void;
  onSampleRateChange?: (sampleRate: number) => void;
  onError?: (message: string) => void;
}

/**
 * Core Web Audio engine managing:
 * - Single dynamic sampleRate AudioContext (unlocked synchronously on user gesture)
 * - AudioWorkletNode raw Float32 PCM recording (MediaRecorder strictly unused)
 * - Built-in synthesized test beats & local audio file beat loading
 * - Non-destructive vocal FX playback with automatic + manual latency offset
 * - Real-time input level metering before & during recording
 */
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

  // Playback graph
  private beatBuffer: AudioBuffer | null = null;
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
  private callbacks: AudioEngineCallbacks;

  constructor(initialMix: MixSettings, callbacks: AudioEngineCallbacks) {
    this.mix = { ...initialMix };
    this.callbacks = callbacks;
  }

  /**
   * Synchronously creates and resumes AudioContext inside a user gesture handler.
   * Essential for iOS Safari / Android Chrome autoplay policies.
   */
  public unlockContextSync(): AudioContext {
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.ctx = new AudioCtx({ latencyHint: 'interactive' });

      this.masterLimiter = this.ctx.createDynamicsCompressor();
      this.masterLimiter.threshold.value = -1.5;
      this.masterLimiter.knee.value = 3;
      this.masterLimiter.ratio.value = 12;
      this.masterLimiter.attack.value = 0.002;
      this.masterLimiter.release.value = 0.08;
      this.masterLimiter.connect(this.ctx.destination);

      this.beatGainNode = this.ctx.createGain();
      this.beatGainNode.connect(this.masterLimiter);

      this.vocalFxChain = createVocalFxChain(
        this.ctx,
        this.mix.vocalPreset,
        this.mix.vocalFxAmount
      );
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
      // Called synchronously within user interaction event
      void this.ctx.resume();
    }
    return this.ctx;
  }

  public getSampleRate(): number {
    return this.ctx?.sampleRate ?? 48000;
  }

  public getBeatBuffer(): AudioBuffer | null {
    return this.beatBuffer;
  }

  public getVocalTake(): VocalTake | null {
    return this.vocalTake;
  }

  public getDurationSec(): number {
    return this.beatBuffer?.duration ?? 0;
  }

  public getLatencyInfo(): LatencyInfo {
    const baseMs = Math.round(((this.ctx?.baseLatency ?? 0) * 1000) * 10) / 10;
    const outputMs = Math.round(((this.ctx?.outputLatency ?? 0) * 1000) * 10) / 10;
    // Use measured base+output latency; fallback to conservative 0ms if browser reports 0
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
   * Loads one of the built-in synthesized test beats at the active AudioContext sampleRate.
   */
  public async loadBuiltinBeat(beatId: BuiltinBeatId): Promise<AudioBuffer> {
    const ctx = this.unlockContextSync();
    this.stop();
    const buffer = await generateTestBeatBuffer(beatId, ctx.sampleRate);
    this.beatBuffer = buffer;
    this.currentPositionSec = 0;
    this.callbacks.onTimeUpdate?.(0);
    return buffer;
  }

  /**
   * Loads a user-provided local audio file (WAV/MP3/M4A/OGG) completely client-side.
   */
  public async loadLocalBeatFile(file: File): Promise<AudioBuffer> {
    const ctx = this.unlockContextSync();
    this.stop();
    const arrayBuffer = await file.arrayBuffer();
    const decoded = await ctx.decodeAudioData(arrayBuffer);
    this.beatBuffer = decoded;
    this.currentPositionSec = 0;
    this.callbacks.onTimeUpdate?.(0);
    return decoded;
  }

  /**
   * Requests microphone permission with all speech/call DSP disabled
   * and connects it to the AudioWorkletNode for live input metering & PCM capture.
   */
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
      // Strictly disable all voice/call processing & force mono to reduce load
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

      // Zero-gain sink keeps the worklet active in all browsers while keeping monitoring OFF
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

  public isMicArmed(): boolean {
    return Boolean(this.recorderWorklet && this.mediaStream?.active);
  }

  /**
   * Starts playback from `startSec` (or current playhead position).
   */
  public play(startSec?: number): void {
    if (!this.beatBuffer) return;
    const ctx = this.unlockContextSync();
    if (ctx.state === 'suspended') {
      void ctx.resume();
    }

    this.stopSourcesOnly();
    setAudioSessionMode('playback');
    void wakeLockManager.acquire();

    const targetStart =
      typeof startSec === 'number'
        ? Math.max(0, Math.min(startSec, this.beatBuffer.duration))
        : this.currentPositionSec >= this.beatBuffer.duration - 0.05
          ? 0
          : this.currentPositionSec;

    this.startPlaybackGraph(ctx, targetStart, true);
    this.transport = 'playing';
    this.callbacks.onTransportChange?.('playing');
    this.startPlayheadLoop();
  }

  /**
   * Starts vocal recording while playing the beat track.
   * Monitoring of the live microphone is OFF by default.
   */
  public async startRecording(startSec?: number): Promise<boolean> {
    if (!this.beatBuffer) return false;
    const ctx = this.unlockContextSync();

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
        ? Math.max(0, Math.min(startSec, this.beatBuffer.duration))
        : this.currentPositionSec >= this.beatBuffer.duration - 0.05
          ? 0
          : this.currentPositionSec;

    this.recordedChunks = [];
    this.recordedSampleCount = 0;
    this.recordingStartTimelineSec = targetStart;

    // Start beat playback (mute old vocal take while recording new main take)
    this.startPlaybackGraph(ctx, targetStart, false);
    this.recorderWorklet.port.postMessage({ type: 'start' });

    this.transport = 'recording';
    this.callbacks.onTransportChange?.('recording');
    this.startPlayheadLoop();
    return true;
  }

  /**
   * Stops playback or recording. If recording, flushes PCM from AudioWorklet
   * and applies automatic latency compensation.
   */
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
      this.stop();
    }
    this.vocalTake = null;
    this.callbacks.onTakeRecorded?.(null as unknown as VocalTake);
  }

  public updateMix(next: MixSettings): void {
    const prevManualOffset = this.mix.manualOffsetMs;
    this.mix = { ...next };
    this.applyMixNodes();

    // If latency slider moved while playing, reschedule playback cleanly at current position
    if (this.transport === 'playing' && prevManualOffset !== next.manualOffsetMs) {
      this.play(this.currentPositionSec);
    }
  }

  public async exportWav(): Promise<ExportResult> {
    if (!this.beatBuffer) {
      throw new Error('ビートが読み込まれていません。');
    }
    const sampleRate = this.getSampleRate();
    return renderMixToWav({
      beatBuffer: this.beatBuffer,
      vocalTake: this.vocalTake,
      mix: this.mix,
      sampleRate,
    });
  }

  public async exportMp3(
    kbps = 192,
    onProgress?: (percent: number) => void
  ): Promise<ExportResult> {
    if (!this.beatBuffer) {
      throw new Error('ビートが読み込まれていません。');
    }
    const sampleRate = this.getSampleRate();
    return renderMixToMp3(
      {
        beatBuffer: this.beatBuffer,
        vocalTake: this.vocalTake,
        mix: this.mix,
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

    this.vocalFxChain?.update(this.mix.vocalPreset, this.mix.vocalFxAmount);
  }

  private startPlaybackGraph(
    ctx: AudioContext,
    timelineStartSec: number,
    includeVocal: boolean
  ): void {
    if (!this.beatBuffer || !this.beatGainNode) return;

    const startAt = ctx.currentTime + 0.02; // tiny lookahead for tight beat/vocal sync
    this.playbackOriginCtxTime = startAt;
    this.playbackOriginTimelineSec = timelineStartSec;

    // 1. Beat source
    const beatSrc = ctx.createBufferSource();
    beatSrc.buffer = this.beatBuffer;
    beatSrc.connect(this.beatGainNode);
    const beatRemaining = Math.max(0, this.beatBuffer.duration - timelineStartSec);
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

    // 2. Vocal source (non-destructive FX + auto/manual latency offset)
    if (includeVocal && this.vocalTake && this.vocalFxChain) {
      const vocalBuffer = ctx.createBuffer(
        1,
        this.vocalTake.samples.length,
        this.vocalTake.sampleRate
      );
      vocalBuffer.copyToChannel(new Float32Array(this.vocalTake.samples), 0);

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

    // Merge Float32 PCM chunks into a single contiguous mono buffer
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
        // Ignore already stopped source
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
