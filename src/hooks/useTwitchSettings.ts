import { useQuery } from "convex/react";
import { api } from "@convex/_generated/api";
import { useAuth } from "@/contexts/AuthContext";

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
  /** Kept for compatibility; the data is a live query and updates by itself. */
  refetch: () => Promise<void>;
}

export function useTwitchSettings(): TwitchSettings {
  const { user } = useAuth();
  const data = useQuery(api.twitchConnections.mine, user ? {} : "skip");
  const connections = data?.connections ?? [];
  return {
    twitchUsername: data?.twitchUsername ?? null,
    isConnected: connections.length > 0,
    loading: !!user && data === undefined,
    connections,
    refetch: async () => {},
  };
}
