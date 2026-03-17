import { useEffect, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/integrations/supabase/client";
import { useToast } from "@/hooks/use-toast";

export default function TwitchCallback() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const { user, loading: authLoading } = useAuth();
  const { toast } = useToast();
  const [status, setStatus] = useState("Processing Twitch authorization...");
  const [processed, setProcessed] = useState(false);

  useEffect(() => {
    // Wait for auth to finish loading
    if (authLoading) return;
    // Don't process more than once
    if (processed) return;

    const handleCallback = async () => {
      setProcessed(true);
      
      const code = searchParams.get("code");
      const error = searchParams.get("error");

      if (error) {
        toast({
          variant: "destructive",
          title: "Authorization Failed",
          description: searchParams.get("error_description") || "Twitch authorization was denied",
        });
        navigate("/dashboard");
        return;
      }

      if (!code) {
        toast({
          variant: "destructive",
          title: "Error",
          description: "No authorization code received",
        });
        navigate("/dashboard");
        return;
      }

      if (!user) {
        toast({
          variant: "destructive",
          title: "Error",
          description: "You must be logged in",
        });
        navigate("/auth");
        return;
      }

      // Get stored credentials
      const clientId = sessionStorage.getItem("twitch_client_id");
      const clientSecret = sessionStorage.getItem("twitch_client_secret");

      if (!clientId || !clientSecret) {
        toast({
          variant: "destructive",
          title: "Error",
          description: "Missing Twitch credentials. Please try connecting again.",
        });
        navigate("/dashboard");
        return;
      }

      setStatus("Exchanging authorization code...");

      try {
        const { data, error: invokeError } = await supabase.functions.invoke("twitch-oauth", {
          body: {
            action: "exchange",
            code,
            user_id: user.id,
            client_id: clientId,
            client_secret: clientSecret,
            redirect_uri: `${window.location.origin}/twitch-callback`,
          },
        });

        if (invokeError) throw invokeError;
        if (data?.error) throw new Error(data.error);

        // Clear stored credentials
        sessionStorage.removeItem("twitch_client_id");
        sessionStorage.removeItem("twitch_client_secret");

        // Upsert user_settings with twitch username
        if (data?.twitch_username) {
          await supabase
            .from("user_settings")
            .upsert(
              { user_id: user.id, twitch_username: data.twitch_username },
              { onConflict: "user_id" }
            );
        }

        toast({
          title: "Connected!",
          description: `Successfully connected as ${data?.twitch_username || 'your Twitch account'}`,
        });

        navigate("/dashboard");
      } catch (err: any) {
        console.error("Twitch OAuth error:", err);
        toast({
          variant: "destructive",
          title: "Connection Failed",
          description: err.message || "Failed to connect Twitch account",
        });
        navigate("/dashboard");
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
