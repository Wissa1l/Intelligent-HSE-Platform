import { Toaster } from "@/components/ui/toaster";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Routes, Route, Outlet } from "react-router-dom";
import AppLayout from "@/components/shared/AppLayout";

import EpiDetection from "./pages/epi/EpiDetection";
import NotFound from "./pages/NotFound";

import { AuthProvider } from "@/context/AuthContext";
import ZonesDangereuses from "./pages/zones-dangereuses/ZonesDangereuses";
import ParkingDetection from "./pages/parking/ParkingDetection";
import WalkwayDetection from "./pages/walkway/WalkwayDetection";
import WasteCollection from "./pages/waste/WasteCollection";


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
                <Route path="/" element={<EpiDetection />} />
                <Route path="/epi" element={<EpiDetection />} />
                <Route path="/zones-dangereuses" element={<ZonesDangereuses />} />
                <Route path="/parking" element={<ParkingDetection />} />
                <Route path="/walkway" element={<WalkwayDetection />} />
                <Route path="/waste" element={<WasteCollection />} />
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
