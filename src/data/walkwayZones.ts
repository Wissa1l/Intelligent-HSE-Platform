// Static zone polygon configuration per walkway camera.

export interface ZonePoint {
  x: number;
  y: number;
}

export interface Zone {
  id: string;
  label: string;
  points: ZonePoint[];
  color: string;
  alertColor: string;
}

export interface CameraZones {
  cameraId: string;
  cameraName: string;
  zones: Zone[];
}

export const WALKWAY_ZONE_CONFIG: CameraZones[] = [
  {
    cameraId: "Zone 1",
    cameraName: "Zone interdite 1",
    zones: [
      {
        id: "w01-z1",
        label: "Zone interdite 1",
        points: [
          { x: 100, y: 35 },
          { x: 52, y: 49 },
          { x: 60, y: 55 },
          { x: 100, y: 45 },
          { x: 100, y: 35 },
        ],
        color: "rgba(34, 197, 94, 0.2)",
        alertColor: "rgba(239, 68, 68, 0.45)",
      },
    ],
  },
  {
    cameraId: "Zone 2",
    cameraName: "Zone interdite 2",
    zones: [
      {
        id: "w02-z1",
        label: "Zone interdite 2",
        points: [
          { x: 58, y: 68 },
          { x: 85, y: 99 },
          { x: 0, y: 99 },
          { x: 0, y: 58 },
          { x: 16, y: 59 },
          { x: 30, y: 80 },
          { x: 35, y: 87 },
          { x: 50, y: 85 },
          { x: 50, y: 71 },
          { x: 58, y: 68 },
        ],
        color: "rgba(34, 197, 94, 0.2)",
        alertColor: "rgba(239, 68, 68, 0.45)",
      },
    ],
  },
];
