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

  const getAlertStyle = (level: string): React.CSSProperties => {
    switch (level) {
      case "CRITIQUE": return { background: "var(--red-bg)", color: "var(--red)", borderColor: "var(--red)" };
      case "DANGER":   return { background: "#fff7ed", color: "#c2410c", borderColor: "#fed7aa" };
      default:         return { background: "var(--amber-bg)", color: "var(--amber)", borderColor: "#fde68a" };
    }
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 6, maxHeight: 260, overflowY: "auto" }}>
      {visible.map((alert, i) => (
        <div
          key={i}
          style={{
            display: "flex",
            alignItems: "flex-start",
            gap: 8,
            padding: "8px 10px",
            borderRadius: 8,
            border: "1px solid",
            fontSize: 12,
            lineHeight: 1.4,
            ...getAlertStyle(alert.level),
          }}
        >
          {getAlertIcon(alert.level)}
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 2 }}>
              <span style={{ fontFamily: "var(--mono)", fontSize: 10, fontWeight: 700, letterSpacing: "0.5px" }}>
                {alert.level}
              </span>
              <span style={{ color: "var(--text-muted)", fontSize: 10 }}>{alert.timestamp}</span>
            </div>
            <p style={{ margin: 0, fontWeight: 500, fontSize: 12 }}>{alert.message}</p>
          </div>
        </div>
      ))}
      <div ref={bottomRef} />
    </div>
  );
};

export default LaneAlertPanel;
