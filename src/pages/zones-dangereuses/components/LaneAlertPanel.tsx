import React, { useEffect, useRef } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Volume2, VolumeX, AlertTriangle, AlertCircle } from "lucide-react";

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

const LaneAlertPanel: React.FC<LaneAlertPanelProps> = ({ alerts, isMuted, onToggleMute }) => {
  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [alerts]);

  const visible = alerts.slice(-MAX_ALERTS);

  const getAlertIcon = (level: string) => {
    if (level === "CRITIQUE") return <AlertTriangle className="h-4 w-4" />;
    return <AlertCircle className="h-4 w-4" />;
  };

  const getAlertColor = (level: string) => {
    switch (level) {
      case "CRITIQUE": return "text-red-600 bg-red-50 border-red-200";
      case "DANGER":   return "text-orange-600 bg-orange-50 border-orange-200";
      default:         return "text-yellow-600 bg-yellow-50 border-yellow-200";
    }
  };

  const getAlertBadgeVariant = (level: string): "destructive" | "secondary" => {
    return level === "ALERTE" ? "secondary" : "destructive";
  };

  return (
    <Card className="h-fit">
      <CardHeader className="pb-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <CardTitle className="text-sm font-semibold uppercase tracking-wider text-muted-foreground">
              Alertes
            </CardTitle>
            {visible.length > 0 && (
              <Badge variant="secondary" className="font-mono text-xs">{visible.length}</Badge>
            )}
          </div>
          <Button variant="outline" size="sm" onClick={onToggleMute} className="h-8 w-8 p-0">
            {isMuted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
          </Button>
        </div>
      </CardHeader>

      <CardContent>
        <ScrollArea className="h-96">
          {visible.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-8 text-center text-muted-foreground">
              <AlertCircle className="h-8 w-8 mb-2 opacity-50" />
              <p className="text-sm">Aucune alerte détectée</p>
            </div>
          ) : (
            <div className="space-y-2">
              {visible.map((alert, i) => (
                <div key={i} className={`p-3 rounded-lg border ${getAlertColor(alert.level)}`}>
                  <div className="flex items-start gap-2">
                    {getAlertIcon(alert.level)}
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 mb-1">
                        <Badge variant={getAlertBadgeVariant(alert.level)} className="text-xs">
                          {alert.level}
                        </Badge>
                        <span className="text-xs text-muted-foreground">{alert.timestamp}</span>
                      </div>
                      <p className="text-sm font-medium">{alert.message}</p>
                    </div>
                  </div>
                </div>
              ))}
              <div ref={bottomRef} />
            </div>
          )}
        </ScrollArea>
      </CardContent>
    </Card>
  );
};

export default LaneAlertPanel;
