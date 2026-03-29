import { useState, useRef, useCallback, useEffect } from "react";
import { Square, Volume2, AlertTriangle, Camera, Loader2, CheckCircle } from "lucide-react";
import { PARKING_CONFIG } from "@/data/parkingSpots";
import type { SpotDetection } from "@/services/parkingService";
import { listVideos, type BlobVideo } from "@/services/videoBlobService";
import { API_CONFIG } from "@/config/api";

const API_BASE = API_CONFIG.parking.baseUrl;
const WS_BASE = API_BASE.replace(/^http/, "ws");

const ParkingDetection = () => {
  const [camIdx, setCamIdx] = useState(0);
  const [muted, setMuted] = useState(false);
  const [isStreaming, setIsStreaming] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [isCompleted, setIsCompleted] = useState(false);
  const [spots, setSpots] = useState<SpotDetection[]>([]);
  const [blobVideos, setBlobVideos] = useState<BlobVideo[]>([]);
  const [selectedVideo, setSelectedVideo] = useState<string>("");
  const [currentFrame, setCurrentFrame] = useState<string | null>(null);
  const [frameNumber, setFrameNumber] = useState(0);
  const [totalFrames, setTotalFrames] = useState(0);
  const [fps, setFps] = useState(0);

  const wsRef = useRef<WebSocket | null>(null);
  const videoIdRef = useRef<string | null>(null);

  const camera = PARKING_CONFIG[camIdx];
  const spotIds = camera?.spots.map(s => s.id) ?? [];
  const has = spots.length > 0;
  const occupied = spots.filter(s => s.occupied).length;
  const free = has ? spots.filter(s => !s.occupied).length : 0;
  const isAlerted = spots.some(s => !!s.alert);
  const pct = camera?.spots.length && has ? Math.round((occupied / camera.spots.length) * 100) : 0;
  const byId = spots.reduce<Record<string, SpotDetection>>((a, d) => { a[d.spotId] = d; return a; }, {});
  const progress = totalFrames > 0 ? (frameNumber / totalFrames) * 100 : 0;

  useEffect(() => { listVideos("parking").then(setBlobVideos).catch(() => {}); }, []);
  useEffect(() => () => { wsRef.current?.close(); }, []);

  const startAnalysis = useCallback(async (blobUrl: string, spotIdsToSend: string[]) => {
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
      setCurrentFrame(null); setFrameNumber(0); setIsCompleted(false); setSpots([]);
      setIsStreaming(true);

      const ws = new WebSocket(`${WS_BASE}/ws/${info.video_id}`);
      wsRef.current = ws;
      ws.onopen = () => ws.send(JSON.stringify({ type: "set_config", spot_ids: spotIdsToSend }));
      ws.onmessage = (event) => {
        const data = JSON.parse(event.data);
        if (data.type === "frame") {
          setCurrentFrame(data.frame);
          setFrameNumber(data.frame_number);
          if (data.fps) setFps(data.fps);
          if (data.spots) setSpots(data.spots);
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
      startAnalysis(url, PARKING_CONFIG[camIdx]?.spots.map(s => s.id) ?? []);
    }
  }, [camIdx, startAnalysis]);

  const handleReset = useCallback(() => {
    wsRef.current?.close(); wsRef.current = null;
    setIsStreaming(false); setSelectedVideo(""); setCurrentFrame(null);
    setFrameNumber(0); setTotalFrames(0); setFps(0); setIsCompleted(false); setSpots([]);
    videoIdRef.current = null;
  }, []);

  const statusClass = isStreaming ? (isAlerted ? "alert" : "active") : isLoading ? "waiting" : "offline";
  const statusText = isStreaming ? (isCompleted ? "TERMINÉ" : "ANALYSE") : isLoading ? "CHARGEMENT" : "Offline";

  const freeSpots = (camera?.spots ?? []).filter(s => has ? byId[s.id] && !byId[s.id].occupied : true);
  const occupiedSpots = (camera?.spots ?? []).filter(s => has && byId[s.id]?.occupied);

  return (
    <>
      <div className="main">
        <div className="main-header">
          <div className="main-title">
            <h1>Parking Intelligent</h1>
            <p>Détection IA de l'occupation des places</p>
          </div>
        </div>
        <div className="video-wrap">
          <div className="video-toolbar">
            <div className="video-toolbar-left">
              <div className="cam-badge">
                <span className={`dot ${isStreaming ? "green" : "offline"}`} />
                {camera?.id} — {camera?.name}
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
                <p>Sélectionnez une vidéo pour démarrer</p>
              </div>
            )}
            {isLoading && (
              <div className="video-placeholder">
                <Loader2 size={32} style={{ animation: "spin 1s linear infinite" }} />
                <p>Chargement de la vidéo...</p>
              </div>
            )}
            {isStreaming && (
              <>
                {currentFrame ? (
                  <img
                    src={currentFrame.startsWith("data:") ? currentFrame : `data:image/jpeg;base64,${currentFrame}`}
                    alt="Flux"
                    style={{ width: "100%", height: "100%", objectFit: "contain" }}
                  />
                ) : (
                  <div className="video-placeholder">
                    <Loader2 size={32} style={{ animation: "spin 1s linear infinite" }} />
                    <p>Initialisation...</p>
                  </div>
                )}
                {isCompleted && (
                  <div style={{ position: "absolute", top: 12, right: 12 }}>
                    <span className="badge-pill safe" style={{ display: "flex", alignItems: "center", gap: 4 }}>
                      <CheckCircle size={12} /> Terminée
                    </span>
                  </div>
                )}
              </>
            )}
          </div>
          <div className="video-footer">
            <div className="video-footer-left">
              {isStreaming && <button className="btn btn-primary" onClick={handleReset}><Square size={14} /> Arrêter</button>}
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

        {/* Video source selector */}
        <div className="panel-section">
          <span className="panel-label">Source vidéo</span>
          <select className="select-input" value={selectedVideo} onChange={e => handleVideoSelect(e.target.value)}>
            <option value="">{isLoading ? "Chargement..." : "Choisir une vidéo..."}</option>
            {blobVideos.map(v => <option key={v.url} value={v.url}>{v.name}</option>)}
          </select>
        </div>

        {/* Camera config selector */}
        <div className="panel-section">
          <span className="panel-label">Zone</span>
          <select className="select-input" value={camIdx} onChange={e => setCamIdx(Number(e.target.value))}>
            {PARKING_CONFIG.map((c, i) => <option key={c.id} value={i}>{c.id} — {c.name}</option>)}
          </select>
        </div>

        {/* Stats */}
        <div className="panel-section">
          <span className="panel-label">Statistiques</span>
          <div className="stats-row">
            <div className="stat-card green">
              <div className="val">{has ? free : 0}</div>
              <div className="label">Libres</div>
            </div>
            <div className="stat-card red">
              <div className="val">{has ? occupied : 0}</div>
              <div className="label">Occupées</div>
            </div>
          </div>
        </div>

        {/* Occupancy bar */}
        <div className="panel-section">
          <div className="frames-row"><span className="f-label">Taux d'occupation</span><span className="f-val">{has ? `${pct}%` : "0%"}</span></div>
        </div>

        {/* Progress */}
        <div className="panel-section">
          <div className="frames-row"><span className="f-label">Progression</span><span className="f-val">{Math.round(progress)}%</span></div>
        </div>

        {/* Parking grid — free spots */}
        <div className="panel-section">
          <span className="panel-label">Places libres</span>
          <div className="parking-grid">
            {freeSpots.map(s => (
              <div key={s.id} className="parking-spot free">
                <span className={`dot ${has ? "green" : "grey"}`} />
                <span className="parking-spot-label">{s.label}</span>
              </div>
            ))}
          </div>
        </div>

        {/* Parking grid — occupied spots */}
        <div className="panel-section">
          <span className="panel-label">Places occupées</span>
          <div className="parking-grid">
            {occupiedSpots.length === 0 && has ? (
              <p className="parking-empty">Aucune</p>
            ) : (
              occupiedSpots.map(s => (
                <div key={s.id} className="parking-spot occupied">
                  <span className="dot red" />
                  <span className="parking-spot-label">{s.label}</span>
                  {byId[s.id]?.alert && <AlertTriangle size={12} className="parking-alert-icon" />}
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </>
  );
};

export default ParkingDetection;
