let _lastPlayedAt = 0;
const DEBOUNCE_MS = 1500;

/**
 * Play an alarm tone using the Web Audio API.
 * @param {'warning'|'critical'} level
 */
export function playAlarm(level = "warning") {
  const now = Date.now();
  if (now - _lastPlayedAt < DEBOUNCE_MS) return;
  _lastPlayedAt = now;

  try {
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    const gain = ctx.createGain();
    gain.connect(ctx.destination);
    gain.gain.setValueAtTime(0.35, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.7);

    const osc = ctx.createOscillator();
    osc.connect(gain);
    osc.type = "square";

    if (level === "critical") {
      // Two-tone urgent beep
      osc.frequency.setValueAtTime(960, ctx.currentTime);
      osc.frequency.setValueAtTime(480, ctx.currentTime + 0.12);
      osc.frequency.setValueAtTime(960, ctx.currentTime + 0.24);
      osc.frequency.setValueAtTime(480, ctx.currentTime + 0.36);
    } else {
      // Single warning beep
      osc.frequency.setValueAtTime(660, ctx.currentTime);
      osc.frequency.setValueAtTime(440, ctx.currentTime + 0.15);
    }

    osc.start(ctx.currentTime);
    osc.stop(ctx.currentTime + 0.7);
  } catch (_) {
    // AudioContext may be blocked until user interaction — silently ignore
  }
}
