import { useRef } from "react";
import { Camera, CameraOff, Upload } from "lucide-react";

interface PreloadedVideo {
  fileName: string;
  label: string;
}

interface VideoViewerProps {
  // State
  isActive: boolean;
  isAlerted?: boolean;
  isUploading?: boolean;
  statusLabel?: string;

  // Video content — provide ONE of these:
  videoRef?: React.RefObject<HTMLVideoElement | null>;
  frameImage?: string | null; // base64 image from backend

  // Upload
  onUpload?: (file: File) => void;
  preloadedVideos?: PreloadedVideo[];
  onLoadPreloaded?: (fileName: string, label: string) => void;

  // Controls
  onStart?: () => void;
  onStop?: () => void;
  startLabel?: string;
  stopLabel?: string;
  startDisabled?: boolean;

  // Extra toolbar buttons
  extraToolbar?: React.ReactNode;

  // Placeholder
  placeholderText?: string;
}

const VideoViewer = ({
  isActive,
  isAlerted = false,
  isUploading = false,
  statusLabel,
  videoRef,
  frameImage,
  onUpload,
  preloadedVideos = [],
  onLoadPreloaded,
  onStart,
  onStop,
  startLabel = "Démarrer",
  stopLabel = "Arrêter",
  startDisabled = false,
  extraToolbar,
  placeholderText = "Démarrez la caméra ou chargez une vidéo",
}: VideoViewerProps) => {
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (!f || !f.type.startsWith("video/")) return;
    onUpload?.(f);
  };

  const hasContent = frameImage || (videoRef?.current?.src && isActive);
  const status = statusLabel ?? (isActive ? "Live" : isUploading ? "Upload..." : "Offline");
  const dotColor = isActive
    ? isAlerted ? "bg-destructive animate-pulse-alert" : "bg-success"
    : "bg-muted-foreground";

  return (
    <div className={`flex flex-col rounded-xl overflow-hidden border-2 transition-colors flex-1 min-h-[350px] ${
      isAlerted ? "border-destructive animate-border-glow glow-danger" : isActive ? "border-primary/30" : "border-border"
    }`}>
      {/* Content area */}
      <div className="relative flex-1 bg-muted">
        {/* Frame image from backend (WebSocket) */}
        {frameImage && (
          <img src={frameImage} alt="Detection feed" className="w-full h-full object-contain" />
        )}

        {/* HTML video element */}
        {videoRef && (
          <video
            ref={videoRef}
            autoPlay
            playsInline
            muted
            controls={isActive}
            loop={isActive}
            className={`w-full h-full object-cover ${isActive && !frameImage ? "block" : "hidden"}`}
          />
        )}

        {/* Placeholder */}
        {!hasContent && !isUploading && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-3">
            <Camera size={40} className="text-muted-foreground/50" />
            <p className="text-muted-foreground font-mono text-sm text-center">{placeholderText}</p>
          </div>
        )}

        {/* Uploading spinner */}
        {isUploading && !hasContent && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-3">
            <div className="w-8 h-8 border-2 border-primary border-t-transparent rounded-full animate-spin" />
            <p className="text-muted-foreground font-mono text-sm">Upload en cours...</p>
          </div>
        )}

        {/* Scan overlay */}
        {isActive && !frameImage && (
          <div className="absolute inset-0 pointer-events-none">
            <div className="scan-line absolute inset-0" />
            <div className="absolute top-3 left-3 w-8 h-8 border-t-2 border-l-2 border-primary/60" />
            <div className="absolute top-3 right-3 w-8 h-8 border-t-2 border-r-2 border-primary/60" />
            <div className="absolute bottom-3 left-3 w-8 h-8 border-b-2 border-l-2 border-primary/60" />
            <div className="absolute bottom-3 right-3 w-8 h-8 border-b-2 border-r-2 border-primary/60" />
          </div>
        )}
      </div>

      {/* Toolbar */}
      <div className="flex items-center justify-between px-4 py-2.5 bg-card border-t border-border flex-shrink-0 flex-wrap gap-2">
        <div className="flex items-center gap-2">
          <div className={`w-2 h-2 rounded-full ${dotColor}`} />
          <span className="font-mono text-xs text-muted-foreground uppercase tracking-wider">{status}</span>
        </div>
        <div className="flex items-center gap-1.5">
          {onUpload && (
            <>
              <input ref={fileInputRef} type="file" accept="video/*" onChange={handleFileChange} className="hidden" />
              <button
                onClick={() => fileInputRef.current?.click()}
                disabled={isActive || isUploading}
                className="px-2.5 py-1.5 rounded-md bg-secondary text-secondary-foreground text-xs font-mono hover:bg-primary hover:text-primary-foreground transition-colors disabled:opacity-50"
              >
                <Upload size={12} className="inline mr-1" />Uploader
              </button>
            </>
          )}
          {preloadedVideos.map(({ fileName, label }) => (
            <button
              key={fileName}
              onClick={() => onLoadPreloaded?.(fileName, label)}
              disabled={isActive || isUploading}
              className="px-2.5 py-1.5 rounded-md bg-secondary text-secondary-foreground text-xs font-mono hover:bg-primary hover:text-primary-foreground transition-colors disabled:opacity-50"
            >
              {label}
            </button>
          ))}
          {extraToolbar}
          {(onStart || onStop) && (
            <>
              <div className="w-px h-5 bg-border mx-1" />
              {isActive ? (
                <button
                  onClick={onStop}
                  className="flex items-center gap-1.5 px-4 py-2 rounded-md text-sm font-mono font-semibold bg-destructive text-white hover:bg-destructive/90 transition-colors"
                >
                  <CameraOff size={14} /> {stopLabel}
                </button>
              ) : (
                <button
                  onClick={onStart}
                  disabled={startDisabled || isUploading}
                  className="flex items-center gap-1.5 px-4 py-2 rounded-md text-sm font-mono font-semibold bg-primary text-primary-foreground hover:bg-primary/90 transition-colors disabled:opacity-50"
                >
                  <Camera size={14} /> {startLabel}
                </button>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
};

export default VideoViewer;
