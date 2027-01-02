/**
 * Sonido de campana/chime sintético con Web Audio API (0 archivos externos, instantáneo).
 * Se activa al mejorar un producto del carrito o ganar estrellas con Lumi.
 */

let sharedCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === "undefined") return null;
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;
    if (!sharedCtx) sharedCtx = new AudioCtx();
    if (sharedCtx.state === "suspended") {
      void sharedCtx.resume().catch(() => undefined);
    }
    return sharedCtx;
  } catch {
    return null;
  }
}

/** Campana cristalina ascendente para celebrar un reemplazo mejorado en el carrito. */
export function playCelebrationBell(kind: "bell" | "star" = "bell"): void {
  const ctx = getAudioContext();
  if (!ctx) return;
  try {
    const now = ctx.currentTime;
    const notes =
      kind === "bell"
        ? [
            { freq: 880, start: 0, dur: 0.65, gain: 0.16 },      // A5
            { freq: 1318.5, start: 0.08, dur: 0.85, gain: 0.14 }, // E6
            { freq: 1760, start: 0.16, dur: 1.05, gain: 0.1 },   // A6 harmonic shimmer
          ]
        : [
            { freq: 1046.5, start: 0, dur: 0.45, gain: 0.11 },   // C6
            { freq: 1318.5, start: 0.09, dur: 0.55, gain: 0.09 }, // E6
          ];

    for (const n of notes) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(n.freq, now + n.start);
      gain.gain.setValueAtTime(0.0001, now + n.start);
      gain.gain.exponentialRampToValueAtTime(n.gain, now + n.start + 0.018);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + n.start + n.dur);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + n.start);
      osc.stop(now + n.start + n.dur + 0.05);
    }
  } catch {
    // silenciar si el navegador bloqueó audio sin interacción previa
  }
}
