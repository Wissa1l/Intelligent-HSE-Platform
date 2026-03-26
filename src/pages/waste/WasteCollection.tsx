import { useState, useRef, useCallback } from "react";
import { Upload, X, Trash2, AlertCircle, CheckCircle2, Download, Copy, FileVideo, Cpu } from "lucide-react";
import { analyzeWasteVideo, type WasteAnalysisResult, type WasteAnalysisResponse } from "@/services/wasteService";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import { Table, TableBody, TableCell, TableRow } from "@/components/ui/table";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

const TRUCKS = [
  { id: "truck-001", label: "Truck 001" },
  { id: "truck-002", label: "Truck 002" },
  { id: "truck-003", label: "Truck 003" },
  { id: "truck-004", label: "Truck 004" },
  { id: "truck-005", label: "Truck 005" },
];

// Grouped result structure for the table
const RESULT_GROUPS: { label: string; keys: { key: keyof WasteAnalysisResult; label: string }[] }[] = [
  {
    label: "Par taille",
    keys: [
      { key: "small_bacs", label: "Petits bacs" },
      { key: "large_bacs", label: "Grands bacs" },
    ],
  },
  {
    label: "Par matériau",
    keys: [
      { key: "plastic_bacs", label: "Plastique" },
      { key: "metal_bacs", label: "Métal" },
    ],
  },
  {
    label: "Par état",
    keys: [
      { key: "empty_bacs", label: "Vides" },
      { key: "full_bacs", label: "Pleins" },
      { key: "broken_bacs", label: "Endommagés" },
    ],
  },
  {
    label: "Événements",
    keys: [
      { key: "emptying_events", label: "Vidages détectés" },
      { key: "simultaneous_emptying", label: "Vidages simultanés" },
      { key: "refill_events", label: "Remplissages" },
    ],
  },
];

const WasteCollection = () => {
  const [selectedTruck, setSelectedTruck] = useState("truck-001");
  const [selectedDate, setSelectedDate] = useState(() => new Date().toISOString().split("T")[0]);
  const [file, setFile] = useState<File | null>(null);
  const [videoPreviewUrl, setVideoPreviewUrl] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [progress, setProgress] = useState(0);
  const [result, setResult] = useState<WasteAnalysisResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const progressTimer = useRef<ReturnType<typeof setInterval> | null>(null);

  const resetState = () => {
    if (videoPreviewUrl) URL.revokeObjectURL(videoPreviewUrl);
    setFile(null); setVideoPreviewUrl(null); setResult(null); setError(null); setProgress(0);
  };
  const handleFile = (f: File) => {
    if (!f.type.startsWith("video/")) { setError("Format invalide — vidéo uniquement"); return; }
    if (f.size > 500 * 1024 * 1024) { setError("Max 500 MB"); return; }
    if (videoPreviewUrl) URL.revokeObjectURL(videoPreviewUrl);
    setFile(f); setVideoPreviewUrl(URL.createObjectURL(f)); setResult(null); setError(null);
  };
  const handleDrop = useCallback((e: React.DragEvent) => { e.preventDefault(); setIsDragging(false); const f = e.dataTransfer.files[0]; if (f) handleFile(f); }, [videoPreviewUrl]);
  const analyze = async () => {
    if (!file) return; setIsAnalyzing(true); setError(null); setResult(null); setProgress(0);
    progressTimer.current = setInterval(() => { setProgress((p) => { if (p >= 90) { clearInterval(progressTimer.current!); return 90; } return p + Math.random() * 7; }); }, 800);
    try { const r = await analyzeWasteVideo(file); if (progressTimer.current) clearInterval(progressTimer.current); setProgress(100); setResult(r); }
    catch (e) { if (progressTimer.current) clearInterval(progressTimer.current); setError(e instanceof Error ? e.message : "Erreur"); }
    finally { setIsAnalyzing(false); }
  };
  const copyResults = () => { if (result) navigator.clipboard.writeText(JSON.stringify(result.results.summary, null, 2)); };
  const downloadResults = () => {
    if (!result) return;
    const b = new Blob([JSON.stringify(result.results.summary, null, 2)], { type: "application/json" });
    const u = URL.createObjectURL(b); const a = document.createElement("a"); a.href = u; a.download = `analyse_${result.session_id}.json`; a.click(); URL.revokeObjectURL(u);
  };

  const summary = result?.results.summary;

  return (
    <div className="p-6 space-y-4 h-full flex flex-col">
      {/* ── Header ── */}
      <div className="flex items-center justify-between gap-3 flex-shrink-0 flex-wrap">
        <div className="flex items-center gap-4">
          <div>
            <h1 className="text-2xl font-bold tracking-tight">Collecte des Déchets</h1>
            <p className="text-sm text-muted-foreground font-mono">Analyse IA — détection et classification des bacs par vidéo</p>
          </div>
          {result && <Badge className="bg-success text-white border-0 font-mono text-xs">Terminé</Badge>}
          {isAnalyzing && <Badge variant="secondary" className="font-mono text-xs animate-pulse">Analyse…</Badge>}
        </div>
        <div className="flex items-center gap-2">
          {summary && (
            <>
              <button onClick={copyResults} className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-md bg-secondary text-secondary-foreground text-xs font-mono hover:bg-primary hover:text-primary-foreground transition-colors"><Copy size={12} /> Copier</button>
              <button onClick={downloadResults} className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-md bg-secondary text-secondary-foreground text-xs font-mono hover:bg-primary hover:text-primary-foreground transition-colors"><Download size={12} /> JSON</button>
            </>
          )}
        </div>
      </div>

      {/* ── Main grid ── */}
      <div className="flex-1 grid grid-cols-1 xl:grid-cols-[1fr_340px] gap-4 min-h-0">
        {/* ── Left: video ── */}
        <div className="flex flex-col gap-3 min-h-0">
          {/* Video card */}
          <div className={`flex-1 flex flex-col rounded-xl overflow-hidden border-2 transition-colors min-h-[400px] ${
            result ? "border-success/30" : isAnalyzing ? "border-primary/30" : isDragging ? "border-primary glow-primary" : file ? "border-border" : "border-border border-dashed"
          }`}
            onDragOver={(e) => { e.preventDefault(); setIsDragging(true); }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={handleDrop}
          >
            <div className="relative flex-1 bg-muted">
              {videoPreviewUrl ? (
                <video src={videoPreviewUrl} controls className="w-full h-full object-contain bg-muted" />
              ) : (
                <div className="absolute inset-0 flex flex-col items-center justify-center gap-4 cursor-pointer" onClick={() => fileInputRef.current?.click()}>
                  <div className="flex items-center gap-6">
                    <FileVideo size={40} className="text-muted-foreground/40" />
                    <span className="text-muted-foreground/40 font-mono text-lg">ou</span>
                    <Upload size={40} className="text-muted-foreground/40" />
                  </div>
                  <p className="text-muted-foreground font-mono text-sm">Glissez une vidéo ici ou cliquez pour parcourir</p>
                  <p className="font-mono text-xs text-muted-foreground/60">MP4, AVI, MOV, MKV — max 500 MB</p>
                </div>
              )}
              <input ref={fileInputRef} type="file" accept="video/*" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) handleFile(f); }} />
              {isAnalyzing && (
                <div className="absolute inset-0 bg-background/80 flex flex-col items-center justify-center gap-4">
                  <div className="w-72 space-y-3">
                    <div className="flex items-center justify-between font-mono text-xs text-muted-foreground"><span>Détection YOLO + IA</span><span>{Math.round(progress)}%</span></div>
                    <Progress value={progress} className="h-2.5" />
                    <p className="font-mono text-xs text-muted-foreground text-center">Classification des bacs — 30 à 60s</p>
                  </div>
                </div>
              )}
            </div>

            {/* Toolbar footer */}
            <div className="flex items-center justify-between px-4 py-2.5 bg-card border-t border-border flex-shrink-0">
              <div className="flex items-center gap-2">
                <div className={`w-2 h-2 rounded-full ${result ? "bg-success" : isAnalyzing ? "bg-primary animate-pulse" : "bg-muted-foreground"}`} />
                <span className="font-mono text-xs text-muted-foreground uppercase tracking-wider">
                  {result ? "Terminé" : isAnalyzing ? "Analyse" : file ? file.name : "En attente"}
                </span>
                {file && <span className="font-mono text-xs text-muted-foreground">({(file.size / (1024 * 1024)).toFixed(1)} MB)</span>}
              </div>
              {(file || result) && !isAnalyzing && (
                <button onClick={resetState} className="px-2.5 py-1.5 rounded-md bg-secondary text-secondary-foreground text-xs font-mono hover:bg-primary hover:text-primary-foreground transition-colors">
                  <X size={12} className="inline mr-1" />Réinitialiser
                </button>
              )}
            </div>
          </div>

          {/* Big CTA */}
          {file && !isAnalyzing && !result && (
            <button onClick={analyze}
              className="w-full flex items-center justify-center gap-2 px-6 py-3.5 rounded-xl bg-primary text-primary-foreground text-base font-mono font-bold hover:bg-primary/90 transition-colors shadow-lg flex-shrink-0">
              <Cpu size={18} /> Analyser la vidéo
            </button>
          )}

          {error && (
            <div className="flex items-start gap-3 rounded-xl border border-destructive/30 bg-destructive/5 p-3 flex-shrink-0">
              <AlertCircle size={14} className="text-destructive mt-0.5 shrink-0" />
              <p className="font-mono text-sm text-destructive">{error}</p>
            </div>
          )}
        </div>

        {/* ── Right: results sidebar ── */}
        <aside className="flex flex-col gap-3 overflow-y-auto">
          {/* Filters */}
          <Select value={selectedTruck} onValueChange={setSelectedTruck}>
            <SelectTrigger className="w-full font-mono text-sm h-10">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {TRUCKS.map((t) => (
                <SelectItem key={t.id} value={t.id} className="font-mono text-sm">{t.label}</SelectItem>
              ))}
            </SelectContent>
          </Select>
          <input
            type="date"
            value={selectedDate}
            onChange={(e) => setSelectedDate(e.target.value)}
            className="w-full h-10 rounded-md border border-input bg-background px-3 py-2 text-sm font-mono ring-offset-background focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2"
          />

          {summary ? (
            <>
              {/* Session */}
              <div className="rounded-xl border border-success/30 bg-success/5 p-3 flex items-center gap-2">
                <CheckCircle2 size={16} className="text-success shrink-0" />
                <span className="font-mono text-xs text-muted-foreground truncate">Session : {result?.session_id}</span>
              </div>

              {/* Hero KPI */}
              <div className="rounded-xl border border-primary/30 bg-primary/5 p-4 text-center">
                <p className="text-4xl font-bold text-primary font-mono">{summary.total_bacs}</p>
                <p className="font-mono text-xs text-muted-foreground uppercase tracking-wider mt-1">Total bacs détectés</p>
              </div>

              {/* Grouped table */}
              <div className="rounded-xl border border-border bg-card overflow-hidden">
                {RESULT_GROUPS.map((group, gi) => (
                  <div key={group.label}>
                    {/* Group header */}
                    <div className={`px-4 py-2 bg-muted/50 ${gi > 0 ? "border-t border-border" : ""}`}>
                      <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">{group.label}</p>
                    </div>
                    {/* Group rows */}
                    <Table>
                      <TableBody>
                        {group.keys.map(({ key, label }) => (
                          <TableRow key={key} className="hover:bg-muted/30">
                            <TableCell className="py-2.5 px-4 font-mono text-sm">{label}</TableCell>
                            <TableCell className="py-2.5 px-4 font-mono text-sm font-bold text-right tabular-nums">
                              {summary[key]}
                            </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </div>
                ))}
              </div>

              {/* Notes */}
              {summary.notes && (
                <div className="rounded-xl border border-border bg-card p-3">
                  <p className="font-mono text-xs text-muted-foreground uppercase tracking-wider mb-1">Notes</p>
                  <p className="font-mono text-sm">{summary.notes}</p>
                </div>
              )}
            </>
          ) : (
            <div className="rounded-xl border border-border bg-card flex-1 flex flex-col items-center justify-center gap-3 py-12">
              <Trash2 size={40} className="text-muted-foreground/40" />
              <p className="font-mono text-sm text-muted-foreground text-center leading-relaxed">
                Les statistiques des bacs<br />apparaîtront ici après l'analyse
              </p>
            </div>
          )}
        </aside>
      </div>
    </div>
  );
};

export default WasteCollection;
