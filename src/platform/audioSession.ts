/**
 * iOS Safari AudioSession API controller.
 * Switches between 'play-and-record' during vocal recording and 'playback'
 * during playback so iOS routes audio through the proper hardware profile.
 * Safely skipped on Android Chrome / desktop browsers where navigator.audioSession is absent.
 */

type AudioSessionType = 'auto' | 'playback' | 'transient' | 'transient-solo' | 'ambient' | 'play-and-record';

interface NavigatorWithAudioSession extends Navigator {
  audioSession?: {
    type: AudioSessionType;
  };
}

export function isAudioSessionSupported(): boolean {
  return typeof navigator !== 'undefined' && 'audioSession' in navigator;
}

export function setAudioSessionMode(mode: 'play-and-record' | 'playback'): boolean {
  if (!isAudioSessionSupported()) {
    return false;
  }
  try {
    const nav = navigator as NavigatorWithAudioSession;
    if (nav.audioSession) {
      nav.audioSession.type = mode;
      return true;
    }
  } catch {
    // Some WebKit builds may reject unsupported transitions; fail safely
  }
  return false;
}
