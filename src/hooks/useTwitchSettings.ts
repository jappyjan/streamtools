import { useEffect, useState } from "react";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/integrations/supabase/client";

interface TwitchSettings {
  twitchUsername: string | null;
  isConnected: boolean;
  loading: boolean;
  refetch: () => Promise<void>;
}

export function useTwitchSettings(): TwitchSettings {
  const { user } = useAuth();
  const [twitchUsername, setTwitchUsername] = useState<string | null>(null);
  const [isConnected, setIsConnected] = useState(false);
  const [loading, setLoading] = useState(true);

  const fetchSettings = async () => {
    if (!user) {
      setLoading(false);
      return;
    }

    try {
      const [settingsRes, connectionRes] = await Promise.all([
        supabase
          .from("user_settings")
          .select("twitch_username")
          .eq("user_id", user.id)
          .maybeSingle(),
        supabase
          .from("twitch_connections")
          .select("twitch_username")
          .eq("user_id", user.id)
          .maybeSingle(),
      ]);

      setTwitchUsername(
        settingsRes.data?.twitch_username ||
        connectionRes.data?.twitch_username ||
        null
      );
      setIsConnected(!!connectionRes.data);
    } catch (err) {
      console.error("Error fetching twitch settings:", err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchSettings();
  }, [user]);

  return { twitchUsername, isConnected, loading, refetch: fetchSettings };
}
