// src/data/walkwayZones.ts
// Static zone polygon configuration per walkway camera.
//
// HOW TO ADD OR EDIT ZONES:
//   - Add a new entry to WALKWAY_ZONE_CONFIG for each camera.
//   - Points use percentage coordinates (0–100) relative to the video frame,
//     so zones scale correctly at any resolution.
//   - Example: { x: 10, y: 20 } = 10% from left, 20% from top of the video.
//   - To get real coordinates: pause the video, note pixel positions,
//     then divide by (video width or height) × 100.

export interface ZonePoint {
  /** Percentage from left edge: 0 = far left, 100 = far right */
  x: number;
  /** Percentage from top edge: 0 = top, 100 = bottom */
  y: number;
}

export interface Zone {
  id: string;
  label: string;
  /** Polygon vertices in percentage space */
  points: ZonePoint[];
  /** Fill color when no intrusion is detected — use rgba() for transparency */
  color: string;
  /** Fill color when an intrusion is detected */
  alertColor: string;
}

export interface CameraZones {
  cameraId: string;
  cameraName: string;
  zones: Zone[];
}

// ─── Edit below to configure your real zone coordinates ──────────────────────

export const WALKWAY_ZONE_CONFIG: CameraZones[] = [
  {
    cameraId: 'WALK-01',
    cameraName: 'Walkway Entrée',
    zones: [
      {
        id: 'w01-z1',
        label: 'Zone A — Couloir principal',
        points: [
          { x: 10, y: 15 },
          { x: 45, y: 15 },
          { x: 45, y: 80 },
          { x: 10, y: 80 },
        ],
        color: 'rgba(34, 197, 94, 0.2)',
        alertColor: 'rgba(239, 68, 68, 0.45)',
      },
      {
        id: 'w01-z2',
        label: 'Zone B — Sortie de secours',
        points: [
          { x: 60, y: 20 },
          { x: 90, y: 20 },
          { x: 90, y: 75 },
          { x: 60, y: 75 },
        ],
        color: 'rgba(34, 197, 94, 0.2)',
        alertColor: 'rgba(239, 68, 68, 0.45)',
      },
    ],
  },
  {
    cameraId: 'WALK-02',
    cameraName: 'Walkway Atelier',
    zones: [
      {
        id: 'w02-z1',
        label: 'Zone A — Allée machines',
        points: [
          { x: 5,  y: 10 },
          { x: 95, y: 10 },
          { x: 95, y: 60 },
          { x: 5,  y: 60 },
        ],
        color: 'rgba(34, 197, 94, 0.2)',
        alertColor: 'rgba(239, 68, 68, 0.45)',
      },
    ],
  },
  {
    cameraId: 'WALK-03',
    cameraName: 'Walkway Stockage',
    zones: [
      {
        id: 'w03-z1',
        label: 'Zone A — Accès entrepôt',
        points: [
          { x: 20, y: 30 },
          { x: 80, y: 30 },
          { x: 80, y: 85 },
          { x: 20, y: 85 },
        ],
        color: 'rgba(34, 197, 94, 0.2)',
        alertColor: 'rgba(239, 68, 68, 0.45)',
      },
    ],
  },
];
