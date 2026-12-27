import { ExternalLink, Lock, X } from 'lucide-react';
import { CTA_CONFIG, type LockedProFeature } from '../config/ctaConfig';

interface ProServiceModalProps {
  feature: LockedProFeature | null;
  onClose: () => void;
}

export function ProServiceModal({ feature, onClose }: ProServiceModalProps) {
  if (!feature) return null;

  const targetUrl = CTA_CONFIG[feature.ctaUrlKey];

  return (
    <div
      id="pro-service-modal"
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/75 p-4 backdrop-blur-xs sm:items-center"
      role="dialog"
      aria-modal="true"
      aria-labelledby="pro-service-title"
    >
      <div className="w-full max-w-md rounded-2xl border border-zinc-800 bg-[#14171c] p-5 shadow-2xl">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-500/15 text-amber-400">
              <Lock className="h-5 w-5" />
            </div>
            <div>
              <span className="text-[11px] font-semibold tracking-wider text-amber-400">
                PRO ENGINEER SERVICE
              </span>
              <h2 id="pro-service-title" className="text-base font-semibold text-zinc-100">
                {feature.name}
              </h2>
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

        <p className="mt-4 text-sm leading-relaxed text-zinc-300">
          プロのエンジニアによる本格仕上げをご案内しています。{feature.description}
        </p>

        <div className="mt-3 rounded-xl bg-[#0e1116] p-3 text-xs text-zinc-400">
          ブラウザで録ったデモ音源をそのまま共有いただければ、方向性のヒアリングから本録り・ミックスまでスムーズに対応します。
        </div>

        <div className="mt-5 flex flex-col gap-2">
          <a
            href={targetUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-amber-500 py-2.5 text-sm font-semibold text-zinc-950 transition hover:bg-amber-400"
          >
            <span>{feature.ctaButtonLabel}</span>
            <ExternalLink className="h-4 w-4" />
          </a>
          <button
            type="button"
            onClick={onClose}
            className="w-full rounded-xl border border-zinc-800 bg-zinc-900 py-2.5 text-sm font-medium text-zinc-300 transition hover:bg-zinc-800"
          >
            スタジオに戻る
          </button>
        </div>
      </div>
    </div>
  );
}
