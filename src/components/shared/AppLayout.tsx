import { LogOut, HardHat, Zap, Car, AlertTriangle, Trash2 } from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { NavLink, Outlet } from "react-router-dom";
import logo from "@/assets/logo.jpeg";
import { cn } from "@/lib/utils";

const navItems = [
  { to: "/epi", icon: HardHat, label: "EPI" },
  { to: "/zones-dangereuses", icon: Zap, label: "Voie Engins" },
  { to: "/parking", icon: Car, label: "Parking" },
  { to: "/walkway", icon: AlertTriangle, label: "Zones Interdites" },
  { to: "/waste", icon: Trash2, label: "Collecte Déchets" },
];

const AppLayout = () => {
  const { logout } = useAuth();

  return (
    <div className="app-grid">
      {/* Sidebar */}
      <aside className="sidebar">
        <div className="sidebar-header">
          <img src={logo} alt="Alexsys" className="sidebar-logo-img" />
          <div>
            <div className="sidebar-brand-name">ALEXSYS</div>
            <div className="sidebar-brand-sub">Surveillance IA</div>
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
            <span>Déconnexion</span>
          </button>
        </div>
      </aside>

      {/* Main + Panel from each page */}
      <Outlet />
    </div>
  );
};

export default AppLayout;
