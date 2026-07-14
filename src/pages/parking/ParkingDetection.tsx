import { useState, useRef, useCallback, useEffect, type ChangeEvent, type PointerEvent } from "react";
import { Square, Volume2, AlertTriangle, Camera, Loader2, CheckCircle, Play } from "lucide-react";
import { PARKING_CONFIG } from "@/data/parkingSpots";
import type { SpotDetection } from "@/services/parkingService";
import { API_CONFIG } from "@/config/api";
import { ChartContainer, ChartTooltip, ChartTooltipContent } from "@/components/ui/chart";
import { Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, Pie, PieChart, XAxis, YAxis } from "recharts";

const API_BASE = API_CONFIG.parking.baseUrl;
const WS_BASE = API_BASE.replace(/^http/, "ws");

const ParkingDetection = () => {
  const [camIdx, setCamIdx] = useState(0);
  const [muted, setMuted] = useState(false);
  const [isStreaming, setIsStreaming] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [isCompleted, setIsCompleted] = useState(false);
  const [spots, setSpots] = useState<SpotDetection[]>([]);
  const [localVideos, setLocalVideos] = useState<Array<{ name: string; url: string; path?: string }>>([]);
  const [selectedVideo, setSelectedVideo] = useState<string>("");
  const [currentFrame, setCurrentFrame] = useState<string | null>(null);
  const [frameNumber, setFrameNumber] = useState(0);
  const [totalFrames, setTotalFrames] = useState(0);
  const [fps, setFps] = useState(0);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [playbackState, setPlaybackState] = useState<"playing" | "paused">("paused");
  const [sliderUiProgress, setSliderUiProgress] = useState(0);
  const [isSeeking, setIsSeeking] = useState(false);
  const [history, setHistory] = useState<Array<{ frame: number; occupied: number; free: number; rate: number }>>([]);

  const wsRef = useRef<WebSocket | null>(null);
  const videoIdRef = useRef<string | null>(null);
  const isSeekingRef = useRef(false);

  const camera = PARKING_CONFIG[camIdx];
  const spotIds = camera?.spots.map(s => s.id) ?? [];
  const spotIdsKey = spotIds.join("|");
  const has = spots.length > 0;
  const occupied = spots.filter(s => s.occupied).length;
  const free = has ? spots.filter(s => !s.occupied).length : 0;
  const isAlerted = spots.some(s => !!s.alert);
  const pct = camera?.spots.length && has ? Math.round((occupied / camera.spots.length) * 100) : 0;
  const byId = spots.reduce<Record<string, SpotDetection>>((a, d) => { a[d.spotId] = d; return a; }, {});
  const sliderValue = Math.round((isSeeking ? sliderUiProgress : (totalFrames > 0 ? frameNumber / totalFrames : 0)) * 1000);
  const currentTimeSec = fps > 0 ? frameNumber / fps : 0;
  const durationSec = fps > 0 ? totalFrames / fps : 0;
  const displayedCurrentTimeSec = isSeeking && durationSec > 0 ? sliderUiProgress * durationSec : currentTimeSec;

  useEffect(() => {
    fetch(`${API_BASE}/videos-local`)
      .then(async (res) => {
        if (!res.ok) throw new Error(`Erreur: ${res.status}`);
        return res.json();
      })
      .then(setLocalVideos)
      .catch(() => setLocalVideos([]));
  }, []);
  useEffect(() => () => { wsRef.current?.close(); }, []);
  useEffect(() => { isSeekingRef.current = isSeeking; }, [isSeeking]);

  const startAnalysis = useCallback(async (blobUrl: string, spotIdsToSend: string[], zoneId: string) => {
    setIsLoading(true);
    setErrorMessage(null);
    try {
      const res = await fetch(`${API_BASE}/load_url`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ url: blobUrl }) });
      if (!res.ok) {
        let detail = `Erreur: ${res.status}`;
        try {
          const payload = await res.json();
          detail = payload.detail ?? detail;
        } catch {
          // Keep the HTTP status fallback.
        }
        throw new Error(detail);
      }
      const info = await res.json();
      videoIdRef.current = info.video_id;
      setTotalFrames(info.total_frames);
      setFps(info.fps);
      setPlaybackState("playing");
      setSliderUiProgress(0);
      setHistory([]);
      setCurrentFrame(null); setFrameNumber(0); setIsCompleted(false); setSpots([]);
      setIsStreaming(true);

      const ws = new WebSocket(`${WS_BASE}/ws/${info.video_id}`);
      wsRef.current = ws;
      ws.onopen = () => ws.send(JSON.stringify({ type: "set_config", spot_ids: spotIdsToSend, zone_id: zoneId }));
      ws.onmessage = (event) => {
        const data = JSON.parse(event.data);
        if (data.type === "frame") {
          setCurrentFrame(data.frame);
          setFrameNumber(data.current_frame_index ?? data.frame_number ?? 0);
          if (data.fps) setFps(data.fps);
          if (data.total_frames) setTotalFrames(data.total_frames);
          if (data.playback_state) setPlaybackState(data.playback_state);
          if (!isSeekingRef.current && typeof data.progress === "number") {
            setSliderUiProgress(data.progress);
          }
          if (data.spots) {
            setSpots(data.spots);
            setHistory((prev) => {
              const occupiedCount = data.occupiedCount ?? data.spots.filter((spot: SpotDetection) => spot.occupied).length;
              const freeCount = data.freeCount ?? Math.max(data.spots.length - occupiedCount, 0);
              const nextPoint = {
                frame: data.current_frame_index ?? data.frame_number ?? 0,
                occupied: occupiedCount,
                free: freeCount,
                rate: data.spots.length > 0 ? Math.round((occupiedCount / data.spots.length) * 100) : 0,
              };
              return [...prev, nextPoint].slice(-24);
            });
          }
        } else if (data.type === "status") {
          if (typeof data.current_frame_index === "number") setFrameNumber(data.current_frame_index);
          if (typeof data.total_frames === "number") setTotalFrames(data.total_frames);
          if (typeof data.fps === "number") setFps(data.fps);
          if (data.playback_state) setPlaybackState(data.playback_state);
          if (!isSeekingRef.current && typeof data.progress === "number") {
            setSliderUiProgress(data.progress);
          }
        } else if (data.type === "completed") {
          setIsCompleted(true);
          setPlaybackState("paused");
          if (typeof data.current_frame_index === "number") setFrameNumber(data.current_frame_index);
          if (typeof data.progress === "number") setSliderUiProgress(data.progress);
          wsRef.current = null;
        }
      };
      ws.onerror = () => {};
      ws.onclose = () => { wsRef.current = null; };
    } catch (error) {
      const message = error instanceof Error ? error.message : "Erreur lors du chargement de la video.";
      setErrorMessage(message);
      alert("Erreur lors du chargement de la vidéo.");
    } finally {
      setIsLoading(false);
    }
  }, []);

  const handleVideoSelect = useCallback((url: string) => {
    setSelectedVideo(url);
    if (url) {
      wsRef.current?.close();
      startAnalysis(
        url,
        PARKING_CONFIG[camIdx]?.spots.map(s => s.id) ?? [],
        PARKING_CONFIG[camIdx]?.id ?? "",
      );
    }
  }, [camIdx, startAnalysis]);

  const handleReset = useCallback(() => {
    wsRef.current?.close(); wsRef.current = null;
    setIsStreaming(false); setSelectedVideo(""); setCurrentFrame(null);
    setFrameNumber(0); setTotalFrames(0); setFps(0); setIsCompleted(false); setSpots([]);
    setErrorMessage(null);
    setPlaybackState("paused");
    setSliderUiProgress(0);
    setIsSeeking(false);
    setHistory([]);
    videoIdRef.current = null;
  }, []);

  const handlePrimaryControl = useCallback(() => {
    if (isStreaming && wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      const nextType = playbackState === "playing" ? "pause" : "resume";
      wsRef.current.send(JSON.stringify({ type: nextType }));
      return;
    }

    if (!selectedVideo) return;

    startAnalysis(
      selectedVideo,
      PARKING_CONFIG[camIdx]?.spots.map(s => s.id) ?? [],
      PARKING_CONFIG[camIdx]?.id ?? "",
    );
  }, [camIdx, isStreaming, playbackState, selectedVideo, startAnalysis]);

  const commitSeek = useCallback((nextProgress: number) => {
    if (!wsRef.current || wsRef.current.readyState !== WebSocket.OPEN) return;
    wsRef.current.send(JSON.stringify({ type: "seek", progress: nextProgress }));
    setSliderUiProgress(nextProgress);
    setIsSeeking(false);
  }, []);

  const handleSliderPointerDown = useCallback((e: PointerEvent<HTMLInputElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    setIsSeeking(true);
  }, []);

  const handleSliderChange = useCallback((e: ChangeEvent<HTMLInputElement>) => {
    setSliderUiProgress(Number(e.target.value) / 1000);
  }, []);

  const handleSliderPointerUp = useCallback((e: PointerEvent<HTMLInputElement>) => {
    const nextProgress = Number(e.currentTarget.value) / 1000;
    e.currentTarget.releasePointerCapture(e.pointerId);
    commitSeek(nextProgress);
  }, [commitSeek]);

  const handleSliderPointerCancel = useCallback(() => {
    commitSeek(sliderUiProgress);
  }, [commitSeek, sliderUiProgress]);

  useEffect(() => {
    if (!isStreaming || !wsRef.current || wsRef.current.readyState !== WebSocket.OPEN) return;

    wsRef.current.send(JSON.stringify({
      type: "switch_zone",
      zone_id: camera?.id ?? "",
      spot_ids: spotIds,
    }));
    setSpots([]);
  }, [camera?.id, isStreaming, spotIdsKey]);

  const statusClass = isStreaming ? (isAlerted ? "alert" : "active") : isLoading ? "waiting" : "offline";
  const statusText = isStreaming ? (isCompleted ? "TERMINÉ" : "ANALYSE") : isLoading ? "CHARGEMENT" : "Offline";

  const freeSpots = (camera?.spots ?? []).filter(s => has ? byId[s.id] && !byId[s.id].occupied : true);
  const occupiedSpots = (camera?.spots ?? []).filter(s => has && byId[s.id]?.occupied);
  const alertCount = spots.filter((spot) => spot.alert).length;
  const occupancyDistribution = [
    { name: "Libres", value: has ? free : camera?.spots.length ?? 0, fill: "#163c6b" },
    { name: "Occupees", value: occupied, fill: "#c9545d" },
  ];
  const alertDistribution = [
    { name: "Alertes", value: alertCount, fill: "#2c8aa4" },
    { name: "Sans alerte", value: Math.max((camera?.spots.length ?? 0) - alertCount, 0), fill: "#c9dce8" },
  ];
  const spotStatusData = (camera?.spots ?? []).map((spot) => ({
    name: spot.label.replace("Place ", ""),
    occupied: byId[spot.id]?.occupied ? 1 : 0,
    alert: byId[spot.id]?.alert ? 1 : 0,
  }));

  const formatTime = useCallback((value: number) => {
    if (!Number.isFinite(value) || value < 0) return "00:00";
    const minutes = Math.floor(value / 60);
    const seconds = Math.floor(value % 60);
    return `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
  }, []);

  return (
    <>
      <div className="main">
        <div className="main-header">
          <div className="main-title">
            <h1>Parking Intelligent</h1>
            <p>Détection IA de l'occupation des places</p>
          </div>
        </div>
        <div className="video-wrap parking-video-wrap">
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
          {selectedVideo && (
            <div className="walkway-controls">
              <button className="walkway-play-btn" type="button" onClick={handlePrimaryControl} aria-label="Controle video parking">
                {isStreaming && playbackState === "playing" ? <Square size={14} /> : <Play size={14} />}
              </button>
              <span className="walkway-time">{formatTime(displayedCurrentTimeSec)}</span>
              <input
                className="walkway-range"
                type="range"
                min={0}
                max={1000}
                value={sliderValue}
                aria-label="Progression de la video parking"
                onPointerDown={handleSliderPointerDown}
                onInput={handleSliderChange}
                onChange={handleSliderChange}
                onPointerUp={handleSliderPointerUp}
                onPointerCancel={handleSliderPointerCancel}
                onKeyUp={(e) => {
                  if (e.key === "ArrowLeft" || e.key === "ArrowRight" || e.key === "Home" || e.key === "End") {
                    commitSeek(Number((e.target as HTMLInputElement).value) / 1000);
                  }
                }}
              />
              <span className="walkway-time">{formatTime(durationSec)}</span>
            </div>
          )}
          <div className="video-footer">
            <div className="video-footer-left">
              
            </div>
            <div className="video-footer-right">
              {!isStreaming && !isLoading && <span style={{ fontSize: 12, color: "var(--text-muted)" }}>Sélectionnez une vidéo</span>}
            </div>
          </div>
        </div>

        {isCompleted && (
          <div className="parking-dashboard">
            <div className="parking-dashboard-header">
              <h2>Dashboard Parking</h2>
              <p>Vue analytique en direct de l'occupation, des alertes et de la progression.</p>
            </div>
            <div className="parking-chart-grid">
              <section className="parking-chart-card">
                <div className="parking-chart-head">
                  <span>Repartition actuelle</span>
                  <strong>{occupied}/{camera?.spots.length ?? 0}</strong>
                </div>
                <ChartContainer
                  config={{
                    Libres: { label: "Libres", color: "#163c6b" },
                    Occupees: { label: "Occupees", color: "#c9545d" },
                  }}
                  className="h-[220px] w-full"
                >
                  <PieChart>
                    <Pie data={occupancyDistribution} dataKey="value" nameKey="name" innerRadius={48} outerRadius={78} paddingAngle={4}>
                      {occupancyDistribution.map((entry) => (
                        <Cell key={entry.name} fill={entry.fill} />
                      ))}
                    </Pie>
                    <ChartTooltip content={<ChartTooltipContent nameKey="name" />} />
                  </PieChart>
                </ChartContainer>
              </section>

              <section className="parking-chart-card">
                <div className="parking-chart-head">
                  <span>Etat par place</span>
                  <strong>{camera?.spots.length ?? 0} places</strong>
                </div>
                <ChartContainer config={{ occupied: { label: "Occupee", color: "#c9545d" } }} className="h-[220px] w-full">
                  <BarChart data={spotStatusData}>
                    <CartesianGrid vertical={false} />
                    <XAxis dataKey="name" tickLine={false} axisLine={false} interval={0} angle={-25} textAnchor="end" height={48} />
                    <YAxis hide domain={[0, 1]} />
                    <ChartTooltip content={<ChartTooltipContent />} />
                    <Bar dataKey="occupied" radius={[8, 8, 0, 0]} fill="var(--color-occupied)" />
                  </BarChart>
                </ChartContainer>
              </section>

              <section className="parking-chart-card">
                <div className="parking-chart-head">
                  <span>Distribution des alertes</span>
                  <strong>{alertCount}</strong>
                </div>
                <ChartContainer
                  config={{
                    Alertes: { label: "Alertes", color: "#2c8aa4" },
                    SansAlerte: { label: "Sans alerte", color: "#c9dce8" },
                  }}
                  className="h-[220px] w-full"
                >
                  <BarChart data={alertDistribution}>
                    <CartesianGrid vertical={false} />
                    <XAxis dataKey="name" tickLine={false} axisLine={false} />
                    <YAxis tickLine={false} axisLine={false} allowDecimals={false} width={28} />
                    <ChartTooltip content={<ChartTooltipContent />} />
                    <Bar dataKey="value" radius={[8, 8, 0, 0]}>
                      {alertDistribution.map((entry) => (
                        <Cell key={entry.name} fill={entry.fill} />
                      ))}
                    </Bar>
                  </BarChart>
                </ChartContainer>
              </section>
            </div>
          </div>
        )}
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
            {localVideos.map(v => <option key={v.url} value={v.url}>{v.name}</option>)}
          </select>
            {errorMessage && (
              <p style={{ marginTop: 8, fontSize: 12, color: "#a23d47" }}>{errorMessage}</p>
            )}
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
              <div className="parking-empty-card">
                <div className="parking-empty-icon">
                  <CheckCircle size={18} />
                </div>
                <div className="parking-empty-body">
                  <strong>Aucune</strong>
                  <span>Toutes les places sont actuellement libres</span>
                </div>
              </div>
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
