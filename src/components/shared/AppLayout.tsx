import { LogOut, HardHat, Zap, Car, AlertTriangle, ShieldCheck } from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { NavLink, Outlet } from "react-router-dom";
import { cn } from "@/lib/utils";

const navItems = [
  { to: "/walkway", icon: AlertTriangle, label: "Zones Interdites" },
  { to: "/epi", icon: HardHat, label: "EPI" },
  { to: "/zones-dangereuses", icon: Zap, label: "Voie Engins" },
  { to: "/parking", icon: Car, label: "Parking" },
];

const AppLayout = () => {
  const { logout } = useAuth();

  return (
    <div className="app-grid">
      <aside className="sidebar">
        <div className="sidebar-header">
          <div className="sidebar-protection-logo" aria-label="Protection AI">
            <ShieldCheck size={30} />
          </div>
        </div>
        <nav className="sidebar-nav">
          {navItems.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              className={({ isActive }) => cn("nav-item", isActive && "active")}
            >
              <item.icon size={18} />
              <span>{item.label}</span>
            </NavLink>
          ))}
        </nav>
        <div className="sidebar-footer">
          <button onClick={logout}>
            <LogOut size={18} />
            <span>Deconnexion</span>
          </button>
        </div>
      </aside>

      <Outlet />
    </div>
  );
};

export default AppLayout;
