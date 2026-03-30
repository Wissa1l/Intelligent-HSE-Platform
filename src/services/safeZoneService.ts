import { API_CONFIG } from '@/config/api';

const API_BASE = API_CONFIG.walkway.baseUrl;
const WS_BASE = API_BASE.replace(/^http/i, "ws");

export interface SafeZonePoint {
  x: number;
  y: number;
}

export interface SafeZoneSettings {
  confidence: number;
  iou: number;
  tracker: "bytetrack" | "botsort";
  seuilMoyenne: number;
  seuilEleve: number;
  maxPersonsSimul: number;
  enableSound: boolean;
}

export interface SafeZoneSource {
  type: "file" | "webcam" | "existing";
  url?: string;
  storedPath?: string;
}

export interface SafeZoneDetectionResult {
  frame_number: number;
  timestamp: string;
  total_unique: number;
  in_zone_now: number;
  ids_in_zone: number[];
  intrusion_detected: boolean;
  gravity_summary: string;
  gravity_events: Array<{
    person_id: number;
    gravity: string;
    duration: number;
  }>;
  playback_state?: string;
  total_frames?: number;
  current_frame_index?: number;
  current_time_sec?: number;
  duration_sec?: number;
  progress?: number;
  frame_image?: string | null;
  error?: string;
}

export interface SafeZoneSessionStats {
  total_unique: number;
  max_in_zone: number;
  high_gravity_count: number;
  medium_gravity_count: number;
  low_gravity_count: number;
}

export interface SafeZoneStopResponse {
  session_id: string;
  status: string;
  stats: SafeZoneSessionStats;
}

export interface SafeZoneSessionSummary extends SafeZoneStopResponse {
  started_at: string;
  frame_count: number;
  settings?: Record<string, unknown>;
  source?: Record<string, unknown>;
  video_file_path?: string;
  frame_file_path?: string;
  log_file_path?: string;
  video_recording_error?: string;
}

export interface SafeZonePlaybackStatus {
  session_id: string;
  status: string;
  frame_count?: number;
  stats?: SafeZoneSessionStats;
  playback_state?: string;
  fps?: number | null;
  total_frames?: number | null;
  current_frame_index?: number | null;
  current_time_sec?: number | null;
  duration_sec?: number | null;
  progress?: number | null;
}

interface UploadVideoResponse {
  filename: string;
  size_mb: number;
  status: string;
  stored_path: string;
  url: string;
}

async function parseJsonResponse<T>(response: Response): Promise<T> {
  const data = await response.json();

  if (!response.ok) {
    const message =
      typeof data?.error === "string"
        ? data.error
        : typeof data?.detail === "string"
          ? data.detail
          : "Erreur API";
    throw new Error(message);
  }

  return data as T;
}

export function getDefaultDemoVideoUrl(): string {
  return (
    import.meta.env.VITE_SAFEZONE_DEFAULT_VIDEO_URL ??
    `${API_BASE}/videos/Video%20sahara%201.mp4`
  );
}

export async function uploadSafeZoneVideo(file: File): Promise<UploadVideoResponse> {
  const formData = new FormData();
  formData.append("file", file);

  const response = await fetch(`${API_BASE}/upload/video`, {
    method: "POST",
    body: formData,
  });

  return parseJsonResponse(response);
}

export async function loadUrlSafeZoneVideo(url: string): Promise<UploadVideoResponse> {
  const response = await fetch(`${API_BASE}/load_url`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ url }),
  });

  return parseJsonResponse(response);
}

export async function startSafeZoneDetection(
  settings: SafeZoneSettings,
  forbiddenZone: SafeZonePoint[],
  source: SafeZoneSource,
): Promise<{ session_id: string; status: string; message?: string }> {
  const response = await fetch(`${API_BASE}/detect/start`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      settings: {
        confidence: settings.confidence,
        iou: settings.iou,
        tracker: settings.tracker,
        seuil_moyenne: settings.seuilMoyenne,
        seuil_eleve: settings.seuilEleve,
        max_persons_simul: settings.maxPersonsSimul,
        enable_sound: settings.enableSound,
      },
      forbidden_zone: forbiddenZone,
      source: {
        type: source.type,
        url: source.url,
        stored_path: source.storedPath,
      },
    }),
  });

  return parseJsonResponse(response);
}

export async function stopSafeZoneDetection(sessionId: string): Promise<SafeZoneStopResponse> {
  const response = await fetch(`${API_BASE}/detect/stop/${sessionId}`, {
    method: "POST",
  });

  return parseJsonResponse(response);
}

export async function getSafeZoneSessionStats(sessionId: string): Promise<SafeZoneSessionSummary> {
  const response = await fetch(`${API_BASE}/stats/${sessionId}`);
  return parseJsonResponse(response);
}

export async function getSafeZonePlaybackStatus(sessionId: string): Promise<SafeZonePlaybackStatus> {
  const response = await fetch(`${API_BASE}/detect/status/${sessionId}`);
  return parseJsonResponse(response);
}

export async function pauseSafeZoneDetection(sessionId: string): Promise<SafeZonePlaybackStatus> {
  const response = await fetch(`${API_BASE}/detect/pause/${sessionId}`, {
    method: "POST",
  });
  return parseJsonResponse(response);
}

export async function resumeSafeZoneDetection(sessionId: string): Promise<SafeZonePlaybackStatus> {
  const response = await fetch(`${API_BASE}/detect/resume/${sessionId}`, {
    method: "POST",
  });
  return parseJsonResponse(response);
}

export async function seekSafeZoneDetection(
  sessionId: string,
  payload: { frame_number?: number; time_sec?: number; progress?: number },
): Promise<SafeZonePlaybackStatus> {
  const response = await fetch(`${API_BASE}/detect/seek/${sessionId}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  return parseJsonResponse(response);
}

export function createSafeZoneWebSocket(
  sessionId: string,
  onMessage: (data: SafeZoneDetectionResult) => void,
  onError?: (event: Event) => void,
  onClose?: () => void,
): WebSocket {
  const ws = new WebSocket(`${WS_BASE}/ws/detect/${sessionId}`);

  ws.onmessage = (event) => {
    const data = JSON.parse(event.data) as SafeZoneDetectionResult;
    onMessage(data);
  };

  ws.onerror = (event) => {
    onError?.(event);
  };

  ws.onclose = () => {
    onClose?.();
  };

  return ws;
}
