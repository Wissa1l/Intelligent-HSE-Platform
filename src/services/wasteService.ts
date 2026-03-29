import { API_CONFIG } from '@/config/api';

const API_BASE = API_CONFIG.waste.baseUrl;
const WS_BASE = API_BASE.replace(/^http/i, 'ws');

export interface WasteAnalysisResult {
  total_bacs: number;
  small_bacs: number;
  large_bacs: number;
  plastic_bacs: number;
  metal_bacs: number;
  empty_bacs: number;
  full_bacs: number;
  broken_bacs: number;
  emptying_events: number;
  simultaneous_emptying: number;
  refill_events: number;
  notes: string;
}

export interface WasteAnalysisResponse {
  success: boolean;
  filename: string;
  session_id: string;
  results: {
    summary: WasteAnalysisResult;
    metadata?: Record<string, unknown>;
  };
}

// ── Load video via URL (server-to-server) ───────────────────────────────────

export async function loadUrlWaste(url: string): Promise<{ video_id: string; fps: number; total_frames: number }> {
  const response = await fetch(`${API_BASE}/load_url`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ url }),
  });
  if (!response.ok) {
    const text = await response.text().catch(() => 'Unknown error');
    throw new Error(`Erreur chargement (${response.status}): ${text}`);
  }
  return response.json();
}

// ── WebSocket analysis ──────────────────────────────────────────────────────

export function createWasteWebSocket(
  videoId: string,
  onResults: (data: { summary: WasteAnalysisResult; event_details?: unknown[]; metadata?: Record<string, unknown> }) => void,
  onError?: (event: Event) => void,
  onClose?: () => void,
): WebSocket {
  const ws = new WebSocket(`${WS_BASE}/ws/${videoId}`);

  ws.onmessage = (event) => {
    const data = JSON.parse(event.data);
    if (data.type === 'results') {
      onResults(data);
    }
    // 'completed' is handled by onclose
  };

  ws.onerror = (event) => onError?.(event);
  ws.onclose = () => onClose?.();

  return ws;
}

// ── Legacy POST analyze (file upload) ───────────────────────────────────────

export async function analyzeWasteVideo(videoFile: File): Promise<WasteAnalysisResponse> {
  const formData = new FormData();
  formData.append('video', videoFile);

  const response = await fetch(`${API_BASE}/analyze`, { method: 'POST', body: formData });
  if (!response.ok) {
    const text = await response.text().catch(() => 'Unknown error');
    throw new Error(`Analyse échouée (${response.status}): ${text}`);
  }
  return response.json();
}

export async function checkWasteBackendHealth(): Promise<boolean> {
  try {
    const response = await fetch(`${API_BASE}/health`, { signal: AbortSignal.timeout(3000) });
    return response.ok;
  } catch {
    return false;
  }
}
