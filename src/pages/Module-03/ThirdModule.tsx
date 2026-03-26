import { useState, useRef, useCallback, useEffect } from "react";
import { Camera, CameraOff, Upload, ShieldAlert, ShieldCheck, Car, AlertTriangle } from "lucide-react";
import BuzzerAlert from "@/components/BuzzerAlert";
import { PARKING_CONFIG } from "@/data/parkingSpots";
import { detectParkingOccupancy, type SpotDetection } from "@/services/parkingService";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import parkingVideo from "./parking1_changed.mp4";

const PRELOADED_VIDEOS = [{ src: parkingVideo, label: "Video parking calibré" }];

const ThirdModule = () => {
  const [selectedCamIdx, setSelectedCamIdx] = useState(0);
  const [muted, setMuted] = useState(false);
  const [isActive, setIsActive] = useState(false);
  const [isVideoMode, setIsVideoMode] = useState(false);
  const [videoFileName, setVideoFileName] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [spotDetections, setSpotDetections] = useState<SpotDetection[]>([]);

  const videoRef = useRef<HTMLVideoElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const detectionInterval = useRef<ReturnType<typeof setInterval> | null>(null);

  const camera = PARKING_CONFIG[selectedCamIdx];
  const spotIds = camera?.spots.map((s) => s.id) ?? [];
  const totalSpots = camera?.spots.length ?? 0;
  const hasDetections = spotDetections.length > 0;
  const occupiedCount = spotDetections.filter((s) => s.occupied).length;
  const freeCount = hasDetections ? spotDetections.filter((s) => !s.occupied).length : 0;
  const alertCount = spotDetections.filter((s) => !!s.alert).length;
  const isAlerted = alertCount > 0;
  const occupancyPct = totalSpots > 0 && hasDetections ? Math.round((occupiedCount / totalSpots) * 100) : 0;

  const detBySpotId = spotDetections.reduce<Record<string, SpotDetection>>((acc, det) => {
    acc[det.spotId] = det;
    return acc;
  }, {});

  const freeSpotsList = (camera?.spots ?? []).filter((spot) => {
    const det = detBySpotId[spot.id];
    return hasDetections ? !!det && !det.occupied : true;
  });

  const occupiedSpotsList = (camera?.spots ?? []).filter((spot) => {
    const det = detBySpotId[spot.id];
    return hasDetections ? !!det && !!det.occupied : false;
  });

  const runDetection = useCallback(async () => {
    if (!videoRef.current || !camera) return;
    const c = document.createElement("canvas"); c.width = videoRef.current.videoWidth || 640; c.height = videoRef.current.videoHeight || 360;
    c.getContext("2d")?.drawImage(videoRef.current, 0, 0, c.width, c.height);
    c.toBlob(async (blob) => {
      if (!blob) return;
      try { setSpotDetections((await detectParkingOccupancy(blob, camera.id, spotIds)).spots); }
      catch (e) { console.error("Parking detection error:", e); }
    }, "image/jpeg", 0.85);
  }, [camera, spotIds]);

  const stopVideo = useCallback(() => {
    if (videoRef.current?.srcObject) { (videoRef.current.srcObject as MediaStream).getTracks().forEach((t) => t.stop()); videoRef.current.srcObject = null; }
    if (videoRef.current?.src) { URL.revokeObjectURL(videoRef.current.src); videoRef.current.src = ""; }
    if (detectionInterval.current) { clearInterval(detectionInterval.current); detectionInterval.current = null; }
    setIsActive(false); setIsVideoMode(false); setVideoFileName(null); setSpotDetections([]);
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
    videoRef.current.onloadedmetadata = () => { videoRef.current?.play(); detectionInterval.current = setInterval(runDetection, 1000); };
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
          <h1 className="text-2xl font-bold tracking-tight">Parking Intelligent</h1>
          <p className="text-sm text-muted-foreground font-mono">Détection IA de l'occupation des places — temps réel</p>
        </div>
        <BuzzerAlert isActive={isAlerted} muted={muted} onToggleMute={() => setMuted((m) => !m)} />
      </div>

      {/* ── Main grid ── */}
      <div className="flex-1 grid grid-cols-1 xl:grid-cols-[1fr_320px] gap-4 min-h-0">
        {/* ── Left: video + spots ── */}
        <div className="flex flex-col gap-3 min-h-0">
          {/* Video player card */}
          <div className={`flex flex-col rounded-xl overflow-hidden border-2 transition-colors flex-1 min-h-[350px] ${
            isAlerted ? "border-destructive animate-border-glow glow-danger" : isActive ? "border-primary/30" : "border-border"
          }`}>
            <div className="relative flex-1 bg-muted">
              <video ref={videoRef} autoPlay playsInline muted={!isVideoMode} controls={isVideoMode} loop={isVideoMode}
                className={`w-full h-full object-cover ${isActive ? "block" : "hidden"}`} />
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
                {PRELOADED_VIDEOS.map(({ src, label }) => (
                  <button key={label} onClick={() => loadVideo(src, label)}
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
        <aside className="flex flex-col gap-3">
          {/* Camera selector — top of sidebar */}
          <Select value={String(selectedCamIdx)} onValueChange={(v) => setSelectedCamIdx(Number(v))}>
            <SelectTrigger className="w-full font-mono text-sm h-10">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {PARKING_CONFIG.map((cam, idx) => (
                <SelectItem key={cam.id} value={String(idx)} className="font-mono text-sm">{cam.id} — {cam.name}</SelectItem>
              ))}
            </SelectContent>
          </Select>

          {/* Stats */}
          <div className="grid grid-cols-2 gap-2">
            <div className="rounded-xl border border-success/20 bg-success/5 p-3 text-center">
              <p className="text-3xl font-bold text-success font-mono">{hasDetections ? freeCount : "—"}</p>
              <p className="font-mono text-xs text-muted-foreground uppercase tracking-wider mt-0.5">Libres</p>
            </div>
            <div className="rounded-xl border border-destructive/20 bg-destructive/5 p-3 text-center">
              <p className="text-3xl font-bold text-destructive font-mono">{hasDetections ? occupiedCount : "—"}</p>
              <p className="font-mono text-xs text-muted-foreground uppercase tracking-wider mt-0.5">Occupées</p>
            </div>
          </div>

          {/* Occupancy bar */}
          <div className="rounded-xl border border-border bg-card p-3">
            <div className="flex items-center justify-between mb-2">
              <span className="font-mono text-xs text-muted-foreground uppercase tracking-wider">Taux d'occupation</span>
              <span className="font-mono text-sm font-bold">{hasDetections ? `${occupancyPct}%` : "—"}</span>
            </div>
            <Progress value={hasDetections ? occupancyPct : 0} className="h-2.5" />
          </div>

          {/* Places (2 grilles, sans scroll) */}
          <div className="rounded-xl border border-border bg-card flex flex-col gap-3 p-3">
            <div>
              <h2 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground mb-2">
                Places libres (vert)
              </h2>
              <div className="grid grid-cols-2 gap-1">
                {freeSpotsList.map((spot) => {
                  const det = detBySpotId[spot.id];
                  const occupied = !!det?.occupied;
                  const pending = !hasDetections;
                  return (
                    <div
                      key={spot.id}
                      className="flex items-center gap-2 px-2 py-1 rounded-md bg-background/40"
                      title={spot.label}
                    >
                      <div
                        className={`w-2.5 h-2.5 rounded-full ${
                          pending ? "bg-muted-foreground/30" : occupied ? "bg-destructive" : "bg-success"
                        }`}
                      />
                      <span className="font-mono text-[11px] truncate">{spot.label}</span>
                    </div>
                  );
                })}
              </div>
            </div>

            <div>
              <h2 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground mb-2">
                Places occupées (rouge)
              </h2>
              <div className="grid grid-cols-2 gap-1">
                {occupiedSpotsList.length === 0 && hasDetections ? (
                  <p className="text-xs text-muted-foreground font-mono col-span-2 text-center">Aucune</p>
                ) : (
                  occupiedSpotsList.map((spot) => {
                    const det = detBySpotId[spot.id];
                    return (
                      <div
                        key={spot.id}
                        className="flex items-center gap-2 px-2 py-1 rounded-md bg-destructive/5"
                        title={spot.label}
                      >
                        <div className="w-2.5 h-2.5 rounded-full bg-destructive" />
                        <span className="font-mono text-[11px] truncate">{spot.label}</span>
                        {det?.alert && <AlertTriangle size={12} className="text-destructive ml-auto" />}
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
};

export default ThirdModule;
