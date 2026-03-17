import { useEffect, useState } from "react";
import { useParams, useNavigate } from "react-router-dom";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { useToast } from "@/hooks/use-toast";
import { useTwitchSettings } from "@/hooks/useTwitchSettings";
import TwitchConnectionCard from "@/components/TwitchConnectionCard";
import { ArrowLeft, Copy, Plus, Trash2, Power, PowerOff, Bot, AlertCircle, ShieldAlert } from "lucide-react";

interface BotTrigger {
  id: string;
  enabled: boolean;
  matchType: 'exact' | 'contains' | 'startsWith' | 'regex' | 'caseInsensitive';
  pattern: string;
  response: string;
  cooldown: number;
}

interface BotConfig {
  triggers: BotTrigger[];
  botActive?: boolean;
  eventsubSubscriptionId?: string | null;
  webhookSecret?: string | null;
}

const defaultConfig: BotConfig = {
  triggers: [],
  botActive: false,
};

const matchTypeLabels: Record<string, string> = {
  exact: 'Exact Match',
  contains: 'Contains',
  startsWith: 'Starts With',
  regex: 'Regex',
  caseInsensitive: 'Contains (Case-Insensitive)',
};

export default function BotConfig() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  const { toast } = useToast();
  const [name, setName] = useState("New Bot");
  const [config, setConfig] = useState<BotConfig>(defaultConfig);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [toggling, setToggling] = useState(false);
  const [showReauthDialog, setShowReauthDialog] = useState(false);
  const twitchSettings = useTwitchSettings();
  useEffect(() => {
    if (!user) { navigate("/auth"); return; }
    fetchWidget();
  }, [user, id, navigate]);

  const fetchWidget = async () => {
    const { data, error } = await supabase.from("widgets").select("*").eq("id", id).eq("user_id", user?.id).single();
    if (error || !data) {
      toast({ variant: "destructive", title: "Error", description: "Widget not found" });
      navigate("/dashboard");
      return;
    }
    setName(data.name);
    const saved = data.config as unknown as BotConfig;
    setConfig({ ...defaultConfig, ...saved, triggers: saved?.triggers || [] });
    setLoading(false);
  };

  const saveConfig = async () => {
    setSaving(true);
    const { error } = await supabase.from("widgets").update({
      name,
      config: JSON.parse(JSON.stringify(config)),
    }).eq("id", id);
    if (error) toast({ variant: "destructive", title: "Error", description: "Failed to save" });
    else toast({ title: "Saved", description: "Bot configuration saved" });
    setSaving(false);
  };

  const copyOverlayUrl = () => {
    navigator.clipboard.writeText(`${window.location.origin}/overlay/${id}`);
    toast({ title: "Copied!", description: "Overlay URL copied to clipboard" });
  };

  const addTrigger = () => {
    setConfig(prev => ({
      ...prev,
      triggers: [...prev.triggers, {
        id: crypto.randomUUID(),
        enabled: true,
        matchType: 'contains',
        pattern: '',
        response: '',
        cooldown: 10,
      }],
    }));
  };

  const updateTrigger = (triggerId: string, updates: Partial<BotTrigger>) => {
    setConfig(prev => ({
      ...prev,
      triggers: prev.triggers.map(t => t.id === triggerId ? { ...t, ...updates } : t),
    }));
  };

  const deleteTrigger = (triggerId: string) => {
    setConfig(prev => ({
      ...prev,
      triggers: prev.triggers.filter(t => t.id !== triggerId),
    }));
  };

  const parseInvokeErrorMessage = async (err: any): Promise<string> => {
    const fallback = err?.message || "Failed to toggle bot";
    const context = err?.context;

    if (!context || typeof context.text !== "function") {
      return fallback;
    }

    try {
      const raw = await context.text();
      if (!raw) return fallback;

      try {
        const parsed = JSON.parse(raw);
        if (typeof parsed?.error === "string") return parsed.error;
        if (typeof parsed?.message === "string") return parsed.message;
      } catch {
        // ignore JSON parse errors and return raw text
      }

      return raw;
    } catch {
      return fallback;
    }
  };

  const toggleBot = async (start: boolean) => {
    // Save first to make sure triggers are up to date
    setSaving(true);
    const { error: saveError } = await supabase.from("widgets").update({
      name,
      config: JSON.parse(JSON.stringify(config)),
    }).eq("id", id);
    setSaving(false);
    if (saveError) {
      toast({ variant: "destructive", title: "Error", description: "Failed to save before toggling bot" });
      return;
    }

    setToggling(true);
    try {
      const { data, error } = await supabase.functions.invoke('twitch-bot-manage', {
        body: { action: start ? 'start' : 'stop', widget_id: id },
      });
      if (error) throw error;
      if (data?.error) throw new Error(data.error);

      setConfig(prev => ({
        ...prev,
        botActive: start,
        eventsubSubscriptionId: start ? data.subscriptionId : null,
      }));
      toast({ title: start ? "Bot Started" : "Bot Stopped", description: start ? "Bot is now monitoring chat" : "Bot has been stopped" });

      // Re-fetch widget to get the updated config with webhook secret etc.
      fetchWidget();
    } catch (err: any) {
      const msg = await parseInvokeErrorMessage(err);
      const needsReauth = /subscription missing proper authorization|auth must use app access token|missing required twitch scope|user:read:chat|user:write:chat/i.test(msg);

      if (needsReauth) {
        setShowReauthDialog(true);
        toast({
          variant: "destructive",
          title: "Re-authorization required",
          description: "Your Twitch connection is missing required chat scopes. Please reconnect in the dialog.",
        });
      } else {
        toast({ variant: "destructive", title: "Error", description: msg });
      }
    }
    setToggling(false);
  };

  if (loading) return <div className="min-h-screen flex items-center justify-center bg-background"><p className="text-muted-foreground">Loading...</p></div>;

  return (
    <div className="min-h-screen bg-background">
      <header className="border-b border-border">
        <div className="container mx-auto px-4 py-4 flex justify-between items-center">
          <div className="flex items-center gap-4">
            <Button variant="ghost" onClick={() => navigate("/dashboard")}><ArrowLeft className="mr-2 h-4 w-4" />Back</Button>
            <Input value={name} onChange={(e) => setName(e.target.value)} className="text-xl font-bold w-64" />
          </div>
          <div className="flex gap-2">
            <Button variant="outline" onClick={copyOverlayUrl}><Copy className="mr-2 h-4 w-4" />Copy URL</Button>
            <Button onClick={saveConfig} disabled={saving}>{saving ? "Saving..." : "Save"}</Button>
          </div>
        </div>
      </header>

      <main className="container mx-auto px-4 py-8">
        <div className="grid lg:grid-cols-3 gap-8">
          {/* Left: Triggers */}
          <div className="lg:col-span-2 space-y-4">
            <div className="flex justify-between items-center">
              <h2 className="text-xl font-semibold">Triggers</h2>
              <Button onClick={addTrigger} size="sm"><Plus className="mr-2 h-4 w-4" />Add Trigger</Button>
            </div>

            {config.triggers.length === 0 && (
              <Card>
                <CardContent className="py-12 text-center">
                  <Bot className="h-12 w-12 mx-auto mb-4 text-muted-foreground" />
                  <p className="text-muted-foreground mb-4">No triggers yet. Add a trigger to get started.</p>
                  <Button onClick={addTrigger}><Plus className="mr-2 h-4 w-4" />Add Trigger</Button>
                </CardContent>
              </Card>
            )}

            {config.triggers.map((trigger) => (
              <Card key={trigger.id} className={!trigger.enabled ? 'opacity-60' : ''}>
                <CardContent className="pt-6 space-y-4">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-3">
                      <Switch
                        checked={trigger.enabled}
                        onCheckedChange={(checked) => updateTrigger(trigger.id, { enabled: checked })}
                      />
                      <Badge variant={trigger.enabled ? 'default' : 'secondary'}>
                        {trigger.enabled ? 'Active' : 'Disabled'}
                      </Badge>
                    </div>
                    <Button variant="ghost" size="icon" onClick={() => deleteTrigger(trigger.id)}>
                      <Trash2 className="h-4 w-4 text-destructive" />
                    </Button>
                  </div>

                  <div className="grid sm:grid-cols-2 gap-4">
                    <div className="space-y-2">
                      <Label>Match Type</Label>
                      <Select
                        value={trigger.matchType}
                        onValueChange={(v) => updateTrigger(trigger.id, { matchType: v as BotTrigger['matchType'] })}
                      >
                        <SelectTrigger><SelectValue /></SelectTrigger>
                        <SelectContent>
                          {Object.entries(matchTypeLabels).map(([value, label]) => (
                            <SelectItem key={value} value={value}>{label}</SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>

                    <div className="space-y-2">
                      <Label>Cooldown (seconds)</Label>
                      <Input
                        type="number"
                        min={0}
                        value={trigger.cooldown}
                        onChange={(e) => updateTrigger(trigger.id, { cooldown: parseInt(e.target.value) || 0 })}
                      />
                    </div>
                  </div>

                  <div className="space-y-2">
                    <Label>Pattern</Label>
                    <Input
                      placeholder={trigger.matchType === 'regex' ? 'e.g. ^!hello\\b' : 'e.g. !hello'}
                      value={trigger.pattern}
                      onChange={(e) => updateTrigger(trigger.id, { pattern: e.target.value })}
                    />
                    {trigger.matchType === 'regex' && (
                      <p className="text-xs text-muted-foreground">Use JavaScript-compatible regular expressions</p>
                    )}
                  </div>

                  <div className="space-y-2">
                    <Label>Response</Label>
                    <Textarea
                      placeholder="Hello {user}! Welcome to the stream!"
                      value={trigger.response}
                      onChange={(e) => updateTrigger(trigger.id, { response: e.target.value })}
                      rows={2}
                    />
                    <p className="text-xs text-muted-foreground">
                      Placeholders: <code className="bg-muted px-1 rounded">{'{user}'}</code> = sender's name, <code className="bg-muted px-1 rounded">{'{message}'}</code> = original message
                    </p>
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>

          {/* Right: Bot Status */}
          <div className="space-y-4">
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <Bot className="h-5 w-5" />
                  Bot Status
                </CardTitle>
                <CardDescription>
                  {config.botActive ? 'Bot is running and monitoring chat' : 'Bot is currently stopped'}
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="flex items-center gap-2">
                  <div className={`h-3 w-3 rounded-full ${config.botActive ? 'bg-green-500 animate-pulse' : 'bg-muted-foreground'}`} />
                  <span className="text-sm font-medium">{config.botActive ? 'Online' : 'Offline'}</span>
                </div>

                {config.botActive ? (
                  <Button
                    variant="destructive"
                    className="w-full"
                    onClick={() => toggleBot(false)}
                    disabled={toggling}
                  >
                    <PowerOff className="mr-2 h-4 w-4" />
                    {toggling ? 'Stopping...' : 'Stop Bot'}
                  </Button>
                ) : (
                  <Button
                    className="w-full"
                    onClick={() => toggleBot(true)}
                    disabled={toggling || config.triggers.length === 0}
                  >
                    <Power className="mr-2 h-4 w-4" />
                    {toggling ? 'Starting...' : 'Start Bot'}
                  </Button>
                )}

                {config.triggers.length === 0 && !config.botActive && (
                  <p className="text-xs text-muted-foreground flex items-start gap-1">
                    <AlertCircle className="h-3 w-3 mt-0.5 shrink-0" />
                    Add at least one trigger before starting the bot
                  </p>
                )}
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle className="text-base">How It Works</CardTitle>
              </CardHeader>
              <CardContent className="text-sm text-muted-foreground space-y-2">
                <p>1. Add triggers with patterns to match against chat messages</p>
                <p>2. Define responses with placeholders like <code className="bg-muted px-1 rounded">{'{user}'}</code></p>
                <p>3. Save your config and start the bot</p>
                <p>4. The bot runs server-side — no need to keep this page open</p>
              </CardContent>
            </Card>

          </div>
        </div>
      </main>

      <Dialog open={showReauthDialog} onOpenChange={setShowReauthDialog}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <ShieldAlert className="h-5 w-5 text-destructive" />
              Re-authorization Required
            </DialogTitle>
            <DialogDescription>
              Your Twitch connection is missing the <code className="bg-muted px-1 rounded text-xs">user:read:chat</code> and <code className="bg-muted px-1 rounded text-xs">user:write:chat</code> scopes needed for the bot. Please disconnect and reconnect your Twitch account below to grant the required permissions.
            </DialogDescription>
          </DialogHeader>
          <TwitchConnectionCard
            twitchUsername={twitchSettings.twitchUsername}
            isConnected={twitchSettings.isConnected}
            onDisconnected={() => {
              twitchSettings.refetch();
            }}
          />
        </DialogContent>
      </Dialog>
    </div>
  );
}
