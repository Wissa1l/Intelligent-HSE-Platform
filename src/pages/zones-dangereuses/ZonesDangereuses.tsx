import { useState, useRef, useCallback, useEffect } from "react";
import { Volume2, Eye, EyeOff, Camera, Loader2, CheckCircle, Square } from "lucide-react";
import LaneAlertPanel from "./components/LaneAlertPanel";
import { playAlarm } from "@/utils/sound";
import { API_CONFIG } from "@/config/api";
import { listVideos, type BlobVideo } from "@/services/videoBlobService";
import { LANE_ZONE_CONFIG } from "@/data/laneZones";

const API_BASE = API_CONFIG.machineLane.baseUrl;
const WS_BASE = API_BASE.replace(/^http/, "ws");

interface Alert { level: "CRITIQUE" | "DANGER" | "ALERTE"; message: string; timestamp: string; }

const ZonesDangereuses = () => {
  const [isStreaming, setIsStreaming] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [selectedVideo, setSelectedVideo] = useState<string>("");
  const [selectedZoneIdx, setSelectedZoneIdx] = useState(0);
  const [blobVideos, setBlobVideos] = useState<BlobVideo[]>([]);
  const [totalFrames, setTotalFrames] = useState(0);
  const [fps, setFps] = useState(0);
  const [currentFrame, setCurrentFrame] = useState<string | null>(null);
  const [frameNumber, setFrameNumber] = useState(0);
  const [isCompleted, setIsCompleted] = useState(false);
  const [alerts, setAlerts] = useState<Alert[]>([]);
  const [showPolygon, setShowPolygon] = useState(true);

  const videoIdRef = useRef<string | null>(null);
  const isMutedRef = useRef(false);
  const wsRef = useRef<WebSocket | null>(null);

  const zone = LANE_ZONE_CONFIG[selectedZoneIdx];

  useEffect(() => { isMutedRef.current = isMuted; }, [isMuted]);
  useEffect(() => () => { wsRef.current?.close(); }, []);
  useEffect(() => { listVideos("zones-dangereuses").then(setBlobVideos).catch(() => {}); }, []);

  const startAnalysis = useCallback(async (blobUrl: string, fallbackPolygon: number[][]) => {
    setIsLoading(true);
    try {
      const fileName = blobUrl.split('/').pop() ?? 'video.mp4';

      // Try to load saved polygon from lane_coords.json for this video
      let polygon = fallbackPolygon;
      try {
        const coordsRes = await fetch(`${API_BASE}/lane-coords/${encodeURIComponent(fileName)}`);
        if (coordsRes.ok) {
          const coordsData = await coordsRes.json();
          if (coordsData.polygon && Array.isArray(coordsData.polygon) && coordsData.polygon.length >= 3) {
            polygon = coordsData.polygon;
          }
        }
      } catch {
        // fall back to hardcoded zone if endpoint unreachable
      }

      const res = await fetch(`${API_BASE}/load_url`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ url: blobUrl }) });
      if (!res.ok) throw new Error(`Erreur: ${res.status}`);
      const info = await res.json();
      videoIdRef.current = info.video_id;
      setTotalFrames(info.total_frames);
      setFps(info.fps);
      setCurrentFrame(null); setFrameNumber(0); setIsCompleted(false); setAlerts([]); setShowPolygon(true);
      setIsStreaming(true);

      // Connect WebSocket and send polygon
      const ws = new WebSocket(`${WS_BASE}/ws/${info.video_id}`);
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
      ws.onerror = () => {};
      ws.onclose = () => { wsRef.current = null; };
    } catch { alert("Erreur lors du chargement de la vidéo."); }
    finally { setIsLoading(false); }
  }, []);

  const handleVideoSelect = useCallback((url: string) => {
    setSelectedVideo(url);
    if (url) {
      wsRef.current?.close();
      startAnalysis(url, LANE_ZONE_CONFIG[selectedZoneIdx].polygon);
    }
  }, [selectedZoneIdx, startAnalysis]);

  const togglePolygonVisibility = useCallback(() => {
    const next = !showPolygon;
    setShowPolygon(next);
    wsRef.current?.send(JSON.stringify({ type: "toggle_polygon", visible: next }));
  }, [showPolygon]);

  const handleReset = useCallback(() => {
    wsRef.current?.close(); wsRef.current = null;
    setIsStreaming(false); setSelectedVideo(""); setCurrentFrame(null);
    setFrameNumber(0); setTotalFrames(0); setFps(0); setIsCompleted(false); setAlerts([]);
    videoIdRef.current = null;
  }, []);

  const progress = totalFrames > 0 ? (frameNumber / totalFrames) * 100 : 0;
  const selectedInfo = blobVideos.find(v => v.url === selectedVideo);
  const hasAlert = isStreaming && alerts.length > 0;
  const statusClass = isStreaming ? (hasAlert ? "alert" : "live") : isLoading ? "waiting" : "offline";
  const statusText = isStreaming ? (isCompleted ? "TERMINÉ" : "ANALYSE") : isLoading ? "CHARGEMENT" : "EN ATTENTE";

  return (
    <>
      <div className="main">
        <div className="main-header">
          <div className="main-title">
            <h1>Voie Engins</h1>
            <p>Surveillance IA des voies de circulation</p>
          </div>
        </div>
        <div className="video-wrap">
          <div className="video-toolbar">
            <div className="video-toolbar-left">
              <div className="cam-badge">
                <span className={`dot ${isStreaming ? "green" : "offline"}`} />
                VE — {selectedInfo?.name ?? "Voie engins"}
              </div>
            </div>
            <div className="video-toolbar-right">
              <div className={`status-tag ${statusClass}`}><span className="dot" />{statusText}</div>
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
                <button className="btn btn-outline btn-sm" onClick={togglePolygonVisibility}>
                  {showPolygon ? <><EyeOff size={14} /> Masquer</> : <><Eye size={14} /> Afficher</>}
                </button>
              )}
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
        <div className="panel-section">
          <div className="sound-row">
            <div className="sound-row-left"><Volume2 size={16} /><span>Son actif</span></div>
            <button className="toggle-btn" onClick={() => setIsMuted(m => !m)}>{isMuted ? "Activer" : "Couper"}</button>
          </div>
        </div>
        <div className="panel-section">
          <div className="panel-label">Source vidéo</div>
          <select className="select-input" value={selectedVideo} onChange={e => handleVideoSelect(e.target.value)}>
            <option value="">{isLoading ? "Chargement..." : "Choisir une vidéo..."}</option>
            {blobVideos.map(v => <option key={v.url} value={v.url}>{v.name}</option>)}
          </select>
        </div>
        <div className="panel-section">
          <div className="panel-label">Zone</div>
          <select className="select-input" value={selectedZoneIdx} onChange={e => setSelectedZoneIdx(Number(e.target.value))}>
            {LANE_ZONE_CONFIG.map((z, i) => <option key={z.id} value={i}>{z.label}</option>)}
          </select>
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
