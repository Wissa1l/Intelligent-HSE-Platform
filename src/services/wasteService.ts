// src/services/wasteService.ts
// Waste bin detection service — wraps the bac_detection_docker Flask API.
//
// Backend: POST http://localhost:5000/analyze (multipart/form-data, field: "video")
// To connect the real backend:
//   1. Make sure bac_detection_docker is running (docker compose up)
//   2. Set VITE_WASTE_API_URL in .env if it runs on a different host/port
//   3. Keep mock: false in src/config/api.ts (it's already false by default)
//
// To use mock data instead: set mock: true in src/config/api.ts under "waste"

import { API_CONFIG } from '@/config/api';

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

// ── Mock ─────────────────────────────────────────────────────────────────────

async function getMockResult(filename: string): Promise<WasteAnalysisResponse> {
  await new Promise((r) => setTimeout(r, 2500));
  return {
    success: true,
    filename,
    session_id: `mock-${Date.now()}`,
    results: {
      summary: {
        total_bacs: 6,
        small_bacs: 2,
        large_bacs: 4,
        plastic_bacs: 3,
        metal_bacs: 3,
        empty_bacs: 4,
        full_bacs: 2,
        broken_bacs: 0,
        emptying_events: 2,
        simultaneous_emptying: 1,
        refill_events: 0,
        notes: 'Données simulées — backend non connecté',
      },
    },
  };
}

// ── Real API ─────────────────────────────────────────────────────────────────

export async function analyzeWasteVideo(videoFile: File): Promise<WasteAnalysisResponse> {
  if (API_CONFIG.waste.mock) {
    return getMockResult(videoFile.name);
  }

  const formData = new FormData();
  formData.append('video', videoFile);

  const url = `${API_CONFIG.waste.baseUrl}${API_CONFIG.waste.endpoints.analyze}`;
  const response = await fetch(url, { method: 'POST', body: formData });

  if (!response.ok) {
    const text = await response.text().catch(() => 'Unknown error');
    throw new Error(`Analyse échouée (${response.status}): ${text}`);
  }
  return response.json();
}

export async function checkWasteBackendHealth(): Promise<boolean> {
  try {
    const url = `${API_CONFIG.waste.baseUrl}${API_CONFIG.waste.endpoints.health}`;
    const response = await fetch(url, { signal: AbortSignal.timeout(3000) });
    return response.ok;
  } catch {
    return false;
  }
}
