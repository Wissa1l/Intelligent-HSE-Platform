// src/data/parkingSpots.ts
// Static parking camera and spot configuration.
//
// HOW TO ADD OR EDIT:
//   - Add a new entry to PARKING_CONFIG for each camera.
//   - Each camera has a list of spots with a unique id and display label.
//   - The id is what the backend uses to identify each spot.

export interface ParkingSpot {
  /** Unique identifier sent to the detection backend */
  id: string;
  /** Human-readable label shown in the UI */
  label: string;
}

export interface ParkingCamera {
  pk: number;
  id: string;
  name: string;
  zone: string;
  spots: ParkingSpot[];
}

// ─── Edit below to configure your parking layout ─────────────────────────────

export const PARKING_CONFIG: ParkingCamera[] = [
  {
    pk: 1,
    id: 'PARK-01',
    name: 'Parking Calibration Video',
    zone: 'A',
    spots: [
      { id: 'A1', label: 'Place A1' },
      { id: 'A2', label: 'Place A2' },
      { id: 'A3', label: 'Place A3' },
      { id: 'A4', label: 'Place A4' },
      { id: 'A5', label: 'Place A5' },
      { id: 'A6', label: 'Place A6' },
      { id: 'A7', label: 'Place A7' },
      { id: 'A8', label: 'Place A8' },
      { id: 'A9', label: 'Place A9' },
      { id: 'A10', label: 'Place A10' },
      { id: 'A11', label: 'Place A11' },
      { id: 'A12', label: 'Place A12' },
    ],
  },
];
