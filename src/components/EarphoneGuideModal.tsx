import { Headphones, X } from 'lucide-react';

interface EarphoneGuideModalProps {
  open: boolean;
  onConfirm: () => void;
  onClose: () => void;
}

export function EarphoneGuideModal({ open, onConfirm, onClose }: EarphoneGuideModalProps) {
  if (!open) return null;

  return (
    <div
      id="earphone-guide-modal"
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/75 p-4 backdrop-blur-xs sm:items-center"
      role="dialog"
      aria-modal="true"
      aria-labelledby="earphone-guide-title"
    >
      <div className="w-full max-w-md rounded-2xl border border-zinc-800 bg-[#14171c] p-5 shadow-2xl">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-500/15 text-amber-400">
              <Headphones className="h-5 w-5" />
            </div>
            <div>
              <h2 id="earphone-guide-title" className="text-base font-semibold text-zinc-100">
                有線イヤホンでの録音を推奨
              </h2>
              <p className="text-xs text-zinc-400">初回録音前ガイド</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="閉じる"
            className="rounded-lg p-1 text-zinc-400 transition hover:bg-zinc-800 hover:text-zinc-200"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-4 space-y-2.5 text-sm leading-relaxed text-zinc-300">
          <p>
            <strong className="text-zinc-100">Bluetoothイヤホン・ヘッドホン</strong>
            は音声の遅延やマイク音質の低下（通話モード化）の原因になります。
          </p>
          <ul className="space-y-1.5 rounded-xl bg-[#0e1116] p-3 text-xs text-zinc-300">
            <li>• 有線イヤホンを片耳だけ装着して、生声を聴きながら歌うのがおすすめです。</li>
            <li>• リアルタイム返し（モニタリング）は遅延防止のため標準OFFになっています。</li>
            <li>• 録音後でも「タイミング微調整スライダー」でミリ秒単位のズレを補正できます。</li>
          </ul>
        </div>

        <div className="mt-5 flex gap-2.5">
          <button
            type="button"
            onClick={onClose}
            className="flex-1 rounded-xl border border-zinc-700/80 bg-zinc-900 py-2.5 text-sm font-medium text-zinc-300 transition hover:bg-zinc-800"
          >
            キャンセル
          </button>
          <button
            id="confirm-earphone-guide-btn"
            type="button"
            onClick={onConfirm}
            className="flex-1 rounded-xl bg-red-600 py-2.5 text-sm font-semibold text-white transition hover:bg-red-500 active:scale-[0.99]"
          >
            OK・録音を開始
          </button>
        </div>
      </div>
    </div>
  );
}
