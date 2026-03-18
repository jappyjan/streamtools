import { useEffect, useState } from "react";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/integrations/supabase/client";

export interface TwitchConnection {
  id: string;
  label: string;
  twitch_username: string | null;
  twitch_user_id: string | null;
}

interface TwitchSettings {
  twitchUsername: string | null;
  isConnected: boolean;
  loading: boolean;
  connections: TwitchConnection[];
  refetch: () => Promise<void>;
}

export function useTwitchSettings(): TwitchSettings {
  const { user } = useAuth();
  const [twitchUsername, setTwitchUsername] = useState<string | null>(null);
  const [isConnected, setIsConnected] = useState(false);
  const [connections, setConnections] = useState<TwitchConnection[]>([]);
  const [loading, setLoading] = useState(true);

  const fetchSettings = async () => {
    if (!user) {
      setLoading(false);
      return;
    }

    try {
      const [settingsRes, connectionsRes] = await Promise.all([
        supabase
          .from("user_settings")
          .select("twitch_username")
          .eq("user_id", user.id)
          .maybeSingle(),
        supabase
          .from("twitch_connections")
          .select("id, twitch_username, twitch_user_id, label")
          .eq("user_id", user.id),
      ]);

      const conns: TwitchConnection[] = (connectionsRes.data || []).map((c: any) => ({
        id: c.id,
        label: c.label || 'primary',
        twitch_username: c.twitch_username,
        twitch_user_id: c.twitch_user_id,
      }));

      const primaryConn = conns.find(c => c.label === 'primary');

      setTwitchUsername(
        settingsRes.data?.twitch_username ||
        primaryConn?.twitch_username ||
        null
      );
      setIsConnected(conns.length > 0);
      setConnections(conns);
    } catch (err) {
      console.error("Error fetching twitch settings:", err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchSettings();
  }, [user]);

  return { twitchUsername, isConnected, loading, connections, refetch: fetchSettings };
}
