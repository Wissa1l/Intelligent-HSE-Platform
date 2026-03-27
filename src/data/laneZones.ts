// src/data/laneZones.ts
// Static zone polygon configuration for Voie Engins (machine lane) detection.
// Same format as walkwayZones.ts — points use normalized coordinates (0–1).

export interface LaneZone {
  id: string;
  label: string;
  /** Polygon vertices in normalized space (0–1) as expected by the backend */
  polygon: number[][];
}

// ─── Edit below to configure your real zone coordinates ──────────────────────

export const LANE_ZONE_CONFIG: LaneZone[] = [
  {
    id: 'lane-z1',
    label: 'Zone A — Voie principale',
    polygon: [
      [0.10, 0.15],
      [0.90, 0.15],
      [0.90, 0.85],
      [0.10, 0.85],
    ],
  },
  {
    id: 'lane-z2',
    label: 'Zone B — Zone de chargement',
    polygon: [
      [0.20, 0.30],
      [0.80, 0.30],
      [0.80, 0.70],
      [0.20, 0.70],
    ],
  },
];
