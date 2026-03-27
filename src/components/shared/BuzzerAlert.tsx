import { useEffect, useRef, useCallback } from "react";
import { BellRing, Volume2, VolumeX } from "lucide-react";

interface BuzzerAlertProps {
  isActive: boolean;
  muted: boolean;
  onToggleMute: () => void;
}

const BuzzerAlert = ({ isActive, muted, onToggleMute }: BuzzerAlertProps) => {
  const audioCtxRef = useRef<AudioContext | null>(null);
  const oscillatorRef = useRef<OscillatorNode | null>(null);
  const lfoRef = useRef<OscillatorNode | null>(null);

  const startBuzzer = useCallback(() => {
    if (muted) return;
    try {
      const ctx = new AudioContext();
      audioCtxRef.current = ctx;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "square";
      osc.frequency.setValueAtTime(800, ctx.currentTime);
      gain.gain.setValueAtTime(0.15, ctx.currentTime);

      const lfo = ctx.createOscillator();
      const lfoGain = ctx.createGain();
      lfo.frequency.setValueAtTime(4, ctx.currentTime);
      lfoGain.gain.setValueAtTime(0.1, ctx.currentTime);
      lfo.connect(lfoGain);
      lfoGain.connect(gain.gain);
      lfo.start();
      lfoRef.current = lfo;

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      oscillatorRef.current = osc;
    } catch {
      // Audio API not available
    }
  }, [muted]);

  const stopBuzzer = useCallback(() => {
    lfoRef.current?.stop();
    lfoRef.current = null;
    oscillatorRef.current?.stop();
    oscillatorRef.current = null;
    audioCtxRef.current?.close();
    audioCtxRef.current = null;
  }, []);

  useEffect(() => {
    if (isActive) {
      startBuzzer();
    } else {
      stopBuzzer();
    }
    return () => stopBuzzer();
  }, [isActive, startBuzzer, stopBuzzer]);

  return (
    <div className="flex items-center justify-between gap-4 rounded-2xl border border-border/60 bg-card/90 px-4 py-3 shadow-[0_18px_40px_-28px_rgba(15,23,42,0.35)] backdrop-blur-sm">
      <div className="flex min-w-0 items-center gap-3">
        <div
          className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl border ${
            isActive && !muted
              ? "border-primary/20 bg-primary/10 text-primary"
              : "border-border/60 bg-secondary/50 text-muted-foreground"
          }`}
        >
          <BellRing size={17} />
        </div>

        <div className="min-w-0">
          <p className="text-sm font-semibold text-foreground">
            {muted ? "Son coupe" : "Son actif"}
          </p>
          <p className="text-xs text-muted-foreground">
            {isActive ? "Alerte sonore disponible" : "Aucune alerte en cours"}
          </p>
        </div>
      </div>

      <div className="flex items-center gap-3">
        {isActive && !muted && (
          <span className="rounded-full border border-destructive/20 bg-destructive/5 px-2.5 py-1 text-[11px] font-mono font-semibold uppercase tracking-wider text-destructive animate-pulse-alert">
            Alarme active
          </span>
        )}

        <button
          onClick={onToggleMute}
          className={`inline-flex items-center gap-2 rounded-xl px-3 py-2 text-sm font-medium transition-colors ${
            muted
              ? "bg-muted text-muted-foreground hover:bg-secondary"
              : "bg-secondary text-secondary-foreground hover:bg-primary hover:text-primary-foreground"
          }`}
        >
          {muted ? <VolumeX size={15} /> : <Volume2 size={15} />}
          {muted ? "Activer" : "Couper"}
        </button>
      </div>
    </div>
  );
};

export default BuzzerAlert;
