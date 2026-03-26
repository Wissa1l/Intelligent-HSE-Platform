import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { LogOut } from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { NavLink, Outlet } from "react-router-dom";
import logo from "@/assets/logo.jpeg";
import {
  ShieldAlert,
  Car,
  Footprints,
  HardHat,
  Trash2,
  Zap,
  ChevronLeft,
  ChevronRight,
} from "lucide-react";
import { cn } from "@/lib/utils";

const navItems = [
  { to: "/epi-detection", icon: HardHat, label: "EPI" }, // Protection individuelle
  { to: "/zone-dangereuse", icon: ShieldAlert, label: "Walkway" }, // Danger
  { to: "/parking", icon: Car, label: "Parking" }, // Parking
  { to: "/zones-dangereuses", icon: Footprints, label: "Zones Dangereuses" },
  { to: "/collecte-dechets", icon: Trash2, label: "Collecte Déchets" },
  { to: "/machine-lane", icon: Zap, label: "Machine Lane" },
];


const AppLayout = () => {
  const [collapsed, setCollapsed] = useState(false);
  const { logout } = useAuth();
  const navigate = useNavigate();

  const handleLogout = async () => {
    await logout();
    // Redirection supprimée
  };

  return (
    <div className="min-h-screen flex w-full bg-background">
      {/* Sidebar */}
      <aside
        className={cn(
          "flex flex-col border-r border-border bg-card transition-all duration-300 shrink-0",
          collapsed ? "w-16" : "w-60"
        )}
      >
        {/* Brand */}
        <div className="h-16 flex items-center gap-3 px-4 border-b border-border">
              <img 
                    src={logo}
                    alt="Alexys Solutions Logo" 
                    className="w-20 h-20 rounded-lg shrink-0 object-cover"
              />
                  {!collapsed && (
            <div className="overflow-hidden">
    
              <p className="text-[10px] font-mono text-muted-foreground uppercase tracking-wider">
                Surveillance intelligente
              </p>
            </div>
          )}
        </div>

        {/* Nav */}
        <nav className="flex-1 py-4 flex flex-col gap-1 px-2">
          {navItems.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.to === "/"}
              className={({ isActive }) =>
                cn(
                  "flex items-center gap-3 px-3 py-2.5 rounded-md text-sm font-medium transition-colors",
                  isActive
                    ? "bg-primary/10 text-primary border border-primary/20"
                    : "text-muted-foreground hover:bg-secondary hover:text-foreground"
                )
              }
            >
              <item.icon size={18} className="shrink-0" />
              {!collapsed && <span>{item.label}</span>}
            </NavLink>
          ))}
        </nav>

        {/* Logout button */}
        <button
          onClick={handleLogout}
          className="h-12 flex items-center justify-center border-t border-border text-muted-foreground hover:text-destructive transition-colors gap-2"
        >
          <LogOut size={18} />
          {!collapsed && <span>Déconnexion</span>}
        </button>
        {/* Collapse toggle */}
        <button
          onClick={() => setCollapsed((c) => !c)}
          className="h-12 flex items-center justify-center border-t border-border text-muted-foreground hover:text-foreground transition-colors"
        >
          {collapsed ? <ChevronRight size={16} /> : <ChevronLeft size={16} />}
        </button>
      </aside>

      {/* Main content */}
      <main className="flex-1 flex flex-col min-w-0 overflow-auto">
        <Outlet />
      </main>
    </div>
  );
};

export default AppLayout;
