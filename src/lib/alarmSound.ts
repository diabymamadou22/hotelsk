/**
 * Synthesized hotel reception alarms & chimes using Web Audio API.
 * Works completely offline with zero external audio files.
 * Supports strong continuous alarm-clock ringing until manually stopped.
 */

export type AlarmSoundType = 'alarm' | 'bell' | 'chime';

export const ALARM_SOUNDS: Array<{
  id: AlarmSoundType;
  label: string;
  description: string;
}> = [
  {
    id: 'alarm',
    label: 'Réveil fort',
    description: 'Sonnerie intense et rythmée type réveil',
  },
  {
    id: 'bell',
    label: 'Cloche d’hôtel',
    description: 'Triple tintement métallique net',
  },
  {
    id: 'chime',
    label: 'Carillon doux',
    description: 'Accord harmonique clair et chaleureux',
  },
];

let sharedCtx: AudioContext | null = null;
let continuousTimer: ReturnType<typeof setInterval> | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Ctx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctx) return null;
  if (!sharedCtx) {
    sharedCtx = new Ctx();
  }
  if (sharedCtx.state === 'suspended') {
    sharedCtx.resume().catch(() => {
      // Autoplay policies may block until first user gesture
    });
  }
  return sharedCtx;
}

export function unlockAudio(): void {
  getAudioContext();
}

function clampVolume(volumePct?: number): number {
  const pct = typeof volumePct === 'number' ? volumePct : 85;
  return Math.max(0.05, Math.min(1, pct / 100));
}

function playTone(
  ctx: AudioContext,
  freq: number,
  startOffset: number,
  duration: number,
  gainPeak = 0.22,
  type: OscillatorType = 'triangle'
) {
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, ctx.currentTime + startOffset);

  const start = ctx.currentTime + startOffset;
  gain.gain.setValueAtTime(0.0001, start);
  gain.gain.exponentialRampToValueAtTime(Math.max(0.001, gainPeak), start + 0.015);
  gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);

  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(start);
  osc.stop(start + duration + 0.02);
}

/** Crisp two-note gentle chime for approaching end of stay (5 min left). */
export function playGentleReminder(volumePct = 80): void {
  const ctx = getAudioContext();
  if (!ctx) return;
  const vol = clampVolume(volumePct) * 0.16;
  playTone(ctx, 587.33, 0, 0.35, vol, 'sine');
  playTone(ctx, 880.0, 0.18, 0.45, vol, 'sine');
}

/** Single cycle of the selected alarm tone. */
export function playTimeUpAlarm(sound: AlarmSoundType = 'alarm', volumePct = 85): void {
  const ctx = getAudioContext();
  if (!ctx) return;
  const vol = clampVolume(volumePct);

  if (sound === 'alarm') {
    // Punchy digital alarm-clock double-pulse pattern
    const peak = vol * 0.28;
    const bursts = [0.0, 0.18, 0.36, 0.72, 0.9, 1.08];
    bursts.forEach((offset, idx) => {
      playTone(ctx, idx % 2 === 0 ? 1046.5 : 1396.91, offset, 0.13, peak, 'square');
      playTone(ctx, idx % 2 === 0 ? 2093.0 : 2793.83, offset, 0.11, peak * 0.28, 'triangle');
    });
    return;
  }

  if (sound === 'bell') {
    // Resonant triple desk bell
    const peak = vol * 0.32;
    [0.0, 0.42, 0.84].forEach((offset) => {
      playTone(ctx, 1318.51, offset, 0.55, peak, 'triangle');
      playTone(ctx, 2637.02, offset, 0.32, peak * 0.35, 'sine');
      playTone(ctx, 3951.07, offset, 0.18, peak * 0.18, 'sine');
    });
    return;
  }

  // Warm harmonic chime
  const peak = vol * 0.26;
  playTone(ctx, 880.0, 0.0, 0.55, peak, 'triangle');
  playTone(ctx, 1174.66, 0.0, 0.55, peak * 0.6, 'sine');
  playTone(ctx, 1046.5, 0.32, 0.55, peak, 'triangle');
  playTone(ctx, 1318.51, 0.64, 0.85, peak * 1.05, 'triangle');
  playTone(ctx, 1975.53, 0.64, 0.65, peak * 0.4, 'sine');
}

function getCycleIntervalMs(sound: AlarmSoundType): number {
  if (sound === 'alarm') return 1450;
  if (sound === 'bell') return 1650;
  return 1850;
}

/** Starts repeating the selected alarm sound until stopContinuousAlarm() is called. */
export function startContinuousAlarm(sound: AlarmSoundType = 'alarm', volumePct = 85): void {
  stopContinuousAlarm();
  playTimeUpAlarm(sound, volumePct);
  continuousTimer = setInterval(() => {
    playTimeUpAlarm(sound, volumePct);
  }, getCycleIntervalMs(sound));
}

export function stopContinuousAlarm(): void {
  if (continuousTimer !== null) {
    clearInterval(continuousTimer);
    continuousTimer = null;
  }
}

export function isAlarmRinging(): boolean {
  return continuousTimer !== null;
}
