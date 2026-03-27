import { useState, useRef, useCallback, useEffect } from "react";
import { Square, Volume2, AlertTriangle, Camera } from "lucide-react";
import { detectEPI } from "@/lib/epiDetectionApi";
import { listVideos, type BlobVideo } from "@/services/videoBlobService";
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
  const [blobVideos, setBlobVideos] = useState<BlobVideo[]>([]);
  const [selectedVideo, setSelectedVideo] = useState<string>("");
  const [selectedEpis, setSelectedEpis] = useState<string[]>([...EPI_CLASSES]);
  const [muted, setMuted] = useState(false);
  const [isActive, setIsActive] = useState(false);
  const [fileName, setFileName] = useState<string | null>(null);
  const [workers, setWorkers] = useState<WorkerDetection[]>([]);
  const [frameCount, setFrameCount] = useState(0);
  const [epiDropdownOpen, setEpiDropdownOpen] = useState(false);

  const videoRef = useRef<HTMLVideoElement>(null);
  const interval = useRef<ReturnType<typeof setInterval> | null>(null);
  const nonCompliant = workers.filter(w => w.missingEpis.length > 0);
  const isAlerted = nonCompliant.length > 0;

  useEffect(() => { listVideos("epi").then(setBlobVideos).catch(() => {}); }, []);

  const detect = useCallback(async () => {
    if (!videoRef.current || videoRef.current.paused) return;
    const c = document.createElement("canvas"); c.width = videoRef.current.videoWidth || 640; c.height = videoRef.current.videoHeight || 360;
    c.getContext("2d")?.drawImage(videoRef.current, 0, 0, c.width, c.height);
    c.toBlob(async (blob) => { if (!blob) return; try { const r = await detectEPI(blob, "EPI-01", selectedEpis); setWorkers(groupDetections(r.detections || [], selectedEpis)); setFrameCount(prev => prev + 1); } catch {} }, "image/jpeg", 0.85);
  }, [selectedEpis]);

  const stop = useCallback(() => {
    if (videoRef.current?.srcObject) { (videoRef.current.srcObject as MediaStream).getTracks().forEach(t => t.stop()); videoRef.current.srcObject = null; }
    if (videoRef.current?.src) { URL.revokeObjectURL(videoRef.current.src); videoRef.current.src = ""; }
    if (interval.current) { clearInterval(interval.current); interval.current = null; }
    setIsActive(false); setFileName(null);
    // Keep workers and frameCount so results remain visible after stop
  }, []);

  const loadVideo = useCallback((src: string, label: string) => {
    if (interval.current) { clearInterval(interval.current); interval.current = null; }
    if (!videoRef.current) return;
    setIsActive(true); setFileName(label);
    const v = videoRef.current; v.src = src; v.muted = true; v.load();
    v.onloadeddata = () => { v.play().then(() => { interval.current = setInterval(detect, 500); }).catch(() => {}); };
  }, [detect]);


  useEffect(() => () => stop(), [stop]);

  const statusClass = isActive ? (isAlerted ? "alert" : "active") : "offline";
  const statusText = isActive ? (isAlerted ? "Alerte" : (fileName || "Live")) : "Offline";

  return (
    <>
      <div className="main">
        <div className="main-header">
          <div className="main-title">
            <h1>Détection EPI</h1>
            <p>Surveillance des équipements de protection individuelle</p>
          </div>
        </div>
        <div className="video-wrap">
          <div className="video-toolbar">
            <div className="video-toolbar-left">
              <div className="cam-badge">
                <span className={`dot ${isActive ? "green" : "offline"}`} />
                EPI — Surveillance chantier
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
            <video ref={videoRef} crossOrigin="anonymous" autoPlay playsInline controls muted={muted} style={{ width: "100%", height: "100%", objectFit: "cover", display: isActive ? "block" : "none" }} />
            {!isActive && (
              <div className="video-placeholder">
                <div className="cam-icon"><Camera size={24} /></div>
                <p>Sélectionnez une vidéo pour commencer</p>
              </div>
            )}
          </div>
          <div className="video-footer">
            <div className="video-footer-left">
              {isActive && <button className="btn btn-primary" onClick={stop}><Square size={14} /> Arrêter</button>}
            </div>
            <div className="video-footer-right">
              {!isActive && <span style={{ fontSize: 12, color: "var(--text-muted)" }}>Sélectionnez une vidéo</span>}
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
          <span className="panel-label">Source vidéo</span>
          <select className="select-input" value={selectedVideo} onChange={e => { const url = e.target.value; setSelectedVideo(url); if (url) { stop(); loadVideo(url, blobVideos.find(v => v.url === url)?.name ?? "Vidéo"); } }}>
            <option value="">Choisir une vidéo...</option>
            {blobVideos.map(v => <option key={v.url} value={v.url}>{v.name}</option>)}
          </select>
        </div>

        {/* EPI selector */}
        <div className="panel-section" style={{ position: "relative" }}>
          <span className="panel-label">EPI surveillés</span>
          <button className="select-input" onClick={() => setEpiDropdownOpen(o => !o)} style={{ cursor: "pointer", textAlign: "left", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <span>{selectedEpis.length === 0 ? "Aucun" : selectedEpis.length === EPI_CLASSES.length ? "Tous" : selectedEpis.map(e => EPI_LABELS[e]).join(", ")}</span>
            <span style={{ fontSize: 10, color: "var(--text-muted)" }}>{selectedEpis.length}/{EPI_CLASSES.length}</span>
          </button>
          {epiDropdownOpen && (
            <div style={{ position: "absolute", top: "100%", left: 20, right: 20, zIndex: 10, background: "var(--bg-panel)", border: "1px solid var(--border)", borderRadius: "var(--radius-sm)", boxShadow: "0 4px 12px rgba(0,0,0,0.1)", padding: 6 }}>
              {EPI_CLASSES.map(epi => (
                <label key={epi} style={{ display: "flex", alignItems: "center", gap: 8, padding: "7px 10px", borderRadius: 6, cursor: "pointer", fontSize: 12, fontWeight: 500, color: "var(--text)" }}>
                  <input type="checkbox" checked={selectedEpis.includes(epi)} onChange={() => setSelectedEpis(prev => prev.includes(epi) ? prev.filter(x => x !== epi) : [...prev, epi])} style={{ accentColor: "#e87b35" }} />
                  {EPI_LABELS[epi]}
                </label>
              ))}
            </div>
          )}
        </div>

        {/* Stats */}
        <div className="panel-section">
          <span className="panel-label">Statistiques</span>
          <div className="stats-row">
            <div className="stat-card green">
              <div className="val">{isActive ? workers.length : 0}</div>
              <div className="label">Travailleurs</div>
            </div>
            <div className="stat-card red">
              <div className="val">{isActive ? nonCompliant.length : 0}</div>
              <div className="label">Non-conformes</div>
            </div>
          </div>
        </div>

        {/* Frames count */}
        <div className="panel-section">
          <div className="frames-row"><span className="f-label">Frames analysées</span><span className="f-val">{isActive ? frameCount : 0}</span></div>
        </div>

        {/* Workers list */}
        <div className="panel-section">
          <div className="panel-label">Travailleurs</div>
          {workers.length > 0 ? (
            <WorkerCards workers={workers} watchedEpis={selectedEpis} />
          ) : (
            <div className="empty-state">
              <div className="empty-icon"><Camera size={22} /></div>
              <p>Aucun travailleur détecté</p>
            </div>
          )}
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
