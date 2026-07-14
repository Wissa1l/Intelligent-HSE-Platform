import React, { useEffect, useRef } from "react";
import { AlertTriangle, AlertCircle } from "lucide-react";

const MAX_ALERTS = 80;

interface Alert {
  level: "CRITIQUE" | "DANGER" | "ALERTE";
  message: string;
  timestamp: string;
}

interface LaneAlertPanelProps {
  alerts: Alert[];
  isMuted: boolean;
  onToggleMute: () => void;
}

const LaneAlertPanel: React.FC<LaneAlertPanelProps> = ({ alerts }) => {
  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [alerts]);

  const visible = alerts.slice(-MAX_ALERTS);

  const getAlertIcon = (level: string) => {
    if (level === "CRITIQUE") return <AlertTriangle style={{ width: 14, height: 14, flexShrink: 0 }} />;
    return <AlertCircle style={{ width: 14, height: 14, flexShrink: 0 }} />;
  };

  const getAlertTone = (level: string) => {
    switch (level) {
      case "CRITIQUE":
        return {
          cardClassName: "walkway-alert-card",
          title: "Critique",
        };
      case "DANGER":
        return {
          cardClassName: "walkway-alert-card lane-alert-warning",
          title: "Danger",
        };
      default:
        return {
          cardClassName: "walkway-alert-card",
          title: "Alerte",
        };
    }
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 6, maxHeight: 260, overflowY: "auto" }}>
      {visible.map((alert, i) => (
        <div key={i} className={getAlertTone(alert.level).cardClassName} style={{ alignItems: "flex-start" }}>
          <div className="walkway-alert-icon">
            {getAlertIcon(alert.level)}
          </div>
          <div className="walkway-alert-body" style={{ flex: 1, minWidth: 0 }}>
            <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 10, marginBottom: 6 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", minWidth: 0 }}>
                <span className="walkway-alert-title">{getAlertTone(alert.level).title}</span>
              </div>
              <div className="walkway-alert-time" style={{ marginLeft: 0, marginTop: 0 }}>
                <span>{alert.timestamp}</span>
              </div>
            </div>
            <p
              style={{
                margin: 0,
                fontWeight: 500,
                fontSize: 12,
                color: "var(--text-secondary)",
                whiteSpace: "normal",
                overflowWrap: "anywhere",
                wordBreak: "break-word",
                lineHeight: 1.45,
              }}
            >
              {alert.message}
            </p>
          </div>
        </div>
      ))}
      <div ref={bottomRef} />
    </div>
  );
};

export default LaneAlertPanel;
