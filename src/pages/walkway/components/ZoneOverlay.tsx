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
        const centroidX = zone.points.reduce((s, p) => s + p.x, 0) / zone.points.length;
        const centroidY = zone.points.reduce((s, p) => s + p.y, 0) / zone.points.length;

        return (
          <g key={zone.id}>
            <polygon
              points={pointsStr}
              fill={alerted ? zone.alertColor : zone.color}
              stroke={alerted ? 'rgba(239,68,68,0.9)' : 'rgba(34,197,94,0.7)'}
              strokeWidth="0.4"
              strokeDasharray={alerted ? '2 1' : undefined}
            />
            <text
              x={centroidX}
              y={centroidY}
              textAnchor="middle"
              dominantBaseline="middle"
              fontSize="3.2"
              fontFamily="monospace"
              fill="rgba(255,255,255,0.9)"
              fontWeight="600"
            >
              {zone.label}
            </text>
          </g>
        );
      })}
    </svg>
  );
}
