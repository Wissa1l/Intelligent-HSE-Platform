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
  totalOccupiedSec?: number;
  currentOccupiedSec?: number;
  episodesCount?: number;
  lastEpisodeDurationSec?: number;
}

export interface ParkingDetectionResult {
  cameraId: string;
  spots: SpotDetection[];
  occupiedCount: number;
  freeCount: number;
}

export interface ParkingTrackingResult extends ParkingDetectionResult {}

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

export async function trackParkingOccupancy(
  imageBlob: Blob,
  cameraId: string,
  spotIds: string[],
  sessionId: string,
): Promise<ParkingTrackingResult> {
  if (API_CONFIG.parking.mock) {
    return detectParkingOccupancy(imageBlob, cameraId, spotIds);
  }

  const formData = new FormData();
  formData.append('file', imageBlob, 'frame.jpg');
  formData.append('camera_id', cameraId);
  formData.append('spot_ids', JSON.stringify(spotIds));
  formData.append('session_id', sessionId);

  const url = `${API_CONFIG.parking.baseUrl}${API_CONFIG.parking.endpoints.detectTrack}`;
  const response = await fetch(url, { method: 'POST', body: formData });
  if (!response.ok) throw new Error(`Parking tracking API error: ${response.status}`);
  return response.json();
}

export async function stopParkingTracking(sessionId: string): Promise<void> {
  if (API_CONFIG.parking.mock) return;

  const url = `${API_CONFIG.parking.baseUrl}${API_CONFIG.parking.endpoints.stopTrack}`;
  const response = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ session_id: sessionId }),
  });
  if (!response.ok) throw new Error(`Parking stop tracking error: ${response.status}`);
}

export async function pauseParkingTracking(sessionId: string): Promise<void> {
  if (API_CONFIG.parking.mock) return;

  const response = await fetch(`${API_CONFIG.parking.baseUrl}/track-pause/`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ session_id: sessionId }),
  });
  if (!response.ok) throw new Error(`Parking pause tracking error: ${response.status}`);
}

export async function resumeParkingTracking(sessionId: string): Promise<void> {
  if (API_CONFIG.parking.mock) return;

  const response = await fetch(`${API_CONFIG.parking.baseUrl}/track-resume/`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ session_id: sessionId }),
  });
  if (!response.ok) throw new Error(`Parking resume tracking error: ${response.status}`);
}
