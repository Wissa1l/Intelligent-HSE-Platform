import { useState, useRef, useCallback, useEffect } from "react";
import { Upload, X, Camera, AlertCircle, Download, Copy, Cpu, Trash2, Volume2 } from "lucide-react";
import { analyzeWasteVideo, type WasteAnalysisResult, type WasteAnalysisResponse } from "@/services/wasteService";
import { listVideos, type BlobVideo } from "@/services/videoBlobService";

const TRUCKS = [
  { id: "truck-001", label: "Truck 001" },
  { id: "truck-002", label: "Truck 002" },
  { id: "truck-003", label: "Truck 003" },
];

const RESULT_GROUPS: { label: string; keys: { key: keyof WasteAnalysisResult; label: string }[] }[] = [
  { label: "Par taille", keys: [{ key: "small_bacs", label: "Petits bacs" }, { key: "large_bacs", label: "Grands bacs" }] },
  { label: "Par matériau", keys: [{ key: "plastic_bacs", label: "Plastique" }, { key: "metal_bacs", label: "Métal" }] },
  { label: "Par état", keys: [{ key: "empty_bacs", label: "Vides" }, { key: "full_bacs", label: "Pleins" }, { key: "broken_bacs", label: "Endommagés" }] },
  { label: "Événements", keys: [{ key: "emptying_events", label: "Vidages détectés" }, { key: "simultaneous_emptying", label: "Vidages simultanés" }, { key: "refill_events", label: "Remplissages" }] },
];

const WasteCollection = () => {
  const [selectedTruck, setSelectedTruck] = useState("truck-001");
  const [selectedDate, setSelectedDate] = useState(() => new Date().toISOString().split("T")[0]);
  const [blobVideos, setBlobVideos] = useState<BlobVideo[]>([]);
  const [selectedVideo, setSelectedVideo] = useState<string>("");
  const [muted, setMuted] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [videoPreviewUrl, setVideoPreviewUrl] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [progress, setProgress] = useState(0);
  const [result, setResult] = useState<WasteAnalysisResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const progressTimer = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => { listVideos("waste").then(setBlobVideos).catch(() => {}); }, []);

  const resetState = () => { if (videoPreviewUrl) URL.revokeObjectURL(videoPreviewUrl); setFile(null); setVideoPreviewUrl(null); setResult(null); setError(null); setProgress(0); };
  const handleFile = (f: File) => {
    if (!f.type.startsWith("video/")) { setError("Format invalide"); return; }
    if (f.size > 500 * 1024 * 1024) { setError("Max 500 MB"); return; }
    if (videoPreviewUrl) URL.revokeObjectURL(videoPreviewUrl);
    setFile(f); setVideoPreviewUrl(URL.createObjectURL(f)); setResult(null); setError(null);
  };
  const handleDrop = useCallback((e: React.DragEvent) => { e.preventDefault(); setIsDragging(false); const f = e.dataTransfer.files[0]; if (f) handleFile(f); }, [videoPreviewUrl]);
  const handleUpload = (e: React.ChangeEvent<HTMLInputElement>) => { const f = e.target.files?.[0]; if (f) handleFile(f); e.target.value = ""; };
  const analyze = async () => {
    if (!file) return; setIsAnalyzing(true); setError(null); setResult(null); setProgress(0);
    progressTimer.current = setInterval(() => { setProgress(p => { if (p >= 90) { clearInterval(progressTimer.current!); return 90; } return p + Math.random() * 7; }); }, 800);
    try { const r = await analyzeWasteVideo(file); if (progressTimer.current) clearInterval(progressTimer.current); setProgress(100); setResult(r); }
    catch (e) { if (progressTimer.current) clearInterval(progressTimer.current); setError(e instanceof Error ? e.message : "Erreur"); }
    finally { setIsAnalyzing(false); }
  };
  const copyResults = () => { if (result) navigator.clipboard.writeText(JSON.stringify(result.results.summary, null, 2)); };
  const downloadResults = () => { if (!result) return; const b = new Blob([JSON.stringify(result.results.summary, null, 2)], { type: "application/json" }); const u = URL.createObjectURL(b); const a = document.createElement("a"); a.href = u; a.download = `analyse_${result.session_id}.json`; a.click(); URL.revokeObjectURL(u); };

  const summary = result?.results.summary;
  const statusClass = result ? "live" : isAnalyzing ? "live" : "waiting";
  const statusText = result ? "TERMINÉ" : isAnalyzing ? "ANALYSE" : "EN ATTENTE";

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
                <span className={`dot ${result ? "green" : "offline"}`} />
                {TRUCKS.find(t => t.id === selectedTruck)?.label ?? "Truck"} — Collecte
              </div>
            </div>
            <div className="video-toolbar-right">
              <div className={`status-tag ${statusClass}`}>
                <span className="dot" />
                {statusText}
              </div>
            </div>
          </div>
          <div
            className="video-container"
            onDragOver={e => { e.preventDefault(); setIsDragging(true); }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={handleDrop}
            style={isDragging ? { borderColor: "var(--accent)" } : undefined}
          >
            <div className="noise" />
            {videoPreviewUrl ? (
              <video src={videoPreviewUrl} controls style={{ width: "100%", height: "100%", objectFit: "contain" }} />
            ) : (
              <div className="video-placeholder" onClick={() => fileInputRef.current?.click()} style={{ cursor: "pointer" }}>
                <div className="cam-icon">
                  <Camera size={24} />
                </div>
                <p>Glissez une vidéo ici ou cliquez pour parcourir</p>
              </div>
            )}
            <input ref={fileInputRef} type="file" accept="video/*" onChange={handleUpload} hidden />
            {isAnalyzing && (
              <div style={{ position: "absolute", inset: 0, background: "rgba(250,248,245,0.85)", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 16 }}>
                <div style={{ width: 280 }}>
                  <div style={{ display: "flex", justifyContent: "space-between", fontFamily: "var(--mono)", fontSize: 11, color: "var(--text-muted)", marginBottom: 8 }}>
                    <span>Détection YOLO + IA</span><span>{Math.round(progress)}%</span>
                  </div>
                  <div className="occ-track"><div className="occ-fill" style={{ width: `${progress}%` }} /></div>
                </div>
              </div>
            )}
          </div>
          <div className="video-footer">
            <div className="video-footer-left">
              {file && !isAnalyzing && !result && (
                <button className="btn btn-primary" onClick={analyze}>
                  <Cpu size={14} /> Analyser
                </button>
              )}
              {(file || result) && !isAnalyzing && (
                <button className="btn btn-outline btn-sm" onClick={resetState}>
                  <X size={14} /> Réinitialiser
                </button>
              )}
              {summary && (
                <>
                  <button className="btn btn-outline btn-sm" onClick={copyResults}><Copy size={14} /> Copier</button>
                  <button className="btn btn-outline btn-sm" onClick={downloadResults}><Download size={14} /> JSON</button>
                </>
              )}
            </div>
            <div className="video-footer-right">
              {!file && !result && !isAnalyzing && <span style={{ fontSize: 12, color: "var(--text-muted)" }}>Sélectionnez une vidéo</span>}
            </div>
          </div>
        </div>
        {error && (
          <div style={{ display: "flex", alignItems: "center", gap: 8, padding: "10px 14px", background: "var(--red-bg)", borderRadius: "var(--radius-sm)", border: "1px solid var(--red-border)", marginTop: 8 }}>
            <AlertCircle size={14} style={{ color: "var(--red)" }} />
            <span style={{ fontFamily: "var(--mono)", fontSize: 12, color: "var(--red)" }}>{error}</span>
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
          <select className="select-input" value={selectedVideo} onChange={e => {
            const url = e.target.value;
            setSelectedVideo(url);
            if (url) {
              resetState();
              const name = blobVideos.find(v => v.url === url)?.name ?? "Vidéo";
              fetch(url).then(r => r.blob()).then(b => {
                const f = new File([b], name, { type: "video/mp4" });
                handleFile(f);
              }).catch(() => setError("Erreur de chargement"));
            }
          }}>
            <option value="">Choisir une vidéo...</option>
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
            <div className="stat-card green"><div className="val">{summary?.total_bacs ?? 0}</div><div className="label">Bacs détectés</div></div>
            <div className="stat-card amber"><div className="val">{summary ? Object.values(summary).filter(v => typeof v === "number").reduce((a, b) => a + (b as number), 0) - (summary.total_bacs ?? 0) : 0}</div><div className="label">Classifiés</div></div>
          </div>
        </div>
        <div className="panel-section">
          <div className="frames-row"><span className="f-label">Progression</span><span className="f-val">{Math.round(progress)}%</span></div>
        </div>
        <div className="panel-section">
          <div className="panel-label">Configuration</div>
          <div className="config-row" style={{ marginBottom: 8 }}>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" width="16" height="16"><rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg>
            <span>Date</span>
            <span className="config-val">{selectedDate}</span>
          </div>
          <div className="config-row">
            <Trash2 size={16} />
            <span>Camion</span>
            <span className="config-val">{TRUCKS.find(t => t.id === selectedTruck)?.label}</span>
          </div>
        </div>
        {summary ? (
          <>
            <div className="panel-section">
              <div className="panel-label">Résultats</div>
              {RESULT_GROUPS.map(group => (
                <div key={group.label} style={{ marginBottom: 12 }}>
                  <div style={{ fontFamily: "var(--mono)", fontSize: 10, fontWeight: 600, letterSpacing: "0.8px", color: "var(--text-muted)", textTransform: "uppercase", marginBottom: 6 }}>{group.label}</div>
                  <div className="item-list">
                    {group.keys.map(({ key, label }) => (
                      <div key={key} className="item-row">
                        <span className="item-row-name">{label}</span>
                        <span style={{ fontFamily: "var(--mono)", fontWeight: 700 }}>{summary[key]}</span>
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
