/**
 * Screen Wake Lock API wrapper to prevent mobile screens from dimming/sleeping
 * during recording or playback.
 */
class WakeLockManager {
  private sentinel: WakeLockSentinel | null = null;
  private shouldHold = false;

  constructor() {
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible' && this.shouldHold) {
          void this.acquire();
        }
      });
    }
  }

  public isSupported(): boolean {
    return typeof navigator !== 'undefined' && 'wakeLock' in navigator;
  }

  public async acquire(): Promise<boolean> {
    this.shouldHold = true;
    if (!this.isSupported()) return false;
    if (this.sentinel && !this.sentinel.released) return true;

    try {
      this.sentinel = await navigator.wakeLock.request('screen');
      this.sentinel.addEventListener('release', () => {
        this.sentinel = null;
      });
      return true;
    } catch {
      return false;
    }
  }

  public async release(): Promise<void> {
    this.shouldHold = false;
    if (!this.sentinel) return;
    try {
      await this.sentinel.release();
    } catch {
      // Ignore release errors
    } finally {
      this.sentinel = null;
    }
  }
}

export const wakeLockManager = new WakeLockManager();
