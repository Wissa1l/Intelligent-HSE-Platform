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
    name: 'Parking Visiteurs',
    zone: 'A',
    spots: [
      { id: 'A1', label: 'Place A1' },
      { id: 'A2', label: 'Place A2' },
      { id: 'A3', label: 'Place A3' },
      { id: 'A4', label: 'Place A4' },
      { id: 'A5', label: 'Place A5' },
    ],
  },
  {
    pk: 2,
    id: 'PARK-02',
    name: 'Parking Employés',
    zone: 'B',
    spots: [
      { id: 'B1', label: 'Place B1' },
      { id: 'B2', label: 'Place B2' },
      { id: 'B3', label: 'Place B3' },
      { id: 'B4', label: 'Place B4' },
      { id: 'B5', label: 'Place B5' },
      { id: 'B6', label: 'Place B6' },
    ],
  },
  {
    pk: 3,
    id: 'PARK-03',
    name: 'Parking Livraison',
    zone: 'C',
    spots: [
      { id: 'C1', label: 'Place C1' },
      { id: 'C2', label: 'Place C2' },
      { id: 'C3', label: 'Place C3' },
    ],
  },
];
