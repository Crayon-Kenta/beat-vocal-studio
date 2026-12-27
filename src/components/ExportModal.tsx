import { useState } from 'react';
import { CheckCircle2, Download, ExternalLink, Loader2, Sparkles, X } from 'lucide-react';
import type { ExportResult } from '../audio/wavExporter';
import { CTA_CONFIG } from '../config/ctaConfig';

interface ExportModalProps {
  open: boolean;
  beatName: string;
  hasVocal: boolean;
  sampleRate: number;
  onExportMp3: (onProgress: (percent: number) => void) => Promise<ExportResult>;
  onClose: () => void;
}

export function ExportModal({
  open,
  beatName,
  hasVocal,
  sampleRate,
  onExportMp3,
  onClose,
}: ExportModalProps) {
  const [exporting, setExporting] = useState(false);
  const [progress, setProgress] = useState(0);
  const [exportedInfo, setExportedInfo] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  if (!open) return null;

  const handleDownloadDemo = async () => {
    setExporting(true);
    setProgress(0);
    setError(null);
    setExportedInfo(null);
    try {
      const result = await onExportMp3((pct) => setProgress(pct));

      const url = URL.createObjectURL(result.blob);
      const a = document.createElement('a');
      const safeName = beatName.replace(/[^a-zA-Z0-9_-]+/g, '_').slice(0, 32);
      a.href = url;
      a.download = `${safeName}_demo_mix_192kbps.mp3`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(() => URL.revokeObjectURL(url), 5000);

      const sizeStr =
        result.blob.size >= 1024 * 1024
          ? `${(result.blob.size / (1024 * 1024)).toFixed(2)} MB`
          : `${Math.round(result.blob.size / 1024)} KB`;

      setExportedInfo(
        `書き出し完了: MP3 (${result.kbps} kbps) / ${(result.sampleRate / 1000).toFixed(1)}kHz / ${sizeStr}`
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : 'MP3の書き出しに失敗しました。');
    } finally {
      setExporting(false);
    }
  };

  return (
    <div
      id="export-modal"
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/75 p-4 backdrop-blur-xs sm:items-center"
      role="dialog"
      aria-modal="true"
      aria-labelledby="export-modal-title"
    >
      <div className="w-full max-w-md rounded-xl border border-[#343a46] bg-[#1c2026] p-5 shadow-2xl">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 id="export-modal-title" className="text-sm font-bold tracking-wide text-zinc-100">
              BOUNCE TO MP3 / 音源書き出し
            </h2>
            <p className="mt-0.5 text-xs text-zinc-400">
              完全ブラウザ処理（サーバー送信ゼロ / {(sampleRate / 1000).toFixed(1)}kHz）
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="閉じる"
            className="rounded p-1 text-zinc-400 transition hover:bg-[#2a303a] hover:text-zinc-200"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {!hasVocal && (
          <div className="mt-3 rounded border border-amber-500/35 bg-amber-500/10 px-3 py-2 text-xs text-amber-200">
            ボーカルが未録音のため、現在はビートのみが書き出されます。
          </div>
        )}

        <div className="mt-4 space-y-3">
          {/* Option 1: Free Demo MP3 (192 kbps) */}
          <div className="rounded-lg border border-[#2d323b] bg-[#13161b] p-3.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-zinc-200">
                1. 無料デモ音源をダウンロード
              </span>
              <span className="rounded border border-[#343a46] bg-[#1c2026] px-2 py-0.5 font-mono-tabular text-[10px] font-semibold text-zinc-300">
                MP3 / 192 kbps
              </span>
            </div>

            <p className="mt-1.5 text-xs text-zinc-400">
              現在のエフェクト・音量・タイミング補正を反映した軽量 MP3（192 kbps）を生成して保存します。
            </p>

            <button
              id="export-download-btn"
              type="button"
              onClick={handleDownloadDemo}
              disabled={exporting}
              className="mt-3 inline-flex w-full items-center justify-center gap-2 rounded-lg bg-zinc-100 py-2.5 text-xs font-bold tracking-wide text-zinc-950 transition hover:bg-white disabled:opacity-60"
            >
              {exporting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>MP3 エンコード中... {progress}%</span>
                </>
              ) : (
                <>
                  <Download className="h-4 w-4" />
                  <span>無料デモ音源をダウンロード（MP3 192kbps）</span>
                </>
              )}
            </button>

            {exportedInfo && (
              <div className="mt-2 flex items-center gap-1.5 text-xs text-emerald-400">
                <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                <span>{exportedInfo}</span>
              </div>
            )}
            {error && <p className="mt-2 text-xs text-red-400">{error}</p>}
          </div>

          {/* Option 2: Pro Studio / Online Mix / Beat License CTA */}
          <div className="rounded-lg border border-amber-500/35 bg-amber-500/8 p-3.5">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-amber-300">
              <Sparkles className="h-3.5 w-3.5" />
              <span>2. プロ品質で仕上げる</span>
            </div>
            <p className="mt-1 text-xs leading-relaxed text-zinc-300">
              気に入ったデモができたら、スタジオ本録り・オンラインミックスやビートの商用ライセンス購入へ進めます。
            </p>
            <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
              <a
                href={CTA_CONFIG.onlineMixUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-amber-500 px-3 py-2 text-xs font-semibold text-zinc-950 transition hover:bg-amber-400"
              >
                <span>本録り・ミックス相談</span>
                <ExternalLink className="h-3.5 w-3.5" />
              </a>
              <a
                href={CTA_CONFIG.beatLicenseUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-amber-500/40 bg-[#1c2026] px-3 py-2 text-xs font-semibold text-amber-200 transition hover:bg-[#262b33]"
              >
                <span>ビートライセンス購入</span>
                <ExternalLink className="h-3.5 w-3.5" />
              </a>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
