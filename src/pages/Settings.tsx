import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "@/contexts/AuthContext";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { useTwitchSettings } from "@/hooks/useTwitchSettings";
import { ArrowLeft, Plus } from "lucide-react";
import TwitchConnectionCard from "@/components/TwitchConnectionCard";

export default function Settings() {
  const { user, loading: authLoading } = useAuth();
  const navigate = useNavigate();
  const { twitchUsername, isConnected, loading, connections, refetch } = useTwitchSettings();
  const [showAddBot, setShowAddBot] = useState(false);
  const [newBotLabel, setNewBotLabel] = useState("");

  useEffect(() => {
    if (authLoading) return;
    if (!user) { navigate("/auth"); return; }
  }, [user, authLoading]);

  if (loading || authLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background">
        <p className="text-muted-foreground">Loading...</p>
      </div>
    );
  }

  const primaryConnection = connections.find(c => c.label === 'primary');
  const botConnections = connections.filter(c => c.label !== 'primary');
  const existingLabels = connections.map(c => c.label);

  const handleAddBotStart = () => {
    setNewBotLabel("");
    setShowAddBot(true);
  };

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

        {/* Primary Account */}
        <TwitchConnectionCard
          twitchUsername={primaryConnection?.twitch_username || twitchUsername}
          isConnected={!!primaryConnection}
          onDisconnected={refetch}
          connectionLabel="primary"
          connectionId={primaryConnection?.id}
        />

        {/* Bot Accounts */}
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-lg font-semibold">Bot Accounts</h3>
              <p className="text-sm text-muted-foreground">Additional Twitch accounts used for sending bot messages</p>
            </div>
            <Button variant="outline" size="sm" onClick={handleAddBotStart} disabled={!primaryConnection}>
              <Plus className="mr-2 h-4 w-4" />Add Bot Account
            </Button>
          </div>

          {!primaryConnection && (
            <p className="text-sm text-muted-foreground">Connect your primary account first before adding bot accounts.</p>
          )}

          {botConnections.map(conn => (
            <TwitchConnectionCard
              key={conn.id}
              twitchUsername={conn.twitch_username}
              isConnected={true}
              onDisconnected={refetch}
              connectionLabel={conn.label}
              connectionId={conn.id}
            />
          ))}

          {botConnections.length === 0 && primaryConnection && (
            <p className="text-sm text-muted-foreground italic">No bot accounts connected yet. Bot messages will be sent from your primary account.</p>
          )}
        </div>
      </main>

      <Dialog open={showAddBot} onOpenChange={setShowAddBot}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Add Bot Account</DialogTitle>
            <DialogDescription>
              Connect an additional Twitch account to use as a bot identity. Give it a label to identify it (e.g. "MyBot", "NightBot").
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-2">
              <Label>Bot Label</Label>
              <Input
                placeholder="e.g. MyBot"
                value={newBotLabel}
                onChange={(e) => setNewBotLabel(e.target.value.replace(/[^a-zA-Z0-9_-]/g, ''))}
              />
              <p className="text-xs text-muted-foreground">Letters, numbers, dashes, and underscores only</p>
              {existingLabels.includes(newBotLabel) && newBotLabel && (
                <p className="text-xs text-destructive">This label is already in use</p>
              )}
            </div>
            {newBotLabel && !existingLabels.includes(newBotLabel) && (
              <TwitchConnectionCard
                twitchUsername={null}
                isConnected={false}
                onDisconnected={() => { setShowAddBot(false); refetch(); }}
                connectionLabel={newBotLabel}
              />
            )}
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
