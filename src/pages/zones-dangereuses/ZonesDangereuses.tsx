import { useState, useRef, useCallback, useEffect } from "react";
import { Volume2, Eye, EyeOff, Camera, Loader2, CheckCircle, Square, Play, Pause } from "lucide-react";
import { Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, Pie, PieChart, XAxis, YAxis } from "recharts";
import LaneAlertPanel from "./components/LaneAlertPanel";
import { playAlarm } from "@/utils/sound";
import { API_CONFIG } from "@/config/api";
import { listVideos, type BlobVideo } from "@/services/videoBlobService";
import { LANE_ZONE_CONFIG } from "@/data/laneZones";
import { ChartContainer, ChartTooltip, ChartTooltipContent } from "@/components/ui/chart";

const API_BASE = API_CONFIG.machineLane.baseUrl;
const WS_BASE = API_BASE.replace(/^http/, "ws");

interface Alert {
  level: "CRITIQUE" | "DANGER" | "ALERTE";
  message: string;
  timestamp: string;
}

const normalizeLaneAlertMessage = (message: string) => {
  const normalized = (message || "").trim();
  const lowered = normalized.toLowerCase();

  if (
    lowered === "alerte : une" ||
    lowered === "alerte: une" ||
    lowered === "alerte :" ||
    lowered === "alerte:" ||
    lowered.startsWith("alerte : une personne est entree dans la") ||
    lowered.startsWith("alerte: une personne est entree dans la")
  ) {
    return "Alerte : une personne est entree dans la voie des engins";
  }

  return normalized;
};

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
  const [history, setHistory] = useState<Array<{ frame: number; alerts: number; cumulative: number; critical: number }>>([]);

  const videoIdRef = useRef<string | null>(null);
  const isMutedRef = useRef(false);
  const wsRef = useRef<WebSocket | null>(null);

  const zone = LANE_ZONE_CONFIG[selectedZoneIdx];

  useEffect(() => {
    isMutedRef.current = isMuted;
  }, [isMuted]);

  useEffect(() => {
    return () => {
      wsRef.current?.close();
    };
  }, []);

  useEffect(() => {
    listVideos("zones-dangereuses").then(setBlobVideos).catch(() => {});
  }, []);

  const startAnalysis = useCallback(async (blobUrl: string, fallbackPolygon: number[][]) => {
    setIsLoading(true);
    try {
      const fileName = blobUrl.split("/").pop() ?? "video.mp4";
      let polygon = fallbackPolygon;

      try {
        const coordsRes = await fetch(`${API_BASE}/lane-coords/${encodeURIComponent(fileName)}`);
        if (coordsRes.ok) {
          const coordsData = await coordsRes.json();
          if (coordsData.polygon && Array.isArray(coordsData.polygon) && coordsData.polygon.length >= 3) {
            polygon = coordsData.polygon;
          }
        }
      } catch {}

      const res = await fetch(`${API_BASE}/load_url`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url: blobUrl }),
      });
      if (!res.ok) throw new Error(`Erreur: ${res.status}`);

      const info = await res.json();
      videoIdRef.current = info.video_id;
      setTotalFrames(info.total_frames);
      setFps(info.fps);
      setCurrentFrame(null);
      setFrameNumber(0);
      setIsCompleted(false);
      setAlerts([]);
      setShowPolygon(true);
      setHistory([]);
      setIsStreaming(true);

      const ws = new WebSocket(`${WS_BASE}/ws/${info.video_id}`);
      wsRef.current = ws;
      ws.onopen = () => ws.send(JSON.stringify({ type: "set_polygon", polygon }));
      ws.onmessage = (event) => {
        const data = JSON.parse(event.data);

        if (data.type === "frame") {
          setCurrentFrame(data.frame);
          setFrameNumber(data.frame_number);
          setFps(data.fps);

          const frameAlerts = Array.isArray(data.alerts) ? data.alerts.length : 0;
          const criticalAlerts = Array.isArray(data.alerts)
            ? data.alerts.filter((alert: { level?: string }) => alert.level === "DANGER" || alert.level === "CRITIQUE").length
            : 0;

          setHistory((prev) => [
            ...prev,
            {
              frame: data.frame_number ?? 0,
              alerts: frameAlerts,
              cumulative: prev.length > 0 ? prev[prev.length - 1].cumulative + frameAlerts : frameAlerts,
              critical: criticalAlerts,
            },
          ]);

          if (data.alerts?.length > 0) {
            const now = new Date().toLocaleTimeString("fr-FR");
            setAlerts((prev) => [
              ...prev,
              ...data.alerts.map((alert: Omit<Alert, "timestamp">) => ({
                ...alert,
                message: normalizeLaneAlertMessage(alert.message),
                timestamp: now,
              })),
            ]);
            if (!isMutedRef.current) {
              playAlarm(data.alerts.some((alert: { level?: string }) => alert.level === "DANGER") ? "critical" : "warning");
            }
          }
        } else if (data.type === "completed") {
          setIsCompleted(true);
          wsRef.current = null;
        }
      };
      ws.onerror = () => {};
      ws.onclose = () => {
        wsRef.current = null;
      };
    } catch {
      alert("Erreur lors du chargement de la video.");
    } finally {
      setIsLoading(false);
    }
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
    wsRef.current?.close();
    wsRef.current = null;
    setIsStreaming(false);
    setSelectedVideo("");
    setCurrentFrame(null);
    setFrameNumber(0);
    setTotalFrames(0);
    setFps(0);
    setIsCompleted(false);
    setAlerts([]);
    setHistory([]);
    videoIdRef.current = null;
  }, []);

  const progress = totalFrames > 0 ? (frameNumber / totalFrames) * 100 : 0;
  const sliderValue = totalFrames > 0 ? Math.min(1000, Math.round((frameNumber / totalFrames) * 1000)) : 0;
  const currentTimeSec = fps > 0 ? frameNumber / fps : 0;
  const durationSec = fps > 0 ? totalFrames / fps : 0;
  const selectedInfo = blobVideos.find((video) => video.url === selectedVideo);
  const hasAlert = isStreaming && alerts.length > 0;
  const statusClass = isStreaming ? (hasAlert ? "alert" : "live") : isLoading ? "waiting" : "offline";
  const statusText = isStreaming ? (isCompleted ? "TERMINE" : "ANALYSE") : isLoading ? "CHARGEMENT" : "EN ATTENTE";
  const alertLevelCounts = alerts.reduce(
    (acc, alert) => {
      if (alert.level === "CRITIQUE") acc.critique += 1;
      else if (alert.level === "DANGER") acc.danger += 1;
      else acc.alerte += 1;
      return acc;
    },
    { critique: 0, danger: 0, alerte: 0 },
  );
  const messageCategoryCounts = alerts.reduce(
    (acc, alert) => {
      const message = alert.message.toLowerCase();
      if (message.includes("personne") && (message.includes("voie") || message.includes("engin") || message.includes("entr"))) {
        acc.personEntry += 1;
      } else if (message.includes("zone")) {
        acc.zone += 1;
      } else if (message.includes("proxim")) {
        acc.proximity += 1;
      } else {
        acc.other += 1;
      }
      return acc;
    },
    { personEntry: 0, zone: 0, proximity: 0, other: 0 },
  );
  const entryAlertsCount = messageCategoryCounts.personEntry;
  const criticalMomentsCount = history.filter((point) => point.critical > 0).length;
  const intrusionMomentsCount = history.filter((point) => point.alerts > 0).length;
  const alertLevelData = [
    { name: "Critique", value: alertLevelCounts.critique, fill: "#c9545d" },
    { name: "Danger", value: alertLevelCounts.danger, fill: "#2c8aa4" },
    { name: "Alerte", value: alertLevelCounts.alerte, fill: "#2b5f9e" },
  ];
  const alertTypeData = [
    { name: "Entree voie engins", value: messageCategoryCounts.personEntry, fill: "#c9545d" },
    { name: "Zone dangereuse", value: messageCategoryCounts.zone, fill: "#2c8aa4" },
    { name: "Proximite", value: messageCategoryCounts.proximity, fill: "#2b5f9e" },
    { name: "Autres", value: messageCategoryCounts.other, fill: "#163c6b" },
  ];
  const sessionOverviewData = [
    { name: "Entrees detectees", value: entryAlertsCount, fill: "#c9545d" },
    { name: "Moments critiques", value: criticalMomentsCount, fill: "#2c8aa4" },
  ];
  const alertPresenceData = [
    { name: "Avec intrusion", value: intrusionMomentsCount, fill: "#c9545d" },
    { name: "Sans intrusion", value: Math.max(history.length - intrusionMomentsCount, 0), fill: "#c9dce8" },
  ];
  const showDashboard = isCompleted && !!selectedVideo;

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
            <h1>Voie Engins</h1>
            <p>Surveillance IA des voies de circulation</p>
          </div>
        </div>
        <div className="video-wrap">
          <div className="video-toolbar">
            <div className="video-toolbar-left">
              <div className="cam-badge">
                <span className={`dot ${isStreaming ? "green" : "offline"}`} />
                VE - {selectedInfo?.name ?? "Voie engins"}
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
                <p>Selectionnez une video pour commencer</p>
              </div>
            )}
            {isLoading && (
              <div className="video-placeholder">
                <Loader2 size={32} style={{ animation: "spin 1s linear infinite" }} />
                <p>Chargement de la video...</p>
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
                      <CheckCircle size={12} /> Terminee
                    </span>
                  </div>
                )}
              </>
            )}
          </div>
          <div className="video-footer">
            <div className="video-footer-left">
            </div>
            <div className="video-footer-right">
              {!isStreaming && !isLoading && <span style={{ fontSize: 12, color: "var(--text-muted)" }}>Selectionnez une video</span>}
            </div>
          </div>
          <div className="walkway-controls">
            <button className="walkway-play-btn" type="button" disabled aria-label="Lecture video zones dangereuses">
              {isStreaming && !isCompleted ? <Pause size={14} /> : <Play size={14} />}
            </button>
            <span className="walkway-time">{formatTime(currentTimeSec)}</span>
            <input
              className="walkway-range"
              type="range"
              min={0}
              max={1000}
              value={sliderValue}
              aria-label="Progression de la video zones dangereuses"
              readOnly
            />
            <span className="walkway-time">{formatTime(durationSec)}</span>
          </div>

          {showDashboard && (
            <div className="parking-dashboard">
              <div className="parking-dashboard-header">
                <h2>Dashboard Voie Engins</h2>
                <p>Vue analytique des intrusions dans la voie des engins et des alertes detectees.</p>
              </div>
              <div className="parking-chart-grid">
                <section className="parking-chart-card">
                  <div className="parking-chart-head">
                    <span>Evolution des intrusions</span>
                    <strong>{entryAlertsCount}</strong>
                  </div>
                  <ChartContainer
                    config={{
                      alerts: { label: "Intrusions detectees", color: "#c9545d" },
                      cumulative: { label: "Cumul des alertes", color: "#1d5f86" },
                    }}
                    className="h-[220px] w-full"
                  >
                    <AreaChart data={history}>
                      <defs>
                        <linearGradient id="laneAlertsFill" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="5%" stopColor="#c9545d" stopOpacity={0.35} />
                          <stop offset="95%" stopColor="#c9545d" stopOpacity={0.04} />
                        </linearGradient>
                      </defs>
                      <CartesianGrid vertical={false} />
                      <XAxis dataKey="frame" tickLine={false} axisLine={false} />
                      <YAxis tickLine={false} axisLine={false} allowDecimals={false} width={28} />
                      <ChartTooltip content={<ChartTooltipContent />} />
                      <Area type="monotone" dataKey="alerts" stroke="var(--color-alerts)" fill="url(#laneAlertsFill)" strokeWidth={2} />
                      <Area type="monotone" dataKey="cumulative" stroke="var(--color-cumulative)" fillOpacity={0} strokeWidth={2} />
                    </AreaChart>
                  </ChartContainer>
                </section>

                <section className="parking-chart-card">
                  <div className="parking-chart-head">
                    <span>Types d'alerte</span>
                    <strong>{alerts.length}</strong>
                  </div>
                  <ChartContainer
                    config={{
                      EntreeVoieEngins: { label: "Personne entree dans la voie des engins", color: "#c9545d" },
                      ZoneDangereuse: { label: "Zone dangereuse", color: "#2c8aa4" },
                      Proximite: { label: "Proximite engin", color: "#2b5f9e" },
                      Autres: { label: "Autres alertes", color: "#163c6b" },
                    }}
                    className="h-[220px] w-full"
                  >
                    <PieChart>
                      <Pie data={alertTypeData} dataKey="value" nameKey="name" innerRadius={48} outerRadius={78} paddingAngle={4}>
                        {alertTypeData.map((entry) => (
                          <Cell key={entry.name} fill={entry.fill} />
                        ))}
                      </Pie>
                      <ChartTooltip content={<ChartTooltipContent nameKey="name" />} />
                    </PieChart>
                  </ChartContainer>
                </section>

                <section className="parking-chart-card">
                  <div className="parking-chart-head">
                    <span>Synthese session</span>
                    <strong>{criticalMomentsCount}</strong>
                  </div>
                  <ChartContainer
                    config={{
                      EntreesDetectees: { label: "Entrees detectees", color: "#c9545d" },
                      MomentsCritiques: { label: "Moments critiques", color: "#2c8aa4" },
                    }}
                    className="h-[220px] w-full"
                  >
                    <BarChart data={sessionOverviewData}>
                      <CartesianGrid vertical={false} />
                      <XAxis dataKey="name" tickLine={false} axisLine={false} />
                      <YAxis tickLine={false} axisLine={false} allowDecimals={false} width={28} />
                      <ChartTooltip content={<ChartTooltipContent />} />
                      <Bar dataKey="value" radius={[8, 8, 0, 0]}>
                        {sessionOverviewData.map((entry) => (
                          <Cell key={entry.name} fill={entry.fill} />
                        ))}
                      </Bar>
                    </BarChart>
                  </ChartContainer>
                </section>

                <section className="parking-chart-card">
                  <div className="parking-chart-head">
                    <span>Presence d'intrusion</span>
                    <strong>{history.length}</strong>
                  </div>
                  <ChartContainer
                    config={{
                      AvecIntrusion: { label: "Avec intrusion", color: "#c9545d" },
                      SansIntrusion: { label: "Sans intrusion", color: "#c9dce8" },
                    }}
                    className="h-[220px] w-full"
                  >
                    <BarChart data={alertPresenceData}>
                      <CartesianGrid vertical={false} />
                      <XAxis dataKey="name" tickLine={false} axisLine={false} />
                      <YAxis tickLine={false} axisLine={false} allowDecimals={false} width={28} />
                      <ChartTooltip content={<ChartTooltipContent />} />
                      <Bar dataKey="value" radius={[8, 8, 0, 0]}>
                        {alertPresenceData.map((entry) => (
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
      </div>

      <div className="panel">
        <div className="panel-section">
          <div className="sound-row">
            <div className="sound-row-left"><Volume2 size={16} /><span>Son actif</span></div>
            <button className="toggle-btn" onClick={() => setIsMuted((value) => !value)}>{isMuted ? "Activer" : "Couper"}</button>
          </div>
        </div>
        <div className="panel-section">
          <div className="panel-label">Source video</div>
          <select className="select-input" value={selectedVideo} onChange={(event) => handleVideoSelect(event.target.value)}>
            <option value="">{isLoading ? "Chargement..." : "Choisir une video..."}</option>
            {blobVideos.map((video) => <option key={video.url} value={video.url}>{video.name}</option>)}
          </select>
        </div>
        <div className="panel-section">
          <div className="panel-label">Zone</div>
          <select className="select-input" value={selectedZoneIdx} onChange={(event) => setSelectedZoneIdx(Number(event.target.value))}>
            {LANE_ZONE_CONFIG.map((laneZone, index) => <option key={laneZone.id} value={index}>{laneZone.label}</option>)}
          </select>
        </div>
        <div className="panel-section">
          <div className="panel-label">Statistiques</div>
          <div className="stats-row">
            <div className="stat-card blue"><div className="val">{formatTime(currentTimeSec)}</div><div className="label">Temps</div></div>
            <div className="stat-card red"><div className="val">{alerts.length}</div><div className="label">Intrusions</div></div>
          </div>
        </div>
        <div className="panel-section">
          <div className="panel-label">Alertes en cours</div>
          {alerts.length === 0 ? (
            <div className="empty-state">
              <div className="empty-icon"><CheckCircle size={22} /></div>
              <p>Aucune alerte active</p>
            </div>
          ) : (
            <LaneAlertPanel alerts={alerts} isMuted={isMuted} onToggleMute={() => setIsMuted((value) => !value)} />
          )}
        </div>
      </div>
    </>
  );
};

export default ZonesDangereuses;
