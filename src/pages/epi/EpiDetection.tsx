import { useState, useRef, useCallback, useEffect } from "react";
import { Upload, Camera, Play, Square, Volume2, SlidersHorizontal, AlertTriangle } from "lucide-react";
import { detectEPI } from "@/lib/epiDetectionApi";
import WorkerCards, { NO_CLASS_MAP, type WorkerDetection } from "./components/Workerscards";

export const MODEL_CLASSES = {
  HARDHAT: "Hardhat", NO_HARDHAT: "NO-Hardhat",
  MASK: "Mask", NO_MASK: "NO-Mask",
  SAFETY_VEST: "Safety Vest", NO_SAFETY_VEST: "NO-Safety Vest",
  PERSON: "Person", SAFETY_CONE: "Safety Cone",
} as const;

const EPI_CLASSES: string[] = [MODEL_CLASSES.HARDHAT, MODEL_CLASSES.MASK, MODEL_CLASSES.SAFETY_VEST];
const POSITIVE_EPI_CLASSES = ["Hardhat", "Mask", "Safety Vest", "Gloves", "Glasses", "Boots"];
const PERSON_CLASSES = ["Person"];
const EPI_LABELS: Record<string, string> = { [MODEL_CLASSES.HARDHAT]: "Casque", [MODEL_CLASSES.MASK]: "Masque", [MODEL_CLASSES.SAFETY_VEST]: "Gilet" };

const CAMERAS = [
  { pk: 1, id: "CAM-01", name: "Entrée principale" },
  { pk: 2, id: "CAM-02", name: "Atelier mécanique" },
  { pk: 3, id: "CAM-03", name: "Zone de stockage" },
];

const PRELOADED_VIDEOS = [
  { fileName: "epi_demo_1.mp4", label: "Vidéo 1" },
  { fileName: "epi_demo_2.mp4", label: "Vidéo 2" },
  { fileName: "epi_demo_3.mp4", label: "Vidéo 3" },
];

interface RawDetection { class: string; confidence: number; bbox: [number, number, number, number]; }

function groupDetections(detections: RawDetection[], watchedEpis: string[]): WorkerDetection[] {
  const persons = detections.filter((d) => PERSON_CLASSES.includes(d.class));
  const epis = detections.filter((d) => POSITIVE_EPI_CLASSES.includes(d.class) || d.class in NO_CLASS_MAP);
  const assign = (bbox: [number, number, number, number] | null) => {
    const [px1, py1, px2, py2] = bbox ?? [0, 0, Infinity, Infinity];
    const detected: string[] = [], missing: string[] = [];
    epis.forEach((epi) => {
      const cx = (epi.bbox[0] + epi.bbox[2]) / 2, cy = (epi.bbox[1] + epi.bbox[3]) / 2;
      if (bbox !== null && (cx < px1 || cx > px2 || cy < py1 || cy > py2)) return;
      if (epi.class in NO_CLASS_MAP) { const k = NO_CLASS_MAP[epi.class]; if (watchedEpis.includes(k) && !missing.includes(k)) missing.push(k); }
      else if (POSITIVE_EPI_CLASSES.includes(epi.class) && watchedEpis.includes(epi.class) && !detected.includes(epi.class)) detected.push(epi.class);
    });
    return { detected, missing };
  };
  if (!persons.length) { if (!epis.length) return []; const { detected, missing } = assign(null); return [{ workerId: 1, bbox: [0,0,0,0], detectedEpis: detected, missingEpis: missing, confidence: epis.reduce((s,d) => s + d.confidence, 0) / epis.length }]; }
  return persons.map((p, i) => { const { detected, missing } = assign(p.bbox); return { workerId: i+1, bbox: p.bbox, detectedEpis: detected, missingEpis: missing, confidence: p.confidence }; });
}

const EpiDetection = () => {
  const [camIdx, setCamIdx] = useState(0);
  const [muted, setMuted] = useState(false);
  const [isActive, setIsActive] = useState(false);
  const [fileName, setFileName] = useState<string | null>(null);
  const [workers, setWorkers] = useState<WorkerDetection[]>([]);
  const [frameCount, setFrameCount] = useState(0);
  const [epiConfig, setEpiConfig] = useState<Record<number, string[]>>(() => Object.fromEntries(CAMERAS.map(c => [c.pk, [...EPI_CLASSES]])));
  const [epiDropdownOpen, setEpiDropdownOpen] = useState(false);

  const videoRef = useRef<HTMLVideoElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const interval = useRef<ReturnType<typeof setInterval> | null>(null);
  const camera = CAMERAS[camIdx];
  const selectedEpis = epiConfig[camera.pk] ?? [];
  const nonCompliant = workers.filter(w => w.missingEpis.length > 0);
  const isAlerted = nonCompliant.length > 0;

  const detect = useCallback(async () => {
    if (!videoRef.current || videoRef.current.paused) return;
    const c = document.createElement("canvas"); c.width = videoRef.current.videoWidth || 640; c.height = videoRef.current.videoHeight || 360;
    c.getContext("2d")?.drawImage(videoRef.current, 0, 0, c.width, c.height);
    c.toBlob(async (blob) => { if (!blob) return; try { const r = await detectEPI(blob, camera.id, selectedEpis); setWorkers(groupDetections(r.detections || [], selectedEpis)); setFrameCount(prev => prev + 1); } catch {} }, "image/jpeg", 0.85);
  }, [camera, selectedEpis]);

  const stop = useCallback(() => {
    if (videoRef.current?.srcObject) { (videoRef.current.srcObject as MediaStream).getTracks().forEach(t => t.stop()); videoRef.current.srcObject = null; }
    if (videoRef.current?.src) { URL.revokeObjectURL(videoRef.current.src); videoRef.current.src = ""; }
    if (interval.current) { clearInterval(interval.current); interval.current = null; }
    setIsActive(false); setFileName(null); setWorkers([]); setFrameCount(0);
  }, []);

  const startCam = useCallback(async () => {
    try { const s = await navigator.mediaDevices.getUserMedia({ video: { width: 1280, height: 720 } }); if (videoRef.current) { videoRef.current.srcObject = s; setIsActive(true); interval.current = setInterval(detect, 2000); } } catch {}
  }, [detect]);

  const loadVideo = useCallback((src: string, label: string) => {
    if (interval.current) { clearInterval(interval.current); interval.current = null; }
    if (!videoRef.current) return;
    setIsActive(true); setFileName(label);
    const v = videoRef.current; v.src = src; v.muted = true; v.load();
    v.onloadeddata = () => { v.play().then(() => { interval.current = setInterval(detect, 500); }).catch(() => {}); };
  }, [detect]);

  const handleUpload = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (f) loadVideo(URL.createObjectURL(f), f.name);
    e.target.value = "";
  }, [loadVideo]);

  const toggleEpi = useCallback((epi: string) => {
    setEpiConfig(p => {
      const c = p[camera.pk] ?? [];
      return { ...p, [camera.pk]: c.includes(epi) ? c.filter(x => x !== epi) : [...c, epi] };
    });
  }, [camera.pk]);

  useEffect(() => { stop(); }, [camIdx, stop]);
  useEffect(() => () => stop(), [stop]);

  const statusClass = isActive ? (isAlerted ? "alert" : "active") : "offline";
  const statusText = isActive ? (isAlerted ? "Alerte" : (fileName || "Live")) : "Offline";

  return (
    <>
      <div className="main">
        <div className="main-header">
          <div className="main-title">
            <h1>Détection EPI</h1>
            <p>Surveillance des équipements de protection individuelle — YOLO</p>
          </div>
        </div>
        <div className="video-wrap">
          <div className="video-toolbar">
            <div className="video-toolbar-left">
              <div className="cam-badge">
                <span className={`dot ${isActive ? "green" : "offline"}`} />
                {camera.id} — {camera.name}
              </div>
            </div>
            <div className="video-toolbar-right">
              <div className={`status-tag ${statusClass}`}>
                <span className="dot" />
                {statusText}
              </div>
            </div>
          </div>
          <div className="video-container">
            <div className="noise" />
            <video ref={videoRef} autoPlay playsInline muted={muted} style={{ width: "100%", height: "100%", objectFit: "cover", display: isActive ? "block" : "none" }} />
            {!isActive && (
              <div className="video-placeholder">
                <div className="cam-icon"><Camera size={24} /></div>
                <p>Démarrez la caméra ou chargez une vidéo</p>
              </div>
            )}
          </div>
          <div className="video-footer">
            <div className="video-footer-left">
              <input ref={fileInputRef} type="file" accept="video/*" onChange={handleUpload} hidden />
              <button className="btn btn-outline btn-sm" onClick={() => fileInputRef.current?.click()}>
                <Upload size={14} /> Importer
              </button>
              {PRELOADED_VIDEOS.map(v => (
                <button key={v.fileName} className="btn btn-outline btn-sm" onClick={() => loadVideo(`/videos/${v.fileName}`, v.label)}>
                  <Play size={14} /> {v.label}
                </button>
              ))}
            </div>
            <div className="video-footer-right">
              {isActive ? (
                <button className="btn btn-primary" onClick={stop}>
                  <Square size={14} /> Arrêter
                </button>
              ) : (
                <button className="btn btn-primary" onClick={startCam}>
                  <Camera size={14} /> Démarrer
                </button>
              )}
            </div>
          </div>
        </div>
      </div>

      <div className="panel">
        {/* Sound toggle */}
        <div className="panel-section">
          <div className="sound-row">
            <div className="sound-row-left"><Volume2 size={16} /><span>Son actif</span></div>
            <button className="toggle-btn" onClick={() => setMuted(m => !m)}>{muted ? "Activer" : "Couper"}</button>
          </div>
        </div>

        {/* Source selector */}
        <div className="panel-section">
          <span className="panel-label">Source</span>
          <select className="select-input" value={camIdx} onChange={e => setCamIdx(Number(e.target.value))}>
            {CAMERAS.map((c, i) => <option key={c.pk} value={i}>{c.id} — {c.name}</option>)}
          </select>
        </div>

        {/* Stats */}
        <div className="panel-section">
          <span className="panel-label">Statistiques</span>
          <div className="stats-row">
            <div className="stat-card green">
              <div className="val">{isActive ? workers.length : "—"}</div>
              <div className="label">Travailleurs</div>
            </div>
            <div className="stat-card red">
              <div className="val">{isActive ? nonCompliant.length : "—"}</div>
              <div className="label">Non-conformes</div>
            </div>
          </div>
        </div>

        {/* Frames count */}
        <div className="panel-section">
          <div className="panel-row">
            <span className="panel-label">Frames analysées</span>
            <span className="f-val">{isActive ? frameCount : "—"}</span>
          </div>
        </div>

        {/* EPI config */}
        <div className="panel-section">
          <span className="panel-label">EPI surveillés</span>
          <div className="epi-config-row" style={{ position: "relative" }}>
            <button className="btn btn-outline btn-sm" onClick={() => setEpiDropdownOpen(o => !o)}>
              <SlidersHorizontal size={14} />
              {selectedEpis.length} EPI surveillé{selectedEpis.length > 1 ? "s" : ""}
            </button>
            {epiDropdownOpen && (
              <div className="epi-dropdown">
                <div className="epi-dropdown-title">EPI à surveiller</div>
                {EPI_CLASSES.map(epi => (
                  <label key={epi} className="epi-dropdown-item">
                    <input type="checkbox" checked={selectedEpis.includes(epi)} onChange={() => toggleEpi(epi)} />
                    {EPI_LABELS[epi]}
                  </label>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Workers list */}
        <div className="panel-section panel-section-grow">
          <div className="panel-row">
            <span className="panel-label">Travailleurs</span>
            {workers.length > 0 && <span className="badge">{workers.length}</span>}
          </div>
          <div className="workers-scroll">
            <WorkerCards workers={workers} watchedEpis={selectedEpis} />
          </div>
        </div>

        {/* Alerts */}
        {isAlerted && (
          <div className="panel-section">
            <span className="panel-label">Alertes</span>
            <div className="alert-list">
              {nonCompliant.map(w => (
                <div key={w.workerId} className="alert-item">
                  <AlertTriangle size={14} />
                  <span>Travailleur #{w.workerId} — {w.missingEpis.length} EPI manquant{w.missingEpis.length > 1 ? "s" : ""}</span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </>
  );
};

export default EpiDetection;
