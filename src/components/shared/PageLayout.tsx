import BuzzerAlert from "./BuzzerAlert";

interface PageLayoutProps {
  title: string;
  subtitle: string;
  isAlerted?: boolean;
  muted?: boolean;
  onToggleMute?: () => void;
  showBuzzer?: boolean;
  headerExtra?: React.ReactNode;
  sidebar: React.ReactNode;
  children: React.ReactNode;
}

const PageLayout = ({
  title,
  subtitle,
  isAlerted = false,
  muted = false,
  onToggleMute,
  showBuzzer = true,
  headerExtra,
  sidebar,
  children,
}: PageLayoutProps) => (
  <div className="p-6 space-y-4 h-full flex flex-col">
    {/* Header — identical on every page */}
    <div className="flex items-center justify-between gap-3 flex-shrink-0">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">{title}</h1>
        <p className="text-sm text-muted-foreground font-mono">{subtitle}</p>
      </div>
      <div className="flex items-center gap-2">
        {headerExtra}
        {showBuzzer && onToggleMute && (
          <BuzzerAlert isActive={isAlerted} muted={muted} onToggleMute={onToggleMute} />
        )}
      </div>
    </div>

    {/* Grid — identical on every page */}
    <div className="flex-1 grid grid-cols-1 xl:grid-cols-[1fr_320px] gap-4 min-h-0">
      {/* Left: video area */}
      <div className="flex flex-col gap-3 min-h-0">
        {children}
      </div>

      {/* Right: sidebar */}
      <aside className="flex flex-col gap-3 overflow-y-auto">
        {sidebar}
      </aside>
    </div>
  </div>
);

export default PageLayout;
