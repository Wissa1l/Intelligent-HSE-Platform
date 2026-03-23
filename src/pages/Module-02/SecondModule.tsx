import { useState } from "react";
import WebcamFeed from "@/components/WebcamFeed";
import BuzzerAlert from "@/components/BuzzerAlert";

// Simulation des caméras pour zones dangereuses
const mockCameras = [
  { pk: 1, id: "DANGER-01", name: "Zone Four", zone: "A", status: "online" },
  { pk: 2, id: "DANGER-02", name: "Zone Chimique", zone: "B", status: "online" },
  { pk: 3, id: "DANGER-03", name: "Zone Électrique", zone: "C", status: "online" },
];

// Simulation des zones dangereuses par caméra
const DANGER_ZONES: Record<string, string[]> = {
  1: ["Zone 1", "Zone 2", "Zone 3"],
  2: ["Zone 1", "Zone 2", "Zone 3", "Zone 4"],
  3: ["Zone 1", "Zone 2"],
};

type DangerStatus = {
  id: string;
  label: string;
  intrusionDetected: boolean;
  alert?: string; // ex: "Personne dans zone interdite"
};


const SecondModule = () => {
  const [selectedCam, setSelectedCam] = useState<number>(mockCameras[0].pk);
  const [muted, setMuted] = useState(false);
  const [detectionActive, setDetectionActive] = useState(false);
  // Statut des zones dangereuses pour la caméra sélectionnée
  const [zoneStatuses, setZoneStatuses] = useState<DangerStatus[]>(
    DANGER_ZONES[selectedCam].map((id) => ({ id, label: id, intrusionDetected: false }))
  );
  // Config zones à surveiller (par défaut toutes activées)
  const [watchedZones, setWatchedZones] = useState<Record<number, string[]>>(() => {
    const initial: Record<number, string[]> = {};
    Object.entries(DANGER_ZONES).forEach(([pk, zones]) => {
      initial[Number(pk)] = [...zones];
    });
    return initial;
  });

  // Met à jour les zones surveillées si caméra change
  const selectedZones = watchedZones[selectedCam] || [];
  const filteredZoneStatuses = zoneStatuses.filter(s => selectedZones.includes(s.id));
  const alertCount = filteredZoneStatuses.filter((s) => s.alert).length;
  const isAlerted = detectionActive && alertCount > 0;

  // Simule la détection backend (ex: intrusion, alertes)
  const handleDetection = (detections: any[]) => {
    setDetectionActive(true);
    setZoneStatuses((prev) =>
      prev.map((zone) => {
        const det = detections.find((d: any) => d.zone === zone.id);
        let intrusionDetected = false;
        let alert: string | undefined = undefined;
        if (det) {
          intrusionDetected = det.intrusionDetected;
          alert = det.alert;
        }
        return {
          ...zone,
          intrusionDetected,
          alert,
        };
      })
    );
  };

  // Handler pour changer la config de surveillance des zones
  const handleZoneConfigChange = (zoneId: string) => {
    setWatchedZones((prev) => {
      const current = prev[selectedCam] || [];
      let next: string[];
      if (current.includes(zoneId)) {
        next = current.filter((id) => id !== zoneId);
      } else {
        next = [...current, zoneId];
      }
      return { ...prev, [selectedCam]: next };
    });
  };

  return (
    <div className="p-6 space-y-4 h-full flex flex-col">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Détection des zones dangereuses</h1>
          <p className="text-sm text-muted-foreground font-mono">
            Surveillance des zones à risque et détection IA des intrusions
          </p>
        </div>
        <BuzzerAlert isActive={isAlerted} muted={muted} onToggleMute={() => setMuted((m) => !m)} />
      </div>


      <div className="flex-1 grid grid-cols-1 xl:grid-cols-[1fr_380px] gap-4 min-h-0">
        {/* Main feed */}
        <div className="flex flex-col gap-4 min-h-0">
          {/* Live feed */}
          <div className="flex-1 min-h-[400px]">
            <WebcamFeed
              isAlerted={isAlerted}
              cameraId={selectedCam.toString()}
              watchedEpis={selectedZones}
              onDetection={handleDetection}
            />
          </div>
          {/* Statut des zones */}
          <div className="grid grid-cols-2 md:grid-cols-3 gap-2">
            {filteredZoneStatuses.map((zone) => (
              <div
                key={zone.id}
                className={`rounded p-2 border flex flex-col items-center ${zone.intrusionDetected ? "bg-red-100 border-red-400" : "bg-green-100 border-green-400"}`}
              >
                <span className="font-bold text-sm">{zone.label}</span>
                <span className="text-xs font-mono">
                  {zone.intrusionDetected ? "Intrusion détectée" : "Zone sécurisée"}
                </span>
                {zone.alert && (
                  <span className="text-xs text-red-600 mt-1">⚠️ {zone.alert}</span>
                )}
              </div>
            ))}
          </div>
        </div>

        {/* Sidebar - Config & Alertes */}
        <aside className="rounded-lg border border-border bg-card p-4 flex flex-col gap-4 overflow-auto">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold uppercase tracking-wider text-muted-foreground">
              Surveillance des zones à risque
            </h2>
          </div>

          {/* Config zones à surveiller */}
          <div className="mb-2">
            <div className="text-xs font-mono text-muted-foreground mb-1">
              Choisissez les zones à surveiller :
            </div>
            <div className="flex flex-wrap gap-2">
              {DANGER_ZONES[selectedCam].map((zone) => (
                <label key={zone} className="flex items-center gap-1 text-xs cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={selectedZones.includes(zone)}
                    onChange={() => handleZoneConfigChange(zone)}
                    className="accent-primary"
                  />
                  <span>{zone}</span>
                </label>
              ))}
            </div>
          </div>

          <div className="text-xs font-mono text-muted-foreground">
            Alertes en temps réel&nbsp;: {alertCount > 0 ? `${alertCount} alerte(s)` : "Aucune"}
          </div>
        </aside>
      </div>
    </div>
  );
};

export default SecondModule;