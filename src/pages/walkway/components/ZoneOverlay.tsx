// src/components/ZoneOverlay.tsx
// SVG polygon overlay rendered on top of a video feed.
// Points are in percentage space (0–100) and scale with any video resolution.

import type { Zone } from '@/data/walkwayZones';

interface ZoneOverlayProps {
  zones: Zone[];
  /** IDs of zones currently in alert state (person detected) */
  alertedZoneIds: Set<string>;
}

export function ZoneOverlay({ zones, alertedZoneIds }: ZoneOverlayProps) {
  return (
    <svg
      viewBox="0 0 100 100"
      preserveAspectRatio="none"
      className="absolute inset-0 w-full h-full pointer-events-none"
    >
      {zones.map((zone) => {
        const alerted = alertedZoneIds.has(zone.id);
        const pointsStr = zone.points.map((p) => `${p.x},${p.y}`).join(' ');

        return (
          <g key={zone.id}>
            <polygon
              points={pointsStr}
              fill={alerted ? "rgba(239,68,68,0.12)" : "rgba(239,68,68,0.05)"}
              stroke={alerted ? "rgba(239,68,68,0.95)" : "rgba(239,68,68,0.82)"}
              strokeWidth="0.28"
              strokeDasharray={alerted ? "1.2 0.8" : undefined}
            />
          </g>
        );
      })}
    </svg>
  );
}
