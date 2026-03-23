import React, { useRef, useState } from "react";

export type Zone = {
  id: string;
  name: string;
  color: string;
  points: { x: number; y: number }[];
};

interface ZoneManagerProps {
  zones: Zone[];
  onZonesChange: (zones: Zone[]) => void;
  width?: number;
  height?: number;
}

const COLORS = ["#FF0000", "#FFA500", "#FFFF00", "#00FF00", "#0000FF", "#800080"];

export const ZoneManager: React.FC<ZoneManagerProps> = ({ zones, onZonesChange, width = 640, height = 480 }) => {
  const [drawing, setDrawing] = useState(false);
  const [currentZone, setCurrentZone] = useState<Zone | null>(null);
  const svgRef = useRef<SVGSVGElement>(null);

  const handleSvgClick = (e: React.MouseEvent<SVGSVGElement, MouseEvent>) => {
    const rect = svgRef.current?.getBoundingClientRect();
    if (!rect) return;
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    if (!drawing) {
      // Start new zone
      setCurrentZone({
        id: Date.now().toString(),
        name: `Zone ${zones.length + 1}`,
        color: COLORS[zones.length % COLORS.length],
        points: [{ x, y }],
      });
      setDrawing(true);
    } else if (currentZone) {
      // Add point
      setCurrentZone({ ...currentZone, points: [...currentZone.points, { x, y }] });
    }
  };

  const handleFinishZone = () => {
    if (currentZone && currentZone.points.length > 2) {
      onZonesChange([...zones, currentZone]);
      setCurrentZone(null);
      setDrawing(false);
    }
  };

  const handleRemoveZone = (id: string) => {
    onZonesChange(zones.filter((z) => z.id !== id));
  };

  return (
    <div>
      <svg
        ref={svgRef}
        width={width}
        height={height}
        style={{ border: "1px solid #ccc", background: "#222" }}
        onClick={handleSvgClick}
      >
        {/* Existing zones */}
        {zones.map((zone) => (
          <polygon
            key={zone.id}
            points={zone.points.map((p) => `${p.x},${p.y}`).join(" ")}
            fill={zone.color + "55"}
            stroke={zone.color}
            strokeWidth={2}
          />
        ))}
        {/* Current drawing zone */}
        {currentZone && (
          <polyline
            points={currentZone.points.map((p) => `${p.x},${p.y}`).join(" ")}
            fill="none"
            stroke={currentZone.color}
            strokeWidth={2}
          />
        )}
      </svg>
      {drawing && (
        <button className="mt-2 px-2 py-1 bg-green-600 text-white rounded" onClick={handleFinishZone}>
          Terminer la zone
        </button>
      )}
      <div className="mt-2">
        <h4 className="font-bold text-sm mb-1">Zones dangereuses :</h4>
        <ul>
          {zones.map((zone) => (
            <li key={zone.id} className="flex items-center gap-2 text-xs">
              <span style={{ background: zone.color, width: 16, height: 16, display: "inline-block" }} />
              {zone.name}
              <button className="ml-2 text-red-500" onClick={() => handleRemoveZone(zone.id)}>
                Supprimer
              </button>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
};
