import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Camera,
  CameraOff,
  Eye,
  EyeOff,
  LoaderCircle,
  Shield,
  ShieldAlert,
  Upload,
  Video,
  Activity,
  Users,
  Clock3,
  AlertTriangle,
  BarChart3,
  PieChartIcon,
  TrendingUp,
} from "lucide-react";
import BuzzerAlert from "@/components/shared/BuzzerAlert";
import { SafeZoneCanvas } from "./components/SafeZoneCanvas";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ChartContainer, ChartTooltip, ChartTooltipContent } from "@/components/ui/chart";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  Cell,
  Legend,
  type LegendProps,
  Line,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  createSafeZoneWebSocket,
  getDefaultDemoVideoUrl,
  getSafeZoneSessionStats,
  startSafeZoneDetection,
  stopSafeZoneDetection,
  uploadSafeZoneVideo,
  type SafeZoneDetectionResult,
  type SafeZonePoint,
  type SafeZoneSessionSummary,
  type SafeZoneSettings,
} from "@/services/safeZoneService";

type SourceMode = "existing" | "file" | "webcam";

const DEFAULT_SETTINGS: SafeZoneSettings = {
  confidence: 0.35,
  iou: 0.45,
  tracker: "bytetrack",
  seuilMoyenne: 10,
  seuilEleve: 30,
  maxPersonsSimul: 3,
  enableSound: true,
};

const CHART_COLORS = {
  primary: "#3b82f6",
  low: "#22c55e",
  medium: "#eab308",
  high: "#ef4444",
};

const WALKWAY_BASE = import.meta.env.VITE_WALKWAY_API_URL ?? "http://localhost:8000";
const DEMO_BACKEND_VIDEO_URL = `${WALKWAY_BASE}/videos/demo_safezone.mp4`;

const CircularLegend = ({ payload }: LegendProps) => {
  if (!payload?.length) return null;

  return (
    <div className="mt-4 flex flex-wrap items-center justify-center gap-4">
      {payload.map((entry, index) => (
        <div key={`${entry.value}-${index}`} className="flex items-center gap-2 text-sm text-muted-foreground">
          <span
            className="h-3.5 w-3.5 rounded-full shadow-[0_0_0_4px_rgba(255,255,255,0.04)]"
            style={{ backgroundColor: entry.color ?? "#94a3b8" }}
          />
          <span>{entry.value}</span>
        </div>
      ))}
    </div>
  );
};

const getGravityUi = (gravitySummary?: string | null) => {
  const summary = gravitySummary ?? "";

  if (
    summary.includes("Critique") ||
    summary.includes("Critique") ||
    summary.includes("Ã‰levÃ©e") ||
    summary.includes("Ãƒâ€°levÃƒÂ©e")
  ) {
    return {
      label: "Gravité critique",
      className: "border-red-500/20 bg-red-500/10 text-red-700",
    };
  }

  if (summary.includes("Moyenne")) {
    return {
      label: "Gravité moyenne",
      className: "border-amber-500/20 bg-amber-500/10 text-amber-700",
    };
  }

  return {
    label: "Gravité faible",
    className: "border-green-500/20 bg-green-500/10 text-green-700",
  };
};

type FrameHistoryItem = {
  frameNumber: number;
  timestamp: Date;
  totalUnique: number;
  inZoneNow: number;
  intrusionDetected: boolean;
  gravitySummary: string;
};

const WalkwayDetection = () => {
  const [sourceMode, setSourceMode] = useState<SourceMode>("existing");
  const [muted, setMuted] = useState(false);
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [sessionState, setSessionState] = useState<
    "idle" | "starting" | "running" | "stopping" | "completed" | "error"
  >("idle");
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string>(DEMO_BACKEND_VIDEO_URL);
  const [previewLabel, setPreviewLabel] = useState("Demo backend");
  const [forbiddenZone, setForbiddenZone] = useState<SafeZonePoint[]>([]);
  const [latestFrame, setLatestFrame] = useState<string | null>(null);
  const [lastResult, setLastResult] = useState<SafeZoneDetectionResult | null>(null);
  const [frameHistory, setFrameHistory] = useState<FrameHistoryItem[]>([]);
  const [sessionSummary, setSessionSummary] = useState<SafeZoneSessionSummary | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [showForbiddenZoneOverlay, setShowForbiddenZoneOverlay] = useState(true);
  const [overlaySourceSize, setOverlaySourceSize] = useState({ width: 640, height: 360 });

  const videoRef = useRef<HTMLVideoElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const wsRef = useRef<WebSocket | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const uploadedPathRef = useRef<string | null>(null);
  const manualStopRef = useRef(false);
  const objectUrlRef = useRef<string | null>(null);

  const isRunning = sessionState === "starting" || sessionState === "running";
  const isAlerted = Boolean(lastResult?.intrusion_detected);
  const zoneReady = forbiddenZone.length >= 3;

  const cleanupStream = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
  }, []);

  const closeSocket = useCallback(() => {
    if (wsRef.current) {
      wsRef.current.close();
      wsRef.current = null;
    }
  }, []);

  const loadSessionSummary = useCallback(async (currentSessionId: string) => {
    try {
      const summary = await getSafeZoneSessionStats(currentSessionId);
      setSessionSummary(summary);
      return summary;
    } catch (fetchError) {
      const message =
        fetchError instanceof Error
          ? fetchError.message
          : "Impossible de recuperer le resume de session.";
      if (message === "Session not found") {
        return null;
      }
      setError(message);
      return null;
    }
  }, []);

  const handleSocketClose = useCallback(async () => {
    wsRef.current = null;
    if (!sessionId) return;

    if (!manualStopRef.current) {
      setSessionState("completed");
      await loadSessionSummary(sessionId);
    }
  }, [loadSessionSummary, sessionId]);

  const startWebcamPreview = useCallback(async () => {
    cleanupStream();
    setLatestFrame(null);
    setError(null);

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { width: 1280, height: 720 },
        audio: false,
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play().catch(() => undefined);
      }
      setPreviewLabel("Webcam locale");
    } catch {
      setError("Impossible d'acceder a la webcam.");
    }
  }, [cleanupStream]);

  useEffect(() => {
    setLatestFrame(null);
    setLastResult(null);
    setSessionSummary(null);
    uploadedPathRef.current = null;

    if (sourceMode === "existing") {
      cleanupStream();
      setPreviewUrl(DEMO_BACKEND_VIDEO_URL);
      setPreviewLabel("Demo backend");
      return;
    }

    if (sourceMode === "webcam") {
      setPreviewUrl("");
      void startWebcamPreview();
      return;
    }

    cleanupStream();
    setPreviewUrl("");
    setPreviewLabel(selectedFile?.name ?? "Video importee");
  }, [cleanupStream, selectedFile, sourceMode, startWebcamPreview]);

  useEffect(() => {
    if (sourceMode === "webcam") {
      setOverlaySourceSize({ width: 1280, height: 720 });
      return;
    }

    if (!previewUrl) {
      setOverlaySourceSize({ width: 640, height: 360 });
      return;
    }

    const video = document.createElement("video");
    video.src = previewUrl;
    video.muted = true;
    video.onloadedmetadata = () => {
      setOverlaySourceSize({
        width: video.videoWidth || 640,
        height: video.videoHeight || 360,
      });
    };
  }, [previewUrl, sourceMode]);

  useEffect(() => {
    if (sourceMode === "webcam" || !previewUrl || !videoRef.current) {
      return;
    }

    const videoElement = videoRef.current;
    videoElement.srcObject = null;
    videoElement.load();
    void videoElement.play().catch(() => undefined);
  }, [previewUrl, sourceMode]);

  useEffect(() => {
    return () => {
      closeSocket();
      cleanupStream();
      if (objectUrlRef.current) {
        URL.revokeObjectURL(objectUrlRef.current);
      }
    };
  }, [cleanupStream, closeSocket]);

  const buildForbiddenZone = useCallback(() => forbiddenZone, [forbiddenZone]);

  const handleFileChange = useCallback((event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file || !file.type.startsWith("video/")) {
      setError("Veuillez selectionner une video valide.");
      return;
    }

    if (objectUrlRef.current) {
      URL.revokeObjectURL(objectUrlRef.current);
    }

    const objectUrl = URL.createObjectURL(file);
    objectUrlRef.current = objectUrl;
    setSelectedFile(file);
    setPreviewUrl(objectUrl);
    setPreviewLabel(file.name);
    setError(null);
  }, []);

  const handleStart = useCallback(async () => {
    if (!zoneReady) {
      setError("Dessinez puis validez d'abord la zone interdite.");
      return;
    }

    if (sourceMode === "file" && !selectedFile) {
      setError("Chargez une video avant de lancer la detection.");
      return;
    }

    manualStopRef.current = false;
    setError(null);
    setSessionSummary(null);
    setLastResult(null);
    setFrameHistory([]);
    setLatestFrame(null);
    setSessionState("starting");

    try {
      let source: { type: SourceMode; storedPath?: string } = { type: sourceMode };

      if (sourceMode === "file" && selectedFile) {
        if (!uploadedPathRef.current) {
          const upload = await uploadSafeZoneVideo(selectedFile);
          uploadedPathRef.current = upload.stored_path;
        }
        source = { type: "file", storedPath: uploadedPathRef.current ?? undefined };
      }

      const response = await startSafeZoneDetection(
        DEFAULT_SETTINGS,
        buildForbiddenZone(),
        source,
      );

      setSessionId(response.session_id);
      setSessionState("running");

      wsRef.current = createSafeZoneWebSocket(
        response.session_id,
        (data) => {
          if (data.error) {
            if (data.error === "Session not found") {
              return;
            }
            setError(data.error);
            setSessionState("error");
            return;
          }

          setLastResult(data);
          setFrameHistory((previous) => [
            ...previous.slice(-299),
            {
              frameNumber: data.frame_number,
              timestamp: new Date(data.timestamp),
              totalUnique: data.total_unique,
              inZoneNow: data.in_zone_now,
              intrusionDetected: data.intrusion_detected,
              gravitySummary: data.gravity_summary,
            },
          ]);
          if (data.frame_image) {
            setLatestFrame(data.frame_image);
          }
        },
        () => {
          setError("Erreur WebSocket avec le backend SafeZone.");
          setSessionState("error");
        },
        () => {
          void handleSocketClose();
        },
      );
    } catch (startError) {
      const message =
        startError instanceof Error
          ? startError.message
          : "Impossible de demarrer la detection.";
      setError(message);
      setSessionState("error");
    }
  }, [buildForbiddenZone, handleSocketClose, selectedFile, sourceMode, zoneReady]);

  const handleStop = useCallback(async () => {
    if (!sessionId) return;

    manualStopRef.current = true;
    setSessionState("stopping");

    try {
      const stopResponse = await stopSafeZoneDetection(sessionId);
      closeSocket();
      const summary = await loadSessionSummary(sessionId);
      setSessionSummary(
        summary ?? {
          ...stopResponse,
          started_at: new Date().toISOString(),
          frame_count: lastResult?.frame_number ?? 0,
        },
      );
      setSessionState("completed");
    } catch (stopError) {
      const message =
        stopError instanceof Error
          ? stopError.message
          : "Impossible d'arreter la detection.";
      if (message === "Session not found") {
        setSessionState("completed");
        return;
      }
      setError(message);
      setSessionState("error");
    }
  }, [closeSocket, lastResult?.frame_number, loadSessionSummary, sessionId]);

  const timeSeriesData = useMemo(
    () =>
      frameHistory
        .filter((_, index) => index % 5 === 0)
        .map((frame, index) => ({
          time: index,
          inZone: frame.inZoneNow,
          total: frame.totalUnique,
          label: `Frame ${frame.frameNumber}`,
        })),
    [frameHistory],
  );

  const gravityDistribution = useMemo(() => {
    const counts = {
      Faible: 0,
      Moyenne: 0,
      Critique: 0,
    };

    frameHistory.forEach((frame) => {
      if (
        frame.gravitySummary.includes("Critique") ||
        frame.gravitySummary.includes("Critique") ||
        frame.gravitySummary.includes("Ã‰levÃ©e")
      ) counts.Critique += 1;
      else if (frame.gravitySummary.includes("Moyenne")) counts.Moyenne += 1;
      else if (frame.inZoneNow > 0) counts.Faible += 1;
    });

    return [
      { name: "Faible", value: counts.Faible, color: CHART_COLORS.low },
      { name: "Moyenne", value: counts.Moyenne, color: CHART_COLORS.medium },
      { name: "Critique", value: counts.Critique, color: CHART_COLORS.high },
    ].filter((item) => item.value > 0);
  }, [frameHistory]);

  const intrusionsByGravity = useMemo(() => {
    const data = [
      { gravity: "Faible", count: 0 },
      { gravity: "Moyenne", count: 0 },
      { gravity: "Critique", count: 0 },
    ];

    frameHistory.forEach((frame) => {
      if (
        frame.gravitySummary.includes("Critique") ||
        frame.gravitySummary.includes("Critique") ||
        frame.gravitySummary.includes("Ã‰levÃ©e")
      ) data[2].count += 1;
      else if (frame.gravitySummary.includes("Moyenne")) data[1].count += 1;
      else if (frame.inZoneNow > 0) data[0].count += 1;
    });

    return data;
  }, [frameHistory]);

  const liveMaxInZone = useMemo(
    () => frameHistory.reduce((max, frame) => Math.max(max, frame.inZoneNow), 0),
    [frameHistory],
  );

  const liveHighGravityCount = useMemo(
    () =>
      frameHistory.filter(
        (frame) =>
          frame.gravitySummary.includes("Critique") ||
          frame.gravitySummary.includes("Critique") ||
          frame.gravitySummary.includes("Ã‰levÃ©e") ||
          frame.gravitySummary.includes("Ãƒâ€°levÃƒÂ©e"),
      ).length,
    [frameHistory],
  );

  const recentLogs = useMemo(() => frameHistory.slice(-10).reverse(), [frameHistory]);
  const gravityUi = getGravityUi(lastResult?.gravity_summary);
  const forbiddenZonePoints = useMemo(
    () => forbiddenZone.map((point) => `${point.x},${point.y}`).join(" "),
    [forbiddenZone],
  );
  const handleSelectDemoBackend = useCallback(() => {
    cleanupStream();
    setSourceMode("existing");
    setLatestFrame(null);
    setError(null);
    setPreviewUrl(DEMO_BACKEND_VIDEO_URL);
    setPreviewLabel("Demo backend");
  }, [cleanupStream]);

  return (
    <div className="flex-1 overflow-y-auto p-8 space-y-8">
      <section className="text-center space-y-3">
        <div className="flex items-center justify-center gap-3">
          <div className="p-3 rounded-2xl bg-gradient-to-br from-primary/20 to-primary/5 border border-primary/20">
            <Shield className="w-10 h-10 text-primary" />
          </div>
        </div>
        <h1 className="text-4xl font-bold tracking-tight">
          <span className="bg-gradient-to-r from-primary via-blue-400 to-cyan-400 bg-clip-text text-transparent">
            SafeZone AI
          </span>
        </h1>
      </section>

      <section className="space-y-4">
            <h2 className="text-xl font-semibold text-foreground flex items-center gap-2">
              <span className="w-8 h-8 rounded-lg bg-primary/10 flex items-center justify-center text-primary font-bold text-sm">1</span>
              Configuration
            </h2>
            <div className="grid lg:grid-cols-2 gap-6">
              <Card className="bg-card/80 backdrop-blur-sm border-border/50">
                <CardHeader>
                  <CardTitle className="text-base">Source video</CardTitle>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div className="flex flex-wrap gap-2">
                    <Button type="button" variant={sourceMode === "existing" ? "default" : "outline"} onClick={handleSelectDemoBackend} disabled={isRunning}>
                      <Video size={14} />
                      Demo backend
                    </Button>
                    <Button type="button" variant={sourceMode === "file" ? "default" : "outline"} onClick={() => setSourceMode("file")} disabled={isRunning}>
                      <Upload size={14} />
                      Video locale
                    </Button>
                    <Button type="button" variant={sourceMode === "webcam" ? "default" : "outline"} onClick={() => setSourceMode("webcam")} disabled={isRunning}>
                      <Camera size={14} />
                      Webcam
                    </Button>
                  </div>

                  <input ref={fileInputRef} type="file" accept="video/*" className="hidden" onChange={handleFileChange} />

                  {sourceMode === "file" && (
                    <Button type="button" variant="secondary" onClick={() => fileInputRef.current?.click()} disabled={isRunning} className="w-full">
                      <Upload size={14} />
                      Choisir le fichier video
                    </Button>
                  )}

                  <div className="rounded-xl border border-border/50 bg-secondary/20 p-4">
                    <p className="text-xs font-mono text-muted-foreground uppercase tracking-wider">Source active</p>
                    <p className="mt-1 text-sm font-medium">{previewLabel}</p>
                  </div>
                </CardContent>
              </Card>

              <Card className="bg-card/80 backdrop-blur-sm border-border/50">
                <CardHeader>
                  <CardTitle className="text-base">Zone interdite</CardTitle>
                </CardHeader>
                <CardContent className="space-y-4">
                  <SafeZoneCanvas
                    previewUrl={previewUrl}
                    mode={sourceMode}
                    value={forbiddenZone}
                    onChange={(points) => {
                      setForbiddenZone(points);
                      setError(null);
                    }}
                  />

                  {!zoneReady && (
                    <div className="rounded-xl border border-amber-500/20 bg-amber-500/10 p-4 text-sm text-amber-700">
                      Dessinez la zone interdite sur le canvas puis cliquez sur Valider.
                    </div>
                  )}
                </CardContent>
              </Card>
            </div>
          </section>

          <section className="space-y-4">
            <h2 className="text-xl font-semibold text-foreground flex items-center gap-2">
              <span className="w-8 h-8 rounded-lg bg-primary/10 flex items-center justify-center text-primary font-bold text-sm">2</span>
              Surveillance
            </h2>
            <div className="grid lg:grid-cols-2 gap-6">
              <Card className="bg-card/80 backdrop-blur-sm border-border/50">
                <CardHeader className="pb-3">
                  <div className="flex items-center justify-between gap-3">
                    <CardTitle className="text-base">Flux video</CardTitle>
                    <Badge variant={isAlerted ? "destructive" : "outline"} className="font-mono">
                      {isRunning ? sessionState : "idle"}
                    </Badge>
                  </div>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div className="relative rounded-lg overflow-hidden bg-black aspect-video">
                    {latestFrame ? (
                      <img src={latestFrame} alt="Detection en cours" className="w-full h-full object-contain" />
                    ) : (
                      <video
                        ref={videoRef}
                        key={`${sourceMode}-${previewUrl}`}
                        src={sourceMode === "webcam" ? undefined : previewUrl || undefined}
                        className="absolute inset-0 w-full h-full object-contain"
                        crossOrigin="anonymous"
                        muted
                        autoPlay
                        playsInline
                        controls={sourceMode !== "webcam"}
                      />
                    )}

                    {!latestFrame && !previewUrl && sourceMode !== "webcam" && (
                      <div className="absolute inset-0 flex items-center justify-center bg-secondary/50">
                        <p className="text-muted-foreground">Selectionnez une source video</p>
                      </div>
                    )}

                    {sessionState === "starting" && (
                      <div className="absolute inset-0 bg-background/70 flex items-center justify-center gap-2 font-mono text-sm">
                        <LoaderCircle className="animate-spin" size={18} />
                        Demarrage de la session...
                      </div>
                    )}

                    {showForbiddenZoneOverlay && zoneReady && (
                      <div className="pointer-events-none absolute inset-0">
                        <svg
                          viewBox={`0 0 ${overlaySourceSize.width} ${overlaySourceSize.height}`}
                          preserveAspectRatio="xMidYMid meet"
                          className="h-full w-full"
                        >
                          <polygon
                            points={forbiddenZonePoints}
                            fill="rgba(239, 68, 68, 0.22)"
                            stroke="#ef4444"
                            strokeWidth="4"
                            strokeLinejoin="round"
                          />
                        </svg>
                      </div>
                    )}
                  </div>

                  <BuzzerAlert
                    isActive={isAlerted}
                    muted={muted}
                    onToggleMute={() => setMuted((value) => !value)}
                  />
                </CardContent>
              </Card>

              <Card className="bg-card/80 backdrop-blur-sm border-border/50">
                <CardHeader className="pb-3">
                  <div className="flex items-center justify-between gap-3">
                    <CardTitle className="text-base">Controle de surveillance</CardTitle>
                  </div>
                </CardHeader>
                <CardContent className="space-y-4">
                  {error && (
                    <div className="rounded-lg border border-destructive/20 bg-destructive/5 p-3 text-sm text-destructive">
                      {error}
                    </div>
                  )}

                  <div className="grid grid-cols-3 gap-3">
                    <div className="p-3 rounded-lg bg-secondary/30 border border-border/50 text-center">
                      <Users className="w-5 h-5 mx-auto mb-1 text-primary" />
                      <p className="text-2xl font-bold text-foreground">{lastResult?.in_zone_now ?? 0}</p>
                      <p className="text-xs text-muted-foreground">Dans la zone</p>
                    </div>
                    <div className="p-3 rounded-lg bg-secondary/30 border border-border/50 text-center">
                      <Activity className="w-5 h-5 mx-auto mb-1 text-primary" />
                      <p className="text-2xl font-bold text-foreground">{lastResult?.total_unique ?? 0}</p>
                      <p className="text-xs text-muted-foreground">Total detecte</p>
                    </div>
                    <div className="p-3 rounded-lg bg-secondary/30 border border-border/50 text-center">
                      <AlertTriangle className="w-5 h-5 mx-auto mb-1 text-destructive" />
                      <p className="text-2xl font-bold text-foreground">
                        {sessionSummary?.stats?.high_gravity_count ?? liveHighGravityCount}
                      </p>
                      <p className="text-xs text-muted-foreground">Alertes critiques</p>
                    </div>
                  </div>

                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => setShowForbiddenZoneOverlay((value) => !value)}
                    disabled={!zoneReady}
                    className="w-full"
                  >
                    {showForbiddenZoneOverlay ? (
                      <>
                        <EyeOff className="w-4 h-4 mr-2" />
                        Masquer la zone interdite
                      </>
                    ) : (
                      <>
                        <Eye className="w-4 h-4 mr-2" />
                        Afficher la zone interdite
                      </>
                    )}
                  </Button>

                  <Button
                    type="button"
                    onClick={isRunning ? handleStop : handleStart}
                    disabled={isRunning ? false : !zoneReady}
                    className="w-full h-12"
                    variant={isRunning ? "destructive" : "default"}
                  >
                    {isRunning ? (
                      <>
                        <CameraOff className="w-5 h-5 mr-2" />
                        Arrêter la surveillance
                      </>
                    ) : (
                      <>
                        <Camera className="w-5 h-5 mr-2" />
                        Démarrer la surveillance
                      </>
                    )}
                  </Button>

                  {lastResult?.intrusion_detected && (
                    <div className={`rounded-lg border p-3 text-sm ${gravityUi.className}`}>
                      <p className="font-medium">{gravityUi.label}</p>
                      <p className="mt-1">{lastResult.gravity_summary || "Intrusion détectée"}</p>
                    </div>
                  )}

                  {!zoneReady && (
                    <div className="rounded-lg border border-amber-500/20 bg-amber-500/10 p-3 text-sm text-amber-700">
                      Avant de demarrer, dessinez puis validez d&apos;abord la zone interdite.
                    </div>
                  )}
                </CardContent>
              </Card>
            </div>
          </section>

          <section className="space-y-4">
            <h2 className="text-xl font-semibold text-foreground flex items-center gap-2">
              <span className="w-8 h-8 rounded-lg bg-primary/10 flex items-center justify-center text-primary font-bold text-sm">3</span>
              Analytics
            </h2>
            <Card className="bg-card/80 backdrop-blur-sm border-border/50">
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <Clock3 className="w-5 h-5 text-primary" />
                  Dashboard Statistiques
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-6">
                <div className="grid md:grid-cols-4 gap-4">
                  <div className="p-4 rounded-xl bg-gradient-to-br from-primary/20 to-primary/5 border border-primary/20">
                    <Users className="w-6 h-6 text-primary mb-2" />
                    <p className="text-3xl font-bold text-foreground">{sessionSummary?.stats?.total_unique ?? lastResult?.total_unique ?? 0}</p>
                    <p className="text-sm text-muted-foreground">Total uniques</p>
                  </div>
                  <div className="p-4 rounded-xl bg-gradient-to-br from-yellow-500/20 to-yellow-500/5 border border-yellow-500/20">
                    <AlertTriangle className="w-6 h-6 text-yellow-500 mb-2" />
                    <p className="text-3xl font-bold text-foreground">
                      {sessionSummary?.stats?.max_in_zone ?? liveMaxInZone}
                    </p>
                    <p className="text-sm text-muted-foreground">Max dans zone</p>
                  </div>
                  <div className="p-4 rounded-xl bg-gradient-to-br from-red-500/20 to-red-500/5 border border-red-500/20">
                    <ShieldAlert className="w-6 h-6 text-red-500 mb-2" />
                    <p className="text-3xl font-bold text-foreground">
                      {sessionSummary?.stats?.high_gravity_count ?? liveHighGravityCount}
                    </p>
                    <p className="text-sm text-muted-foreground">Alertes critiques</p>
                  </div>
                  <div className="p-4 rounded-xl bg-gradient-to-br from-cyan-500/20 to-cyan-500/5 border border-cyan-500/20">
                    <Activity className="w-6 h-6 text-cyan-500 mb-2" />
                    <p className="text-3xl font-bold text-foreground">{sessionSummary?.frame_count ?? lastResult?.frame_number ?? 0}</p>
                    <p className="text-sm text-muted-foreground">Frames traitees</p>
                  </div>
                </div>

                {frameHistory.length > 0 ? (
                  <>
                    <Tabs defaultValue="timeline" className="w-full">
                      <TabsList className="grid w-full grid-cols-3 bg-secondary/30">
                        <TabsTrigger value="timeline" className="flex items-center gap-1">
                          <TrendingUp className="w-4 h-4" />
                          <span className="hidden sm:inline">Evolution</span>
                        </TabsTrigger>
                        <TabsTrigger value="distribution" className="flex items-center gap-1">
                          <PieChartIcon className="w-4 h-4" />
                          <span className="hidden sm:inline">Repartition</span>
                        </TabsTrigger>
                        <TabsTrigger value="intrusions" className="flex items-center gap-1">
                          <BarChart3 className="w-4 h-4" />
                          <span className="hidden sm:inline">Intrusions</span>
                        </TabsTrigger>
                      </TabsList>

                      <TabsContent value="timeline" className="mt-4">
                        <ChartContainer
                          config={{
                            inZone: { label: "Dans la zone", color: CHART_COLORS.high },
                            total: { label: "Total detecte", color: CHART_COLORS.primary },
                          }}
                          className="h-[320px] w-full rounded-3xl border border-border/50 bg-gradient-to-br from-card via-card to-red-500/5 p-4"
                        >
                          <ResponsiveContainer width="100%" height="100%">
                            <AreaChart data={timeSeriesData}>
                              <defs>
                                <linearGradient id="zoneAlertFill" x1="0" y1="0" x2="0" y2="1">
                                  <stop offset="5%" stopColor={CHART_COLORS.high} stopOpacity={0.3} />
                                  <stop offset="95%" stopColor={CHART_COLORS.high} stopOpacity={0} />
                                </linearGradient>
                                <linearGradient id="totalLineGlow" x1="0" y1="0" x2="1" y2="0">
                                  <stop offset="0%" stopColor="#60a5fa" />
                                  <stop offset="100%" stopColor="#22d3ee" />
                                </linearGradient>
                                <filter id="timelineGlow" x="-20%" y="-20%" width="140%" height="140%">
                                  <feDropShadow dx="0" dy="10" stdDeviation="10" floodColor="#ef4444" floodOpacity="0.18" />
                                </filter>
                                <filter id="lineGlow" x="-20%" y="-20%" width="140%" height="140%">
                                  <feDropShadow dx="0" dy="8" stdDeviation="8" floodColor="#3b82f6" floodOpacity="0.22" />
                                </filter>
                              </defs>
                              <XAxis dataKey="time" stroke="#9ca3af" fontSize={12} />
                              <YAxis stroke="#9ca3af" fontSize={12} />
                              <ChartTooltip content={<ChartTooltipContent />} />
                              <Legend />
                              <Area
                                type="monotone"
                                dataKey="inZone"
                                stroke={CHART_COLORS.high}
                                fillOpacity={1}
                                fill="url(#zoneAlertFill)"
                                strokeWidth={3}
                                style={{ filter: "url(#timelineGlow)" }}
                                name="Dans la zone"
                              />
                              <Line
                                type="monotone"
                                dataKey="total"
                                stroke="url(#totalLineGlow)"
                                strokeWidth={3}
                                dot={false}
                                style={{ filter: "url(#lineGlow)" }}
                                name="Total detecte"
                              />
                            </AreaChart>
                          </ResponsiveContainer>
                        </ChartContainer>
                      </TabsContent>

                      <TabsContent value="distribution" className="mt-4">
                        <div className="flex justify-center">
                          <ChartContainer
                            config={{
                              Faible: { label: "Faible", color: CHART_COLORS.low },
                              Moyenne: { label: "Moyenne", color: CHART_COLORS.medium },
                              Critique: { label: "Critique", color: CHART_COLORS.high },
                            }}
                            className="h-[320px] w-[320px]"
                          >
                            <ResponsiveContainer width="100%" height="100%">
                              <PieChart>
                                <defs>
                                  <filter id="pieGlowShadow" x="-50%" y="-50%" width="200%" height="200%">
                                    <feDropShadow dx="0" dy="10" stdDeviation="14" floodColor="#0f172a" floodOpacity="0.28" />
                                  </filter>
                                </defs>
                                <Pie
                                  data={gravityDistribution}
                                  cx="50%"
                                  cy="50%"
                                  innerRadius={60}
                                  outerRadius={100}
                                  paddingAngle={5}
                                  dataKey="value"
                                  stroke="rgba(255,255,255,0.75)"
                                  strokeWidth={2}
                                  style={{ filter: "url(#pieGlowShadow)" }}
                                  label={({ percent }) => `${((percent ?? 0) * 100).toFixed(0)}%`}
                                  labelLine={false}
                                >
                                  {gravityDistribution.map((entry, index) => (
                                    <Cell key={`cell-${index}`} fill={entry.color} />
                                  ))}
                                </Pie>
                                <Tooltip />
                                <Legend content={<CircularLegend />} />
                              </PieChart>
                            </ResponsiveContainer>
                          </ChartContainer>
                        </div>
                      </TabsContent>

                      <TabsContent value="intrusions" className="mt-4">
                        <ChartContainer
                          config={{
                            count: { label: "Nombre", color: CHART_COLORS.primary },
                          }}
                          className="h-[320px] w-full rounded-3xl border border-border/50 bg-gradient-to-br from-card via-card to-blue-500/5 p-4"
                        >
                          <ResponsiveContainer width="100%" height="100%">
                            <BarChart data={intrusionsByGravity}>
                              <defs>
                                <filter id="barGlow" x="-20%" y="-20%" width="140%" height="160%">
                                  <feDropShadow dx="0" dy="10" stdDeviation="10" floodColor="#0f172a" floodOpacity="0.24" />
                                </filter>
                              </defs>
                              <XAxis dataKey="gravity" stroke="#9ca3af" fontSize={12} />
                              <YAxis stroke="#9ca3af" fontSize={12} />
                              <Tooltip
                                contentStyle={{
                                  backgroundColor: "rgba(15, 23, 42, 0.92)",
                                  border: "1px solid rgba(148, 163, 184, 0.18)",
                                  borderRadius: "14px",
                                  boxShadow: "0 20px 45px -20px rgba(15, 23, 42, 0.75)",
                                }}
                              />
                              <Bar dataKey="count" radius={[14, 14, 6, 6]} barSize={56} style={{ filter: "url(#barGlow)" }}>
                                <Cell fill={CHART_COLORS.low} />
                                <Cell fill={CHART_COLORS.medium} />
                                <Cell fill={CHART_COLORS.high} />
                              </Bar>
                            </BarChart>
                          </ResponsiveContainer>
                        </ChartContainer>
                      </TabsContent>
                    </Tabs>


                    <div className="space-y-3">
                      <h3 className="text-sm font-medium text-muted-foreground">Logs recents</h3>
                      <div className="rounded-lg border border-border overflow-hidden">
                        <Table>
                          <TableHeader>
                            <TableRow className="bg-secondary/30">
                              <TableHead className="text-xs">Timestamp</TableHead>
                              <TableHead className="text-xs">Dans zone</TableHead>
                              <TableHead className="text-xs">Total</TableHead>
                              <TableHead className="text-xs">Status</TableHead>
                            </TableRow>
                          </TableHeader>
                          <TableBody>
                            {recentLogs.map((log, index) => (
                              <TableRow key={index} className="text-xs">
                                <TableCell className="font-mono">{log.timestamp.toLocaleString()}</TableCell>
                                <TableCell>{log.inZoneNow}</TableCell>
                                <TableCell>{log.totalUnique}</TableCell>
                                <TableCell>
                                  {log.intrusionDetected ? (
                                    <Badge variant="destructive" className="text-xs">
                                      Intrusion
                                    </Badge>
                                  ) : (
                                    <Badge variant="outline" className="text-xs">
                                      OK
                                    </Badge>
                                  )}
                                </TableCell>
                              </TableRow>
                            ))}
                          </TableBody>
                        </Table>
                      </div>
                    </div>
                  </>
                ) : (
                  <div className="flex items-center justify-center h-48 text-muted-foreground">
                    <div className="text-center">
                      <Activity className="w-12 h-12 mx-auto mb-4 opacity-30" />
                      <p>Aucune donnée disponible</p>
                      <p className="text-sm">Démarrez la surveillance pour collecter des données</p>
                    </div>
                  </div>
                )}
              </CardContent>
            </Card>
          </section>
    </div>
  );
};

export default WalkwayDetection;
