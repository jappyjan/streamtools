import { Toaster } from "@/components/ui/toaster";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Routes, Route } from "react-router-dom";
import { AuthProvider } from "@/contexts/AuthContext";
import Index from "./pages/Index";
import Auth from "./pages/Auth";
import Dashboard from "./pages/Dashboard";
import WidgetConfig from "./pages/WidgetConfig";
import WidgetOverlay from "./pages/WidgetOverlay";
import CreditsConfig from "./pages/CreditsConfig";
import SceneConfig from "./pages/SceneConfig";
import ChatConfig from "./pages/ChatConfig";
import AlertsConfig from "./pages/AlertsConfig";
import BotConfig from "./pages/BotConfig";
import TwitchCallback from "./pages/TwitchCallback";
import Settings from "./pages/Settings";
import NotFound from "./pages/NotFound";

const queryClient = new QueryClient();

const App = () => (
  <QueryClientProvider client={queryClient}>
    <TooltipProvider>
      <AuthProvider>
        <Toaster />
        <Sonner />
        <BrowserRouter>
          <Routes>
            <Route path="/" element={<Index />} />
            <Route path="/auth" element={<Auth />} />
            <Route path="/dashboard" element={<Dashboard />} />
            <Route path="/widget/:id" element={<WidgetConfig />} />
            <Route path="/overlay/:id" element={<WidgetOverlay />} />
            <Route path="/credits/:id" element={<CreditsConfig />} />
            <Route path="/scene/:id" element={<SceneConfig />} />
            <Route path="/chat/:id" element={<ChatConfig />} />
            <Route path="/alerts/:id" element={<AlertsConfig />} />
            <Route path="/bot/:id" element={<BotConfig />} />
            <Route path="/twitch-callback" element={<TwitchCallback />} />
            <Route path="/settings" element={<Settings />} />
            {/* ADD ALL CUSTOM ROUTES ABOVE THE CATCH-ALL "*" ROUTE */}
            <Route path="*" element={<NotFound />} />
          </Routes>
        </BrowserRouter>
      </AuthProvider>
    </TooltipProvider>
  </QueryClientProvider>
);

export default App;
