/**
 * Play a short notification sound using the Web Audio API (no audio asset
 * needed). Best-effort: if audio is unavailable or blocked by the browser's
 * autoplay policy, it fails silently. Browsers allow this once the user has
 * interacted with the page (e.g. clicking "Start Processing"), which has
 * always happened before a resume finishes generating.
 *
 * The sound can be muted; the choice is remembered in localStorage and shared
 * across the app via a change event (read with useSyncExternalStore).
 */

const MUTE_KEY = "resume:beep-muted";
const MUTE_EVENT = "resume:beep-muted-change";

/** Whether the ready sound is muted. */
export function readBeepMuted(): boolean {
  try {
    return localStorage.getItem(MUTE_KEY) === "1";
  } catch {
    return false;
  }
}

/** Mute or unmute the ready sound (persisted); notifies subscribers. */
export function setBeepMuted(muted: boolean): void {
  try {
    localStorage.setItem(MUTE_KEY, muted ? "1" : "0");
  } catch {
    // storage unavailable: the preference just won't persist
  }
  if (typeof window !== "undefined") window.dispatchEvent(new Event(MUTE_EVENT));
}

/** Subscribe to mute changes (for useSyncExternalStore). */
export function subscribeBeepMuted(onChange: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  window.addEventListener("storage", onChange);
  window.addEventListener(MUTE_EVENT, onChange);
  return () => {
    window.removeEventListener("storage", onChange);
    window.removeEventListener(MUTE_EVENT, onChange);
  };
}

let context: AudioContext | null = null;

function getContext(): AudioContext | null {
  if (typeof window === "undefined") return null;
  const AudioCtx = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) return null;
  context ??= new AudioCtx();
  return context;
}

/** Play a soft, mellow single "ding" (sine tone) that gently fades out over `durationMs` (default 1 second). */
export function playBeep(durationMs = 1000): void {
  if (readBeepMuted()) return;
  try {
    const ctx = getContext();
    if (!ctx) return;
    if (ctx.state === "suspended") void ctx.resume();

    const now = ctx.currentTime;
    const dur = Math.max(0.1, durationMs / 1000);

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.value = 880; // A5 — a soft, mellow tone
    osc.connect(gain);
    gain.connect(ctx.destination);

    // Gentle attack, then a smooth bell-like fade across the whole duration.
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(0.14, now + 0.04);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + dur);

    osc.start(now);
    osc.stop(now + dur);
  } catch {
    // Audio unavailable or blocked; ignore — it's a non-essential cue.
  }
}
