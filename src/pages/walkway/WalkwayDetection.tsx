import { useState, useRef, useCallback, useEffect } from "react";
import { Camera, CameraOff, Upload, ShieldAlert, ShieldCheck, Users } from "lucide-react";
import BuzzerAlert from "@/components/shared/BuzzerAlert";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { WALKWAY_ZONE_CONFIG } from "@/data/walkwayZones";
import {
  uploadSafeZoneVideo,
  startSafeZoneDetection,
  stopSafeZoneDetection,
  createSafeZoneWebSocket,
  type SafeZoneDetectionResult,
} from "@/services/safeZoneService";

const PRELOADED_VIDEOS = [
  { fileName: "walkway_demo.mp4", label: "Démo" },
];

const WalkwayDetection = () => {
  const [selectedCamIdx, setSelectedCamIdx] = useState(0);
  const [muted, setMuted] = useState(false);
  const [isActive, setIsActive] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Detection state
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [currentFrame, setCurrentFrame] = useState<string | null>(null);
  const [frameCount, setFrameCount] = useState(0);
  const [totalUnique, setTotalUnique] = useState(0);
  const [inZoneNow, setInZoneNow] = useState(0);
  const [intrusionDetected, setIntrusionDetected] = useState(false);
  const [gravityEvents, setGravityEvents] = useState<Array<{ person_id: number; gravity: string; duration: number }>>([]);

  // Video upload state
  const [isUploading, setIsUploading] = useState(false);
  const [videoFileName, setVideoFileName] = useState<string | null>(null);

  const videoRef = useRef<HTMLVideoElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const wsRef = useRef<WebSocket | null>(null);

  const camera = WALKWAY_ZONE_CONFIG[selectedCamIdx];
  const isAlerted = intrusionDetected && isActive;

  // Upload video to backend, start detection session, connect WebSocket
  const startDetection = useCallback(async (file: File) => {
    setIsUploading(true);
    setError(null);
    setCurrentFrame(null);
    setFrameCount(0);
    setTotalUnique(0);
    setInZoneNow(0);
    setIntrusionDetected(false);
    setGravityEvents([]);

    try {
      // Upload
      const uploadResult = await uploadSafeZoneVideo(file);

      // Start detection with zone from config
      const zone = camera.zones[0];
      const forbiddenZone = zone.points.map((p) => ({ x: p.x, y: p.y }));

      const startResult = await startSafeZoneDetection(
        {
          confidence: 0.35,
          iou: 0.45,
          tracker: "bytetrack",
          seuilMoyenne: 10,
          seuilEleve: 30,
          maxPersonsSimul: 3,
          enableSound: !muted,
        },
        forbiddenZone,
        { type: "file", storedPath: uploadResult.stored_path },
      );

      setSessionId(startResult.session_id);
      setIsActive(true);
      setIsUploading(false);

      // Connect WebSocket
      const ws = createSafeZoneWebSocket(
        startResult.session_id,
        (data: SafeZoneDetectionResult) => {
          if (data.frame_image) {
            setCurrentFrame(data.frame_image);
          }
          setFrameCount(data.frame_number);
          setTotalUnique(data.total_unique);
          setInZoneNow(data.in_zone_now);
          setIntrusionDetected(data.intrusion_detected);
          setGravityEvents(data.gravity_events || []);
        },
        () => {
          setError("Erreur WebSocket");
          setIsActive(false);
        },
        () => {
          setIsActive(false);
        },
      );
      wsRef.current = ws;
    } catch (err: any) {
      setError(err.message || "Erreur lors du démarrage");
      setIsUploading(false);
      setIsActive(false);
    }
  }, [camera, muted]);

  const stopDetection = useCallback(async () => {
    if (wsRef.current) {
      wsRef.current.close();
      wsRef.current = null;
    }
    if (sessionId) {
      try { await stopSafeZoneDetection(sessionId); } catch {}
    }
    setIsActive(false);
    setSessionId(null);
  }, [sessionId]);

  const handleUpload = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (!f || !f.type.startsWith("video/")) return;
    setVideoFileName(f.name);
    startDetection(f);
  }, [startDetection]);

  const loadPreloadedVideo = useCallback(async (fileName: string, label: string) => {
    setVideoFileName(label);
    // Fetch the video from public folder and create a File object
    try {
      const res = await fetch(`/videos/${fileName}`);
      const blob = await res.blob();
      const file = new File([blob], fileName, { type: "video/mp4" });
      startDetection(file);
    } catch {
      setError("Vidéo de démo non trouvée");
    }
  }, [startDetection]);

  // Cleanup
  useEffect(() => {
    return () => {
      wsRef.current?.close();
    };
  }, []);

  return (
    <div className="p-6 space-y-4 h-full flex flex-col">
      {/* Header */}
      <div className="flex items-center justify-between gap-3 flex-shrink-0">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Zones Interdites</h1>
          <p className="text-sm text-muted-foreground font-mono">
            Surveillance IA des zones interdites — Détection d'intrusions en temps réel
          </p>
        </div>
        <BuzzerAlert isActive={isAlerted} muted={muted} onToggleMute={() => setMuted((m) => !m)} />
      </div>

      {/* Main grid */}
      <div className="flex-1 grid grid-cols-1 xl:grid-cols-[1fr_320px] gap-4 min-h-0">
        {/* Left: Video feed */}
        <div className="flex flex-col gap-3 min-h-0">
          <div className={`flex flex-col rounded-xl overflow-hidden border-2 transition-colors flex-1 min-h-[350px] ${
            isAlerted ? "border-destructive animate-border-glow glow-danger" : isActive ? "border-primary/30" : "border-border"
          }`}>
            <div className="relative flex-1 bg-muted">
              {currentFrame ? (
                <img
                  src={currentFrame}
                  alt="Detection feed"
                  className="w-full h-full object-contain"
                />
              ) : (
                <div className="absolute inset-0 flex flex-col items-center justify-center gap-3">
                  {isUploading ? (
                    <>
                      <div className="w-8 h-8 border-2 border-primary border-t-transparent rounded-full animate-spin" />
                      <p className="text-muted-foreground font-mono text-sm">Upload et démarrage...</p>
                    </>
                  ) : (
                    <>
                      <Camera size={40} className="text-muted-foreground/50" />
                      {error ? (
                        <p className="text-destructive font-mono text-sm">{error}</p>
                      ) : (
                        <p className="text-muted-foreground font-mono text-sm text-center">
                          Démarrez la caméra ou chargez une vidéo
                        </p>
                      )}
                    </>
                  )}
                </div>
              )}
              {isActive && (
                <div className="absolute inset-0 pointer-events-none">
                  <div className="scan-line absolute inset-0" />
                  <div className="absolute top-3 left-3 w-8 h-8 border-t-2 border-l-2 border-primary/60" />
                  <div className="absolute top-3 right-3 w-8 h-8 border-t-2 border-r-2 border-primary/60" />
                  <div className="absolute bottom-3 left-3 w-8 h-8 border-b-2 border-l-2 border-primary/60" />
                  <div className="absolute bottom-3 right-3 w-8 h-8 border-b-2 border-r-2 border-primary/60" />
                </div>
              )}
            </div>

            {/* Toolbar */}
            <div className="flex items-center justify-between px-4 py-2.5 bg-card border-t border-border flex-shrink-0 flex-wrap gap-2">
              <div className="flex items-center gap-2">
                <div className={`w-2 h-2 rounded-full ${isActive ? (isAlerted ? "bg-destructive animate-pulse-alert" : "bg-success") : "bg-muted-foreground"}`} />
                <span className="font-mono text-xs text-muted-foreground uppercase tracking-wider">
                  {isActive ? (videoFileName || "Live") : isUploading ? "Upload..." : "Offline"}
                </span>
              </div>
              <div className="flex items-center gap-1.5">
                <input ref={fileInputRef} type="file" accept="video/*" onChange={handleUpload} className="hidden" />
                <button
                  onClick={() => fileInputRef.current?.click()}
                  disabled={isActive || isUploading}
                  className="px-2.5 py-1.5 rounded-md bg-secondary text-secondary-foreground text-xs font-mono hover:bg-primary hover:text-primary-foreground transition-colors disabled:opacity-50"
                >
                  <Upload size={12} className="inline mr-1" />Uploader
                </button>
                {PRELOADED_VIDEOS.map(({ fileName, label }) => (
                  <button
                    key={fileName}
                    onClick={() => loadPreloadedVideo(fileName, label)}
                    disabled={isActive || isUploading}
                    className="px-2.5 py-1.5 rounded-md bg-secondary text-secondary-foreground text-xs font-mono hover:bg-primary hover:text-primary-foreground transition-colors disabled:opacity-50"
                  >
                    {label}
                  </button>
                ))}
                <div className="w-px h-5 bg-border mx-1" />
                <button
                  onClick={isActive ? stopDetection : undefined}
                  disabled={!isActive}
                  className={`flex items-center gap-1.5 px-4 py-2 rounded-md text-sm font-mono font-semibold transition-colors ${
                    isActive
                      ? "bg-destructive text-white hover:bg-destructive/90"
                      : "bg-muted text-muted-foreground cursor-not-allowed"
                  }`}
                >
                  {isActive ? <><CameraOff size={14} /> Arrêter</> : <><Camera size={14} /> En attente</>}
                </button>
              </div>
            </div>
          </div>
        </div>

        {/* Right: Sidebar */}
        <aside className="flex flex-col gap-3 overflow-y-auto">
          {/* Camera selector */}
          <Select value={String(selectedCamIdx)} onValueChange={(v) => setSelectedCamIdx(Number(v))}>
            <SelectTrigger className="w-full font-mono text-sm h-10">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {WALKWAY_ZONE_CONFIG.map((cam, idx) => (
                <SelectItem key={cam.cameraId} value={String(idx)} className="font-mono text-sm">
                  {cam.cameraId} — {cam.cameraName}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          {/* Stats */}
          <div className="grid grid-cols-2 gap-2">
            <div className="rounded-xl border border-success/20 bg-success/5 p-3 text-center">
              <p className="text-3xl font-bold text-success font-mono">{totalUnique}</p>
              <p className="font-mono text-xs text-muted-foreground uppercase tracking-wider mt-0.5">Total détecté</p>
            </div>
            <div className="rounded-xl border border-destructive/20 bg-destructive/5 p-3 text-center">
              <p className="text-3xl font-bold text-destructive font-mono">{inZoneNow}</p>
              <p className="font-mono text-xs text-muted-foreground uppercase tracking-wider mt-0.5">Dans zone</p>
            </div>
          </div>

          {/* Frame counter */}
          <div className="rounded-xl border border-border bg-card p-3">
            <div className="flex items-center justify-between mb-2">
              <span className="font-mono text-xs text-muted-foreground uppercase tracking-wider">Frames analysées</span>
              <span className="font-mono text-sm font-bold">{frameCount}</span>
            </div>
          </div>

          {/* Zone info */}
          <div className="rounded-xl border border-border bg-card p-3">
            <div className="px-0 py-1 mb-2">
              <h2 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Zone surveillée</h2>
            </div>
            <div className="space-y-1.5">
              {camera.zones.map((zone) => (
                <div
                  key={zone.id}
                  className={`px-3 py-2 rounded-lg flex items-center justify-between ${
                    intrusionDetected ? "bg-destructive/5 border border-destructive/20" : "bg-success/5 border border-success/20"
                  }`}
                >
                  <span className="font-mono text-sm">{zone.label}</span>
                  <Badge
                    variant={intrusionDetected ? "destructive" : "secondary"}
                    className="font-mono text-xs px-1.5 py-0"
                  >
                    {intrusionDetected ? "Intrusion" : "Sécurisé"}
                  </Badge>
                </div>
              ))}
            </div>
          </div>

          {/* Gravity events */}
          <div className="rounded-xl border border-border bg-card flex flex-col flex-1 min-h-0">
            <div className="px-4 py-2.5 border-b border-border">
              <h2 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Alertes en cours</h2>
            </div>
            <div className="flex-1 overflow-y-auto divide-y divide-border">
              {gravityEvents.length === 0 ? (
                <div className="px-4 py-6 text-center">
                  <ShieldCheck size={24} className="mx-auto text-success mb-2" />
                  <p className="font-mono text-xs text-muted-foreground">Aucune intrusion</p>
                </div>
              ) : (
                gravityEvents.map((event, i) => (
                  <div key={i} className={`px-4 py-2.5 flex items-center justify-between ${
                    event.gravity === "Élevée" ? "bg-destructive/5" : event.gravity === "Moyenne" ? "bg-warning/5" : ""
                  }`}>
                    <div className="flex items-center gap-2.5">
                      <Users size={14} className="text-destructive shrink-0" />
                      <span className="font-mono text-sm">ID {event.person_id}</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-xs text-muted-foreground">{event.duration}s</span>
                      <Badge
                        variant={event.gravity === "Élevée" ? "destructive" : "secondary"}
                        className="font-mono text-xs px-1.5 py-0"
                      >
                        {event.gravity}
                      </Badge>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
};

export default WalkwayDetection;
