import { useCallback, useEffect, useRef, useState } from "react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Check, Info, PenTool, Trash2 } from "lucide-react";
import type { SafeZonePoint } from "@/services/safeZoneService";

interface SafeZoneCanvasProps {
  previewUrl?: string;
  mode: "existing" | "file" | "webcam";
  value: SafeZonePoint[];
  onChange: (points: SafeZonePoint[]) => void;
}

export function SafeZoneCanvas({
  previewUrl,
  mode,
  value,
  onChange,
}: SafeZoneCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  const [isDrawing, setIsDrawing] = useState(false);
  const [tempPoints, setTempPoints] = useState<SafeZonePoint[]>([]);
  const [backgroundImage, setBackgroundImage] = useState<HTMLImageElement | null>(null);
  const [canvasSize, setCanvasSize] = useState({ width: 640, height: 360 });
  const [sourceSize, setSourceSize] = useState({ width: 640, height: 360 });

  useEffect(() => {
    if (!previewUrl || mode === "webcam") {
      setBackgroundImage(null);
      setSourceSize({ width: 640, height: 360 });
      return;
    }

    const video = document.createElement("video");
    video.crossOrigin = "anonymous";
    video.src = previewUrl;
    video.currentTime = 0.1;
    video.muted = true;

    video.onloadeddata = () => {
      const frameCanvas = document.createElement("canvas");
      frameCanvas.width = video.videoWidth || 640;
      frameCanvas.height = video.videoHeight || 360;
      const ctx = frameCanvas.getContext("2d");
      ctx?.drawImage(video, 0, 0);

      const img = new Image();
      img.crossOrigin = "anonymous";
      img.onload = () => {
        setBackgroundImage(img);
        setSourceSize({ width: img.width, height: img.height });
        const aspectRatio = img.width / img.height;
        const containerWidth = containerRef.current?.clientWidth || 640;
        const nextHeight = Math.min(containerWidth / aspectRatio, 400);
        setCanvasSize({ width: containerWidth, height: nextHeight });
      };
      img.src = frameCanvas.toDataURL("image/jpeg");
    };

    video.load();
  }, [mode, previewUrl]);

  const scalePointToCanvas = useCallback(
    (point: SafeZonePoint): SafeZonePoint => ({
      x: point.x * (canvasSize.width / sourceSize.width),
      y: point.y * (canvasSize.height / sourceSize.height),
    }),
    [canvasSize.height, canvasSize.width, sourceSize.height, sourceSize.width],
  );

  const drawCanvas = useCallback(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;

    ctx.clearRect(0, 0, canvas.width, canvas.height);

    if (backgroundImage) {
      ctx.drawImage(backgroundImage, 0, 0, canvas.width, canvas.height);
    } else {
      const gradient = ctx.createLinearGradient(0, 0, canvas.width, canvas.height);
      gradient.addColorStop(0, "#1e293b");
      gradient.addColorStop(1, "#0f172a");
      ctx.fillStyle = gradient;
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      ctx.strokeStyle = "rgba(59, 130, 246, 0.12)";
      ctx.lineWidth = 1;
      for (let x = 0; x < canvas.width; x += 40) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, canvas.height);
        ctx.stroke();
      }
      for (let y = 0; y < canvas.height; y += 40) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(canvas.width, y);
        ctx.stroke();
      }
    }

    const storedPoints = isDrawing ? tempPoints : value;
    const pointsToDraw = storedPoints.map(scalePointToCanvas);

    if (pointsToDraw.length > 0) {
      ctx.beginPath();
      ctx.moveTo(pointsToDraw[0].x, pointsToDraw[0].y);
      pointsToDraw.forEach((point) => {
        ctx.lineTo(point.x, point.y);
      });

      if (!isDrawing && pointsToDraw.length >= 3) {
        ctx.closePath();
      }

      ctx.fillStyle = "rgba(239, 68, 68, 0.28)";
      ctx.fill();

      ctx.strokeStyle = "#ef4444";
      ctx.lineWidth = 3;
      ctx.stroke();

      pointsToDraw.forEach((point, index) => {
        ctx.beginPath();
        ctx.arc(point.x, point.y, 7, 0, Math.PI * 2);
        ctx.fillStyle = index === 0 ? "#3b82f6" : "#ef4444";
        ctx.fill();
        ctx.strokeStyle = "#ffffff";
        ctx.lineWidth = 2;
        ctx.stroke();

        ctx.fillStyle = "#ffffff";
        ctx.font = "bold 10px sans-serif";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText((index + 1).toString(), point.x, point.y);
      });
    }

    if (isDrawing) {
      ctx.fillStyle = "rgba(0, 0, 0, 0.7)";
      ctx.fillRect(12, 12, 285, 54);
      ctx.fillStyle = "#ffffff";
      ctx.font = "14px sans-serif";
      ctx.textAlign = "left";
      ctx.fillText("Cliquez pour ajouter des points", 22, 33);
      ctx.fillText(`Points: ${tempPoints.length} (minimum 3)`, 22, 53);
    }
  }, [backgroundImage, canvasSize.height, canvasSize.width, isDrawing, scalePointToCanvas, tempPoints, value]);

  useEffect(() => {
    drawCanvas();
  }, [drawCanvas]);

  const handleCanvasClick = (event: React.MouseEvent<HTMLCanvasElement>) => {
    if (!isDrawing) return;

    const canvas = canvasRef.current;
    if (!canvas) return;

    const rect = canvas.getBoundingClientRect();
    const canvasX = (event.clientX - rect.left) * (canvas.width / rect.width);
    const canvasY = (event.clientY - rect.top) * (canvas.height / rect.height);

    const x = canvasX * (sourceSize.width / canvas.width);
    const y = canvasY * (sourceSize.height / canvas.height);

    setTempPoints((previous) => [...previous, { x, y }]);
  };

  const startDrawing = () => {
    setIsDrawing(true);
    setTempPoints([]);
    onChange([]);
  };

  const confirmZone = () => {
    if (tempPoints.length >= 3) {
      onChange(tempPoints);
      setIsDrawing(false);
      setTempPoints([]);
    }
  };

  const cancelDrawing = () => {
    setIsDrawing(false);
    setTempPoints([]);
  };

  return (
    <div className="space-y-4">
      <Alert className="bg-primary/10 border-primary/20">
        <Info className="w-4 h-4 text-primary" />
        <AlertDescription className="text-sm text-muted-foreground">
          Dessinez la zone interdite sur le canvas puis cliquez sur Valider.
        </AlertDescription>
      </Alert>

      <div
        ref={containerRef}
        className="relative rounded-lg overflow-hidden border border-border/50"
      >
        <canvas
          ref={canvasRef}
          width={canvasSize.width}
          height={canvasSize.height}
          onClick={handleCanvasClick}
          className={`w-full h-auto ${isDrawing ? "cursor-crosshair" : "cursor-default"}`}
        />
      </div>

      <div className="flex gap-2">
        {!isDrawing ? (
          <>
            <Button
              type="button"
              onClick={startDrawing}
              className="flex-1"
              variant={value.length > 0 ? "outline" : "default"}
            >
              <PenTool className="w-4 h-4 mr-2" />
              {value.length > 0 ? "Redessiner la zone" : "Dessiner la zone"}
            </Button>
            {value.length > 0 && (
              <Button type="button" variant="destructive" size="icon" onClick={() => onChange([])}>
                <Trash2 className="w-4 h-4" />
              </Button>
            )}
          </>
        ) : (
          <>
            <Button
              type="button"
              onClick={confirmZone}
              disabled={tempPoints.length < 3}
              className="flex-1"
            >
              <Check className="w-4 h-4 mr-2" />
              Valider ({tempPoints.length} pts)
            </Button>
            <Button type="button" variant="outline" onClick={cancelDrawing}>
              Annuler
            </Button>
          </>
        )}
      </div>

      {value.length >= 3 && !isDrawing && (
        <div className="p-3 rounded-lg bg-green-500/10 border border-green-500/20">
          <p className="text-sm text-green-700 flex items-center gap-2">
            <Check className="w-4 h-4" />
            Zone interdite validée avec {value.length} points
          </p>
        </div>
      )}
    </div>
  );
}
