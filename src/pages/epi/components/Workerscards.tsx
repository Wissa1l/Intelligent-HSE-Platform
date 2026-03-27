import { Shield, ShieldOff } from "lucide-react";

export interface WorkerDetection {
  workerId: number;
  bbox: [number, number, number, number];
  detectedEpis: string[]; // e.g. ["Hardhat", "Safety Vest"]
  missingEpis: string[];  // e.g. ["NO-Mask", "NO-Safety Vest"]
  confidence: number;
}

// Maps each "positive" EPI class to its display config
// "NO-xxx" variants mean the EPI is absent/non-compliant
const EPI_DISPLAY: Record<string, { label: string; icon: () => JSX.Element }> = {
  Hardhat: {
    label: "Casque",
    icon: () => (
      <svg viewBox="0 0 24 24" fill="none" width="22" height="22" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
        <path d="M12 2C7 2 3 6.5 3 11v1h18v-1c0-4.5-4-9-9-9z" />
        <path d="M3 12h18" />
        <path d="M6 15h12" />
        <path d="M9 18h6" />
      </svg>
    ),
  },
  Mask: {
    label: "Masque",
    icon: () => (
      <svg viewBox="0 0 24 24" fill="none" width="22" height="22" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
        <path d="M12 2C7 2 4 5 4 9v2c0 4 3.6 7 8 7s8-3 8-7V9c0-4-3-7-8-7z" />
        <path d="M4 11c-1 0-2 .9-2 2s.9 2 2 2" />
        <path d="M20 11c1 0 2 .9 2 2s-.9 2-2 2" />
        <path d="M9 13h6" />
      </svg>
    ),
  },
  "Safety Vest": {
    label: "Gilet",
    icon: () => (
      <svg viewBox="0 0 24 24" fill="none" width="22" height="22" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
        <path d="M6 3L3 7v14h18V7l-3-4" />
        <path d="M9 3l3 4 3-4" />
        <path d="M12 7v14" />
        <path d="M3 11h6M15 11h6" />
      </svg>
    ),
  },
  Gloves: {
    label: "Gants",
    icon: () => (
      <svg viewBox="0 0 24 24" fill="none" width="22" height="22" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
        <path d="M8 4v10M10 3v11M12 4v10M14 5v9M16 7v7" />
        <path d="M6 13c0 3.3 2.7 6 6 6s6-2.7 6-6V7" />
      </svg>
    ),
  },
  Glasses: {
    label: "Lunettes",
    icon: () => (
      <svg viewBox="0 0 24 24" fill="none" width="22" height="22" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
        <circle cx="7.5" cy="13" r="3.5" />
        <circle cx="16.5" cy="13" r="3.5" />
        <path d="M11 13h2" />
        <path d="M4 13c0-2-1-4-1-4h3" />
        <path d="M20 13c0-2 1-4 1-4h-3" />
      </svg>
    ),
  },
  Boots: {
    label: "Bottes",
    icon: () => (
      <svg viewBox="0 0 24 24" fill="none" width="22" height="22" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
        <path d="M6 4v10l-2 3v3h14v-3l-2-3V4H6z" />
        <path d="M6 10h10" />
        <path d="M9 4V2M14 4V2" />
      </svg>
    ),
  },
};

// Map "NO-xxx" class names back to the positive EPI key
const NO_CLASS_MAP: Record<string, string> = {
  "NO-Hardhat": "Hardhat",
  "NO-Mask": "Mask",
  "NO-Safety Vest": "Safety Vest",
  "NO-Gloves": "Gloves",
  "NO-Glasses": "Glasses",
  "NO-Boots": "Boots",
};

interface WorkerCardsProps {
  workers: WorkerDetection[];
  watchedEpis: string[]; // positive EPI keys to watch, e.g. ["Hardhat", "Mask", "Safety Vest"]
}

const WorkerCards = ({ workers, watchedEpis }: WorkerCardsProps) => {
  if (workers.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center h-full gap-3 text-muted-foreground">
        <Shield size={36} className="opacity-30" />
        <p className="font-sans text-xs uppercase tracking-wider text-center">
          Aucun travailleur détecté
        </p>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-3">
      {workers.map((worker) => {
        const nonCompliant = worker.missingEpis.length > 0;

        return (
          <div
            key={worker.workerId}
            className={`rounded-xl border p-3 transition-all ${
              nonCompliant
                ? "border-destructive/40 bg-destructive/5"
                : "border-success/40 bg-success/5"
            }`}
          >
            {/* Header */}
            <div className="flex items-center justify-between mb-3">
              <div className="flex items-center gap-2">
                <div
                  className={`w-7 h-7 rounded-full flex items-center justify-center text-xs font-sans font-bold ${
                    nonCompliant
                      ? "bg-destructive/20 text-destructive"
                      : "bg-success/20 text-success"
                  }`}
                >
                  {worker.workerId}
                </div>
                <span className="font-sans text-sm font-medium text-foreground">
                  Worker ID : {worker.workerId}
                </span>
              </div>
              <div className="flex items-center gap-1">
                {nonCompliant ? (
                  <>
                    <ShieldOff size={14} className="text-destructive" />
                    <span className="font-sans text-xs text-destructive">
                      {worker.missingEpis.length} manquant{worker.missingEpis.length > 1 ? "s" : ""}
                    </span>
                  </>
                ) : (
                  <>
                    <Shield size={14} className="text-success" />
                    <span className="font-sans text-xs text-success">Conforme</span>
                  </>
                )}
              </div>
            </div>

            {/* EPI Grid */}
            <div className="grid grid-cols-3 gap-2">
              {watchedEpis.map((epiKey) => {
                const def = EPI_DISPLAY[epiKey];
                if (!def) return null;

                // Present = detected positively AND no "NO-" variant flagged
                const present = worker.detectedEpis.includes(epiKey);
                const absent = worker.missingEpis.includes(epiKey);
                // If neither detected explicitly, treat as unknown → show grey
                const status: "present" | "absent" | "unknown" = present
                  ? "present"
                  : absent
                  ? "absent"
                  : "unknown";

                return (
                  <div
                    key={epiKey}
                    className={`flex flex-col items-center gap-1 rounded-lg p-2 border transition-colors ${
                      status === "present"
                        ? "border-primary/30 bg-primary/10 text-primary"
                        : status === "absent"
                        ? "border-destructive/30 bg-destructive/10 text-destructive"
                        : "border-border/30 bg-muted/30 text-muted-foreground/40"
                    }`}
                  >
                    <def.icon />
                    <span
                      className={`font-sans text-[10px] uppercase tracking-wide leading-tight text-center ${
                        status === "present"
                          ? "text-primary/80"
                          : status === "absent"
                          ? "text-destructive/80"
                          : "text-muted-foreground/40"
                      }`}
                    >
                      {def.label}
                    </span>
                  </div>
                );
              })}
            </div>

            {/* Confidence */}
            <div className="mt-2 flex justify-end">
              <span className="font-sans text-[10px] text-muted-foreground/60">
                conf. {(worker.confidence * 100).toFixed(0)}%
              </span>
            </div>
          </div>
        );
      })}
    </div>
  );
};

export { NO_CLASS_MAP };
export default WorkerCards;