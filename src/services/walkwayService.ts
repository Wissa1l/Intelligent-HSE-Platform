// src/services/walkwayService.ts
// Walkway intrusion detection service.
//
// To connect the real SAFEZONE-AI backend:
//   1. Set VITE_WALKWAY_API_URL in .env (default: http://localhost:8001)
//   2. Set mock: false in src/config/api.ts under the "walkway" key
//
// Expected backend response shape:
//   { cameraId, zones: [{ zoneId, personDetected, personCount, confidence, gravity? }], totalPersonsInZones }

import { API_CONFIG } from '@/config/api';

export interface ZoneDetection {
  zoneId: string;
  personDetected: boolean;
  personCount: number;
  confidence: number;
  gravity?: 'Faible' | 'Moyenne' | 'Elevee';
}

export interface WalkwayDetectionResult {
  cameraId: string;
  zones: ZoneDetection[];
  totalPersonsInZones: number;
}

// ── Mock ─────────────────────────────────────────────────────────────────────

function getMockResult(cameraId: string, zoneIds: string[]): WalkwayDetectionResult {
  const zones: ZoneDetection[] = zoneIds.map((zoneId) => {
    const detected = Math.random() > 0.7;
    return {
      zoneId,
      personDetected: detected,
      personCount: detected ? Math.floor(Math.random() * 3) + 1 : 0,
      confidence: detected ? 0.75 + Math.random() * 0.2 : 0,
      gravity: detected
        ? Math.random() > 0.5 ? 'Elevee' : 'Moyenne'
        : 'Faible',
    };
  });
  return {
    cameraId,
    zones,
    totalPersonsInZones: zones.reduce((sum, z) => sum + z.personCount, 0),
  };
}

// ── Real API ─────────────────────────────────────────────────────────────────

export async function detectWalkwayIntrusion(
  imageBlob: Blob,
  cameraId: string,
  zoneIds: string[],
): Promise<WalkwayDetectionResult> {
  if (API_CONFIG.walkway.mock) {
    return getMockResult(cameraId, zoneIds);
  }

  const formData = new FormData();
  formData.append('file', imageBlob, 'frame.jpg');
  formData.append('camera_id', cameraId);
  formData.append('zone_ids', JSON.stringify(zoneIds));

  const url = `${API_CONFIG.walkway.baseUrl}${API_CONFIG.walkway.endpoints.detect}`;
  const response = await fetch(url, { method: 'POST', body: formData });
  if (!response.ok) throw new Error(`Walkway API error: ${response.status}`);
  return response.json();
}
