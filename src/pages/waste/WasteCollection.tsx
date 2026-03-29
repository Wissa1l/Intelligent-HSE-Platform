import { useState, useRef, useCallback, useEffect } from "react";
import { Camera, AlertCircle, Download, Copy, Trash2, Volume2, Square, Loader2, CheckCircle } from "lucide-react";
import { loadUrlWaste, createWasteWebSocket, type WasteAnalysisResult } from "@/services/wasteService";
import { listVideos, type BlobVideo } from "@/services/videoBlobService";

const TRUCKS = [
  { id: "truck-001", label: "Camion 01" },
  { id: "truck-002", label: "Camion 02" },
  { id: "truck-003", label: "Camion 03" },
];

const RESULT_GROUPS: { label: string; keys: { key: keyof WasteAnalysisResult; label: string }[] }[] = [
  { label: "Par taille", keys: [{ key: "small_bacs", label: "Petits bacs" }, { key: "large_bacs", label: "Grands bacs" }] },
  { label: "Par matériau", keys: [{ key: "plastic_bacs", label: "Plastique" }, { key: "metal_bacs", label: "Métal" }] },
  { label: "Par état", keys: [{ key: "empty_bacs", label: "Vides" }, { key: "full_bacs", label: "Pleins" }, { key: "broken_bacs", label: "Endommagés" }] },
  { label: "Événements", keys: [{ key: "emptying_events", label: "Vidages détectés" }, { key: "simultaneous_emptying", label: "Vidages simultanés" }, { key: "refill_events", label: "Remplissages" }] },
];

const WasteCollection = () => {
  const [selectedTruck, setSelectedTruck] = useState("truck-001");
  const [blobVideos, setBlobVideos] = useState<BlobVideo[]>([]);
  const [selectedVideo, setSelectedVideo] = useState<string>("");
  const [muted, setMuted] = useState(false);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [isCompleted, setIsCompleted] = useState(false);
  const [summary, setSummary] = useState<WasteAnalysisResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [videoUrl, setVideoUrl] = useState<string | null>(null);
  const [videoEnded, setVideoEnded] = useState(false);
  const pendingSummaryRef = useRef<WasteAnalysisResult | null>(null);
  const wsRef = useRef<WebSocket | null>(null);

  useEffect(() => { listVideos("waste").then(setBlobVideos).catch(() => {}); }, []);
  useEffect(() => () => { wsRef.current?.close(); }, []);

  const startAnalysis = useCallback(async (blobUrl: string) => {
    setIsLoading(true);
    setError(null);
    setSummary(null);
    setIsCompleted(false);
    setIsAnalyzing(false);
    setVideoUrl(blobUrl);
    setVideoEnded(false);
    pendingSummaryRef.current = null;

    try {
      const info = await loadUrlWaste(blobUrl);
      setIsAnalyzing(true);
      setIsLoading(false);

      const ws = createWasteWebSocket(
        info.video_id,
        (data) => {
          const s = data.summary as WasteAnalysisResult;
          pendingSummaryRef.current = s;
          // Only show results immediately if video already ended
          setVideoEnded(prev => {
            if (prev) {
              setSummary(s);
              setIsCompleted(true);
              setIsAnalyzing(false);
            }
            return prev;
          });
        },
        () => { setError("Erreur WebSocket"); setIsAnalyzing(false); setIsLoading(false); },
        () => {
          setIsAnalyzing(prev => {
            if (prev) setError("Connexion fermée avant la fin de l'analyse");
            return false;
          });
        },
      );
      wsRef.current = ws;
    } catch (e: any) {
      setError(e.message || "Erreur");
      setIsLoading(false);
      setIsAnalyzing(false);
    }
  }, []);

  const handleVideoSelect = useCallback((url: string) => {
    setSelectedVideo(url);
    if (url) {
      wsRef.current?.close();
      startAnalysis(url);
    }
  }, [startAnalysis]);

  const handleReset = useCallback(() => {
    wsRef.current?.close();
    wsRef.current = null;
    setIsAnalyzing(false);
    setIsLoading(false);
    setIsCompleted(false);
    setSummary(null);
    setSelectedVideo("");
    setVideoUrl(null);
    setVideoEnded(false);
    pendingSummaryRef.current = null;
    setError(null);
  }, []);

  const copyResults = () => { if (summary) navigator.clipboard.writeText(JSON.stringify(summary, null, 2)); };
  const downloadResults = () => {
    if (!summary) return;
    const b = new Blob([JSON.stringify(summary, null, 2)], { type: "application/json" });
    const u = URL.createObjectURL(b);
    const a = document.createElement("a");
    a.href = u;
    a.download = `analyse_waste.json`;
    a.click();
    URL.revokeObjectURL(u);
  };

  const isActive = isLoading || isAnalyzing || isCompleted;
  const statusClass = isCompleted ? "live" : isAnalyzing ? "live" : isLoading ? "waiting" : "offline";
  const statusText = isCompleted ? "TERMINÉ" : isAnalyzing ? "ANALYSE" : isLoading ? "CHARGEMENT" : "EN ATTENTE";
  const selectedInfo = blobVideos.find(v => v.url === selectedVideo);

  return (
    <>
      <div className="main">
        <div className="main-header">
          <div className="main-title">
            <h1>Collecte des Déchets</h1>
            <p>Analyse IA — détection et classification des bacs par vidéo</p>
          </div>
        </div>
        <div className="video-wrap">
          <div className="video-toolbar">
            <div className="video-toolbar-left">
              <div className="cam-badge">
                <span className={`dot ${isCompleted ? "green" : isActive ? "green" : "offline"}`} />
                CD — {selectedInfo?.name ?? TRUCKS.find(t => t.id === selectedTruck)?.label ?? "Collecte"}
              </div>
            </div>
            <div className="video-toolbar-right">
              <div className={`status-tag ${statusClass}`}>
                <span className="dot" />
                {statusText}
              </div>
            </div>
          </div>
          <div className="video-container">
            <div className="noise" />
            {/* Video player — shows the actual blob video */}
            {videoUrl ? (
              <>
                <video
                  src={videoUrl}
                  autoPlay
                  muted={muted}
                  crossOrigin="anonymous"
                  style={{ width: "100%", height: "100%", objectFit: "contain" }}
                  onEnded={() => {
                    setVideoEnded(true);
                    // If analysis already finished, show results now
                    if (pendingSummaryRef.current) {
                      setSummary(pendingSummaryRef.current);
                      setIsCompleted(true);
                      setIsAnalyzing(false);
                    }
                  }}
                />
                {/* Analyzing overlay */}
                {isAnalyzing && (
                  <div style={{ position: "absolute", bottom: 12, left: 12, display: "flex", alignItems: "center", gap: 8, background: "rgba(0,0,0,0.7)", borderRadius: 8, padding: "6px 12px" }}>
                    <Loader2 size={14} style={{ animation: "spin 1s linear infinite", color: "#fff" }} />
                    <span style={{ fontSize: 12, color: "#fff", fontWeight: 500 }}>Analyse IA en cours...</span>
                  </div>
                )}
                {/* Completed badge */}
                {isCompleted && (
                  <div style={{ position: "absolute", top: 12, right: 12 }}>
                    <span className="badge-pill safe" style={{ display: "flex", alignItems: "center", gap: 4 }}><CheckCircle size={12} /> Terminée</span>
                  </div>
                )}
              </>
            ) : isLoading ? (
              <div className="video-placeholder">
                <Loader2 size={32} style={{ animation: "spin 1s linear infinite" }} />
                <p>Chargement de la vidéo...</p>
              </div>
            ) : (
              <div className="video-placeholder">
                <div className="cam-icon"><Camera size={24} /></div>
                <p>Sélectionnez une vidéo pour commencer</p>
              </div>
            )}
          </div>
          <div className="video-footer">
            <div className="video-footer-left">
              {isActive && (
                <button className="btn btn-primary" onClick={handleReset}><Square size={14} /> Arrêter</button>
              )}
              {summary && (
                <>
                  <button className="btn btn-outline btn-sm" onClick={copyResults}><Copy size={14} /> Copier</button>
                  <button className="btn btn-outline btn-sm" onClick={downloadResults}><Download size={14} /> JSON</button>
                </>
              )}
            </div>
            <div className="video-footer-right">
              {!isActive && <span style={{ fontSize: 12, color: "var(--text-muted)" }}>Sélectionnez une vidéo</span>}
            </div>
          </div>
        </div>
        {error && (
          <div style={{ display: "flex", alignItems: "center", gap: 8, padding: "10px 14px", background: "var(--red-bg)", borderRadius: "var(--radius-sm)", border: "1px solid var(--red-border)", marginTop: 8 }}>
            <AlertCircle size={14} style={{ color: "var(--red)" }} />
            <span style={{ fontFamily: "var(--font)", fontSize: 12, color: "var(--red)" }}>{error}</span>
          </div>
        )}
      </div>

      <div className="panel">
        <div className="panel-section">
          <div className="sound-row">
            <div className="sound-row-left"><Volume2 size={16} /><span>Son actif</span></div>
            <button className="toggle-btn" onClick={() => setMuted(m => !m)}>{muted ? "Activer" : "Couper"}</button>
          </div>
        </div>
        <div className="panel-section">
          <div className="panel-label">Source vidéo</div>
          <select className="select-input" value={selectedVideo} onChange={e => handleVideoSelect(e.target.value)}>
            <option value="">{isLoading ? "Chargement..." : "Choisir une vidéo..."}</option>
            {blobVideos.map(v => <option key={v.url} value={v.url}>{v.name}</option>)}
          </select>
        </div>
        <div className="panel-section">
          <div className="panel-label">Camion</div>
          <select className="select-input" value={selectedTruck} onChange={e => setSelectedTruck(e.target.value)}>
            {TRUCKS.map(t => <option key={t.id} value={t.id}>{t.label}</option>)}
          </select>
        </div>
        <div className="panel-section">
          <div className="panel-label">Statistiques</div>
          <div className="stats-row">
            <div className="stat-card green">
              <div className="val">{summary?.total_bacs ?? 0}</div>
              <div className="label">Bacs détectés</div>
            </div>
            <div className="stat-card amber">
              <div className="val">{summary?.emptying_events ?? 0}</div>
              <div className="label">Vidages</div>
            </div>
          </div>
        </div>
        <div className="panel-section">
          <div className="frames-row"><span className="f-label">Statut</span><span className="f-val">{isCompleted ? "Terminé" : isAnalyzing ? "En cours..." : "—"}</span></div>
        </div>
        {summary ? (
          <>
            <div className="panel-section">
              <div className="panel-label">Résultats</div>
              {RESULT_GROUPS.map(group => (
                <div key={group.label} style={{ marginBottom: 12 }}>
                  <div style={{ fontFamily: "var(--font)", fontSize: 10, fontWeight: 600, letterSpacing: "0.8px", color: "var(--text-muted)", textTransform: "uppercase", marginBottom: 6 }}>{group.label}</div>
                  <div className="item-list">
                    {group.keys.map(({ key, label }) => (
                      <div key={key} className="item-row">
                        <span className="item-row-name">{label}</span>
                        <span style={{ fontFamily: "var(--font)", fontWeight: 700 }}>{summary[key]}</span>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
            {summary.notes && (
              <div className="panel-section">
                <div className="panel-label">Notes</div>
                <p style={{ fontSize: 12 }}>{summary.notes}</p>
              </div>
            )}
          </>
        ) : (
          <div className="panel-section">
            <div className="panel-label">Résultats</div>
            <div className="empty-state">
              <div className="empty-icon"><Trash2 size={22} /></div>
              <p>Les statistiques des bacs</p>
              <p className="sub">apparaîtront ici après l'analyse</p>
            </div>
          </div>
        )}
      </div>
    </>
  );
};

export default WasteCollection;
