// src/config/api.ts
// Central API configuration — the single file to edit when backends change.
// Override any URL via environment variables in .env:
//   VITE_EPI_API_URL, VITE_WALKWAY_API_URL, VITE_PARKING_API_URL, VITE_WASTE_API_URL
//
// To connect a real backend for a module:
//   1. Set the correct baseUrl or VITE_* env variable
//   2. Flip mock: false

export const API_CONFIG = {
  epi: {
    baseUrl: import.meta.env.VITE_EPI_API_URL ?? 'http://localhost:8000',
    endpoints: {
      detect: '/detect/',
    },
    mock: false,
  },
  walkway: {
    baseUrl: import.meta.env.VITE_WALKWAY_API_URL ?? 'http://localhost:8001',
    endpoints: {
      detect: '/detect/',
    },
    // Flip to false once the SAFEZONE-AI backend is running
    mock: true,
  },
  parking: {
    baseUrl: import.meta.env.VITE_PARKING_API_URL ?? 'http://localhost:8002',
    endpoints: {
      detect: '/detect/',
      detectTrack: '/detect-track/',
      stopTrack: '/track-stop/',
    },
    mock: false,
  },
  waste: {
    baseUrl: import.meta.env.VITE_WASTE_API_URL ?? 'http://localhost:5000',
    endpoints: {
      analyze: '/analyze',
      health: '/health',
    },
    // Flip to true to use mock data when bac_detection_docker is not running
    mock: false,
  },
  machineLane: {
    baseUrl: (import.meta.env.VITE_MACHINE_LANE_API_URL ?? import.meta.env.VITE_ZONES_DANGEREUSES_API_URL ?? 'http://localhost:8003').replace(/\/$/, ''),
    endpoints: {
      usePredefined: '/use_predefined/',
      ws: '/ws/',
    },
    mock: false,
  },
} as const;
