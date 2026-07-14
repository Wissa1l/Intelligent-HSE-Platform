import { useState, useRef, useCallback, useEffect, type ChangeEvent, type PointerEvent } from "react";
import { ShieldCheck, Users, Volume2, Camera, Play, Pause } from "lucide-react";
import { WALKWAY_ZONE_CONFIG } from "@/data/walkwayZones";
import { ZoneOverlay } from "./components/ZoneOverlay";
import { ChartContainer, ChartTooltip, ChartTooltipContent } from "@/components/ui/chart";
import { playAlarm } from "@/utils/sound";
import { Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, Pie, PieChart, XAxis, YAxis } from "recharts";
import {
  loadUrlSafeZoneVideo,
  startSafeZoneDetection,
  stopSafeZoneDetection,
  getSafeZoneSessionStats,
  pauseSafeZoneDetection,
  resumeSafeZoneDetection,
  seekSafeZoneDetection,
  createSafeZoneWebSocket,
  type SafeZoneDetectionResult,
  type SafeZoneSessionSummary,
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
  const [playbackState, setPlaybackState] = useState<"playing" | "paused">("playing");
  const [totalFrames, setTotalFrames] = useState(0);
  const [currentFrameIndex, setCurrentFrameIndex] = useState(0);
  const [currentTimeSec, setCurrentTimeSec] = useState(0);
  const [durationSec, setDurationSec] = useState(0);
  const [sliderProgress, setSliderProgress] = useState(0);
  const [sliderUiProgress, setSliderUiProgress] = useState(0);
  const [isSeeking, setIsSeeking] = useState(false);
  const [history, setHistory] = useState<Array<{ frame: number; inZone: number; total: number; events: number }>>([]);
  const [sessionSummary, setSessionSummary] = useState<SafeZoneSessionSummary | null>(null);
  const [isCompleted, setIsCompleted] = useState(false);
  const wsRef = useRef<WebSocket | null>(null);
  const sessionIdRef = useRef<string | null>(null);
  const currentRunIdRef = useRef(0);
  const completedRunIdRef = useRef(0);
  const isMutedRef = useRef(muted);
  const isSeekingRef = useRef(false);
  const durationSecRef = useRef(0);
  const seekRequestIdRef = useRef(0);
  const pendingPauseRef = useRef<Promise<void> | null>(null);
  const wasPlayingBeforeSeekRef = useRef(false);

  const loadSessionSummary = useCallback(async (activeSessionId: string, runId: number) => {
    try {
      const summary = await getSafeZoneSessionStats(activeSessionId);
      if (currentRunIdRef.current !== runId) return;
      setSessionSummary(summary);
      setIsCompleted(summary.status === "completed");
    } catch {}
  }, []);

  const openDetectionSocket = useCallback((activeSessionId: string, runId: number) => {
    wsRef.current?.close();
    wsRef.current = createSafeZoneWebSocket(
      activeSessionId,
      (d: SafeZoneDetectionResult) => {
        if (currentRunIdRef.current !== runId) return;
        if (d.frame_image) setFrame(d.frame_image);
        setFrameCount(d.frame_number);
        setTotalUnique(d.total_unique);
        setInZone(d.in_zone_now);
        setIntrusion(d.intrusion_detected);
        setEvents(d.gravity_events || []);
        setPlaybackState((d.playback_state as "playing" | "paused") || "playing");
        setTotalFrames(d.total_frames || 0);
        setCurrentFrameIndex(d.current_frame_index || 0);
        setCurrentTimeSec(d.current_time_sec || 0);
        setDurationSec(d.duration_sec || 0);
        setHistory((prev) => [
          ...prev,
          {
            frame: d.current_frame_index || 0,
            inZone: d.in_zone_now || 0,
            total: d.total_unique || 0,
            events: (d.gravity_events || []).length,
          },
        ]);
        const reachedEnd =
          (typeof d.progress === "number" && d.progress >= 0.999) ||
          ((d.total_frames || 0) > 0 && (d.current_frame_index || 0) >= Math.max((d.total_frames || 0) - 1, 0));
        if (!isSeekingRef.current) {
          const nextProgress = reachedEnd ? 1 : typeof d.progress === "number" ? d.progress : 0;
          setSliderProgress(nextProgress);
          setSliderUiProgress(nextProgress);
        }
        if (reachedEnd) {
          if (d.duration_sec) {
            setCurrentTimeSec(d.duration_sec);
          }
          setPlaybackState("paused");
          setIsCompleted(true);
          if (completedRunIdRef.current !== runId) {
            completedRunIdRef.current = runId;
            void loadSessionSummary(activeSessionId, runId);
          }
        }
        if (d.intrusion_detected && !isMutedRef.current) {
          playAlarm("critical");
        }
      },
      () => {
        if (currentRunIdRef.current !== runId) return;
        wsRef.current = null;
        setPlaybackState("paused");
        setError("Erreur WebSocket");
        setIsActive(false);
        setIsUploading(false);
      },
      () => {
        if (currentRunIdRef.current !== runId) return;
        wsRef.current = null;
        if (!isSeekingRef.current && durationSecRef.current > 0) {
          setSliderProgress(1);
          setSliderUiProgress(1);
          setCurrentTimeSec(durationSecRef.current);
        }
        setPlaybackState("paused");
        setIsActive(false);
        if (completedRunIdRef.current !== runId) {
          completedRunIdRef.current = runId;
          setIsCompleted(true);
          void loadSessionSummary(activeSessionId, runId);
        }
      },
    );
  }, [loadSessionSummary]);

  const camera = WALKWAY_ZONE_CONFIG[camIdx];
  const isAlerted = intrusion && isActive;
  const alertedZoneIds = intrusion ? new Set(camera.zones.map((zone) => zone.id)) : new Set<string>();
  const isPlaybackEnded =
    (totalFrames > 0 && currentFrameIndex >= Math.max(totalFrames - 1, 0)) ||
    sliderProgress >= 0.999;
  const playbackButtonState = isPlaybackEnded ? "paused" : playbackState;
  const displayedCurrentTimeSec =
    isSeeking && durationSec > 0 ? sliderUiProgress * durationSec : currentTimeSec;
  const displayedSliderProgress = isSeeking
    ? sliderUiProgress
    : durationSec > 0
      ? Math.min(currentTimeSec / durationSec, 1)
      : sliderProgress;

  const resetViewState = useCallback(() => {
    setFrame(null);
    setFrameCount(0);
    setTotalUnique(0);
    setInZone(0);
    setIntrusion(false);
    setEvents([]);
    setPlaybackState("playing");
    setTotalFrames(0);
    setCurrentFrameIndex(0);
    setCurrentTimeSec(0);
    setDurationSec(0);
    setSliderProgress(0);
    setSliderUiProgress(0);
    setIsSeeking(false);
    setHistory([]);
    setSessionSummary(null);
    setIsCompleted(false);
    completedRunIdRef.current = 0;
  }, []);

  const stopDetection = useCallback(async () => {
    currentRunIdRef.current += 1;
    wsRef.current?.close();
    wsRef.current = null;

    const activeSessionId = sessionIdRef.current ?? sessionId;
    if (activeSessionId) {
      try {
        await stopSafeZoneDetection(activeSessionId);
      } catch {}
    }

    sessionIdRef.current = null;
    setSessionId(null);
    setIsActive(false);
    setIsUploading(false);
    resetViewState();
  }, [resetViewState, sessionId]);

  const startDetection = useCallback(async (videoUrl: string, zoneIndex: number) => {
    const runId = currentRunIdRef.current + 1;
    currentRunIdRef.current = runId;

    wsRef.current?.close();
    wsRef.current = null;
    sessionIdRef.current = null;
    setSessionId(null);
    setIsActive(false);
    setIsUploading(true);
    setError(null);
    resetViewState();

    try {
      const up = await loadUrlSafeZoneVideo(videoUrl);
      if (currentRunIdRef.current !== runId) return;

      const selectedCamera = WALKWAY_ZONE_CONFIG[zoneIndex];
      const zone = selectedCamera.zones[0];
      const res = await startSafeZoneDetection(
        {
          confidence: 0.35,
          iou: 0.45,
          tracker: "bytetrack",
          seuilMoyenne: 10,
          seuilEleve: 30,
          maxPersonsSimul: 3,
          enableSound: !muted,
        },
        zone.points.map((p) => ({ x: p.x, y: p.y })),
        { type: "file", storedPath: up.stored_path },
      );

      if (currentRunIdRef.current !== runId) {
        try {
          await stopSafeZoneDetection(res.session_id);
        } catch {}
        return;
      }

      setSessionId(res.session_id);
      sessionIdRef.current = res.session_id;
      setIsActive(true);
      setIsUploading(false);

      openDetectionSocket(res.session_id, runId);
    } catch (e: any) {
      if (currentRunIdRef.current !== runId) return;
      setError(e.message || "Erreur");
      setIsUploading(false);
      setIsActive(false);
    }
  }, [muted, openDetectionSocket, resetViewState]);

  useEffect(() => () => {
    wsRef.current?.close();
    if (sessionIdRef.current) stopSafeZoneDetection(sessionIdRef.current).catch(() => {});
  }, []);

  useEffect(() => {
    listVideos("walkway").then(setBlobVideos).catch(() => {});
  }, []);

  useEffect(() => {
    isMutedRef.current = muted;
  }, [muted]);

  useEffect(() => {
    isSeekingRef.current = isSeeking;
  }, [isSeeking]);

  useEffect(() => {
    durationSecRef.current = durationSec;
  }, [durationSec]);

  const handleVideoSelect = useCallback(async (url: string) => {
    setSelectedVideo(url);
    if (!url) {
      await stopDetection();
      setFileName(null);
      return;
    }

    setFileName(blobVideos.find((v) => v.url === url)?.name ?? "Video");
    await startDetection(url, camIdx);
  }, [blobVideos, camIdx, startDetection, stopDetection]);

  const handleZoneChange = useCallback(async (nextIndex: number) => {
    setCamIdx(nextIndex);
    if (!selectedVideo) return;
    await startDetection(selectedVideo, nextIndex);
  }, [selectedVideo, startDetection]);

  const handleTogglePlayback = useCallback(async () => {
    const activeSessionId = sessionIdRef.current ?? sessionId;
    if (!activeSessionId) return;

    try {
      if (playbackButtonState === "paused") {
        const status = await resumeSafeZoneDetection(activeSessionId);
        setPlaybackState((status.playback_state as "playing" | "paused") || "playing");
        setIsActive(true);
        if (!wsRef.current || wsRef.current.readyState === WebSocket.CLOSED) {
          openDetectionSocket(activeSessionId, currentRunIdRef.current);
        }
      } else {
        const status = await pauseSafeZoneDetection(activeSessionId);
        setPlaybackState((status.playback_state as "playing" | "paused") || "paused");
      }
    } catch (e: any) {
      setError(e.message || "Impossible de controler la lecture");
    }
  }, [openDetectionSocket, playbackButtonState, sessionId]);

  const commitSeek = useCallback(async (nextProgress: number) => {
    const activeSessionId = sessionIdRef.current ?? sessionId;
    if (!activeSessionId) return;

    const requestId = seekRequestIdRef.current + 1;
    seekRequestIdRef.current = requestId;

    try {
      if (pendingPauseRef.current) {
        await pendingPauseRef.current;
      }
      const status = await seekSafeZoneDetection(activeSessionId, { progress: nextProgress });
      if (seekRequestIdRef.current !== requestId) return;
      setPlaybackState((status.playback_state as "playing" | "paused") || playbackState);
      setTotalFrames(status.total_frames || 0);
      setCurrentFrameIndex(status.current_frame_index || 0);
      setCurrentTimeSec(status.current_time_sec || 0);
      setDurationSec(status.duration_sec || 0);
      const resolvedProgress = typeof status.progress === "number" ? status.progress : nextProgress;
      setSliderProgress(resolvedProgress);
      setSliderUiProgress(resolvedProgress);
      setIsActive(true);
      if (!wsRef.current || wsRef.current.readyState === WebSocket.CLOSED) {
        openDetectionSocket(activeSessionId, currentRunIdRef.current);
      }
      if (wasPlayingBeforeSeekRef.current) {
        const resumed = await resumeSafeZoneDetection(activeSessionId);
        if (seekRequestIdRef.current !== requestId) return;
        setPlaybackState((resumed.playback_state as "playing" | "paused") || "playing");
        setIsActive(true);
      }
    } catch (e: any) {
      setError(e.message || "Impossible de deplacer la video");
    } finally {
      pendingPauseRef.current = null;
      wasPlayingBeforeSeekRef.current = false;
      setIsSeeking(false);
    }
  }, [openDetectionSocket, playbackState, sessionId]);

  const handleSliderPointerDown = useCallback((e: PointerEvent<HTMLInputElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    setIsSeeking(true);
    const activeSessionId = sessionIdRef.current ?? sessionId;
    wasPlayingBeforeSeekRef.current = playbackButtonState === "playing";
    if (activeSessionId && playbackButtonState === "playing") {
      pendingPauseRef.current = pauseSafeZoneDetection(activeSessionId)
        .then((paused) => {
          setPlaybackState((paused.playback_state as "playing" | "paused") || "paused");
        })
        .catch(() => {});
    } else {
      pendingPauseRef.current = null;
    }
  }, [playbackButtonState, sessionId]);

  const handleSliderChange = useCallback((e: ChangeEvent<HTMLInputElement>) => {
    setSliderUiProgress(Number(e.target.value) / 1000);
  }, []);

  const handleSliderPointerUp = useCallback((e: PointerEvent<HTMLInputElement>) => {
    const nextProgress = Number(e.currentTarget.value) / 1000;
    e.currentTarget.releasePointerCapture(e.pointerId);
    void commitSeek(nextProgress);
  }, [commitSeek]);

  const handleSliderPointerCancel = useCallback(() => {
    void commitSeek(sliderUiProgress);
  }, [commitSeek, sliderUiProgress]);

  const formatTime = useCallback((value: number) => {
    if (!Number.isFinite(value) || value < 0) return "00:00";
    const minutes = Math.floor(value / 60);
    const seconds = Math.floor(value % 60);
    return `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
  }, []);

  const statusClass = isAlerted ? "alert" : isActive ? "active" : "offline";
  const statusText = isActive ? (fileName || "Analyse") : isUploading ? "Upload..." : "Offline";
  const summaryStats = sessionSummary?.stats;
  const intrusionShare = [
    { name: "Dans zone", value: summaryStats?.max_in_zone ?? inZone, fill: "#c9545d" },
    { name: "Hors zone", value: Math.max((summaryStats?.total_unique ?? totalUnique) - (summaryStats?.max_in_zone ?? inZone), 0), fill: "#163c6b" },
  ];
  const severityCounts = [
    { name: "Critique", value: summaryStats?.high_gravity_count ?? 0, fill: "#c9545d" },
    { name: "Moyenne", value: summaryStats?.medium_gravity_count ?? 0, fill: "#2c8aa4" },
    { name: "Legere", value: summaryStats?.low_gravity_count ?? 0, fill: "#2b5f9e" },
  ];
  const sessionOverview = [
    { name: "Personnes", value: summaryStats?.total_unique ?? totalUnique, fill: "#2b5f9e" },
    { name: "Pic zone", value: summaryStats?.max_in_zone ?? inZone, fill: "#1d5f86" },
  ];
  const showDashboard =
    !!selectedVideo &&
    history.length > 0 &&
    (isCompleted || sessionSummary?.status === "completed");

  return (
    <>
      <div className="main">
        <div className="main-header">
          <div className="main-title">
            <h1>Zones Interdites</h1>
            <p>Surveillance IA des zones interdites</p>
          </div>
        </div>

        <div className="video-wrap walkway-video-wrap">
          <div className="video-toolbar">
            <div className="video-toolbar-left">
              <div className="cam-badge">
                <span className={`dot ${isActive ? "green" : "offline"}`} />
                {camera.cameraName}
              </div>
            </div>
            <div className="video-toolbar-right">
              <div className={`status-tag ${statusClass}`}>
                <span className="dot" />
                {statusText}
              </div>
            </div>
          </div>

          <div className="video-container walkway-video-container">
            {frame ? (
              <div style={{ position: "relative", width: "100%", height: "100%" }}>
                <img
                  src={frame.startsWith("data:") ? frame : `data:image/jpeg;base64,${frame}`}
                  alt="Detection"
                  style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }}
                />
                <ZoneOverlay zones={camera.zones} alertedZoneIds={alertedZoneIds} />
              </div>
            ) : (
              <div className="video-placeholder">
                <div className="cam-icon"><Camera size={24} /></div>
                <p>{isUploading ? "Upload en cours..." : "Aucun flux actif"}</p>
              </div>
            )}
          </div>

          <div className="video-footer">
            <div className="video-footer-left" />
            <div className="video-footer-right">
              {!isActive && !isUploading && <span style={{ fontSize: 12, color: "var(--text-muted)" }}>Selectionnez une video</span>}
              {isUploading && <span style={{ fontSize: 12, color: "var(--text-muted)" }}>Chargement...</span>}
            </div>
          </div>

          {selectedVideo && (
            <div className="walkway-controls">
              <button
                className="walkway-play-btn"
                onClick={() => { void handleTogglePlayback(); }}
                disabled={!sessionId}
                type="button"
              >
                {playbackButtonState === "paused" ? <Play size={14} /> : <Pause size={14} />}
              </button>
              <span className="walkway-time">{formatTime(displayedCurrentTimeSec)}</span>
              <input
                className="walkway-range"
                type="range"
                min={0}
                max={1000}
                value={Math.round(displayedSliderProgress * 1000)}
                disabled={!sessionId}
                onPointerDown={handleSliderPointerDown}
                onInput={handleSliderChange}
                onChange={handleSliderChange}
                onPointerUp={handleSliderPointerUp}
                onPointerCancel={handleSliderPointerCancel}
                onKeyUp={(e) => {
                  if (e.key === "ArrowLeft" || e.key === "ArrowRight" || e.key === "Home" || e.key === "End") {
                    void commitSeek(Number((e.target as HTMLInputElement).value) / 1000);
                  }
                }}
              />
              <span className="walkway-time">{formatTime(durationSec || (totalFrames > 0 ? totalFrames / 30 : 0))}</span>
            </div>
          )}
        </div>

        {showDashboard && (
        <div className="walkway-dashboard">
          <div className="parking-chart-grid">
            <section className="parking-chart-card">
              <div className="parking-chart-head">
                <span>Evolution en zone</span>
                <strong>{summaryStats?.max_in_zone ?? inZone}</strong>
              </div>
              <ChartContainer
                config={{
                  inZone: { label: "Dans zone", color: "#c9545d" },
                  total: { label: "Total detecte", color: "#2b5f9e" },
                }}
                className="h-[220px] w-full"
              >
                <AreaChart data={history}>
                  <defs>
                    <linearGradient id="walkwayZoneFill" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#c9545d" stopOpacity={0.35} />
                      <stop offset="95%" stopColor="#c9545d" stopOpacity={0.04} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid vertical={false} />
                  <XAxis dataKey="frame" tickLine={false} axisLine={false} />
                  <YAxis tickLine={false} axisLine={false} width={28} />
                  <ChartTooltip content={<ChartTooltipContent />} />
                  <Area type="monotone" dataKey="inZone" stroke="var(--color-inZone)" fill="url(#walkwayZoneFill)" strokeWidth={2} />
                  <Area type="monotone" dataKey="total" stroke="var(--color-total)" fillOpacity={0} strokeWidth={2} />
                </AreaChart>
              </ChartContainer>
            </section>

            <section className="parking-chart-card">
              <div className="parking-chart-head">
                <span>Vue session</span>
                <strong>{summaryStats?.total_unique ?? totalUnique}</strong>
              </div>
              <ChartContainer
                config={{
                  Personnes: { label: "Personnes detectees", color: "#2b5f9e" },
                  PicZone: { label: "Pic en zone", color: "#1d5f86" },
                }}
                className="h-[220px] w-full"
              >
                <BarChart data={sessionOverview}>
                  <CartesianGrid vertical={false} />
                  <XAxis dataKey="name" tickLine={false} axisLine={false} />
                  <YAxis tickLine={false} axisLine={false} allowDecimals={false} width={28} />
                  <ChartTooltip content={<ChartTooltipContent />} />
                  <Bar dataKey="value" radius={[8, 8, 0, 0]}>
                    {sessionOverview.map((entry) => (
                      <Cell key={entry.name} fill={entry.fill} />
                    ))}
                  </Bar>
                </BarChart>
              </ChartContainer>
            </section>

            <section className="parking-chart-card">
              <div className="parking-chart-head">
                <span>Repartition intrusion</span>
                <strong>{summaryStats?.max_in_zone ?? inZone}</strong>
              </div>
              <ChartContainer
                config={{
                  DansZone: { label: "Dans zone", color: "#c9545d" },
                  HorsZone: { label: "Hors zone", color: "#163c6b" },
                }}
                className="h-[220px] w-full"
              >
                <PieChart>
                  <Pie data={intrusionShare} dataKey="value" nameKey="name" innerRadius={48} outerRadius={78} paddingAngle={4}>
                    {intrusionShare.map((entry) => (
                      <Cell key={entry.name} fill={entry.fill} />
                    ))}
                  </Pie>
                  <ChartTooltip content={<ChartTooltipContent nameKey="name" />} />
                </PieChart>
              </ChartContainer>
            </section>

            <section className="parking-chart-card">
              <div className="parking-chart-head">
                <span>Gravite alertes</span>
                <strong>{severityCounts.reduce((sum, item) => sum + item.value, 0)}</strong>
              </div>
              <ChartContainer
                  config={{
                    Critique: { label: "Critique", color: "#c9545d" },
                    Moyenne: { label: "Moyenne", color: "#2c8aa4" },
                    Legere: { label: "Legere", color: "#2b5f9e" },
                  }}
                className="h-[220px] w-full"
              >
                <BarChart data={severityCounts}>
                  <CartesianGrid vertical={false} />
                  <XAxis dataKey="name" tickLine={false} axisLine={false} />
                  <YAxis tickLine={false} axisLine={false} allowDecimals={false} width={28} />
                  <ChartTooltip content={<ChartTooltipContent />} />
                  <Bar dataKey="value" radius={[8, 8, 0, 0]}>
                    {severityCounts.map((entry) => (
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
        <div className="panel-section">
          <div className="sound-row">
            <div className="sound-row-left"><Volume2 size={16} /><span>Son actif</span></div>
            <button className="toggle-btn" onClick={() => setMuted((m) => !m)}>{muted ? "Activer" : "Couper"}</button>
          </div>
        </div>

        <div className="panel-section">
          <div className="panel-label">Source video</div>
          <select className="select-input" value={selectedVideo} onChange={(e) => { void handleVideoSelect(e.target.value); }}>
            <option value="">Choisir une video...</option>
            {blobVideos.map((v) => <option key={v.url} value={v.url}>{v.name}</option>)}
          </select>
        </div>

        <div className="panel-section">
          <div className="panel-label">Zone</div>
          <select className="select-input" value={camIdx} onChange={(e) => { void handleZoneChange(Number(e.target.value)); }}>
            {WALKWAY_ZONE_CONFIG.map((c, i) => <option key={c.cameraId} value={i}>{c.cameraName}</option>)}
          </select>
        </div>

        <div className="panel-section">
          <div className="panel-label">Statistiques</div>
          <div className="stats-row">
            <div className="stat-card blue">
              <div className="val">{totalUnique}</div>
              <div className="label">Total detecte</div>
            </div>
            <div className="stat-card red">
              <div className="val">{inZone}</div>
              <div className="label">Dans zone</div>
            </div>
          </div>
        </div>

        <div className="panel-section">
          <div className="panel-label">Alertes en cours</div>
          {events.length === 0 ? (
            <div className="empty-state">
              <ShieldCheck size={24} />
              <p>Aucune intrusion</p>
            </div>
          ) : (
            events.map((ev, i) => (
              <div key={i} className="walkway-alert-card">
                <div className="walkway-alert-icon">
                  <Users size={14} />
                </div>
                <div className="walkway-alert-body">
                  <span className="walkway-alert-title">Intrusion</span>
                </div>
                <div className="walkway-alert-time">
                  <span>{ev.duration}s</span>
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
