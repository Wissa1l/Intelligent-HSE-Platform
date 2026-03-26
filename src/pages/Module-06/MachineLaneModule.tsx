import { useState, useRef, useCallback, useEffect } from "react";
import { Volume2, VolumeX, Play, Trash2, RotateCcw, Eye, EyeOff, VideoIcon, Loader2, CheckCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import LanePolygonDrawer from "@/components/LanePolygonDrawer";
import LaneAlertPanel from "@/components/LaneAlertPanel";
import { playAlarm } from "@/utils/sound";

const MACHINE_LANE_API_BASE = import.meta.env.VITE_MACHINE_LANE_API_URL ?? "http://localhost:8003";
const API_BASE = MACHINE_LANE_API_BASE.replace(/\/$/, "");
const WS_BASE = API_BASE.replace(/^http/, "ws");

const PREDEFINED_VIDEOS = [
  { key: "forklift_warehouse", label: "Entrepôt Chariot Élévateur" },
  { key: "construction_site",  label: "Chantier de Construction"   },
];

const STEPS = [
  { n: "01", label: "Charger une vidéo",       sub: "Sélectionnez la vidéo à analyser."                         },
  { n: "02", label: "Tracer la voie",           sub: "Dessinez un polygone sur l'image pour définir la zone."    },
  { n: "03", label: "Modifier si besoin",       sub: "Supprimez ou redessinez le polygone à tout moment."        },
  { n: "04", label: "Démarrer le traitement",   sub: "Lancez la détection des intrusions en temps réel."         },
];

interface Alert {
  level: "CRITIQUE" | "DANGER" | "ALERTE";
  message: string;
  timestamp: string;
}

const MachineLaneModule = () => {
  const [phase, setPhase] = useState<"select" | "drawing" | "streaming">("select");
  const [selectedVideoKey, setSelectedVideoKey] = useState<string | null>(null);
  const [pendingVideoKey, setPendingVideoKey] = useState<string>("");
  const [isLoading, setIsLoading] = useState(false);

  const [firstFrame, setFirstFrame] = useState<string | null>(null);
  const [totalFrames, setTotalFrames] = useState(0);
  const [fps, setFps] = useState(0);

  const [polygons, setPolygons] = useState<Record<string, number[][]>>({});
  const [isRedrawing, setIsRedrawing] = useState(false);

  const [currentFrame, setCurrentFrame] = useState<string | null>(null);
  const [frameNumber, setFrameNumber] = useState(0);
  const [isCompleted, setIsCompleted] = useState(false);
  const [alerts, setAlerts] = useState<Alert[]>([]);
  const [isMuted, setIsMuted] = useState(false);
  const [showPolygon, setShowPolygon] = useState(true);

  const videoIdRef = useRef<string | null>(null);
  const isMutedRef = useRef(false);
  const wsRef = useRef<WebSocket | null>(null);

  useEffect(() => { isMutedRef.current = isMuted; }, [isMuted]);

  const selectVideo = useCallback(async (videoKey: string) => {
    setIsLoading(true);
    setSelectedVideoKey(videoKey);
    try {
      const res = await fetch(`${API_BASE}/use_predefined/${videoKey}`, { method: "POST" });
      if (!res.ok) throw new Error(`Erreur: ${res.status}`);
      const info = await res.json();
      videoIdRef.current = info.video_id;
      setTotalFrames(info.total_frames);
      setFps(info.fps);
      setFirstFrame(info.first_frame);
      setPhase("drawing");
      setIsRedrawing(false);
    } catch {
      alert("Erreur lors du chargement de la vidéo. Vérifiez que le fichier existe dans backend/videos/.");
    } finally {
      setIsLoading(false);
    }
  }, []);

  const handlePolygonSaved = useCallback((polygon: number[][], videoKey: string) => {
    setPolygons(prev => ({ ...prev, [videoKey]: polygon }));
    setIsRedrawing(false);
  }, []);

  const handleDeletePolygon = useCallback(() => {
    if (!selectedVideoKey) return;
    setPolygons(prev => { const n = { ...prev }; delete n[selectedVideoKey]; return n; });
  }, [selectedVideoKey]);

  const handleLaunchAnalysis = useCallback(() => {
    if (!videoIdRef.current || !selectedVideoKey) return;
    const polygon = polygons[selectedVideoKey];
    if (!polygon) return;
    setPhase("streaming");
    setCurrentFrame(null);
    setFrameNumber(0);
    setIsCompleted(false);
    setAlerts([]);
    setShowPolygon(true);
    setTimeout(() => connectWebSocket(videoIdRef.current!, polygon), 50);
  }, [selectedVideoKey, polygons]);

  const connectWebSocket = useCallback((vid: string, polygon: number[][]) => {
    const ws = new WebSocket(`${WS_BASE}/ws/${vid}`);
    wsRef.current = ws;
    ws.onopen = () => ws.send(JSON.stringify({ type: "set_polygon", polygon }));
    ws.onmessage = (event) => {
      const data = JSON.parse(event.data);
      if (data.type === "frame") {
        setCurrentFrame(data.frame);
        setFrameNumber(data.frame_number);
        setFps(data.fps);
        if (data.alerts?.length > 0) {
          const now = new Date().toLocaleTimeString("fr-FR");
          setAlerts(prev => [...prev, ...data.alerts.map((a: any) => ({ ...a, timestamp: now }))]);
          if (!isMutedRef.current) {
            playAlarm(data.alerts.some((a: any) => a.level === "DANGER") ? "critical" : "warning");
          }
        }
      } else if (data.type === "completed") {
        setIsCompleted(true);
        wsRef.current = null;
      }
    };
    ws.onerror = console.error;
    ws.onclose = () => { wsRef.current = null; };
  }, []);

  const togglePolygonVisibility = useCallback(() => {
    const next = !showPolygon;
    setShowPolygon(next);
    wsRef.current?.send(JSON.stringify({ type: "toggle_polygon", visible: next }));
  }, [showPolygon]);

  const handleReset = useCallback(() => {
    wsRef.current?.close();
    wsRef.current = null;
    setPhase("select");
    setSelectedVideoKey(null);
    setFirstFrame(null);
    setCurrentFrame(null);
    setFrameNumber(0);
    setTotalFrames(0);
    setFps(0);
    setIsCompleted(false);
    setAlerts([]);
    setIsRedrawing(false);
    videoIdRef.current = null;
  }, []);

  const savedPolygon   = selectedVideoKey ? polygons[selectedVideoKey] : undefined;
  const progress       = totalFrames > 0 ? (frameNumber / totalFrames) * 100 : 0;
  const selectedInfo   = PREDEFINED_VIDEOS.find(v => v.key === selectedVideoKey);
  const hasAlert       = phase === "streaming" && alerts.length > 0;

  /* ── status dot helpers ─────────────────────────────────────────── */
  const dotColor =
    phase === "streaming" && isCompleted    ? "bg-green-500" :
    phase === "streaming" && hasAlert       ? "bg-destructive animate-pulse-alert" :
    phase === "streaming"                   ? "bg-success" :
    phase === "drawing"                     ? "bg-amber-500" :
    "bg-muted-foreground";

  const statusLabel =
    phase === "select"                      ? "En attente" :
    phase === "drawing"                     ? (selectedInfo?.label ?? "Tracé du polygone") :
    isCompleted                             ? "Analyse terminée" :
    "En cours d'analyse";

  return (
    <div className="p-6 space-y-4 h-full flex flex-col">

      {/* ── Header ─────────────────────────────────────────────────── */}
      <div className="flex items-center justify-between gap-3 flex-shrink-0">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Détection Machine Lane</h1>
          <p className="text-sm text-muted-foreground font-mono">
            Surveillance des intrusions dans les voies de circulation des engins
          </p>
        </div>
        <div className="flex items-center gap-1.5">
          <button
            onClick={() => setIsMuted(m => !m)}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-input bg-background text-sm font-mono hover:bg-muted/50 transition-colors"
          >
            {isMuted ? <VolumeX size={14} className="text-muted-foreground" /> : <Volume2 size={14} className="text-muted-foreground" />}
            {isMuted ? "Muet" : "Son activé"}
          </button>
          {phase !== "select" && (
            <button
              onClick={handleReset}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-input bg-background text-sm font-mono hover:bg-muted/50 transition-colors"
            >
              Nouvelle sélection
            </button>
          )}
        </div>
      </div>

      {/* ── Main grid ──────────────────────────────────────────────── */}
      <div className="flex-1 grid grid-cols-1 xl:grid-cols-[1fr_320px] gap-4 min-h-0">

        {/* ── Left: unified video / canvas viewer ── */}
        <div className="flex flex-col min-h-0">
          <div className={`flex-1 flex flex-col rounded-xl overflow-hidden border-2 transition-colors min-h-[400px] ${
            phase === "streaming" && hasAlert
              ? "border-destructive animate-border-glow glow-danger"
              : phase !== "select"
              ? "border-primary/30"
              : "border-border"
          }`}>

            {/* Content area */}
            <div className="relative flex-1 bg-muted overflow-auto">

              {/* SELECT — placeholder */}
              {phase === "select" && (
                <div className="absolute inset-0 flex flex-col items-center justify-center gap-3">
                  <VideoIcon size={40} className="text-muted-foreground/50" />
                  <p className="text-muted-foreground font-mono text-sm text-center">
                    Sélectionnez et chargez une vidéo pour commencer
                  </p>
                </div>
              )}

              {/* DRAWING — polygon canvas */}
              {phase === "drawing" && firstFrame && (
                <div className="p-4">
                  <LanePolygonDrawer
                    key={isRedrawing ? "redraw" : "view"}
                    firstFrame={firstFrame}
                    savedPolygon={(!isRedrawing && savedPolygon) ? savedPolygon : undefined}
                    onConfirm={(poly) => handlePolygonSaved(poly, selectedVideoKey!)}
                  />
                </div>
              )}

              {/* STREAMING — live frames */}
              {phase === "streaming" && (
                <>
                  {currentFrame ? (
                    <img
                      src={`data:image/jpeg;base64,${currentFrame}`}
                      alt="Flux de détection"
                      className="w-full h-full object-contain"
                    />
                  ) : (
                    <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 text-muted-foreground">
                      <Loader2 size={32} className="animate-spin" />
                      <p className="font-mono text-sm">Initialisation de la détection…</p>
                    </div>
                  )}
                  {isCompleted && (
                    <div className="absolute top-3 right-3">
                      <Badge className="bg-green-500 gap-1">
                        <CheckCircle size={12} /> Analyse terminée
                      </Badge>
                    </div>
                  )}
                </>
              )}
            </div>

            {/* Toolbar footer — identical pattern to EPI */}
            <div className="flex items-center justify-between px-4 py-2.5 bg-card border-t border-border flex-shrink-0 flex-wrap gap-2">
              <div className="flex items-center gap-2">
                <div className={`w-2 h-2 rounded-full ${dotColor}`} />
                <span className="font-mono text-xs text-muted-foreground uppercase tracking-wider">
                  {statusLabel}
                </span>
              </div>
              <div className="flex items-center gap-1.5">
                {phase === "streaming" && (
                  <button
                    onClick={togglePolygonVisibility}
                    className="flex items-center gap-1 px-2.5 py-1.5 rounded-md bg-secondary text-secondary-foreground text-xs font-mono hover:bg-primary hover:text-primary-foreground transition-colors"
                  >
                    {showPolygon
                      ? <><EyeOff size={12} /> Masquer polygone</>
                      : <><Eye size={12} /> Afficher polygone</>}
                  </button>
                )}
                {phase === "drawing" && savedPolygon && !isRedrawing && (
                  <span className="text-xs font-mono text-green-600">Zone définie</span>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* ── Right: sidebar ── */}
        <aside className="flex flex-col gap-3 overflow-y-auto">

          {/* SELECT PHASE SIDEBAR */}
          {phase === "select" && (
            <>
              {/* Video selector */}
              <div className="rounded-xl border border-border bg-card flex flex-col">
                <div className="px-4 py-2.5 border-b border-border">
                  <h2 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Vidéo</h2>
                </div>
                <div className="p-3 space-y-2">
                  <Select value={pendingVideoKey} onValueChange={setPendingVideoKey}>
                    <SelectTrigger className="w-full font-mono text-sm h-9">
                      <SelectValue placeholder="Choisir une vidéo…" />
                    </SelectTrigger>
                    <SelectContent>
                      {PREDEFINED_VIDEOS.map(v => (
                        <SelectItem key={v.key} value={v.key} className="font-mono text-sm">
                          {v.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <button
                    disabled={!pendingVideoKey || isLoading}
                    onClick={() => pendingVideoKey && selectVideo(pendingVideoKey)}
                    className="w-full flex items-center justify-center gap-1.5 px-4 py-2 rounded-md text-sm font-mono font-semibold transition-colors bg-primary text-primary-foreground hover:bg-primary/90 disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    {isLoading ? "Chargement…" : "Charger la vidéo"}
                  </button>
                </div>
              </div>

              {/* Step guide */}
              <div className="rounded-xl border border-border bg-card flex flex-col flex-1 min-h-0">
                <div className="px-4 py-2.5 border-b border-border">
                  <h2 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Guide</h2>
                </div>
                <div className="flex flex-col divide-y divide-border">
                  {STEPS.map(item => (
                    <div key={item.n} className="flex items-start gap-3 px-4 py-3">
                      <span className="text-xs font-mono text-muted-foreground/50 pt-0.5 shrink-0 w-5 tabular-nums">{item.n}</span>
                      <div>
                        <p className="text-sm font-semibold text-foreground leading-tight">{item.label}</p>
                        <p className="text-xs text-muted-foreground mt-0.5 leading-snug">{item.sub}</p>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </>
          )}

          {/* DRAWING PHASE SIDEBAR */}
          {phase === "drawing" && (
            <div className="rounded-xl border border-border bg-card flex flex-col">
              <div className="px-4 py-2.5 border-b border-border">
                <h2 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Zone de surveillance</h2>
              </div>
              <div className="p-3 space-y-2">
                {savedPolygon && !isRedrawing ? (
                  <>
                    <div className="rounded-lg border border-green-200 bg-green-50 px-3 py-2 text-xs text-green-700">
                      Polygone enregistré — <strong>{selectedInfo?.label}</strong>
                    </div>
                    <button
                      onClick={handleDeletePolygon}
                      className="w-full flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-md border border-destructive/30 text-destructive bg-background text-xs font-mono hover:bg-destructive/10 transition-colors"
                    >
                      <Trash2 size={12} /> Supprimer le polygone
                    </button>
                    <button
                      onClick={() => setIsRedrawing(true)}
                      className="w-full flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-md bg-secondary text-secondary-foreground text-xs font-mono hover:bg-muted transition-colors"
                    >
                      <RotateCcw size={12} /> Redessiner
                    </button>
                    <button
                      onClick={handleLaunchAnalysis}
                      className="w-full flex items-center justify-center gap-1.5 px-4 py-2 rounded-md text-sm font-mono font-semibold bg-primary text-primary-foreground hover:bg-primary/90 transition-colors"
                    >
                      <Play size={12} /> Lancer le traitement
                    </button>
                  </>
                ) : (
                  <p className="text-xs text-muted-foreground px-1">
                    {isRedrawing
                      ? "Tracez un nouveau polygone pour redéfinir la zone."
                      : "Cliquez sur l'image pour placer les points (min. 3), puis fermez le polygone."}
                  </p>
                )}
              </div>
            </div>
          )}

          {/* STREAMING PHASE SIDEBAR */}
          {phase === "streaming" && (
            <>
              {/* Progress card */}
              <div className="rounded-xl border border-border bg-card flex flex-col">
                <div className="px-4 py-2.5 border-b border-border flex items-center justify-between">
                  <h2 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Progression</h2>
                  <span className="font-mono text-xs text-muted-foreground">{Math.round(progress)} %</span>
                </div>
                <div className="px-4 py-3 space-y-2">
                  <Progress value={progress} className="h-1.5" />
                  <div className="flex items-center justify-between text-xs text-muted-foreground font-mono">
                    <span>{frameNumber} / {totalFrames} frames</span>
                    {fps > 0 && <span>{fps.toFixed(1)} fps</span>}
                  </div>
                </div>
              </div>

              {/* Alerts */}
              <LaneAlertPanel
                alerts={alerts}
                isMuted={isMuted}
                onToggleMute={() => setIsMuted(m => !m)}
              />
            </>
          )}

        </aside>
      </div>
    </div>
  );
};

export default MachineLaneModule;
