import { useState, useRef, useCallback, useEffect } from "react";
import { Camera, CameraOff, Upload, ShieldAlert, ShieldCheck, Users } from "lucide-react";
import BuzzerAlert from "@/components/BuzzerAlert";
import { ZoneOverlay } from "@/components/ZoneOverlay";
import { WALKWAY_ZONE_CONFIG } from "@/data/walkwayZones";
import { detectWalkwayIntrusion, type ZoneDetection } from "@/services/walkwayService";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";

const PRELOADED_VIDEOS = [
  { fileName: "video1_.mp4", label: "Vidéo 1" },
  { fileName: "video2_.mp4", label: "Vidéo 2" },
  { fileName: "video3.mp4",  label: "Vidéo 3" },
];

const FourthModule = () => {
  const [selectedCamIdx, setSelectedCamIdx] = useState(0);
  const [muted, setMuted] = useState(false);
  const [isActive, setIsActive] = useState(false);
  const [isVideoMode, setIsVideoMode] = useState(false);
  const [videoFileName, setVideoFileName] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [zoneDetections, setZoneDetections] = useState<ZoneDetection[]>([]);

  const videoRef = useRef<HTMLVideoElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const detectionInterval = useRef<ReturnType<typeof setInterval> | null>(null);

  const camera = WALKWAY_ZONE_CONFIG[selectedCamIdx];
  const alertedZoneIds = new Set(zoneDetections.filter((d) => d.personDetected).map((d) => d.zoneId));
  const intrusionCount = alertedZoneIds.size;
  const isAlerted = intrusionCount > 0;
  const totalPersons = zoneDetections.reduce((s, d) => s + d.personCount, 0);
  const hasDetections = zoneDetections.length > 0;
  const safeZones = hasDetections ? (camera?.zones.length ?? 0) - intrusionCount : 0;

  const runDetection = useCallback(async () => {
    if (!videoRef.current || !camera) return;
    const c = document.createElement("canvas"); c.width = videoRef.current.videoWidth || 640; c.height = videoRef.current.videoHeight || 360;
    c.getContext("2d")?.drawImage(videoRef.current, 0, 0, c.width, c.height);
    c.toBlob(async (blob) => {
      if (!blob) return;
      try { setZoneDetections((await detectWalkwayIntrusion(blob, camera.cameraId, camera.zones.map((z) => z.id))).zones); }
      catch (e) { console.error("Walkway detection error:", e); }
    }, "image/jpeg", 0.85);
  }, [camera]);

  const stopVideo = useCallback(() => {
    if (videoRef.current?.srcObject) { (videoRef.current.srcObject as MediaStream).getTracks().forEach((t) => t.stop()); videoRef.current.srcObject = null; }
    if (videoRef.current?.src) { URL.revokeObjectURL(videoRef.current.src); videoRef.current.src = ""; }
    if (detectionInterval.current) { clearInterval(detectionInterval.current); detectionInterval.current = null; }
    setIsActive(false); setIsVideoMode(false); setVideoFileName(null); setZoneDetections([]);
  }, []);

  const startCamera = useCallback(async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { width: 1280, height: 720 } });
      if (videoRef.current) { videoRef.current.srcObject = stream; setIsActive(true); setIsVideoMode(false); setError(null); detectionInterval.current = setInterval(runDetection, 2000); }
    } catch { setError("Impossible d'accéder à la caméra"); }
  }, [runDetection]);

  const loadVideo = useCallback((src: string, label: string) => {
    stopVideo(); if (!videoRef.current) return;
    videoRef.current.src = src; videoRef.current.load();
    setIsActive(true); setIsVideoMode(true); setVideoFileName(label); setError(null);
    videoRef.current.onloadedmetadata = () => { detectionInterval.current = setInterval(runDetection, 1000); };
  }, [stopVideo, runDetection]);

  const handleUpload = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0]; if (!f || !f.type.startsWith("video/")) return;
    loadVideo(URL.createObjectURL(f), f.name);
  }, [loadVideo]);

  useEffect(() => { stopVideo(); }, [selectedCamIdx, stopVideo]);
  useEffect(() => () => stopVideo(), [stopVideo]);

  return (
    <div className="p-6 space-y-4 h-full flex flex-col">
      {/* ── Header ── */}
      <div className="flex items-center justify-between gap-3 flex-shrink-0">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Surveillance des Walkways</h1>
          <p className="text-sm text-muted-foreground font-mono">Détection d'intrusion dans les zones interdites — YOLO</p>
        </div>
        <BuzzerAlert isActive={isAlerted} muted={muted} onToggleMute={() => setMuted((m) => !m)} />
      </div>

      {/* ── Main grid ── */}
      <div className="flex-1 grid grid-cols-1 xl:grid-cols-[1fr_320px] gap-4 min-h-0">
        {/* ── Left: video ── */}
        <div className="flex flex-col min-h-0">
          <div className={`flex-1 flex flex-col rounded-xl overflow-hidden border-2 transition-colors min-h-[400px] ${
            isAlerted ? "border-destructive animate-border-glow glow-danger" : isActive ? "border-primary/30" : "border-border"
          }`}>
            <div className="relative flex-1 bg-muted">
              <video ref={videoRef} autoPlay playsInline muted={!isVideoMode} controls={isVideoMode} loop={isVideoMode}
                className={`w-full h-full object-cover ${isActive ? "block" : "hidden"}`} />
              {camera && <ZoneOverlay zones={camera.zones} alertedZoneIds={alertedZoneIds} />}
              {isActive && !isVideoMode && (
                <div className="absolute inset-0 pointer-events-none">
                  <div className="scan-line absolute inset-0" />
                  <div className="absolute top-3 left-3 w-8 h-8 border-t-2 border-l-2 border-primary/60" />
                  <div className="absolute top-3 right-3 w-8 h-8 border-t-2 border-r-2 border-primary/60" />
                  <div className="absolute bottom-3 left-3 w-8 h-8 border-b-2 border-l-2 border-primary/60" />
                  <div className="absolute bottom-3 right-3 w-8 h-8 border-b-2 border-r-2 border-primary/60" />
                </div>
              )}
              {!isActive && (
                <div className="absolute inset-0 flex flex-col items-center justify-center gap-3">
                  <Camera size={40} className="text-muted-foreground/50" />
                  {error ? <p className="text-destructive font-mono text-sm">{error}</p>
                    : <p className="text-muted-foreground font-mono text-sm text-center">Démarrez la caméra ou chargez une vidéo</p>}
                </div>
              )}
            </div>
            {/* Toolbar footer */}
            <div className="flex items-center justify-between px-4 py-2.5 bg-card border-t border-border flex-shrink-0 flex-wrap gap-2">
              <div className="flex items-center gap-2">
                <div className={`w-2 h-2 rounded-full ${isActive ? (isAlerted ? "bg-destructive animate-pulse-alert" : "bg-success") : "bg-muted-foreground"}`} />
                <span className="font-mono text-xs text-muted-foreground uppercase tracking-wider">
                  {isActive ? (isVideoMode ? videoFileName : "Live") : "Offline"}
                </span>
              </div>
              <div className="flex items-center gap-1.5">
                <input ref={fileInputRef} type="file" accept="video/*" onChange={handleUpload} className="hidden" />
                <button onClick={() => fileInputRef.current?.click()} className="px-2.5 py-1.5 rounded-md bg-secondary text-secondary-foreground text-xs font-mono hover:bg-primary hover:text-primary-foreground transition-colors">
                  <Upload size={12} className="inline mr-1" />Uploader
                </button>
                {PRELOADED_VIDEOS.map(({ fileName, label }) => (
                  <button key={fileName} onClick={() => loadVideo(`/Video_test/${fileName}`, label)}
                    className="px-2.5 py-1.5 rounded-md bg-secondary text-secondary-foreground text-xs font-mono hover:bg-primary hover:text-primary-foreground transition-colors">{label}</button>
                ))}
                <div className="w-px h-5 bg-border mx-1" />
                <button onClick={isActive ? stopVideo : startCamera}
                  className={`flex items-center gap-1.5 px-4 py-2 rounded-md text-sm font-mono font-semibold transition-colors ${
                    isActive ? "bg-destructive text-white hover:bg-destructive/90" : "bg-primary text-primary-foreground hover:bg-primary/90"
                  }`}>
                  {isActive ? <><CameraOff size={14} /> Arrêter</> : <><Camera size={14} /> Démarrer</>}
                </button>
              </div>
            </div>
          </div>
        </div>

        {/* ── Right: sidebar ── */}
        <aside className="flex flex-col gap-3 overflow-y-auto">
          {/* Camera selector — top of sidebar */}
          <Select value={String(selectedCamIdx)} onValueChange={(v) => setSelectedCamIdx(Number(v))}>
            <SelectTrigger className="w-full font-mono text-sm h-10">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {WALKWAY_ZONE_CONFIG.map((cam, idx) => (
                <SelectItem key={cam.cameraId} value={String(idx)} className="font-mono text-sm">{cam.cameraId} — {cam.cameraName}</SelectItem>
              ))}
            </SelectContent>
          </Select>

          {/* Stats */}
          <div className="grid grid-cols-2 gap-2">
            <div className="rounded-xl border border-success/20 bg-success/5 p-3 text-center">
              <p className="text-3xl font-bold text-success font-mono">{hasDetections ? safeZones : "—"}</p>
              <p className="font-mono text-xs text-muted-foreground uppercase tracking-wider mt-0.5">Sûres</p>
            </div>
            <div className="rounded-xl border border-destructive/20 bg-destructive/5 p-3 text-center">
              <p className="text-3xl font-bold text-destructive font-mono">{hasDetections ? intrusionCount : "—"}</p>
              <p className="font-mono text-xs text-muted-foreground uppercase tracking-wider mt-0.5">En alerte</p>
            </div>
          </div>

          {/* Person count */}
          {totalPersons > 0 && (
            <div className="rounded-xl border border-border bg-card p-3 flex items-center gap-3">
              <Users size={16} className="text-muted-foreground shrink-0" />
              <span className="font-mono text-sm"><strong>{totalPersons}</strong> personne(s) détectée(s)</span>
            </div>
          )}

          {/* Full zone status list */}
          <div className="rounded-xl border border-border bg-card flex flex-col flex-1 min-h-0">
            <div className="px-4 py-2.5 border-b border-border">
              <h2 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Zones — {camera?.cameraName}</h2>
            </div>
            <div className="flex-1 overflow-y-auto divide-y divide-border">
              {camera?.zones.map((zone) => {
                const det = zoneDetections.find((d) => d.zoneId === zone.id);
                const detected = det?.personDetected ?? false;
                const pending = !hasDetections;
                return (
                  <div key={zone.id} className={`px-4 py-3 flex items-center gap-3 transition-colors ${detected ? "bg-destructive/5" : ""}`}>
                    {pending
                      ? <div className="w-2.5 h-2.5 rounded-full bg-muted-foreground/30 shrink-0" />
                      : detected
                        ? <ShieldAlert size={16} className="text-destructive shrink-0" />
                        : <ShieldCheck size={16} className="text-success shrink-0" />}
                    <div className="flex-1 min-w-0">
                      <p className="font-mono text-sm truncate">{zone.label}</p>
                      <p className="font-mono text-xs text-muted-foreground">
                        {pending ? "En attente" : detected ? `${det?.personCount} personne(s)` : "RAS"}
                      </p>
                    </div>
                    {detected && det?.gravity && (
                      <Badge variant={det.gravity === 'Elevee' ? 'destructive' : det.gravity === 'Moyenne' ? 'secondary' : 'outline'} className="font-mono text-xs px-1.5">
                        {det.gravity}
                      </Badge>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
};

export default FourthModule;
