import { useState } from "react";
import { useAuth } from "@/contexts/AuthContext";
import { useMutation } from "convex/react";
import { api } from "@convex/_generated/api";
import { errorMessage } from "@/lib/convex";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useToast } from "@/hooks/use-toast";
import { ExternalLink, Unlink, CheckCircle2 } from "lucide-react";

interface TwitchConnectionCardProps {
  twitchUsername: string | null;
  isConnected: boolean;
  onDisconnected?: () => void;
  connectionLabel?: string;
  connectionId?: string;
}

export default function TwitchConnectionCard({ twitchUsername, isConnected, onDisconnected, connectionLabel = 'primary', connectionId }: TwitchConnectionCardProps) {
  const { user } = useAuth();
  const { toast } = useToast();
  const [clientId, setClientId] = useState("");
  const [clientSecret, setClientSecret] = useState("");
  const removeConnection = useMutation(api.twitchConnections.remove);

  const labelDisplay = connectionLabel === 'primary' ? 'Primary (Streamer)' : `Bot: ${connectionLabel}`;

  const startTwitchOAuth = () => {
    if (!clientId || !clientSecret) {
      toast({ variant: "destructive", title: "Error", description: "Please enter your Twitch Client ID and Secret" });
      return;
    }
    sessionStorage.setItem("twitch_client_id", clientId);
    sessionStorage.setItem("twitch_client_secret", clientSecret);
    sessionStorage.setItem("twitch_connection_label", connectionLabel);
    const redirectUri = `${window.location.origin}/twitch-callback`;
    const scopes = [
      "channel:read:subscriptions",
      "moderator:read:followers",
      "moderator:read:chatters",
      "bits:read",
      "moderation:read",
      "channel:read:vips",
      "channel:read:hype_train",
      "user:read:chat",
      "user:write:chat",
      "user:bot",
      "channel:bot",
    ].join(" ");
    window.location.href = `https://id.twitch.tv/oauth2/authorize?client_id=${clientId}&redirect_uri=${encodeURIComponent(redirectUri)}&response_type=code&scope=${encodeURIComponent(scopes)}`;
  };

  const disconnectTwitch = async () => {
    if (!user) return;
    try {
      // Also clears the saved Twitch username when the primary connection is removed.
      await removeConnection({ label: connectionLabel });

      toast({ title: "Disconnected", description: "Twitch account disconnected." });
      onDisconnected?.();
    } catch (error: any) {
      toast({ variant: "destructive", title: "Error", description: errorMessage(error, "Failed to disconnect") });
    }
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          {labelDisplay}
          {isConnected && <CheckCircle2 className="h-5 w-5 text-green-500" />}
        </CardTitle>
        <CardDescription>
          {isConnected
            ? `Connected as ${twitchUsername || "unknown"}`
            : connectionLabel === 'primary'
              ? "Connect your main Twitch account for alerts and stream events"
              : "Connect a bot account to send messages as a separate identity"}
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {!isConnected ? (
          <>
            <div className="space-y-2">
              <Label htmlFor={`clientId-${connectionLabel}`}>Twitch Client ID</Label>
              <Input
                id={`clientId-${connectionLabel}`}
                value={clientId}
                onChange={(e) => setClientId(e.target.value)}
                placeholder="Your Twitch app client ID"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor={`clientSecret-${connectionLabel}`}>Twitch Client Secret</Label>
              <Input
                id={`clientSecret-${connectionLabel}`}
                type="password"
                value={clientSecret}
                onChange={(e) => setClientSecret(e.target.value)}
                placeholder="Your Twitch app client secret"
              />
            </div>
            <Button onClick={startTwitchOAuth}>
              <ExternalLink className="mr-2 h-4 w-4" />Connect Twitch
            </Button>
            <p className="text-sm text-muted-foreground">
              Create a Twitch app at{" "}
              <a href="https://dev.twitch.tv/console/apps" target="_blank" rel="noopener noreferrer" className="underline">dev.twitch.tv</a>
              . Set redirect URL to: {window.location.origin}/twitch-callback
            </p>
          </>
        ) : (
          <div className="flex gap-2">
            <Button variant="destructive" onClick={disconnectTwitch}>
              <Unlink className="mr-2 h-4 w-4" />Disconnect
            </Button>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
