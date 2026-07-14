import { useState, useRef, useCallback, useEffect } from "react";
import { Volume2, AlertTriangle, Camera, Loader2, CheckCircle, Play, Pause } from "lucide-react";
import { API_CONFIG } from "@/config/api";
import { ChartContainer, ChartTooltip, ChartTooltipContent } from "@/components/ui/chart";
import { playAlarm } from "@/utils/sound";
import WorkerCards, { NO_CLASS_MAP, type WorkerDetection } from "./components/Workerscards";
import { Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, Pie, PieChart, XAxis, YAxis } from "recharts";

const API_BASE = API_CONFIG.epi.baseUrl;

export const MODEL_CLASSES = {
  HARDHAT: "Hardhat", NO_HARDHAT: "NO-Hardhat",
  MASK: "Mask", NO_MASK: "NO-Mask",
  SAFETY_VEST: "Safety Vest", NO_SAFETY_VEST: "NO-Safety Vest",
  PERSON: "Person", SAFETY_CONE: "Safety Cone",
} as const;

const EPI_CLASSES: string[] = [MODEL_CLASSES.HARDHAT, MODEL_CLASSES.MASK, MODEL_CLASSES.SAFETY_VEST];
const POSITIVE_EPI_CLASSES = ["Hardhat", "Mask", "Safety Vest", "Gloves", "Glasses", "Boots"];
const PERSON_CLASSES = ["Person"];
const EPI_LABELS: Record<string, string> = {
  [MODEL_CLASSES.HARDHAT]: "Casque",
  [MODEL_CLASSES.MASK]: "Masque",
  [MODEL_CLASSES.SAFETY_VEST]: "Gilet",
};

interface RawDetection {
  class: string;
  confidence: number;
  bbox: [number, number, number, number];
  track_id?: number;
}

const CLASS_NORMALIZATION_MAP: Record<string, string> = {
  person: MODEL_CLASSES.PERSON,
  helmet: MODEL_CLASSES.HARDHAT,
  "no helmet": MODEL_CLASSES.NO_HARDHAT,
  mask: MODEL_CLASSES.MASK,
  "no mask": MODEL_CLASSES.NO_MASK,
  vest: MODEL_CLASSES.SAFETY_VEST,
  "no vest": MODEL_CLASSES.NO_SAFETY_VEST,
  gloves: "Gloves",
  "no gloves": "NO-Gloves",
  glasses: "Glasses",
  "no glasses": "NO-Glasses",
  boots: "Boots",
  "no boots": "NO-Boots",
  "safety shoe": "Safety Shoe",
};

interface LocalVideo {
  name: string;
  url: string;
  path?: string;
}

interface AnalyzeResponse {
  fps: number;
  width: number;
  height: number;
  total_frames: number;
  analyzed_frames: number;
  frames: Record<string, RawDetection[]>;
}

const DEFAULT_EPI_VIDEO: LocalVideo = {
  name: "video_epi.mp4",
  url: `${API_BASE}/videos/video_epi.mp4`,
};

function groupDetections(detections: RawDetection[], watchedEpis: string[]): WorkerDetection[] {
  const persons = detections.filter((d) => PERSON_CLASSES.includes(d.class));
  const epis = detections.filter((d) => POSITIVE_EPI_CLASSES.includes(d.class) || d.class in NO_CLASS_MAP);
  const assign = (bbox: [number, number, number, number] | null) => {
    const [px1, py1, px2, py2] = bbox ?? [0, 0, Infinity, Infinity];
    const detected: string[] = [];
    const missing: string[] = [];

    epis.forEach((epi) => {
      const cx = (epi.bbox[0] + epi.bbox[2]) / 2;
      const cy = (epi.bbox[1] + epi.bbox[3]) / 2;
      if (bbox !== null && (cx < px1 || cx > px2 || cy < py1 || cy > py2)) return;

      if (epi.class in NO_CLASS_MAP) {
        const key = NO_CLASS_MAP[epi.class];
        if (watchedEpis.includes(key) && !missing.includes(key)) missing.push(key);
      } else if (POSITIVE_EPI_CLASSES.includes(epi.class) && watchedEpis.includes(epi.class) && !detected.includes(epi.class)) {
        detected.push(epi.class);
      }
    });

    return { detected, missing };
  };

  if (!persons.length) {
    if (!epis.length) return [];
    const { detected, missing } = assign(null);
    return [{
      workerId: 1,
      bbox: [0, 0, 0, 0],
      detectedEpis: detected,
      missingEpis: missing,
      confidence: epis.reduce((sum, d) => sum + d.confidence, 0) / epis.length,
    }];
  }

  return persons.map((p, index) => {
    const { detected, missing } = assign(p.bbox);
    return {
      workerId: p.track_id && p.track_id > 0 ? p.track_id : index + 1,
      bbox: p.bbox,
      detectedEpis: detected,
      missingEpis: missing,
      confidence: p.confidence,
    };
  });
}

function normalizeDetection(detection: RawDetection): RawDetection {
  const normalizedClass = CLASS_NORMALIZATION_MAP[detection.class.trim().toLowerCase()] ?? detection.class;
  return {
    ...detection,
    class: normalizedClass,
  };
}

const EpiDetection = () => {
  const [localVideos, setLocalVideos] = useState<LocalVideo[]>([]);
  const [selectedVideo, setSelectedVideo] = useState<string>("");
  const [selectedEpis, setSelectedEpis] = useState<string[]>([...EPI_CLASSES]);
  const [muted, setMuted] = useState(false);
  const [workers, setWorkers] = useState<WorkerDetection[]>([]);
  const [frameCount, setFrameCount] = useState(0);
  const [epiDropdownOpen, setEpiDropdownOpen] = useState(false);
  const [isStreaming, setIsStreaming] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [isCompleted, setIsCompleted] = useState(false);
  const [totalFrames, setTotalFrames] = useState(0);
  const [fps, setFps] = useState(0);
  const [currentTimeSec, setCurrentTimeSec] = useState(0);
  const [durationSec, setDurationSec] = useState(0);
  const [playbackState, setPlaybackState] = useState<"playing" | "paused">("paused");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [currentDetections, setCurrentDetections] = useState<RawDetection[]>([]);
  const [sourceSize, setSourceSize] = useState({ width: 0, height: 0 });

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const detectionsByFrameRef = useRef<Record<number, RawDetection[]>>({});
  const isMutedRef = useRef(false);
  const selectedEpisRef = useRef<string[]>(selectedEpis);

  const nonCompliant = workers.filter((worker) => worker.missingEpis.length > 0);
  const compliant = workers.filter((worker) => worker.missingEpis.length === 0);
  const isAlerted = nonCompliant.length > 0;
  const sessionWorkerSummary = (() => {
    const workerMap = new Map<number, { hasViolation: boolean }>();

    Object.values(detectionsByFrameRef.current).forEach((detections) => {
      const grouped = groupDetections(detections, selectedEpis);
      grouped.forEach((worker, index) => {
        const workerId = worker.workerId > 0 ? worker.workerId : index + 1;
        const previous = workerMap.get(workerId);
        workerMap.set(workerId, {
          hasViolation: (previous?.hasViolation ?? false) || worker.missingEpis.length > 0,
        });
      });
    });

    const totals = Array.from(workerMap.values()).reduce(
      (accumulator, worker) => {
        if (worker.hasViolation) {
          accumulator.nonCompliant += 1;
        } else {
          accumulator.compliant += 1;
        }
        return accumulator;
      },
      { compliant: 0, nonCompliant: 0 },
    );

    return {
      compliant: totals.compliant,
      nonCompliant: totals.nonCompliant,
      total: workerMap.size,
    };
  })();
  const displayedCompliant = isCompleted ? sessionWorkerSummary.compliant : compliant.length;
  const displayedNonCompliant = isCompleted ? sessionWorkerSummary.nonCompliant : nonCompliant.length;

  useEffect(() => {
    isMutedRef.current = muted;
  }, [muted]);

  useEffect(() => {
    selectedEpisRef.current = selectedEpis;
  }, [selectedEpis]);

  useEffect(() => {
    const loadVideos = async () => {
      try {
        const res = await fetch(`${API_BASE}/videos-local`);
        if (!res.ok) throw new Error("Impossible de charger les videos EPI");
        const data = await res.json() as LocalVideo[];
        const filteredVideos = data.filter((video) => video.name.toLowerCase() === "video_epi.mp4");
        setLocalVideos(filteredVideos.length > 0 ? filteredVideos : [DEFAULT_EPI_VIDEO]);
      } catch {
        setLocalVideos([DEFAULT_EPI_VIDEO]);
      }
    };

    void loadVideos();
  }, []);

  const findFrameDetections = useCallback((frameNumber: number) => {
    const frames = detectionsByFrameRef.current;
    const candidates = [frameNumber, frameNumber - 1, frameNumber + 1, frameNumber - 2, frameNumber + 2];
    for (const candidate of candidates) {
      if (candidate > 0 && frames[candidate]) {
        return frames[candidate];
      }
    }
    return [];
  }, []);

  const syncLatestDetections = useCallback(() => {
    const frames = Object.keys(detectionsByFrameRef.current)
      .map(Number)
      .filter((frame) => Number.isFinite(frame))
      .sort((a, b) => b - a);
    const latestFrame = frames.find((frame) => (detectionsByFrameRef.current[frame] || []).length > 0);
    if (latestFrame === undefined) return;

    const detections = detectionsByFrameRef.current[latestFrame] || [];
    const grouped = groupDetections(detections, selectedEpisRef.current);
    setCurrentDetections(detections);
    setFrameCount(latestFrame);
    setWorkers(grouped);
  }, []);

  const syncDetections = useCallback((timeSec: number) => {
    if (fps <= 0) return;
    const nextFrameNumber = Math.min(totalFrames || Number.MAX_SAFE_INTEGER, Math.max(0, Math.round(timeSec * fps)));
    const detections = findFrameDetections(nextFrameNumber);
    const grouped = groupDetections(detections, selectedEpisRef.current);
    setCurrentDetections(detections);
    setFrameCount(nextFrameNumber);
    setWorkers(grouped);
    if (grouped.some((worker) => worker.missingEpis.length > 0) && !isMutedRef.current) {
      playAlarm("warning");
    }
  }, [findFrameDetections, fps, totalFrames]);

  useEffect(() => {
    if (!selectedVideo || !isStreaming) return;
    syncDetections(currentTimeSec);
  }, [currentTimeSec, isStreaming, selectedEpis, selectedVideo, syncDetections]);

  const startAnalysis = useCallback(async (videoUrl: string, videoPath?: string) => {
    setIsLoading(true);
    setErrorMessage(null);
    setWorkers([]);
    setFrameCount(0);
    setCurrentTimeSec(0);
    setDurationSec(0);
    setIsCompleted(false);
    setIsStreaming(false);
    setPlaybackState("paused");
    detectionsByFrameRef.current = {};
    setCurrentDetections([]);
    setSourceSize({ width: 0, height: 0 });

    try {
      const res = await fetch(`${API_BASE}/analyze`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url: videoUrl, path: videoPath }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        const detail = typeof data?.detail === "string" ? data.detail : "Erreur lors de l'analyse";
        throw new Error(detail);
      }

      const analysis = data as AnalyzeResponse;
      const mappedFrames: Record<number, RawDetection[]> = {};
      Object.entries(analysis.frames || {}).forEach(([key, value]) => {
        mappedFrames[Number(key)] = value.map(normalizeDetection);
      });
      detectionsByFrameRef.current = mappedFrames;
      setFps(analysis.fps || 25);
      setSourceSize({
        width: analysis.width || 0,
        height: analysis.height || 0,
      });
      setTotalFrames(analysis.total_frames || 0);
      setDurationSec(analysis.fps > 0 ? (analysis.total_frames || 0) / analysis.fps : 0);
      setIsStreaming(true);
      setPlaybackState("playing");
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : "Erreur lors du chargement de la video.");
    } finally {
      setIsLoading(false);
    }
  }, []);

  const handleVideoSelect = useCallback((url: string) => {
    setSelectedVideo(url);
    if (!url) {
      setIsStreaming(false);
      setIsLoading(false);
      setWorkers([]);
      setFrameCount(0);
      setCurrentTimeSec(0);
      setDurationSec(0);
      setTotalFrames(0);
      setFps(0);
      setIsCompleted(false);
      setPlaybackState("paused");
      setErrorMessage(null);
      detectionsByFrameRef.current = {};
      setCurrentDetections([]);
      setSourceSize({ width: 0, height: 0 });
      if (videoRef.current) {
        videoRef.current.pause();
        videoRef.current.currentTime = 0;
      }
      return;
    }

    const selectedLocalVideo = localVideos.find((video) => video.url === url);
    void startAnalysis(url, selectedLocalVideo?.path);
  }, [localVideos, startAnalysis]);

  const handleTogglePlayback = useCallback(async () => {
    if (!videoRef.current || !isStreaming) return;
    if (videoRef.current.paused || videoRef.current.ended) {
      await videoRef.current.play().catch(() => {});
      setPlaybackState("playing");
      setIsCompleted(false);
    } else {
      videoRef.current.pause();
      setPlaybackState("paused");
    }
  }, [isStreaming]);

  const progress = durationSec > 0 ? (currentTimeSec / durationSec) * 100 : 0;
  const sliderValue = durationSec > 0 ? Math.min(1000, Math.round((currentTimeSec / durationSec) * 1000)) : 0;
  const statusClass = isStreaming ? (isAlerted ? "alert" : "live") : isLoading ? "waiting" : "offline";
  const statusText = isStreaming ? (isCompleted ? "TERMINE" : "ANALYSE") : isLoading ? "CHARGEMENT" : "EN ATTENTE";

  const formatTime = useCallback((value: number) => {
    if (!Number.isFinite(value) || value < 0) return "00:00";
    const minutes = Math.floor(value / 60);
    const seconds = Math.floor(value % 60);
    return `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
  }, []);

  const getDetectionColor = useCallback((label: string) => {
    if (label.toLowerCase().startsWith("no-") || label.toLowerCase().startsWith("no ")) {
      return "#c9545d";
    }
    if (PERSON_CLASSES.includes(label)) {
      return "#163c6b";
    }
    return "#1d5f86";
  }, []);

  const getDetectionLabel = useCallback((label: string) => {
    return EPI_LABELS[label] ?? label;
  }, []);

  const showDashboard = isCompleted && !!selectedVideo;
  const frameEntries = Object.entries(detectionsByFrameRef.current)
    .map(([frame, detections]) => ({ frame: Number(frame), detections }))
    .sort((a, b) => a.frame - b.frame);
  const epiTimeline = frameEntries.map(({ frame, detections }) => {
    const grouped = groupDetections(detections, selectedEpis);
    const violations = grouped.filter((worker) => worker.missingEpis.length > 0).length;
    return {
      frame,
      workers: grouped.length,
      violations,
    };
  });
  const finalWorkers = frameEntries.length > 0
    ? groupDetections(frameEntries[frameEntries.length - 1].detections, selectedEpis)
    : [];
  const complianceSummary = [
    { name: "Conformes", value: isCompleted ? sessionWorkerSummary.compliant : Math.max(finalWorkers.length - finalWorkers.filter((worker) => worker.missingEpis.length > 0).length, 0), fill: "#163c6b" },
    { name: "Non conformes", value: isCompleted ? sessionWorkerSummary.nonCompliant : finalWorkers.filter((worker) => worker.missingEpis.length > 0).length, fill: "#c9545d" },
  ];
  const epiPresenceCounts = EPI_CLASSES.map((epi) => ({
    name: EPI_LABELS[epi],
    value: frameEntries.reduce((maxCount, { detections }) => {
      const count = detections.filter((detection) => detection.class === epi).length;
      return Math.max(maxCount, count);
    }, 0),
    fill: epi === MODEL_CLASSES.HARDHAT ? "#2b5f9e" : epi === MODEL_CLASSES.MASK ? "#1d5f86" : "#2c8aa4",
  }));
  const violationCounts = EPI_CLASSES.map((epi) => {
    const missingKey = Object.entries(NO_CLASS_MAP).find(([, value]) => value === epi)?.[0] ?? "";
    return {
      name: EPI_LABELS[epi],
      value: frameEntries.reduce((maxCount, { detections }) => {
        const count = detections.filter((detection) => detection.class === missingKey).length;
        return Math.max(maxCount, count);
      }, 0),
      fill: "#c9545d",
    };
  });

  return (
    <>
      <div className="main">
        <div className="main-header">
          <div className="main-title">
            <h1>Detection EPI</h1>
            <p>Surveillance des equipements de protection individuelle</p>
          </div>
        </div>
        <div className="video-wrap parking-video-wrap">
          <div className="video-toolbar">
            <div className="video-toolbar-left">
              <div className="cam-badge">
                <span className={`dot ${isStreaming ? "green" : "offline"}`} />
                EPI - Surveillance chantier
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
            {!selectedVideo && !isLoading && (
              <div className="video-placeholder">
                <div className="cam-icon"><Camera size={24} /></div>
                <p>Selectionnez une video pour commencer</p>
              </div>
            )}

            {selectedVideo && (
              <>
                <div style={{ position: "relative", width: "100%", height: "100%" }}>
                  <video
                    ref={videoRef}
                    src={selectedVideo}
                    autoPlay
                    muted
                    playsInline
                    style={{ width: "100%", height: "100%", objectFit: "contain", display: "block" }}
                    onLoadedMetadata={(event) => {
                      const mediaDuration = event.currentTarget.duration || 0;
                      if (mediaDuration > 0 && !durationSec) {
                        setDurationSec(mediaDuration);
                      }
                      void event.currentTarget.play().catch(() => {});
                      setPlaybackState("playing");
                    }}
                    onTimeUpdate={(event) => {
                      const nextTime = event.currentTarget.currentTime || 0;
                      setCurrentTimeSec(nextTime);
                      syncDetections(nextTime);
                    }}
                    onPause={() => {
                      if (!isCompleted) setPlaybackState("paused");
                    }}
                    onPlay={() => {
                      setPlaybackState("playing");
                    }}
                    onEnded={() => {
                      setPlaybackState("paused");
                      setIsCompleted(true);
                      setCurrentTimeSec(durationSec);
                      syncLatestDetections();
                    }}
                  />

                  {sourceSize.width > 0 && sourceSize.height > 0 && (
                    <div style={{ position: "absolute", inset: 0, pointerEvents: "none" }}>
                      {currentDetections.map((detection, index) => {
                        const [x1, y1, x2, y2] = detection.bbox;
                        const color = getDetectionColor(detection.class);
                        return (
                          <div
                            key={`${detection.class}-${index}-${x1}-${y1}`}
                            style={{
                              position: "absolute",
                              left: `${(x1 / sourceSize.width) * 100}%`,
                              top: `${(y1 / sourceSize.height) * 100}%`,
                              width: `${((x2 - x1) / sourceSize.width) * 100}%`,
                              height: `${((y2 - y1) / sourceSize.height) * 100}%`,
                              border: `1px solid ${color}`,
                              borderRadius: 4,
                              boxShadow: `0 0 0 1px ${color}22`,
                            }}
                          >
                            <span
                              style={{
                                position: "absolute",
                                top: -20,
                                left: 0,
                                padding: "2px 6px",
                                borderRadius: 999,
                                background: `${color}dd`,
                                color: "#fff",
                                fontSize: 10,
                                fontWeight: 600,
                                lineHeight: 1.2,
                                whiteSpace: "nowrap",
                              }}
                            >
                              {getDetectionLabel(detection.class)} {(detection.confidence * 100).toFixed(0)}%
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {isLoading && (
                    <div
                      style={{
                        position: "absolute",
                        inset: 0,
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        background: "rgba(10, 18, 28, 0.32)",
                        backdropFilter: "blur(2px)",
                      }}
                    >
                      <div
                        style={{
                          display: "flex",
                          flexDirection: "column",
                          alignItems: "center",
                          gap: 10,
                          padding: "18px 20px",
                          borderRadius: 18,
                          background: "rgba(255,255,255,0.92)",
                          border: "1px solid rgba(214, 227, 236, 0.92)",
                          boxShadow: "0 18px 34px rgba(20, 33, 43, 0.12)",
                        }}
                      >
                        <Loader2 size={30} style={{ animation: "spin 1s linear infinite", color: "#1d5f86" }} />
                        <p style={{ margin: 0, fontSize: 13, fontWeight: 600, color: "#163c6b" }}>
                          Analyse de la video en cours...
                        </p>
                      </div>
                    </div>
                  )}
                </div>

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
            <div className="video-footer-left" />
            <div className="video-footer-right">
              {!selectedVideo && !isLoading && <span style={{ fontSize: 12, color: "var(--text-muted)" }}>Selectionnez une video</span>}
            </div>
          </div>

          {selectedVideo && (
            <div className="walkway-controls">
              <button className="walkway-play-btn" type="button" onClick={() => { void handleTogglePlayback(); }} aria-label="Lecture video EPI">
                {playbackState === "playing" ? <Pause size={14} /> : <Play size={14} />}
              </button>
              <span className="walkway-time">{formatTime(currentTimeSec)}</span>
              <input
                className="walkway-range"
                type="range"
                min={0}
                max={1000}
                value={sliderValue}
                aria-label="Progression de la video EPI"
                onChange={(event) => {
                  const nextProgress = Number(event.target.value) / 1000;
                  const nextTime = durationSec * nextProgress;
                  if (videoRef.current) {
                    videoRef.current.currentTime = nextTime;
                  }
                  setCurrentTimeSec(nextTime);
                  syncDetections(nextTime);
                }}
              />
              <span className="walkway-time">{formatTime(durationSec)}</span>
            </div>
          )}
        </div>

        {showDashboard && (
          <div className="parking-dashboard">
            <div className="parking-dashboard-header">
              <h2>Dashboard EPI</h2>
            </div>
            <div className="parking-chart-grid">
              <section className="parking-chart-card">
                <div className="parking-chart-head">
                  <span>Evolution des detections</span>
                  <strong>{finalWorkers.length}</strong>
                </div>
                <ChartContainer
                  config={{
                    workers: { label: "Travailleurs", color: "#163c6b" },
                    violations: { label: "Non conformes", color: "#c9545d" },
                  }}
                  className="h-[220px] w-full"
                >
                  <AreaChart data={epiTimeline}>
                    <defs>
                      <linearGradient id="epiWorkersFill" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#163c6b" stopOpacity={0.28} />
                        <stop offset="95%" stopColor="#163c6b" stopOpacity={0.04} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid vertical={false} />
                    <XAxis dataKey="frame" tickLine={false} axisLine={false} />
                    <YAxis tickLine={false} axisLine={false} allowDecimals={false} width={28} />
                    <ChartTooltip content={<ChartTooltipContent />} />
                    <Area type="monotone" dataKey="workers" stroke="var(--color-workers)" fill="url(#epiWorkersFill)" strokeWidth={2} />
                    <Area type="monotone" dataKey="violations" stroke="var(--color-violations)" fillOpacity={0} strokeWidth={2} />
                  </AreaChart>
                </ChartContainer>
              </section>

              <section className="parking-chart-card">
                <div className="parking-chart-head">
                  <span>Etat final</span>
                  <strong>{complianceSummary.reduce((sum, item) => sum + item.value, 0)}</strong>
                </div>
                <ChartContainer
                  config={{
                    conformes: { label: "Conformes", color: "#163c6b" },
                    nonConformes: { label: "Non conformes", color: "#c9545d" },
                  }}
                  className="h-[220px] w-full"
                >
                  <PieChart>
                    <Pie data={complianceSummary} dataKey="value" nameKey="name" innerRadius={48} outerRadius={78} paddingAngle={4}>
                      {complianceSummary.map((entry) => (
                        <Cell key={entry.name} fill={entry.fill} />
                      ))}
                    </Pie>
                    <ChartTooltip content={<ChartTooltipContent nameKey="name" />} />
                  </PieChart>
                </ChartContainer>
              </section>

              <section className="parking-chart-card">
                <div className="parking-chart-head">
                  <span>EPI detectes</span>
                  <strong>{epiPresenceCounts.reduce((sum, item) => sum + item.value, 0)}</strong>
                </div>
                <ChartContainer
                  config={{
                    Casque: { label: "Casque", color: "#2b5f9e" },
                    Masque: { label: "Masque", color: "#1d5f86" },
                    Gilet: { label: "Gilet", color: "#2c8aa4" },
                  }}
                  className="h-[220px] w-full"
                >
                  <BarChart data={epiPresenceCounts}>
                    <CartesianGrid vertical={false} />
                    <XAxis dataKey="name" tickLine={false} axisLine={false} />
                    <YAxis tickLine={false} axisLine={false} allowDecimals={false} width={28} />
                    <ChartTooltip content={<ChartTooltipContent />} />
                    <Bar dataKey="value" radius={[8, 8, 0, 0]}>
                      {epiPresenceCounts.map((entry) => (
                        <Cell key={entry.name} fill={entry.fill} />
                      ))}
                    </Bar>
                  </BarChart>
                </ChartContainer>
              </section>

              <section className="parking-chart-card">
                <div className="parking-chart-head">
                  <span>Violations EPI</span>
                  <strong>{violationCounts.reduce((sum, item) => sum + item.value, 0)}</strong>
                </div>
                <ChartContainer
                  config={{
                    Casque: { label: "Casque", color: "#c9545d" },
                    Masque: { label: "Masque", color: "#c9545d" },
                    Gilet: { label: "Gilet", color: "#c9545d" },
                  }}
                  className="h-[220px] w-full"
                >
                  <BarChart data={violationCounts}>
                    <CartesianGrid vertical={false} />
                    <XAxis dataKey="name" tickLine={false} axisLine={false} />
                    <YAxis tickLine={false} axisLine={false} allowDecimals={false} width={28} />
                    <ChartTooltip content={<ChartTooltipContent />} />
                    <Bar dataKey="value" radius={[8, 8, 0, 0]}>
                      {violationCounts.map((entry) => (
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
            <button className="toggle-btn" onClick={() => setMuted((value) => !value)}>{muted ? "Activer" : "Couper"}</button>
          </div>
        </div>

        <div className="panel-section">
          <span className="panel-label">Source video</span>
          <select className="select-input" value={selectedVideo} onChange={(event) => handleVideoSelect(event.target.value)}>
            <option value="">{isLoading ? "Chargement..." : "Choisir une video..."}</option>
            {localVideos.map((video) => <option key={video.url} value={video.url}>{video.name}</option>)}
          </select>
          {errorMessage && (
            <p style={{ marginTop: 8, fontSize: 12, color: "#a23d47" }}>{errorMessage}</p>
          )}
        </div>

        <div className="panel-section" style={{ position: "relative" }}>
          <span className="panel-label">EPI surveilles</span>
          <button
            className="select-input"
            onClick={() => setEpiDropdownOpen((open) => !open)}
            style={{ cursor: "pointer", textAlign: "left", display: "flex", justifyContent: "space-between", alignItems: "center" }}
          >
            <span>
              {selectedEpis.length === 0
                ? "Aucun"
                : selectedEpis.length === EPI_CLASSES.length
                  ? "Tous"
                  : selectedEpis.map((epi) => EPI_LABELS[epi]).join(", ")}
            </span>
            <span style={{ fontSize: 10, color: "var(--text-muted)" }}>{selectedEpis.length}/{EPI_CLASSES.length}</span>
          </button>
          {epiDropdownOpen && (
            <div style={{ position: "absolute", top: "100%", left: 20, right: 20, zIndex: 10, background: "var(--bg-panel)", border: "1px solid var(--border)", borderRadius: "var(--radius-sm)", boxShadow: "0 4px 12px rgba(0,0,0,0.1)", padding: 6 }}>
              {EPI_CLASSES.map((epi) => (
                <label key={epi} style={{ display: "flex", alignItems: "center", gap: 8, padding: "7px 10px", borderRadius: 6, cursor: "pointer", fontSize: 12, fontWeight: 500, color: "var(--text)" }}>
                  <input
                    type="checkbox"
                    checked={selectedEpis.includes(epi)}
                    onChange={() => setSelectedEpis((previous) => previous.includes(epi) ? previous.filter((value) => value !== epi) : [...previous, epi])}
                    style={{ accentColor: "#1d5f86" }}
                  />
                  {EPI_LABELS[epi]}
                </label>
              ))}
            </div>
          )}
        </div>

        <div className="panel-section">
          <span className="panel-label">
            Statistiques{isCompleted && selectedVideo ? ` - Total ${sessionWorkerSummary.total}` : ""}
          </span>
          <div className="stats-row">
            <div className="stat-card green">
              <div className="val">{selectedVideo ? displayedCompliant : 0}</div>
              <div className="label">Conformes</div>
            </div>
            <div className="stat-card red">
              <div className="val">{selectedVideo ? displayedNonCompliant : 0}</div>
              <div className="label">Non-conformes</div>
            </div>
          </div>
        </div>

        <div className="panel-section">
          <div className="panel-label">Travailleurs</div>
          {workers.length > 0 ? (
            <WorkerCards workers={workers} watchedEpis={selectedEpis} />
          ) : (
            <div className="empty-state">
              <div className="empty-icon"><Camera size={22} /></div>
              <p>Aucun travailleur detecte</p>
            </div>
          )}
        </div>

        {isAlerted && (
          <div className="panel-section">
            <span className="panel-label">Alertes</span>
            <div className="alert-list">
              {nonCompliant.map((worker) => (
                <div key={worker.workerId} className="alert-item">
                  <AlertTriangle size={14} />
                  <span>#{worker.workerId} - {worker.missingEpis.length} manquant{worker.missingEpis.length > 1 ? "s" : ""}</span>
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
