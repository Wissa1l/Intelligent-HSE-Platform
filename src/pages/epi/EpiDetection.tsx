import { useState, useRef, useCallback, useEffect } from "react";
import { Square, Volume2, AlertTriangle, Camera, Loader2, CheckCircle } from "lucide-react";
import { listVideos, type BlobVideo } from "@/services/videoBlobService";
import { API_CONFIG } from "@/config/api";
import { playAlarm } from "@/utils/sound";
import WorkerCards, { NO_CLASS_MAP, type WorkerDetection } from "./components/Workerscards";

const API_BASE = API_CONFIG.epi.baseUrl;
const WS_BASE = API_BASE.replace(/^http/, "ws");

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
  const [workers, setWorkers] = useState<WorkerDetection[]>([]);
  const [frameCount, setFrameCount] = useState(0);
  const [epiDropdownOpen, setEpiDropdownOpen] = useState(false);

  const [isStreaming, setIsStreaming] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [currentFrame, setCurrentFrame] = useState<string | null>(null);
  const [isCompleted, setIsCompleted] = useState(false);
  const [totalFrames, setTotalFrames] = useState(0);
  const [fps, setFps] = useState(0);

  const wsRef = useRef<WebSocket | null>(null);
  const videoIdRef = useRef<string | null>(null);
  const isMutedRef = useRef(false);
  const selectedEpisRef = useRef<string[]>(selectedEpis);

  const nonCompliant = workers.filter(w => w.missingEpis.length > 0);
  const isAlerted = nonCompliant.length > 0;

  useEffect(() => { isMutedRef.current = muted; }, [muted]);
  useEffect(() => { selectedEpisRef.current = selectedEpis; }, [selectedEpis]);
  useEffect(() => () => { wsRef.current?.close(); }, []);
  useEffect(() => { listVideos("epi").then(setBlobVideos).catch(() => {}); }, []);

  const startAnalysis = useCallback(async (blobUrl: string) => {
    setIsLoading(true);
    try {
      const blob = await (await fetch(blobUrl)).blob();
      const fileName = blobUrl.split("/").pop() ?? "video.mp4";
      const formData = new FormData();
      formData.append("file", blob, fileName);
      const res = await fetch(`${API_BASE}/upload`, { method: "POST", body: formData });
      if (!res.ok) throw new Error(`Erreur: ${res.status}`);
      const info = await res.json();
      videoIdRef.current = info.video_id;
      setTotalFrames(info.total_frames);
      setFps(info.fps);
      setCurrentFrame(null); setFrameCount(0); setIsCompleted(false); setWorkers([]);
      setIsStreaming(true);

      const ws = new WebSocket(`${WS_BASE}/ws/${info.video_id}`);
      wsRef.current = ws;
      ws.onmessage = (event) => {
        const data = JSON.parse(event.data);
        if (data.type === "frame") {
          setCurrentFrame(data.frame);
          setFrameCount(data.frame_number);
          if (data.fps) setFps(data.fps);
          if (data.detections) {
            const grouped = groupDetections(data.detections, selectedEpisRef.current);
            setWorkers(grouped);
            const nc = grouped.filter(w => w.missingEpis.length > 0);
            if (nc.length > 0 && !isMutedRef.current) {
              playAlarm("warning");
            }
          }
        } else if (data.type === "completed") {
          setIsCompleted(true);
          wsRef.current = null;
        }
      };
      ws.onerror = () => {};
      ws.onclose = () => { wsRef.current = null; };
    } catch {
      alert("Erreur lors du chargement de la vidéo.");
    } finally {
      setIsLoading(false);
    }
  }, []);

  const handleVideoSelect = useCallback((url: string) => {
    setSelectedVideo(url);
    if (url) {
      wsRef.current?.close();
      startAnalysis(url);
    }
  }, [startAnalysis]);

  const handleReset = useCallback(() => {
    wsRef.current?.close(); wsRef.current = null;
    setIsStreaming(false); setSelectedVideo(""); setCurrentFrame(null);
    setFrameCount(0); setTotalFrames(0); setFps(0); setIsCompleted(false);
    setWorkers([]);
    videoIdRef.current = null;
  }, []);

  const progress = totalFrames > 0 ? (frameCount / totalFrames) * 100 : 0;
  const statusClass = isStreaming ? (isAlerted ? "alert" : "live") : isLoading ? "waiting" : "offline";
  const statusText = isStreaming ? (isCompleted ? "TERMINÉ" : "ANALYSE") : isLoading ? "CHARGEMENT" : "EN ATTENTE";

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
                <span className={`dot ${isStreaming ? "green" : "offline"}`} />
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
            {!isStreaming && !isLoading && (
              <div className="video-placeholder">
                <div className="cam-icon"><Camera size={24} /></div>
                <p>Sélectionnez une vidéo pour commencer</p>
              </div>
            )}
            {isLoading && (
              <div className="video-placeholder"><Loader2 size={32} style={{ animation: "spin 1s linear infinite" }} /><p>Chargement de la vidéo...</p></div>
            )}
            {isStreaming && (
              <>
                {currentFrame ? (
                  <img src={currentFrame.startsWith("data:") ? currentFrame : `data:image/jpeg;base64,${currentFrame}`} alt="Flux" style={{ width: "100%", height: "100%", objectFit: "contain" }} />
                ) : (
                  <div className="video-placeholder"><Loader2 size={32} style={{ animation: "spin 1s linear infinite" }} /><p>Initialisation...</p></div>
                )}
                {isCompleted && (
                  <div style={{ position: "absolute", top: 12, right: 12 }}>
                    <span className="badge-pill safe" style={{ display: "flex", alignItems: "center", gap: 4 }}><CheckCircle size={12} /> Terminée</span>
                  </div>
                )}
              </>
            )}
          </div>
          <div className="video-footer">
            <div className="video-footer-left">
              {isStreaming && (
                <button className="btn btn-primary" onClick={handleReset}><Square size={14} /> Arrêter</button>
              )}
            </div>
            <div className="video-footer-right">
              {!isStreaming && !isLoading && <span style={{ fontSize: 12, color: "var(--text-muted)" }}>Sélectionnez une vidéo</span>}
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
          <select className="select-input" value={selectedVideo} onChange={e => handleVideoSelect(e.target.value)}>
            <option value="">{isLoading ? "Chargement..." : "Choisir une vidéo..."}</option>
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
              <div className="val">{isStreaming ? workers.length : 0}</div>
              <div className="label">Travailleurs</div>
            </div>
            <div className="stat-card red">
              <div className="val">{isStreaming ? nonCompliant.length : 0}</div>
              <div className="label">Non-conformes</div>
            </div>
          </div>
        </div>

        {/* Frames / progression */}
        <div className="panel-section">
          <div className="frames-row"><span className="f-label">Frames analysées</span><span className="f-val">{isStreaming ? frameCount : 0}</span></div>
          <div className="frames-row"><span className="f-label">Progression</span><span className="f-val">{Math.round(progress)}%</span></div>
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
