import { useEffect, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { useAuth } from "@/contexts/AuthContext";
import { useAction } from "convex/react";
import { api } from "@convex/_generated/api";
import { errorMessage } from "@/lib/convex";
import { useToast } from "@/hooks/use-toast";

export default function TwitchCallback() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const { user, loading: authLoading } = useAuth();
  const { toast } = useToast();
  const [status, setStatus] = useState("Processing Twitch authorization...");
  const [processed, setProcessed] = useState(false);
  const exchangeCode = useAction(api.twitch.exchangeCode);

  useEffect(() => {
    if (authLoading) return;
    if (processed) return;

    const handleCallback = async () => {
      setProcessed(true);
      
      const code = searchParams.get("code");
      const error = searchParams.get("error");

      if (error) {
        toast({ variant: "destructive", title: "Authorization Failed", description: searchParams.get("error_description") || "Twitch authorization was denied" });
        navigate("/settings");
        return;
      }

      if (!code) {
        toast({ variant: "destructive", title: "Error", description: "No authorization code received" });
        navigate("/settings");
        return;
      }

      if (!user) {
        toast({ variant: "destructive", title: "Error", description: "You must be logged in" });
        navigate("/auth");
        return;
      }

      const clientId = sessionStorage.getItem("twitch_client_id");
      const clientSecret = sessionStorage.getItem("twitch_client_secret");
      const connectionLabel = sessionStorage.getItem("twitch_connection_label") || "primary";

      if (!clientId || !clientSecret) {
        toast({ variant: "destructive", title: "Error", description: "Missing Twitch credentials. Please try connecting again." });
        navigate("/settings");
        return;
      }

      setStatus("Exchanging authorization code...");

      try {
        // Also updates the user's settings (twitch username) for the primary connection.
        const data = await exchangeCode({
          code,
          clientId,
          clientSecret,
          redirectUri: `${window.location.origin}/twitch-callback`,
          label: connectionLabel,
        });

        sessionStorage.removeItem("twitch_client_id");
        sessionStorage.removeItem("twitch_client_secret");
        sessionStorage.removeItem("twitch_connection_label");

        toast({
          title: "Connected!",
          description: `Successfully connected as ${data?.twitch_username || 'your Twitch account'} (${connectionLabel})`,
        });

        navigate("/settings");
      } catch (err: any) {
        console.error("Twitch OAuth error:", err);
        toast({ variant: "destructive", title: "Connection Failed", description: errorMessage(err, "Failed to connect Twitch account") });
        navigate("/settings");
      }
    };

    handleCallback();
  }, [searchParams, user, navigate, toast, authLoading, processed]);

  return (
    <div className="min-h-screen flex items-center justify-center bg-background">
      <div className="text-center">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-primary mx-auto mb-4"></div>
        <p className="text-muted-foreground">{status}</p>
      </div>
    </div>
  );
}
