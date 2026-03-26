import { useRef, useEffect, useState, useCallback } from "react";
import { detectEPI } from "@/lib/epiDetectionApi";
import { Camera, CameraOff, Upload, X } from "lucide-react";
import WorkerCards, { NO_CLASS_MAP } from "./Workerscards";
import type { WorkerDetection } from "./Workerscards";

interface WebcamFeedProps {
  isAlerted: boolean;
  cameraId?: string;
  watchedEpis?: string[];
  onDetection?: (detections: RawDetection[]) => void;
}

export interface RawDetection {
  class: string;
  confidence: number;
  bbox: [number, number, number, number];
  color?: string;
}

// Positive EPI class names as returned by the model (source of truth)
const PERSON_CLASSES       = ["Person"];
const POSITIVE_EPI_CLASSES = ["Hardhat", "Mask", "Safety Vest", "Gloves", "Glasses", "Boots"];

// Fallback when no watchedEpis prop is provided
const DEFAULT_WATCHED_EPIS = ["Hardhat", "Mask", "Safety Vest"];

// Vidéos pré-déposées dans public/Video_test/
// Ne mettre que le nom du fichier — le chemin /Video_test/ est ajouté dans handlePreloadedVideo
const PRELOADED_VIDEOS = [
  { fileName: "video1_.mp4", label: "Vidéo 1" },
  { fileName: "video2_.mp4", label: "Vidéo 2" },
  { fileName: "video3.mp4",  label: "Vidéo 3" },
];

function groupDetections(
  detections: RawDetection[],
  watchedEpis: string[]
): WorkerDetection[] {
  const persons = detections.filter((d) => PERSON_CLASSES.includes(d.class));
  const epis    = detections.filter(
    (d) => POSITIVE_EPI_CLASSES.includes(d.class) || d.class in NO_CLASS_MAP
  );

  console.log("[groupDetections] persons:", persons.length, "epis:", epis.length, "watched:", watchedEpis);

  const assignToWorker = (bbox: [number, number, number, number] | null) => {
    const [px1, py1, px2, py2] = bbox ?? [0, 0, Infinity, Infinity];
    const detected: string[] = [];
    const missing:  string[] = [];

    epis.forEach((epi) => {
      const [ex1, ey1, ex2, ey2] = epi.bbox;
      const cx = (ex1 + ex2) / 2;
      const cy = (ey1 + ey2) / 2;
      const inside = bbox === null || (cx >= px1 && cx <= px2 && cy >= py1 && cy <= py2);
      if (!inside) return;

      if (epi.class in NO_CLASS_MAP) {
        const positiveKey = NO_CLASS_MAP[epi.class];
        if (watchedEpis.includes(positiveKey) && !missing.includes(positiveKey)) {
          missing.push(positiveKey);
        }
      } else if (POSITIVE_EPI_CLASSES.includes(epi.class)) {
        if (watchedEpis.includes(epi.class) && !detected.includes(epi.class)) {
          detected.push(epi.class);
        }
      }
    });

    return { detected, missing };
  };

  // No person bbox → single virtual worker with all EPIs
  if (persons.length === 0) {
    if (epis.length === 0) return [];
    const { detected, missing } = assignToWorker(null);
    return [{
      workerId:     1,
      bbox:         [0, 0, 0, 0],
      detectedEpis: detected,
      missingEpis:  missing,
      confidence:   epis.reduce((s, d) => s + d.confidence, 0) / epis.length,
    }];
  }

  return persons.map((person, i) => {
    const { detected, missing } = assignToWorker(person.bbox);
    return {
      workerId:     i + 1,
      bbox:         person.bbox,
      detectedEpis: detected,
      missingEpis:  missing,
      confidence:   person.confidence,
    };
  });
}

const WebcamFeed = ({ isAlerted, cameraId, watchedEpis, onDetection }: WebcamFeedProps) => {
  // ── Refs ──────────────────────────────────────────────────────────────────
  const videoRef          = useRef<HTMLVideoElement>(null);
  const fileInputRef      = useRef<HTMLInputElement>(null);
  const detectionInterval = useRef<NodeJS.Timeout | null>(null);

  // ── State ─────────────────────────────────────────────────────────────────
  const [isActive,      setIsActive]      = useState(false);
  const [isVideoMode,   setIsVideoMode]   = useState(false);
  const [videoFileName, setVideoFileName] = useState<string | null>(null);
  const [error,         setError]         = useState<string | null>(null);
  const [workers,       setWorkers]       = useState<WorkerDetection[]>([]);

  // Always use model-cased class names
  const resolvedWatchedEpis = (watchedEpis && watchedEpis.length > 0)
    ? watchedEpis
    : DEFAULT_WATCHED_EPIS;

  // ── Callbacks (ordre important : runDetection → stopCamera → les autres) ──

  const runDetection = useCallback(async () => {
    if (!videoRef.current) return;
    const canvas = document.createElement("canvas");
    canvas.width  = videoRef.current.videoWidth;
    canvas.height = videoRef.current.videoHeight;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.drawImage(videoRef.current, 0, 0, canvas.width, canvas.height);

    canvas.toBlob(async (blob) => {
      if (!blob) return;
      try {
        const result = await detectEPI(blob, cameraId, watchedEpis);
        const raw: RawDetection[] = result.detections || [];
        console.log("[WebcamFeed] raw:", raw.map(d => d.class));
        console.log("[WebcamFeed] resolvedWatchedEpis:", resolvedWatchedEpis);
        const grouped = groupDetections(raw, resolvedWatchedEpis);
        console.log("[WebcamFeed] workers:", grouped);
        setWorkers(grouped);
        if (typeof onDetection === "function") onDetection(raw);
      } catch (e) {
        setWorkers([]);
        if (typeof onDetection === "function") onDetection([]);
        console.error("Erreur détection EPI:", e);
      }
    }, "image/jpeg", 0.85);
  }, [cameraId, watchedEpis, onDetection, resolvedWatchedEpis]);

  const stopCamera = useCallback(() => {
    if (videoRef.current?.srcObject) {
      (videoRef.current.srcObject as MediaStream).getTracks().forEach((t) => t.stop());
      videoRef.current.srcObject = null;
    }
    if (videoRef.current?.src) {
      URL.revokeObjectURL(videoRef.current.src);
      videoRef.current.src = "";
    }
    if (detectionInterval.current) {
      clearInterval(detectionInterval.current);
      detectionInterval.current = null;
    }
    setIsActive(false);
    setIsVideoMode(false);
    setVideoFileName(null);
    setWorkers([]);
  }, []);

  const startCamera = useCallback(async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { width: 1280, height: 720, facingMode: "environment" },
      });
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        setIsActive(true);
        setIsVideoMode(false);
        setError(null);
        detectionInterval.current = setInterval(runDetection, 2000);
      }
    } catch {
      setError("Impossible d'accéder à la caméra");
    }
  }, [runDetection]);

  const handleVideoUpload = useCallback((event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith("video/")) { setError("Veuillez sélectionner un fichier vidéo"); return; }
    stopCamera();
    const url = URL.createObjectURL(file);
    if (videoRef.current) {
      videoRef.current.srcObject = null;
      videoRef.current.src = url;
      videoRef.current.load();
      setIsActive(true);
      setIsVideoMode(true);
      setVideoFileName(file.name);
      setError(null);
      videoRef.current.onloadedmetadata = () => {
        detectionInterval.current = setInterval(runDetection, 500);
      };
    }
  }, [stopCamera, runDetection]);

  // Handler pour les vidéos pré-déposées sur la plateforme
  // Déclaré APRÈS stopCamera et runDetection pour éviter le ReferenceError
  const handlePreloadedVideo = useCallback((fileName: string, label: string) => {
    stopCamera();
    // Les vidéos sont dans public/Video_test/ → servi à /Video_test/<fichier>
    const url = `/Video_test/${fileName}`;
    if (videoRef.current) {
      videoRef.current.srcObject = null;
      videoRef.current.src = url;
      videoRef.current.load();
      setIsActive(true);
      setIsVideoMode(true);
      setVideoFileName(label);
      setError(null);
      videoRef.current.onloadedmetadata = () => {
        detectionInterval.current = setInterval(runDetection, 500);
      };
    }
  }, [stopCamera, runDetection]);

  useEffect(() => { return () => stopCamera(); }, [stopCamera]);

  return (
    <div className="flex gap-4 h-full">
      {/* ── Video panel ── */}
      <div className="flex flex-col gap-3 flex-1 min-w-0">
        {/* Controls bar */}
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className={`w-2.5 h-2.5 rounded-full ${
              isActive
                ? isAlerted ? "bg-destructive animate-pulse-alert" : "bg-success"
                : "bg-muted-foreground"
            }`} />
            <span className="font-mono text-sm text-muted-foreground uppercase tracking-wider">
              {isActive ? (isVideoMode ? `Video: ${videoFileName}` : "Live Feed") : "Offline"}
            </span>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            {/* Input fichier caché */}
            <input ref={fileInputRef} type="file" accept="video/*" onChange={handleVideoUpload} className="hidden" />

            {/* Uploader */}
            <button
              onClick={() => fileInputRef.current?.click()}
              disabled={isActive && isVideoMode}
              className="flex items-center gap-2 px-3 py-1.5 rounded-md bg-secondary text-secondary-foreground text-sm font-mono hover:bg-primary hover:text-primary-foreground transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
            >
              <Upload size={14} /> Uploader
            </button>

            {/* Caméra start/stop */}
            <button
              onClick={isActive ? stopCamera : startCamera}
              className="flex items-center gap-2 px-3 py-1.5 rounded-md bg-secondary text-secondary-foreground text-sm font-mono hover:bg-primary hover:text-primary-foreground transition-colors"
            >
              {isActive ? (isVideoMode ? <X size={14} /> : <CameraOff size={14} />) : <Camera size={14} />}
              {isActive ? (isVideoMode ? "Fermer" : "Arrêter") : "Démarrer"}
            </button>

            {/* Boutons vidéos pré-déposées */}
            {PRELOADED_VIDEOS.map(({ fileName, label }) => (
              <button
                key={fileName}
                onClick={() => handlePreloadedVideo(fileName, label)}
                disabled={isActive && isVideoMode}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-secondary text-secondary-foreground text-sm font-mono hover:bg-primary hover:text-primary-foreground transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {/* Video frame */}
        <div className={`relative flex-1 rounded-lg overflow-hidden border-2 transition-colors ${
          isAlerted ? "border-destructive animate-border-glow glow-danger"
          : isActive  ? "border-primary/30"
          : "border-border"
        }`}>
          <video
            ref={videoRef} autoPlay playsInline
            muted={!isVideoMode} controls={isVideoMode} loop={isVideoMode}
            className={`w-full h-full object-cover bg-muted ${isActive ? "block" : "hidden"}`}
          />
          {!isActive && (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-4 bg-muted/50">
              {error
                ? <p className="text-destructive font-mono text-sm">{error}</p>
                : <>
                    <div className="flex items-center gap-4">
                      <Camera size={48} className="text-muted-foreground" />
                      <span className="text-muted-foreground">ou</span>
                      <Upload size={48} className="text-muted-foreground" />
                    </div>
                    <p className="text-muted-foreground font-mono text-sm text-center">
                      Cliquez sur "Démarrer" pour la caméra<br />
                      ou "Uploader" / une vidéo pré-chargée pour analyser
                    </p>
                  </>
              }
            </div>
          )}
          {isActive && !isVideoMode && (
            <div className="absolute inset-0 pointer-events-none">
              <div className="scan-line absolute inset-0" />
              <div className="absolute top-3 left-3 w-8 h-8 border-t-2 border-l-2 border-primary/60" />
              <div className="absolute top-3 right-3 w-8 h-8 border-t-2 border-r-2 border-primary/60" />
              <div className="absolute bottom-3 left-3 w-8 h-8 border-b-2 border-l-2 border-primary/60" />
              <div className="absolute bottom-3 right-3 w-8 h-8 border-b-2 border-r-2 border-primary/60" />
            </div>
          )}
        </div>
      </div>

      {/* ── Worker cards sidebar ── */}
      <div className="w-64 flex-shrink-0 flex flex-col gap-2 overflow-hidden">
        <span className="font-mono text-xs text-muted-foreground uppercase tracking-wider flex-shrink-0">
          Travailleurs ({workers.length})
        </span>
        <div className="flex-1 overflow-y-auto">
          <WorkerCards workers={workers} watchedEpis={resolvedWatchedEpis} />
        </div>
      </div>
    </div>
  );
};

export default WebcamFeed;