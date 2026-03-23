// src/services/parkingService.ts
// Parking occupancy detection service.
//
// To connect the real parking backend:
//   1. Set VITE_PARKING_API_URL in .env (default: http://localhost:8002)
//   2. Set mock: false in src/config/api.ts under the "parking" key
//
// Expected backend response shape:
//   { cameraId, spots: [{ spotId, occupied, confidence, alert? }], occupiedCount, freeCount }

import { API_CONFIG } from '@/config/api';

export interface SpotDetection {
  spotId: string;
  occupied: boolean;
  confidence: number;
  alert?: string;
}

export interface ParkingDetectionResult {
  cameraId: string;
  spots: SpotDetection[];
  occupiedCount: number;
  freeCount: number;
}

// ── Mock ─────────────────────────────────────────────────────────────────────

function getMockResult(cameraId: string, spotIds: string[]): ParkingDetectionResult {
  const spots: SpotDetection[] = spotIds.map((spotId) => {
    const occupied = Math.random() > 0.5;
    return {
      spotId,
      occupied,
      confidence: 0.8 + Math.random() * 0.19,
      alert: occupied && Math.random() > 0.75 ? 'Véhicule mal garé' : undefined,
    };
  });
  return {
    cameraId,
    spots,
    occupiedCount: spots.filter((s) => s.occupied).length,
    freeCount: spots.filter((s) => !s.occupied).length,
  };
}

// ── Real API ─────────────────────────────────────────────────────────────────

export async function detectParkingOccupancy(
  imageBlob: Blob,
  cameraId: string,
  spotIds: string[],
): Promise<ParkingDetectionResult> {
  if (API_CONFIG.parking.mock) {
    return getMockResult(cameraId, spotIds);
  }

  const formData = new FormData();
  formData.append('file', imageBlob, 'frame.jpg');
  formData.append('camera_id', cameraId);
  formData.append('spot_ids', JSON.stringify(spotIds));

  const url = `${API_CONFIG.parking.baseUrl}${API_CONFIG.parking.endpoints.detect}`;
  const response = await fetch(url, { method: 'POST', body: formData });
  if (!response.ok) throw new Error(`Parking API error: ${response.status}`);
  return response.json();
}
