import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useToast } from "@/hooks/use-toast";
import { ArrowLeft, ExternalLink, Unlink, CheckCircle2 } from "lucide-react";

export default function Settings() {
  const { user, loading: authLoading } = useAuth();
  const navigate = useNavigate();
  const { toast } = useToast();

  const [twitchUsername, setTwitchUsername] = useState<string | null>(null);
  const [isConnected, setIsConnected] = useState(false);
  const [clientId, setClientId] = useState("");
  const [clientSecret, setClientSecret] = useState("");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (authLoading) return;
    if (!user) {
      navigate("/auth");
      return;
    }
    fetchData();
  }, [user, authLoading]);

  const fetchData = async () => {
    if (!user) return;
    try {
      const [settingsRes, connectionRes] = await Promise.all([
        supabase
          .from("user_settings")
          .select("twitch_username")
          .eq("user_id", user.id)
          .maybeSingle(),
        supabase
          .from("twitch_connections")
          .select("twitch_username, client_id")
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
      console.error("Error fetching settings:", err);
    } finally {
      setLoading(false);
    }
  };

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

      // Clear username from user_settings
      await supabase
        .from("user_settings")
        .update({ twitch_username: null })
        .eq("user_id", user.id);

      setIsConnected(false);
      setTwitchUsername(null);
      toast({ title: "Disconnected", description: "Twitch account disconnected." });
    } catch (error: any) {
      toast({ variant: "destructive", title: "Error", description: error.message || "Failed to disconnect" });
    }
  };

  if (loading || authLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background">
        <p className="text-muted-foreground">Loading...</p>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background">
      <header className="border-b border-border">
        <div className="container mx-auto px-4 py-4">
          <Button variant="ghost" onClick={() => navigate("/dashboard")}>
            <ArrowLeft className="mr-2 h-4 w-4" />Back to Dashboard
          </Button>
        </div>
      </header>

      <main className="container mx-auto px-4 py-8 max-w-2xl space-y-6">
        <div>
          <h2 className="text-3xl font-bold mb-2">Settings</h2>
          <p className="text-muted-foreground">Manage your account and integrations</p>
        </div>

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
                  <Label htmlFor="clientId">Twitch Client ID</Label>
                  <Input
                    id="clientId"
                    value={clientId}
                    onChange={(e) => setClientId(e.target.value)}
                    placeholder="Your Twitch app client ID"
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="clientSecret">Twitch Client Secret</Label>
                  <Input
                    id="clientSecret"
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
      </main>
    </div>
  );
}
