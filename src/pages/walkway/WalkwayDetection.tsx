import { useState, useRef, useCallback, useEffect } from "react";
import { ShieldCheck, Users, Volume2, Camera, Play, Pause } from "lucide-react";
import { WALKWAY_ZONE_CONFIG } from "@/data/walkwayZones";
import { ZoneOverlay } from "./components/ZoneOverlay";
import { playAlarm } from "@/utils/sound";
import {
  loadUrlSafeZoneVideo,
  startSafeZoneDetection,
  stopSafeZoneDetection,
  pauseSafeZoneDetection,
  resumeSafeZoneDetection,
  seekSafeZoneDetection,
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
  const [playbackState, setPlaybackState] = useState<"playing" | "paused">("playing");
  const [totalFrames, setTotalFrames] = useState(0);
  const [currentFrameIndex, setCurrentFrameIndex] = useState(0);
  const [durationSec, setDurationSec] = useState(0);
  const [sliderProgress, setSliderProgress] = useState(0);
  const [isSeeking, setIsSeeking] = useState(false);
  const wsRef = useRef<WebSocket | null>(null);
  const sessionIdRef = useRef<string | null>(null);
  const currentRunIdRef = useRef(0);
  const isMutedRef = useRef(muted);

  const camera = WALKWAY_ZONE_CONFIG[camIdx];
  const isAlerted = intrusion && isActive;
  const alertedZoneIds = intrusion ? new Set(camera.zones.map((zone) => zone.id)) : new Set<string>();
  const isPlaybackEnded =
    (totalFrames > 0 && currentFrameIndex >= Math.max(totalFrames - 1, 0)) ||
    sliderProgress >= 0.999;
  const playbackButtonState = isPlaybackEnded ? "paused" : playbackState;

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
    setDurationSec(0);
    setSliderProgress(0);
    setIsSeeking(false);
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

      wsRef.current = createSafeZoneWebSocket(
        res.session_id,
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
          setDurationSec(d.duration_sec || 0);
          if (!isSeeking) {
            setSliderProgress(typeof d.progress === "number" ? d.progress : 0);
          }
          if (
            (typeof d.progress === "number" && d.progress >= 0.999) ||
            ((d.total_frames || 0) > 0 && (d.current_frame_index || 0) >= Math.max((d.total_frames || 0) - 1, 0))
          ) {
            setPlaybackState("paused");
          }
          if (d.intrusion_detected && !isMutedRef.current) {
            playAlarm("critical");
          }
        },
        () => {
          if (currentRunIdRef.current !== runId) return;
          setPlaybackState("paused");
          setError("Erreur WebSocket");
          setIsActive(false);
          setIsUploading(false);
        },
        () => {
          if (currentRunIdRef.current !== runId) return;
          setPlaybackState("paused");
          setIsActive(false);
        },
      );
    } catch (e: any) {
      if (currentRunIdRef.current !== runId) return;
      setError(e.message || "Erreur");
      setIsUploading(false);
      setIsActive(false);
    }
  }, [isSeeking, muted, resetViewState]);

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
      } else {
        const status = await pauseSafeZoneDetection(activeSessionId);
        setPlaybackState((status.playback_state as "playing" | "paused") || "paused");
      }
    } catch (e: any) {
      setError(e.message || "Impossible de controler la lecture");
    }
  }, [playbackButtonState, sessionId]);

  const commitSeek = useCallback(async (nextProgress: number) => {
    const activeSessionId = sessionIdRef.current ?? sessionId;
    if (!activeSessionId) return;

    try {
      const status = await seekSafeZoneDetection(activeSessionId, { progress: nextProgress });
      setPlaybackState((status.playback_state as "playing" | "paused") || playbackState);
      setTotalFrames(status.total_frames || 0);
      setCurrentFrameIndex(status.current_frame_index || 0);
      setDurationSec(status.duration_sec || 0);
      setSliderProgress(typeof status.progress === "number" ? status.progress : nextProgress);
    } catch (e: any) {
      setError(e.message || "Impossible de deplacer la video");
    } finally {
      setIsSeeking(false);
    }
  }, [playbackState, sessionId]);

  const formatTime = useCallback((value: number) => {
    if (!Number.isFinite(value) || value < 0) return "00:00";
    const minutes = Math.floor(value / 60);
    const seconds = Math.floor(value % 60);
    return `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
  }, []);

  const statusClass = isAlerted ? "alert" : isActive ? "active" : "offline";
  const statusText = isActive ? (fileName || "Analyse") : isUploading ? "Upload..." : "Offline";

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
                  style={{ width: "100%", height: "100%", objectFit: "contain", display: "block" }}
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

          {sessionId && (
            <div className="walkway-controls">
              <button className="walkway-play-btn" onClick={() => { void handleTogglePlayback(); }}>
                {playbackButtonState === "paused" ? <Play size={14} /> : <Pause size={14} />}
              </button>
              <span className="walkway-time">{formatTime(currentFrameIndex / 30)}</span>
              <input
                className="walkway-range"
                type="range"
                min={0}
                max={1000}
                value={Math.round(sliderProgress * 1000)}
                onMouseDown={() => setIsSeeking(true)}
                onTouchStart={() => setIsSeeking(true)}
                onChange={(e) => setSliderProgress(Number(e.target.value) / 1000)}
                onMouseUp={(e) => { void commitSeek(Number((e.target as HTMLInputElement).value) / 1000); }}
                onTouchEnd={() => { void commitSeek(sliderProgress); }}
              />
              <span className="walkway-time">{formatTime(durationSec || (totalFrames > 0 ? totalFrames / 30 : 0))}</span>
            </div>
          )}
        </div>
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
