import { Toaster } from "@/components/ui/toaster";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Routes, Route, Navigate, Outlet } from "react-router-dom";
import AppLayout from "@/components/AppLayout";

import FirstModule from "./pages/Module-01/FirstModule";
import NotFound from "./pages/NotFound";

import { AuthProvider, useAuth } from "@/context/AuthContext";
import FourthModule from "./pages/Module-04/FourthModule";
import ThirdModule from "./pages/Module-03/ThirdModule";
import SecondModule from "./pages/Module-02/SecondModule";
import WasteCollection from "./pages/Module-05/WasteCollection";
import MachineLaneModule from "./pages/Module-06/MachineLaneModule";


const queryClient = new QueryClient();


// Suppression de la protection par login
function ProtectedRoute() {
  return <Outlet />;
}

const App = () => (
  <QueryClientProvider client={queryClient}>
    <TooltipProvider>
      <Toaster />
      <Sonner />
      <AuthProvider>
        <BrowserRouter>
          <Routes>
    
            <Route element={<ProtectedRoute />}>
              <Route element={<AppLayout />}>
                <Route path="/" element={<FirstModule />} />
                <Route path="/epi-detection" element={<FirstModule />} />
                <Route path="/zone-dangereuse" element={<SecondModule />} />
                <Route path="/parking" element={<ThirdModule />} />
                <Route path="/zones-dangereuses" element={<FourthModule />} />
                <Route path="/walkway" element={<Navigate to="/zones-dangereuses" replace />} />
                <Route path="/collecte-dechets" element={<WasteCollection />} />
                <Route path="/machine-lane" element={<MachineLaneModule />} />
              </Route>
            </Route>
            <Route path="*" element={<NotFound />} />
          </Routes>
        </BrowserRouter>
      </AuthProvider>
    </TooltipProvider>
  </QueryClientProvider>
);

export default App;
