import React, { useCallback, useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { AlertTriangle, RotateCcw, Check } from "lucide-react";

interface LanePolygonDrawerProps {
  firstFrame: string;
  /** Normalized polygon [[x,y]...] already saved — shows read-only overlay when provided */
  savedPolygon?: number[][];
  onConfirm: (polygon: number[][]) => void;
}

interface Point {
  x: number;
  y: number;
}

const LanePolygonDrawer: React.FC<LanePolygonDrawerProps> = ({
  firstFrame,
  savedPolygon,
  onConfirm,
}) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const imgRef = useRef<HTMLImageElement | null>(null);
  const [points, setPoints] = useState<Point[]>([]);
  const [closed, setClosed] = useState(false);
  const [mouse, setMouse] = useState<Point | null>(null);

  // Load background image — also initialise saved polygon if provided
  useEffect(() => {
    const img = new Image();
    img.src = firstFrame.startsWith("data:") ? firstFrame : `data:image/jpeg;base64,${firstFrame}`;
    img.onload = () => {
      imgRef.current = img;

      if (savedPolygon && savedPolygon.length >= 3) {
        // Draw to fix canvas dimensions first
        redrawRaw(img, [], false, null);
        const canvas = canvasRef.current;
        if (canvas) {
          const pts = savedPolygon.map(([nx, ny]) => ({
            x: nx * canvas.width,
            y: ny * canvas.height,
          }));
          setPoints(pts);
          setClosed(true);
        }
      } else {
        redrawRaw(img, [], false, null);
      }
    };
  }, [firstFrame, savedPolygon]);

  // Redraw canvas whenever drawing state changes
  useEffect(() => {
    if (imgRef.current) redrawRaw(imgRef.current, points, closed, mouse);
  }, [points, closed, mouse]);

  const redrawRaw = (
    img: HTMLImageElement,
    pts: Point[],
    isClosed: boolean,
    cursor: Point | null
  ) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const maxW = canvas.offsetWidth || canvas.width;
    const scale = maxW / img.naturalWidth;
    canvas.width = img.naturalWidth * scale;
    canvas.height = img.naturalHeight * scale;

    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

    if (pts.length === 0) return;

    if (isClosed) {
      ctx.beginPath();
      ctx.moveTo(pts[0].x, pts[0].y);
      pts.forEach(p => ctx.lineTo(p.x, p.y));
      ctx.closePath();
      ctx.fillStyle = "rgba(37, 99, 235, 0.22)";
      ctx.fill();
    }

    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y);
    pts.forEach(p => ctx.lineTo(p.x, p.y));
    if (isClosed) ctx.closePath();
    ctx.strokeStyle = "#2563EB";
    ctx.lineWidth = 2;
    ctx.setLineDash([]);
    ctx.stroke();

    if (!isClosed && cursor && pts.length > 0) {
      const last = pts[pts.length - 1];
      ctx.beginPath();
      ctx.moveTo(last.x, last.y);
      ctx.lineTo(cursor.x, cursor.y);
      ctx.setLineDash([6, 4]);
      ctx.strokeStyle = "#60A5FA";
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.setLineDash([]);
    }

    pts.forEach((p, i) => {
      const isFirst = i === 0;
      ctx.beginPath();
      ctx.arc(p.x, p.y, isFirst ? 7 : 5, 0, Math.PI * 2);
      ctx.fillStyle = isFirst ? "#22c55e" : "#2563EB";
      ctx.fill();
      ctx.strokeStyle = "#fff";
      ctx.lineWidth = 1.5;
      ctx.stroke();
    });
  };

  const getCanvasPos = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    return {
      x: (e.clientX - rect.left) * (canvas.width / rect.width),
      y: (e.clientY - rect.top) * (canvas.height / rect.height),
    };
  };

  const handleClick = useCallback(
    (e: React.MouseEvent<HTMLCanvasElement>) => {
      if (closed || savedPolygon) return;
      const pos = getCanvasPos(e);

      if (points.length >= 3) {
        const dx = pos.x - points[0].x;
        const dy = pos.y - points[0].y;
        if (Math.sqrt(dx * dx + dy * dy) < 14) {
          setClosed(true);
          setMouse(null);
          return;
        }
      }

      setPoints(prev => [...prev, pos]);
    },
    [closed, points, savedPolygon]
  );

  const handleMouseMove = useCallback(
    (e: React.MouseEvent<HTMLCanvasElement>) => {
      if (closed || points.length === 0 || savedPolygon) return;
      setMouse(getCanvasPos(e));
    },
    [closed, points, savedPolygon]
  );

  const handleReset = () => {
    setPoints([]);
    setClosed(false);
    setMouse(null);
  };

  const handleClosePolygon = () => {
    if (points.length >= 3) {
      setClosed(true);
      setMouse(null);
    }
  };

  const handleConfirm = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const relative = points.map(p => [
      parseFloat((p.x / canvas.width).toFixed(4)),
      parseFloat((p.y / canvas.height).toFixed(4)),
    ]);
    onConfirm(relative);
  };

  const getHintText = () => {
    if (savedPolygon) return "Polygone enregistré — utilisez les boutons du panneau latéral pour le gérer.";
    if (closed) return "Polygone fermé — cliquez sur « Enregistrer » pour sauvegarder.";
    if (points.length === 0) return "Cliquez sur l'image pour placer les points du polygone.";
    if (points.length < 3) return `${points.length} point(s) — continuez à cliquer (minimum 3 points).`;
    return "Cliquez sur le premier point (vert) pour fermer le polygone.";
  };

  return (
    <div className="space-y-4">
      {/* Hint */}
      <div className="flex items-start gap-3 p-3 bg-muted/50 rounded-lg">
        <AlertTriangle className="h-4 w-4 text-amber-500 mt-0.5 flex-shrink-0" />
        <p className="text-sm text-muted-foreground">{getHintText()}</p>
      </div>

      {/* Canvas */}
      <div className="relative border rounded-lg overflow-hidden bg-black">
        <canvas
          ref={canvasRef}
          className={`w-full h-auto block ${
            savedPolygon || closed ? "cursor-default" : "cursor-crosshair"
          }`}
          onClick={handleClick}
          onMouseMove={handleMouseMove}
          onMouseLeave={() => setMouse(null)}
        />
      </div>

      {/* Status and actions — hidden when showing a saved (read-only) polygon */}
      {!savedPolygon && (
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            {points.length > 0 && (
              <Badge variant="secondary">
                {points.length} point{points.length > 1 ? "s" : ""}
              </Badge>
            )}
            {closed && (
              <Badge variant="default" className="bg-green-500">
                <Check className="h-3 w-3 mr-1" />
                Polygone fermé
              </Badge>
            )}
          </div>

          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={handleReset}
              disabled={points.length === 0}
            >
              <RotateCcw className="h-4 w-4 mr-2" />
              Effacer
            </Button>

            {points.length >= 3 && !closed && (
              <Button variant="outline" size="sm" onClick={handleClosePolygon}>
                Fermer le polygone
              </Button>
            )}

            {closed && (
              <Button onClick={handleConfirm}>
                <Check className="h-4 w-4 mr-2" />
                Enregistrer le polygone
              </Button>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

export default LanePolygonDrawer;
