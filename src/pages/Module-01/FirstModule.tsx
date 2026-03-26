import { useState, useRef, useCallback, useEffect } from "react";
import { Camera, CameraOff, Upload, ShieldAlert, ShieldCheck, SlidersHorizontal } from "lucide-react";
import BuzzerAlert from "@/components/BuzzerAlert";
import { detectEPI } from "@/lib/epiDetectionApi";
import WorkerCards, { NO_CLASS_MAP, type WorkerDetection } from "@/components/Workerscards";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { DropdownMenu, DropdownMenuTrigger, DropdownMenuContent, DropdownMenuCheckboxItem, DropdownMenuLabel, DropdownMenuSeparator } from "@/components/ui/dropdown-menu";

// ── Class names EXACTLY as returned by the YOLO model ─────────────────────
export const MODEL_CLASSES = {
  HARDHAT: "Hardhat", NO_HARDHAT: "NO-Hardhat",
  MASK: "Mask", NO_MASK: "NO-Mask",
  SAFETY_VEST: "Safety Vest", NO_SAFETY_VEST: "NO-Safety Vest",
  PERSON: "Person", SAFETY_CONE: "Safety Cone",
} as const;

const EPI_CLASSES: string[] = [MODEL_CLASSES.HARDHAT, MODEL_CLASSES.MASK, MODEL_CLASSES.SAFETY_VEST];
const POSITIVE_EPI_CLASSES = ["Hardhat", "Mask", "Safety Vest", "Gloves", "Glasses", "Boots"];
const PERSON_CLASSES = ["Person"];

const EPI_LABELS: Record<string, string> = {
  [MODEL_CLASSES.HARDHAT]: "Casque",
  [MODEL_CLASSES.MASK]: "Masque",
  [MODEL_CLASSES.SAFETY_VEST]: "Gilet",
};

const mockCameras = [
  { pk: 1, id: "CAM-01", name: "Entrée principale",  status: "online"  },
  { pk: 2, id: "CAM-02", name: "Atelier mécanique",  status: "online"  },
  { pk: 3, id: "CAM-03", name: "Zone de stockage",   status: "online"  },
  { pk: 4, id: "CAM-04", name: "Quai de chargement", status: "offline" },
  { pk: 5, id: "CAM-05", name: "Salle machines",     status: "online"  },
  { pk: 6, id: "CAM-06", name: "Parking engins",     status: "online"  },
];

const PRELOADED_VIDEOS = [
  { fileName: "video1_.mp4", label: "Vidéo 1" },
  { fileName: "video2_.mp4", label: "Vidéo 2" },
  { fileName: "video3.mp4",  label: "Vidéo 3" },
];

interface RawDetection {
  class: string;
  confidence: number;
  bbox: [number, number, number, number];
}

// Group raw YOLO detections into per-worker EPI status
function groupDetections(detections: RawDetection[], watchedEpis: string[]): WorkerDetection[] {
  const persons = detections.filter((d) => PERSON_CLASSES.includes(d.class));
  const epis = detections.filter((d) => POSITIVE_EPI_CLASSES.includes(d.class) || d.class in NO_CLASS_MAP);

  const assignToWorker = (bbox: [number, number, number, number] | null) => {
    const [px1, py1, px2, py2] = bbox ?? [0, 0, Infinity, Infinity];
    const detected: string[] = [];
    const missing: string[] = [];
    epis.forEach((epi) => {
      const [ex1, ey1, ex2, ey2] = epi.bbox;
      const cx = (ex1 + ex2) / 2, cy = (ey1 + ey2) / 2;
      const inside = bbox === null || (cx >= px1 && cx <= px2 && cy >= py1 && cy <= py2);
      if (!inside) return;
      if (epi.class in NO_CLASS_MAP) {
        const positiveKey = NO_CLASS_MAP[epi.class];
        if (watchedEpis.includes(positiveKey) && !missing.includes(positiveKey)) missing.push(positiveKey);
      } else if (POSITIVE_EPI_CLASSES.includes(epi.class)) {
        if (watchedEpis.includes(epi.class) && !detected.includes(epi.class)) detected.push(epi.class);
      }
    });
    return { detected, missing };
  };

  if (persons.length === 0) {
    if (epis.length === 0) return [];
    const { detected, missing } = assignToWorker(null);
    return [{ workerId: 1, bbox: [0, 0, 0, 0], detectedEpis: detected, missingEpis: missing, confidence: epis.reduce((s, d) => s + d.confidence, 0) / epis.length }];
  }

  return persons.map((person, i) => {
    const { detected, missing } = assignToWorker(person.bbox);
    return { workerId: i + 1, bbox: person.bbox, detectedEpis: detected, missingEpis: missing, confidence: person.confidence };
  });
}

type CamEPIConfig = Record<number, string[]>;

const FirstModule = () => {
  const [selectedCamIdx, setSelectedCamIdx] = useState(0);
  const [muted, setMuted] = useState(false);
  const [isActive, setIsActive] = useState(false);
  const [isVideoMode, setIsVideoMode] = useState(false);
  const [videoFileName, setVideoFileName] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [workers, setWorkers] = useState<WorkerDetection[]>([]);

  const [camEpiConfig, setCamEpiConfig] = useState<CamEPIConfig>(() => {
    const initial: CamEPIConfig = {};
    mockCameras.forEach((cam) => { initial[cam.pk] = [...EPI_CLASSES]; });
    return initial;
  });

  const videoRef = useRef<HTMLVideoElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const detectionInterval = useRef<ReturnType<typeof setInterval> | null>(null);

  const camera = mockCameras[selectedCamIdx];
  const selectedEpis = camEpiConfig[camera.pk] ?? [];
  const nonCompliantWorkers = workers.filter((w) => w.missingEpis.length > 0);
  const isAlerted = nonCompliantWorkers.length > 0;

  // ── Detection ───────────────────────────────────────────────────────────────
  const runDetection = useCallback(async () => {
    if (!videoRef.current || videoRef.current.paused) return;
    const canvas = document.createElement("canvas");
    canvas.width = videoRef.current.videoWidth || 640;
    canvas.height = videoRef.current.videoHeight || 360;
    canvas.getContext("2d")?.drawImage(videoRef.current, 0, 0, canvas.width, canvas.height);
    canvas.toBlob(async (blob) => {
      if (!blob) return;
      try {
        const result = await detectEPI(blob, camera.id, selectedEpis);
        const raw: RawDetection[] = result.detections || [];
        setWorkers(groupDetections(raw, selectedEpis));
      } catch (e) {
        console.error("EPI detection error:", e);
        setWorkers([]);
      }
    }, "image/jpeg", 0.85);
  }, [camera, selectedEpis]);

  // ── Video controls ──────────────────────────────────────────────────────────
  const stopVideo = useCallback(() => {
    if (videoRef.current?.srcObject) { (videoRef.current.srcObject as MediaStream).getTracks().forEach((t) => t.stop()); videoRef.current.srcObject = null; }
    if (videoRef.current?.src) { URL.revokeObjectURL(videoRef.current.src); videoRef.current.src = ""; }
    if (detectionInterval.current) { clearInterval(detectionInterval.current); detectionInterval.current = null; }
    setIsActive(false); setIsVideoMode(false); setVideoFileName(null); setWorkers([]);
  }, []);

  const startCamera = useCallback(async () => {
    if (camera.status === "offline") { setError(`${camera.id} est hors ligne`); return; }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { width: 1280, height: 720 } });
      if (videoRef.current) { videoRef.current.srcObject = stream; setIsActive(true); setIsVideoMode(false); setError(null); detectionInterval.current = setInterval(runDetection, 2000); }
    } catch { setError("Impossible d'accéder à la caméra"); }
  }, [runDetection, camera]);

  const loadVideo = useCallback((src: string, label: string) => {
    if (detectionInterval.current) { clearInterval(detectionInterval.current); detectionInterval.current = null; }
    if (videoRef.current?.srcObject) { (videoRef.current.srcObject as MediaStream).getTracks().forEach((t) => t.stop()); videoRef.current.srcObject = null; }
    if (!videoRef.current) return;
    setIsActive(true); setIsVideoMode(true); setVideoFileName(label); setError(null);
    const vid = videoRef.current;
    vid.src = src;
    vid.muted = true;
    vid.load();
    vid.onloadeddata = () => {
      vid.play().then(() => {
        detectionInterval.current = setInterval(runDetection, 500);
      }).catch(() => {});
    };
  }, [runDetection]);

  const handleUpload = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0]; if (!f || !f.type.startsWith("video/")) return;
    loadVideo(URL.createObjectURL(f), f.name);
  }, [loadVideo]);

  const handleEpiConfigChange = (epiId: string) => {
    setCamEpiConfig((prev) => {
      const current = prev[camera.pk] ?? [];
      const next = current.includes(epiId) ? current.filter((id) => id !== epiId) : [...current, epiId];
      return { ...prev, [camera.pk]: next };
    });
  };

  useEffect(() => { stopVideo(); }, [selectedCamIdx, stopVideo]);
  useEffect(() => () => stopVideo(), [stopVideo]);

  return (
    <div className="p-6 space-y-4 h-full flex flex-col">
      {/* ── Header ── */}
      <div className="flex items-center justify-between gap-3 flex-shrink-0">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Détection EPI</h1>
          <p className="text-sm text-muted-foreground font-mono">Surveillance des équipements de protection individuelle — YOLO</p>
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
              <video ref={videoRef} autoPlay playsInline muted controls={isVideoMode} loop={isVideoMode}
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
          {/* Camera selector */}
          <Select value={String(selectedCamIdx)} onValueChange={(v) => setSelectedCamIdx(Number(v))}>
            <SelectTrigger className="w-full font-mono text-sm h-10">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {mockCameras.map((cam, idx) => (
                <SelectItem key={cam.pk} value={String(idx)} className="font-mono text-sm" disabled={cam.status === "offline"}>
                  {cam.id} — {cam.name} {cam.status === "offline" ? "(hors ligne)" : ""}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          {/* Summary stats */}
          <div className="grid grid-cols-2 gap-2">
            <div className="rounded-xl border border-success/20 bg-success/5 p-3 text-center">
              <p className="text-3xl font-bold text-success font-mono">{isActive ? workers.length : "—"}</p>
              <p className="font-mono text-xs text-muted-foreground uppercase tracking-wider mt-0.5">Travailleurs</p>
            </div>
            <div className="rounded-xl border border-destructive/20 bg-destructive/5 p-3 text-center">
              <p className="text-3xl font-bold text-destructive font-mono">{isActive ? nonCompliantWorkers.length : "—"}</p>
              <p className="font-mono text-xs text-muted-foreground uppercase tracking-wider mt-0.5">Non-conformes</p>
            </div>
          </div>

          {/* EPI config dropdown */}
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button className="w-full flex items-center gap-2 rounded-md border border-input bg-background px-3 py-2 text-sm font-mono ring-offset-background hover:bg-muted/50 transition-colors">
                <SlidersHorizontal size={14} className="text-muted-foreground" />
                <span>{selectedEpis.length} EPI surveillé{selectedEpis.length > 1 ? "s" : ""}</span>
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start" className="w-[220px]" onCloseAutoFocus={(e) => e.preventDefault()}>
              <DropdownMenuLabel className="font-mono text-xs">EPI à surveiller</DropdownMenuLabel>
              <DropdownMenuSeparator />
              {EPI_CLASSES.map((epi) => (
                <DropdownMenuCheckboxItem
                  key={epi}
                  checked={selectedEpis.includes(epi)}
                  onCheckedChange={() => handleEpiConfigChange(epi)}
                  onSelect={(e) => e.preventDefault()}
                  className="font-mono text-sm"
                >
                  {EPI_LABELS[epi]}
                </DropdownMenuCheckboxItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>

          {/* Worker cards — per-person EPI status */}
          <div className="rounded-xl border border-border bg-card flex flex-col flex-1 min-h-0">
            <div className="px-4 py-2.5 border-b border-border flex items-center justify-between">
              <h2 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Travailleurs</h2>
              {workers.length > 0 && <Badge variant="secondary" className="font-mono text-xs">{workers.length}</Badge>}
            </div>
            <div className="flex-1 overflow-y-auto p-3">
              <WorkerCards workers={workers} watchedEpis={selectedEpis} />
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
};

export default FirstModule;
