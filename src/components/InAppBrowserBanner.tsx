import { useState } from 'react';
import { AlertTriangle, Check, Copy } from 'lucide-react';
import type { BrowserEnvironment } from '../platform/environment';

interface InAppBrowserBannerProps {
  env: BrowserEnvironment;
}

export function InAppBrowserBanner({ env }: InAppBrowserBannerProps) {
  const [copied, setCopied] = useState(false);

  if (!env.isInAppBrowser) return null;

  const handleCopyUrl = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Fallback ignored
    }
  };

  return (
    <div
      id="in-app-browser-banner"
      role="alert"
      className="sticky top-0 z-50 border-b border-amber-500/30 bg-amber-950/95 px-3 py-2.5 text-amber-100 backdrop-blur"
    >
      <div className="mx-auto flex max-w-2xl items-center justify-between gap-2 text-xs leading-snug">
        <div className="flex items-start gap-2">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
          <div>
            <p className="font-semibold text-amber-200">
              {env.inAppName} のアプリ内ブラウザを検知しました
            </p>
            <p className="text-amber-100/85">
              録音機能を使うには Safari または Chrome で開いてください。
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={handleCopyUrl}
          className="inline-flex shrink-0 items-center gap-1 rounded-md bg-amber-500/20 px-2.5 py-1.5 text-[11px] font-medium text-amber-200 transition hover:bg-amber-500/30"
        >
          {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
          {copied ? 'コピー済' : 'URLコピー'}
        </button>
      </div>
    </div>
  );
}
