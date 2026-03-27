import { useState, useRef, useCallback, useEffect } from "react";
import { ShieldCheck, Users, Volume2, Square, Camera } from "lucide-react";
import { WALKWAY_ZONE_CONFIG } from "@/data/walkwayZones";
import {
  uploadSafeZoneVideo,
  startSafeZoneDetection,
  stopSafeZoneDetection,
  createSafeZoneWebSocket,
  type SafeZoneDetectionResult,
} from "@/services/safeZoneService";
import { listVideos, type BlobVideo } from "@/services/videoBlobService";

const WalkwayDetection = () => {
  const [camIdx, setCamIdx] = useState(0);
  const [muted, setMuted] = useState(false);
  const [isActive, setIsActive] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [frame, setFrame] = useState<string | null>(null);
  const [frameCount, setFrameCount] = useState(0);
  const [totalUnique, setTotalUnique] = useState(0);
  const [inZone, setInZone] = useState(0);
  const [intrusion, setIntrusion] = useState(false);
  const [events, setEvents] = useState<Array<{ person_id: number; gravity: string; duration: number }>>([]);
  const [fileName, setFileName] = useState<string | null>(null);
  const [blobVideos, setBlobVideos] = useState<BlobVideo[]>([]);
  const [selectedVideo, setSelectedVideo] = useState<string>("");
  const wsRef = useRef<WebSocket | null>(null);
  const sessionIdRef = useRef<string | null>(null);
  const camera = WALKWAY_ZONE_CONFIG[camIdx];
  const isAlerted = intrusion && isActive;

  const startDetection = useCallback(async (file: File) => {
    setIsUploading(true); setError(null); setFrame(null); setFrameCount(0); setTotalUnique(0); setInZone(0); setIntrusion(false); setEvents([]);
    try {
      const up = await uploadSafeZoneVideo(file);
      const zone = camera.zones[0];
      const res = await startSafeZoneDetection(
        { confidence: 0.35, iou: 0.45, tracker: "bytetrack", seuilMoyenne: 10, seuilEleve: 30, maxPersonsSimul: 3, enableSound: !muted },
        zone.points.map(p => ({ x: p.x, y: p.y })),
        { type: "file", storedPath: up.stored_path },
      );
      setSessionId(res.session_id); sessionIdRef.current = res.session_id; setIsActive(true); setIsUploading(false);
      wsRef.current = createSafeZoneWebSocket(
        res.session_id,
        (d: SafeZoneDetectionResult) => {
          if (d.frame_image) setFrame(d.frame_image);
          setFrameCount(d.frame_number);
          setTotalUnique(d.total_unique);
          setInZone(d.in_zone_now);
          setIntrusion(d.intrusion_detected);
          setEvents(d.gravity_events || []);
        },
        () => { setError("Erreur WebSocket"); setIsActive(false); },
        () => setIsActive(false),
      );
    } catch (e: any) {
      setError(e.message || "Erreur"); setIsUploading(false); setIsActive(false);
    }
  }, [camera, muted]);

  const stopDetection = useCallback(async () => {
    wsRef.current?.close(); wsRef.current = null;
    if (sessionId) try { await stopSafeZoneDetection(sessionId); } catch {}
    setIsActive(false); setSessionId(null);
  }, [sessionId]);

  useEffect(() => () => {
    wsRef.current?.close();
    if (sessionIdRef.current) stopSafeZoneDetection(sessionIdRef.current).catch(() => {});
  }, []);

  useEffect(() => { listVideos("walkway").then(setBlobVideos).catch(() => {}); }, []);

  const statusClass = isAlerted ? "alert" : isActive ? "active" : "offline";
  const statusText = isActive ? (fileName || "Analyse") : isUploading ? "Upload..." : "Offline";

  return (
    <>
      <div className="main">
        <div className="main-header">
          <div className="main-title">
            <h1>Zones Interdites</h1>
            <p>Surveillance IA des zones interdites — Détection d'intrusions</p>
          </div>
        </div>

        <div className="video-wrap">
          <div className="video-toolbar">
            <div className="video-toolbar-left">
              <div className="cam-badge">
                <span className={`dot ${isActive ? "green" : "offline"}`} />
                {camera.cameraId} — {camera.cameraName}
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
            {frame ? (
              <img src={frame.startsWith("data:") ? frame : `data:image/jpeg;base64,${frame}`} alt="Détection" style={{ width: "100%", height: "100%", objectFit: "contain" }} />
            ) : (
              <div className="video-placeholder">
                <div className="cam-icon"><Camera size={24} /></div>
                <p>{isUploading ? "Upload en cours..." : "Aucun flux actif"}</p>
              </div>
            )}
          </div>

          <div className="video-footer">
            <div className="video-footer-left">
              {isActive && <button className="btn btn-primary" onClick={stopDetection}><Square size={14} /> Arrêter</button>}
            </div>
            <div className="video-footer-right">
              {!isActive && !isUploading && <span style={{ fontSize: 12, color: "var(--text-muted)" }}>Sélectionnez une vidéo</span>}
              {isUploading && <span style={{ fontSize: 12, color: "var(--text-muted)" }}>Chargement...</span>}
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
          <div className="panel-label">Source vidéo</div>
          <select className="select-input" value={selectedVideo} onChange={e => {
            const url = e.target.value;
            setSelectedVideo(url);
            if (url) {
              const name = blobVideos.find(v => v.url === url)?.name ?? "Vidéo";
              setFileName(name);
              fetch(url).then(r => r.blob()).then(b => startDetection(new File([b], name, { type: "video/mp4" }))).catch(() => setError("Erreur de chargement"));
            }
          }}>
            <option value="">Choisir une vidéo...</option>
            {blobVideos.map(v => <option key={v.url} value={v.url}>{v.name}</option>)}
          </select>
        </div>

        {/* Zone selector */}
        <div className="panel-section">
          <div className="panel-label">Zone</div>
          <select className="select-input" value={camIdx} onChange={e => setCamIdx(Number(e.target.value))}>
            {WALKWAY_ZONE_CONFIG.map((c, i) => <option key={c.cameraId} value={i}>{c.cameraId} — {c.cameraName}</option>)}
          </select>
        </div>

        {/* Stats */}
        <div className="panel-section">
          <div className="panel-label">Statistiques</div>
          <div className="stats-row">
            <div className="stat-card blue">
              <div className="val">{totalUnique}</div>
              <div className="label">Total détecté</div>
            </div>
            <div className="stat-card red">
              <div className="val">{inZone}</div>
              <div className="label">Dans zone</div>
            </div>
          </div>
        </div>

        {/* Frames */}
        <div className="panel-section">
          <div className="panel-label">Frames analysées</div>
          <div className="frames-row">
            <span className="val">{frameCount}</span>
          </div>
        </div>

        {/* Alerts */}
        <div className="panel-section">
          <div className="panel-label">Alertes en cours</div>
          {events.length === 0 ? (
            <div className="empty-state">
              <ShieldCheck size={24} />
              <p>Aucune intrusion</p>
            </div>
          ) : (
            events.map((ev, i) => (
              <div key={i} className={`item-row ${ev.gravity === "Élevée" ? "danger" : ""}`}>
                <div className="item-row-left">
                  <Users size={14} />
                  <span>ID {ev.person_id}</span>
                </div>
                <div className="item-row-right">
                  <span className="text-muted">{ev.duration}s</span>
                  <span className={`badge-pill ${ev.gravity === "Élevée" ? "alert" : "warn"}`}>{ev.gravity}</span>
                </div>
              </div>
            ))
          )}
        </div>

        {error && (
          <div className="panel-section">
            <div className="error-box">{error}</div>
          </div>
        )}
      </div>
    </>
  );
};

export default WalkwayDetection;
