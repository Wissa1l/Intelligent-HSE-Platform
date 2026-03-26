import { useState, useRef, useCallback, useEffect } from "react";
import { Volume2, Play, Trash2, RotateCcw, Eye, EyeOff, Camera, Loader2, CheckCircle, Upload, Square } from "lucide-react";
import LanePolygonDrawer from "./components/LanePolygonDrawer";
import LaneAlertPanel from "./components/LaneAlertPanel";
import { playAlarm } from "@/utils/sound";
import { API_CONFIG } from "@/config/api";

const API_BASE = API_CONFIG.machineLane.baseUrl;
const WS_BASE = API_BASE.replace(/^http/, "ws");

const PREDEFINED_VIDEOS = [
  { key: "forklift_warehouse", label: "Entrepôt Chariot Élévateur" },
  { key: "construction_site", label: "Chantier de Construction" },
];

const STEPS = [
  { n: "01", label: "Charger une vidéo", sub: "Sélectionnez la vidéo à analyser." },
  { n: "02", label: "Tracer la voie", sub: "Dessinez un polygone sur l'image pour définir la zone." },
  { n: "03", label: "Modifier si besoin", sub: "Supprimez ou redessinez le polygone à tout moment." },
  { n: "04", label: "Démarrer le traitement", sub: "Lancez la détection des intrusions en temps réel." },
];

interface Alert { level: "CRITIQUE" | "DANGER" | "ALERTE"; message: string; timestamp: string; }

const ZonesDangereuses = () => {
  const [phase, setPhase] = useState<"select" | "drawing" | "streaming">("select");
  const [selectedVideoKey, setSelectedVideoKey] = useState<string | null>(null);
  const [pendingVideoKey, setPendingVideoKey] = useState<string>("");
  const [isLoading, setIsLoading] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [firstFrame, setFirstFrame] = useState<string | null>(null);
  const [totalFrames, setTotalFrames] = useState(0);
  const [fps, setFps] = useState(0);
  const [polygons, setPolygons] = useState<Record<string, number[][]>>({});
  const [isRedrawing, setIsRedrawing] = useState(false);
  const [currentFrame, setCurrentFrame] = useState<string | null>(null);
  const [frameNumber, setFrameNumber] = useState(0);
  const [isCompleted, setIsCompleted] = useState(false);
  const [alerts, setAlerts] = useState<Alert[]>([]);
  const [showPolygon, setShowPolygon] = useState(true);

  const videoIdRef = useRef<string | null>(null);
  const isMutedRef = useRef(false);
  const wsRef = useRef<WebSocket | null>(null);

  useEffect(() => { isMutedRef.current = isMuted; }, [isMuted]);
  useEffect(() => () => { wsRef.current?.close(); }, []);

  const selectVideo = useCallback(async (videoKey: string) => {
    setIsLoading(true); setSelectedVideoKey(videoKey);
    try {
      const res = await fetch(`${API_BASE}/use_predefined/${videoKey}`, { method: "POST" });
      if (!res.ok) throw new Error(`Erreur: ${res.status}`);
      const info = await res.json();
      videoIdRef.current = info.video_id; setTotalFrames(info.total_frames); setFps(info.fps); setFirstFrame(info.first_frame);
      setPhase("drawing"); setIsRedrawing(false);
    } catch { alert("Erreur lors du chargement de la vidéo."); }
    finally { setIsLoading(false); }
  }, []);

  const handlePolygonSaved = useCallback((polygon: number[][], videoKey: string) => { setPolygons(prev => ({ ...prev, [videoKey]: polygon })); setIsRedrawing(false); }, []);
  const handleDeletePolygon = useCallback(() => { if (!selectedVideoKey) return; setPolygons(prev => { const n = { ...prev }; delete n[selectedVideoKey]; return n; }); }, [selectedVideoKey]);

  const connectWebSocket = useCallback((vid: string, polygon: number[][]) => {
    const ws = new WebSocket(`${WS_BASE}/ws/${vid}`);
    wsRef.current = ws;
    ws.onopen = () => ws.send(JSON.stringify({ type: "set_polygon", polygon }));
    ws.onmessage = (event) => {
      const data = JSON.parse(event.data);
      if (data.type === "frame") {
        setCurrentFrame(data.frame); setFrameNumber(data.frame_number); setFps(data.fps);
        if (data.alerts?.length > 0) {
          const now = new Date().toLocaleTimeString("fr-FR");
          setAlerts(prev => [...prev, ...data.alerts.map((a: any) => ({ ...a, timestamp: now }))]);
          if (!isMutedRef.current) playAlarm(data.alerts.some((a: any) => a.level === "DANGER") ? "critical" : "warning");
        }
      } else if (data.type === "completed") { setIsCompleted(true); wsRef.current = null; }
    };
    ws.onerror = console.error;
    ws.onclose = () => { wsRef.current = null; };
  }, []);

  const handleLaunchAnalysis = useCallback(() => {
    if (!videoIdRef.current || !selectedVideoKey) return;
    const polygon = polygons[selectedVideoKey]; if (!polygon) return;
    setPhase("streaming"); setCurrentFrame(null); setFrameNumber(0); setIsCompleted(false); setAlerts([]); setShowPolygon(true);
    connectWebSocket(videoIdRef.current!, polygon);
  }, [selectedVideoKey, polygons, connectWebSocket]);

  const togglePolygonVisibility = useCallback(() => { const next = !showPolygon; setShowPolygon(next); wsRef.current?.send(JSON.stringify({ type: "toggle_polygon", visible: next })); }, [showPolygon]);

  const handleReset = useCallback(() => {
    wsRef.current?.close(); wsRef.current = null;
    setPhase("select"); setSelectedVideoKey(null); setFirstFrame(null); setCurrentFrame(null);
    setFrameNumber(0); setTotalFrames(0); setFps(0); setIsCompleted(false); setAlerts([]); setIsRedrawing(false); videoIdRef.current = null;
  }, []);

  const savedPolygon = selectedVideoKey ? polygons[selectedVideoKey] : undefined;
  const progress = totalFrames > 0 ? (frameNumber / totalFrames) * 100 : 0;
  const selectedInfo = PREDEFINED_VIDEOS.find(v => v.key === selectedVideoKey);
  const hasAlert = phase === "streaming" && alerts.length > 0;
  const statusClass = phase === "streaming" ? (hasAlert ? "alert" : "live") : phase === "drawing" ? "waiting" : "offline";
  const statusText = phase === "select" ? "EN ATTENTE" : phase === "drawing" ? "TRACÉ" : isCompleted ? "TERMINÉ" : "ANALYSE";

  return (
    <>
      <div className="main">
        <div className="main-header">
          <div className="main-title">
            <h1>Voie Engins</h1>
            <p>Surveillance IA des voies de circulation — Détection d'intrusions</p>
          </div>
        </div>
        <div className="video-wrap">
          <div className="video-toolbar">
            <div className="video-toolbar-left">
              <div className="cam-badge">
                <span className={`dot ${phase === "streaming" ? "green" : "offline"}`} />
                VOIE-01 — {selectedInfo?.label ?? "Zone chargement"}
              </div>
            </div>
            <div className="video-toolbar-right">
              <div className={`status-tag ${statusClass}`}><span className="dot" />{statusText}</div>
            </div>
          </div>
          <div className="video-container">
            <div className="noise" />
            {phase === "select" && (
              <div className="video-placeholder">
                <div className="cam-icon"><Camera size={24} /></div>
                <p>Sélectionnez et chargez une vidéo pour commencer</p>
              </div>
            )}
            {phase === "drawing" && firstFrame && (
              <div style={{ padding: 16, width: "100%", height: "100%" }}>
                <LanePolygonDrawer key={isRedrawing ? "redraw" : "view"} firstFrame={firstFrame} savedPolygon={(!isRedrawing && savedPolygon) ? savedPolygon : undefined} onConfirm={(poly) => handlePolygonSaved(poly, selectedVideoKey!)} />
              </div>
            )}
            {phase === "streaming" && (
              <>
                {currentFrame ? (
                  <img src={`data:image/jpeg;base64,${currentFrame}`} alt="Flux" style={{ width: "100%", height: "100%", objectFit: "contain" }} />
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
              {phase === "streaming" && (
                <button className="btn btn-outline btn-sm" onClick={togglePolygonVisibility}>
                  {showPolygon ? <><EyeOff size={14} /> Masquer</> : <><Eye size={14} /> Afficher</>}
                </button>
              )}
              {phase !== "select" && (
                <button className="btn btn-outline btn-sm" onClick={handleReset}>Réinitialiser</button>
              )}
            </div>
            <div className="video-footer-right">
              {phase === "drawing" && savedPolygon && !isRedrawing && (
                <button className="btn btn-primary" onClick={handleLaunchAnalysis}><Play size={14} /> Lancer</button>
              )}
            </div>
          </div>
        </div>
      </div>

      <div className="panel">
        <div className="panel-section">
          <div className="sound-row">
            <div className="sound-row-left"><Volume2 size={16} /><span>Son actif</span></div>
            <button className="toggle-btn" onClick={() => setIsMuted(m => !m)}>{isMuted ? "Activer" : "Couper"}</button>
          </div>
        </div>
        <div className="panel-section">
          <div className="panel-label">Source</div>
          <select className="select-input" value={pendingVideoKey} onChange={e => setPendingVideoKey(e.target.value)}>
            <option value="">Choisir une vidéo...</option>
            {PREDEFINED_VIDEOS.map(v => <option key={v.key} value={v.key}>{v.label}</option>)}
          </select>
          {phase === "select" && (
            <button className="btn btn-primary" style={{ width:"100%", justifyContent:"center", marginTop:10 }} disabled={!pendingVideoKey || isLoading} onClick={() => pendingVideoKey && selectVideo(pendingVideoKey)}>
              {isLoading ? "Chargement..." : "Charger la vidéo"}
            </button>
          )}
        </div>
        <div className="panel-section">
          <div className="panel-label">Statistiques</div>
          <div className="stats-row">
            <div className="stat-card blue"><div className="val">{frameNumber}</div><div className="label">Frames</div></div>
            <div className="stat-card red"><div className="val">{alerts.length}</div><div className="label">Intrusions</div></div>
          </div>
        </div>
        <div className="panel-section">
          <div className="frames-row"><span className="f-label">Progression</span><span className="f-val">{Math.round(progress)}%</span></div>
        </div>
        {phase === "drawing" && (
          <div className="panel-section">
            <div className="panel-label">Zone de surveillance</div>
            {savedPolygon && !isRedrawing ? (
              <div className="item-list">
                <div className="item-row"><span className="item-row-name">Polygone — {selectedInfo?.label}</span><span className="badge-pill safe">Défini</span></div>
                <div style={{ display: "flex", gap: 6, marginTop: 8 }}>
                  <button className="btn btn-outline btn-sm" onClick={handleDeletePolygon}><Trash2 size={12} /> Supprimer</button>
                  <button className="btn btn-outline btn-sm" onClick={() => setIsRedrawing(true)}><RotateCcw size={12} /> Redessiner</button>
                </div>
              </div>
            ) : (
              <p style={{ fontSize: 12, color: "var(--text-muted)" }}>Cliquez sur l'image pour tracer le polygone (min. 3 points).</p>
            )}
          </div>
        )}
        {phase === "select" && (
          <div className="panel-section">
            <div className="panel-label">Guide</div>
            <div className="guide-steps">
              {STEPS.map(s => (
                <div key={s.n} className="guide-step">
                  <div className="guide-num">{s.n}</div>
                  <div><div className="guide-title">{s.label}</div><div className="guide-desc">{s.sub}</div></div>
                </div>
              ))}
            </div>
          </div>
        )}
        <div className="panel-section">
          <div className="panel-label">Alertes en cours</div>
          {alerts.length === 0 ? (
            <div className="empty-state">
              <div className="empty-icon"><CheckCircle size={22} /></div>
              <p>Aucune alerte active</p>
            </div>
          ) : (
            <LaneAlertPanel alerts={alerts} isMuted={isMuted} onToggleMute={() => setIsMuted(m => !m)} />
          )}
        </div>
      </div>
    </>
  );
};

export default ZonesDangereuses;
