import BuzzerAlert from "./BuzzerAlert";

interface PageHeaderProps {
  title: string;
  subtitle: string;
  isAlerted?: boolean;
  muted?: boolean;
  onToggleMute?: () => void;
  showBuzzer?: boolean;
}

const PageHeader = ({ title, subtitle, isAlerted = false, muted = false, onToggleMute, showBuzzer = true }: PageHeaderProps) => (
  <div className="flex items-center justify-between gap-3 flex-shrink-0">
    <div>
      <h1 className="text-2xl font-bold tracking-tight">{title}</h1>
      <p className="text-sm text-muted-foreground font-mono">{subtitle}</p>
    </div>
    {showBuzzer && onToggleMute && (
      <BuzzerAlert isActive={isAlerted} muted={muted} onToggleMute={onToggleMute} />
    )}
  </div>
);

export default PageHeader;
