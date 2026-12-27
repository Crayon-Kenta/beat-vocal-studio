export interface BrowserEnvironment {
  isInAppBrowser: boolean;
  inAppName: string | null;
  isIOS: boolean;
  isAndroid: boolean;
  isSecureContext: boolean;
  supportsAudioWorklet: boolean;
}

export function detectBrowserEnvironment(): BrowserEnvironment {
  if (typeof navigator === 'undefined') {
    return {
      isInAppBrowser: false,
      inAppName: null,
      isIOS: false,
      isAndroid: false,
      isSecureContext: true,
      supportsAudioWorklet: false,
    };
  }

  const ua = navigator.userAgent || '';

  let inAppName: string | null = null;
  if (/Instagram/i.test(ua)) {
    inAppName = 'Instagram';
  } else if (/Line\//i.test(ua)) {
    inAppName = 'LINE';
  } else if (/TikTok|BytedanceWebview|musical_ly/i.test(ua)) {
    inAppName = 'TikTok';
  } else if (/Twitter|X-Client/i.test(ua)) {
    inAppName = 'X (Twitter)';
  } else if (/FBAN|FBAV|FB_IAB/i.test(ua)) {
    inAppName = 'Facebook';
  }

  const isIOS =
    /iPad|iPhone|iPod/.test(ua) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const isAndroid = /Android/i.test(ua);

  const isSecureContext = typeof window !== 'undefined' ? window.isSecureContext : true;
  const supportsAudioWorklet =
    typeof AudioContext !== 'undefined' &&
    typeof AudioWorkletNode !== 'undefined';

  return {
    isInAppBrowser: inAppName !== null,
    inAppName,
    isIOS,
    isAndroid,
    isSecureContext,
    supportsAudioWorklet,
  };
}
