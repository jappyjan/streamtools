import { useState } from "react";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/integrations/supabase/client";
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
}

export default function TwitchConnectionCard({ twitchUsername, isConnected, onDisconnected }: TwitchConnectionCardProps) {
  const { user } = useAuth();
  const { toast } = useToast();
  const [clientId, setClientId] = useState("");
  const [clientSecret, setClientSecret] = useState("");

  const startTwitchOAuth = () => {
    if (!clientId || !clientSecret) {
      toast({ variant: "destructive", title: "Error", description: "Please enter your Twitch Client ID and Secret" });
      return;
    }
    sessionStorage.setItem("twitch_client_id", clientId);
    sessionStorage.setItem("twitch_client_secret", clientSecret);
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
      const { error } = await supabase
        .from("twitch_connections")
        .delete()
        .eq("user_id", user.id);
      if (error) throw error;

      await supabase
        .from("user_settings")
        .update({ twitch_username: null })
        .eq("user_id", user.id);

      toast({ title: "Disconnected", description: "Twitch account disconnected." });
      onDisconnected?.();
    } catch (error: any) {
      toast({ variant: "destructive", title: "Error", description: error.message || "Failed to disconnect" });
    }
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          Twitch Account
          {isConnected && <CheckCircle2 className="h-5 w-5 text-green-500" />}
        </CardTitle>
        <CardDescription>
          {isConnected
            ? `Connected as ${twitchUsername || "unknown"}`
            : "Connect your Twitch account to use stream data across all widgets"}
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {!isConnected ? (
          <>
            <div className="space-y-2">
              <Label htmlFor="modal-clientId">Twitch Client ID</Label>
              <Input
                id="modal-clientId"
                value={clientId}
                onChange={(e) => setClientId(e.target.value)}
                placeholder="Your Twitch app client ID"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="modal-clientSecret">Twitch Client Secret</Label>
              <Input
                id="modal-clientSecret"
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
              <a
                href="https://dev.twitch.tv/console/apps"
                target="_blank"
                rel="noopener noreferrer"
                className="underline"
              >
                dev.twitch.tv
              </a>
              . Set redirect URL to: {window.location.origin}/twitch-callback
            </p>
          </>
        ) : (
          <div className="flex gap-2">
            <Button variant="destructive" onClick={disconnectTwitch}>
              <Unlink className="mr-2 h-4 w-4" />Disconnect Twitch
            </Button>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
