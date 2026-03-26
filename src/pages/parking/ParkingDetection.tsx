import { useState, useRef, useCallback, useEffect } from "react";
import { Upload, Camera, Play, Square, Volume2, AlertTriangle } from "lucide-react";
import { PARKING_CONFIG } from "@/data/parkingSpots";
import { detectParkingOccupancy, type SpotDetection } from "@/services/parkingService";

const PRELOADED_VIDEOS = [{ fileName: "parking_demo.mp4", label: "Parking calibré" }];

const ParkingDetection = () => {
  const [camIdx, setCamIdx] = useState(0);
  const [muted, setMuted] = useState(false);
  const [isActive, setIsActive] = useState(false);
  const [fileName, setFileName] = useState<string | null>(null);
  const [spots, setSpots] = useState<SpotDetection[]>([]);

  const videoRef = useRef<HTMLVideoElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const interval = useRef<ReturnType<typeof setInterval> | null>(null);
  const camera = PARKING_CONFIG[camIdx];
  const spotIds = camera?.spots.map(s => s.id) ?? [];
  const has = spots.length > 0;
  const occupied = spots.filter(s => s.occupied).length;
  const free = has ? spots.filter(s => !s.occupied).length : 0;
  const isAlerted = spots.some(s => !!s.alert);
  const pct = camera?.spots.length && has ? Math.round((occupied / camera.spots.length) * 100) : 0;
  const byId = spots.reduce<Record<string, SpotDetection>>((a, d) => { a[d.spotId] = d; return a; }, {});

  const detect = useCallback(async () => {
    if (!videoRef.current || videoRef.current.paused || !camera) return;
    const c = document.createElement("canvas"); c.width = videoRef.current.videoWidth || 640; c.height = videoRef.current.videoHeight || 360;
    c.getContext("2d")?.drawImage(videoRef.current, 0, 0, c.width, c.height);
    c.toBlob(async (blob) => { if (!blob) return; try { setSpots((await detectParkingOccupancy(blob, camera.id, spotIds)).spots); } catch {} }, "image/jpeg", 0.85);
  }, [camera, spotIds]);

  const stop = useCallback(() => {
    if (videoRef.current?.srcObject) { (videoRef.current.srcObject as MediaStream).getTracks().forEach(t => t.stop()); videoRef.current.srcObject = null; }
    if (videoRef.current?.src) { URL.revokeObjectURL(videoRef.current.src); videoRef.current.src = ""; }
    if (interval.current) { clearInterval(interval.current); interval.current = null; }
    setIsActive(false); setFileName(null); setSpots([]);
  }, []);

  const startCam = useCallback(async () => {
    try { const s = await navigator.mediaDevices.getUserMedia({ video: { width: 1280, height: 720 } }); if (videoRef.current) { videoRef.current.srcObject = s; setIsActive(true); interval.current = setInterval(detect, 2000); } } catch {}
  }, [detect]);

  const loadVideo = useCallback((src: string, label: string) => {
    if (interval.current) { clearInterval(interval.current); interval.current = null; }
    if (!videoRef.current) return;
    setIsActive(true); setFileName(label);
    const v = videoRef.current; v.src = src; v.muted = true; v.load();
    v.onloadeddata = () => { v.play().then(() => { interval.current = setInterval(detect, 1000); }).catch(() => {}); };
  }, [detect]);

  const handleUpload = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (f) loadVideo(URL.createObjectURL(f), f.name);
    e.target.value = "";
  }, [loadVideo]);

  useEffect(() => { stop(); }, [camIdx, stop]);
  useEffect(() => () => stop(), [stop]);

  const statusClass = isActive ? (isAlerted ? "alert" : "active") : "offline";
  const statusText = isActive ? (isAlerted ? "Alerte" : (fileName || "Live")) : "Offline";

  const freeSpots = (camera?.spots ?? []).filter(s => has ? byId[s.id] && !byId[s.id].occupied : true);
  const occupiedSpots = (camera?.spots ?? []).filter(s => has && byId[s.id]?.occupied);

  return (
    <>
      <div className="main">
        <div className="main-header">
          <div className="main-title">
            <h1>Parking Intelligent</h1>
            <p>Détection IA de l'occupation des places — temps réel</p>
          </div>
        </div>
        <div className="video-wrap">
          <div className="video-toolbar">
            <div className="video-toolbar-left">
              <div className="cam-badge">
                <span className={`dot ${isActive ? "green" : "offline"}`} />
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
            {PARKING_CONFIG.map((c, i) => <option key={c.id} value={i}>{c.id} — {c.name}</option>)}
          </select>
        </div>

        {/* Stats */}
        <div className="panel-section">
          <span className="panel-label">Statistiques</span>
          <div className="stats-row">
            <div className="stat-card green">
              <div className="val">{has ? free : "—"}</div>
              <div className="label">Libres</div>
            </div>
            <div className="stat-card red">
              <div className="val">{has ? occupied : "—"}</div>
              <div className="label">Occupées</div>
            </div>
          </div>
        </div>

        {/* Occupancy bar */}
        <div className="panel-section">
          <div className="panel-row">
            <span className="panel-label">Taux d'occupation</span>
            <span className="f-val">{has ? `${pct}%` : "—"}</span>
          </div>
          <div className="occupancy-bar">
            <div className="occupancy-bar-fill" style={{ width: `${has ? pct : 0}%` }} />
          </div>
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
