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
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useToast } from "@/hooks/use-toast";
import { useTwitchSettings } from "@/hooks/useTwitchSettings";
import TwitchConnectionCard from "@/components/TwitchConnectionCard";
import { ArrowLeft, Copy, Plus, Trash2, Power, PowerOff, Bot, AlertCircle, ShieldAlert, MessageSquare, Clock, Calendar, Hash, Brain, FlaskConical, Webhook, RefreshCw, X, ChevronDown, ChevronUp } from "lucide-react";
import { Slider } from "@/components/ui/slider";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";

function WebhookLuaScript({ webhookUrl, secret }: { webhookUrl: string; secret: string }) {
  const [open, setOpen] = useState(false);
  const { toast } = useToast();

  const luaScript = `obs = obslua

-- ============================================================
-- OBS Bot Control Script
-- Automatically starts/stops your bot based on active scenes.
-- ============================================================

-- Configuration (auto-filled from your widget settings)
local webhook_url = "${webhookUrl}"
local webhook_secret = "${secret}"
local timeout_ms = 5000

-- Scenes where the bot should be ACTIVE (comma-separated)
-- Example: "Just Chatting,Gaming,IRL"
-- Leave empty and use inactive_scenes instead for blacklist mode.
local active_scenes = ""

-- Scenes where the bot should be INACTIVE (comma-separated)
-- Only used if active_scenes is empty (blacklist mode).
-- Example: "BRB,Starting Soon,Ending"
local inactive_scenes = ""

-- Internal state
local bot_is_running = false

function split(str, sep)
    local result = {}
    for s in str:gmatch("[^" .. sep .. "]+") do
        local trimmed = s:match("^%s*(.-)%s*$")
        if trimmed ~= "" then
            result[#result + 1] = trimmed
        end
    end
    return result
end

function should_bot_be_active(scene_name)
    if active_scenes ~= "" then
        -- Whitelist mode: bot active only on listed scenes
        for _, s in ipairs(split(active_scenes, ",")) do
            if s == scene_name then return true end
        end
        return false
    elseif inactive_scenes ~= "" then
        -- Blacklist mode: bot active on all scenes EXCEPT listed
        for _, s in ipairs(split(inactive_scenes, ",")) do
            if s == scene_name then return false end
        end
        return true
    end
    -- No scenes configured — do nothing
    return nil
end

function call_webhook(action, scene_name)
    local json_body = string.format(
        '{"secret":"%s","action":"%s","scene":"%s"}',
        webhook_secret,
        action,
        scene_name:gsub('"', '\\\\"')
    )

    local cmd
    if package.config:sub(1,1) == '\\\\' then
        -- Windows
        cmd = string.format(
            'start /b cmd /c curl -s -X POST -H "Content-Type: application/json" -d "%s" --max-time %d "%s"',
            json_body:gsub('"', '\\\\"'),
            math.floor(timeout_ms / 1000),
            webhook_url
        )
    else
        -- Linux / macOS
        cmd = string.format(
            "curl -s -X POST -H 'Content-Type: application/json' -d '%s' --max-time %d '%s' &",
            json_body,
            math.floor(timeout_ms / 1000),
            webhook_url
        )
    end

    os.execute(cmd)
    obs.script_log(obs.LOG_INFO, "Bot " .. action .. " — Scene: " .. scene_name)
end

function check_scene_and_update()
    local source = obs.obs_frontend_get_current_scene()
    if source then
        local scene_name = obs.obs_source_get_name(source)
        obs.obs_source_release(source)

        local should_be_active = should_bot_be_active(scene_name)
        if should_be_active == nil then return end

        if should_be_active and not bot_is_running then
            bot_is_running = true
            call_webhook("start", scene_name)
        elseif not should_be_active and bot_is_running then
            bot_is_running = false
            call_webhook("stop", scene_name)
        end
    end
end

function on_event(event)
    if event == obs.OBS_FRONTEND_EVENT_SCENE_CHANGED then
        check_scene_and_update()
    elseif event == obs.OBS_FRONTEND_EVENT_STREAMING_STARTED then
        -- Prime bot state based on current scene when stream starts
        obs.script_log(obs.LOG_INFO, "Stream started — checking scene for bot activation")
        check_scene_and_update()
    end
end

-- OBS Script Interface

function script_description()
    return "Controls your stream bot via webhook based on OBS scene changes.\\n\\n" ..
           "Configure active or inactive scenes to automatically start/stop the bot."
end

function script_properties()
    local props = obs.obs_properties_create()
    obs.obs_properties_add_text(props, "webhook_url", "Webhook URL", obs.OBS_TEXT_DEFAULT)
    obs.obs_properties_add_text(props, "webhook_secret", "Webhook Secret", obs.OBS_TEXT_DEFAULT)
    obs.obs_properties_add_text(props, "active_scenes", "Active Scenes (whitelist, comma-separated)", obs.OBS_TEXT_DEFAULT)
    obs.obs_properties_add_text(props, "inactive_scenes", "Inactive Scenes (blacklist, comma-separated)", obs.OBS_TEXT_DEFAULT)
    obs.obs_properties_add_int(props, "timeout_ms", "Timeout (ms)", 1000, 30000, 500)
    return props
end

function script_defaults(settings)
    obs.obs_data_set_default_string(settings, "webhook_url", "${webhookUrl}")
    obs.obs_data_set_default_string(settings, "webhook_secret", "${secret}")
    obs.obs_data_set_default_string(settings, "active_scenes", "")
    obs.obs_data_set_default_string(settings, "inactive_scenes", "")
    obs.obs_data_set_default_int(settings, "timeout_ms", 5000)
end

function script_update(settings)
    webhook_url = obs.obs_data_get_string(settings, "webhook_url")
    webhook_secret = obs.obs_data_get_string(settings, "webhook_secret")
    active_scenes = obs.obs_data_get_string(settings, "active_scenes")
    inactive_scenes = obs.obs_data_get_string(settings, "inactive_scenes")
    timeout_ms = obs.obs_data_get_int(settings, "timeout_ms")
end

function script_load(settings)
    obs.obs_frontend_add_event_callback(on_event)
end

function script_unload()
end
`;

  return (
    <Collapsible open={open} onOpenChange={setOpen}>
      <CollapsibleTrigger asChild>
        <Button variant="ghost" size="sm" className="w-full justify-between text-xs">
          OBS Lua Script
          {open ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />}
        </Button>
      </CollapsibleTrigger>
      <CollapsibleContent className="space-y-2 pt-2">
        <p className="text-xs text-muted-foreground">
          Save this as a <code className="bg-muted px-1 rounded">.lua</code> file and add it via OBS → Tools → Scripts.
          Configure which scenes should activate/deactivate the bot in the script settings.
        </p>
        <div className="relative">
          <pre className="bg-muted rounded-md p-3 text-[10px] font-mono overflow-x-auto max-h-48 overflow-y-auto whitespace-pre">
            {luaScript}
          </pre>
          <Button
            variant="secondary"
            size="sm"
            className="absolute top-2 right-2"
            onClick={() => {
              navigator.clipboard.writeText(luaScript);
              toast({ title: "Copied!", description: "Lua script copied to clipboard" });
            }}
          >
            <Copy className="mr-1 h-3 w-3" />Copy
          </Button>
        </div>
      </CollapsibleContent>
    </Collapsible>
  );
}


// --- Trigger Types ---

interface ChatTrigger {
  id: string;
  triggerType: 'chat';
  enabled: boolean;
  matchType: 'exact' | 'contains' | 'startsWith' | 'regex' | 'caseInsensitive';
  pattern: string;
  response: string;
  cooldown: number;
}

interface IntervalTrigger {
  id: string;
  triggerType: 'interval';
  enabled: boolean;
  response: string;
  intervalMinutes: number;
  lastFiredAt?: number;
}

const DAYS_OF_WEEK = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] as const;

interface ScheduledTrigger {
  id: string;
  triggerType: 'scheduled';
  enabled: boolean;
  response: string;
  days: string[];
  time: string;
  timezone: string;
  lastFiredAt?: string;
}

interface NthMessageTrigger {
  id: string;
  triggerType: 'nthMessage';
  enabled: boolean;
  response: string;
  messageNumber: number;
  cooldownPerUser: boolean;
}

interface AiTrigger {
  id: string;
  triggerType: 'ai';
  enabled: boolean;
  personality: string;
  instructions: string;
  cooldownSeconds: number;
  historySize: number;
  heartbeatMinutes: number;
  lastFiredAt?: number;
  lastHeartbeatAt?: number;
}

type BotTrigger = ChatTrigger | IntervalTrigger | ScheduledTrigger | NthMessageTrigger;

function normalizeAiTrigger(t: any): AiTrigger {
  return {
    id: t.id || crypto.randomUUID(),
    triggerType: 'ai' as const,
    enabled: t.enabled !== false,
    personality: t.personality || '',
    instructions: t.instructions || '',
    cooldownSeconds: t.cooldownSeconds ?? 30,
    historySize: t.historySize ?? 20,
    heartbeatMinutes: t.heartbeatMinutes ?? 0,
    lastFiredAt: t.lastFiredAt,
    lastHeartbeatAt: t.lastHeartbeatAt,
  };
}

function normalizeTrigger(t: any): BotTrigger {
  if (!t.triggerType || t.triggerType === 'chat') {
    return { ...t, triggerType: 'chat' as const };
  }
  if (t.triggerType === 'nthMessage') {
    return { ...t, triggerType: 'nthMessage' as const, messageNumber: t.messageNumber || 1, cooldownPerUser: t.cooldownPerUser !== false };
  }
  return t;
}

interface BotConfigType {
  triggers: BotTrigger[];
  nthMessageTriggers?: NthMessageTrigger[];
  aiTriggers?: AiTrigger[];
  botActive?: boolean;
  eventsubSubscriptionId?: string | null;
  eventsubSubscriptionIds?: string[];
  webhookSecret?: string | null;
  streamSessionId?: string | null;
  streamChatCounts?: Record<string, number>;
  recentChatHistory?: { user: string; message: string; timestamp: number }[];
  testModeUntil?: string | null;
  streamOnline?: boolean;
  sendConnectionId?: string | null;
  webhookControlSecret?: string | null;
  webhookWelcomeMessage?: string;
  webhookGoodbyeMessage?: string;
}

const defaultConfig: BotConfigType = {
  triggers: [],
  nthMessageTriggers: [],
  aiTriggers: [],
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
  const [config, setConfig] = useState<BotConfigType>(defaultConfig);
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
    const saved = data.config as unknown as BotConfigType;
    const triggers = (saved?.triggers || []).map(normalizeTrigger);
    const nthMessageTriggers = (saved?.nthMessageTriggers || []).map(normalizeTrigger) as NthMessageTrigger[];
    const aiTriggers = (saved?.aiTriggers || []).map(normalizeAiTrigger);
    setConfig({ ...defaultConfig, ...saved, triggers, nthMessageTriggers, aiTriggers });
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

  const addChatTrigger = () => {
    setConfig(prev => ({
      ...prev,
      triggers: [...prev.triggers, {
        id: crypto.randomUUID(),
        triggerType: 'chat' as const,
        enabled: true,
        matchType: 'contains' as const,
        pattern: '',
        response: '',
        cooldown: 10,
      }],
    }));
  };

  const addIntervalTrigger = () => {
    setConfig(prev => ({
      ...prev,
      triggers: [...prev.triggers, {
        id: crypto.randomUUID(),
        triggerType: 'interval' as const,
        enabled: true,
        response: '',
        intervalMinutes: 15,
      }],
    }));
  };

  const addScheduledTrigger = () => {
    setConfig(prev => ({
      ...prev,
      triggers: [...prev.triggers, {
        id: crypto.randomUUID(),
        triggerType: 'scheduled' as const,
        enabled: true,
        response: '',
        days: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'],
        time: '12:00',
        timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC',
      }],
    }));
  };

  const addNthMessageTrigger = () => {
    setConfig(prev => ({
      ...prev,
      nthMessageTriggers: [...(prev.nthMessageTriggers || []), {
        id: crypto.randomUUID(),
        triggerType: 'nthMessage' as const,
        enabled: true,
        response: 'Welcome {user}! 🎉',
        messageNumber: 1,
        cooldownPerUser: true,
      }],
    }));
  };

  const addAiTrigger = () => {
    setConfig(prev => ({
      ...prev,
      aiTriggers: [...(prev.aiTriggers || []), {
        id: crypto.randomUUID(),
        triggerType: 'ai' as const,
        enabled: true,
        personality: 'You are a sarcastic but friendly chat bot. You love puns and dad jokes. You occasionally roast viewers in a playful way.',
        instructions: 'Only respond to about 20% of messages. Never be truly mean or hurtful. Make jokes about the streamer occasionally. If someone asks a genuine question, be helpful.',
        cooldownSeconds: 30,
        historySize: 20,
        heartbeatMinutes: 0,
      }],
    }));
  };

  const updateTrigger = (triggerId: string, updates: Partial<BotTrigger>) => {
    setConfig(prev => ({
      ...prev,
      triggers: prev.triggers.map(t => t.id === triggerId ? { ...t, ...updates } as BotTrigger : t),
    }));
  };

  const updateNthTrigger = (triggerId: string, updates: Partial<NthMessageTrigger>) => {
    setConfig(prev => ({
      ...prev,
      nthMessageTriggers: (prev.nthMessageTriggers || []).map(t => t.id === triggerId ? { ...t, ...updates } : t),
    }));
  };

  const deleteTrigger = (triggerId: string) => {
    setConfig(prev => ({
      ...prev,
      triggers: prev.triggers.filter(t => t.id !== triggerId),
    }));
  };

  const deleteNthTrigger = (triggerId: string) => {
    setConfig(prev => ({
      ...prev,
      nthMessageTriggers: (prev.nthMessageTriggers || []).filter(t => t.id !== triggerId),
    }));
  };

  const updateAiTrigger = (triggerId: string, updates: Partial<AiTrigger>) => {
    setConfig(prev => ({
      ...prev,
      aiTriggers: (prev.aiTriggers || []).map(t => t.id === triggerId ? { ...t, ...updates } : t),
    }));
  };

  const deleteAiTrigger = (triggerId: string) => {
    setConfig(prev => ({
      ...prev,
      aiTriggers: (prev.aiTriggers || []).filter(t => t.id !== triggerId),
    }));
  };

  const chatTriggers = config.triggers.filter((t): t is ChatTrigger => t.triggerType === 'chat');
  const intervalTriggers = config.triggers.filter((t): t is IntervalTrigger => t.triggerType === 'interval');
  const scheduledTriggers = config.triggers.filter((t): t is ScheduledTrigger => t.triggerType === 'scheduled');
  const nthMessageTriggers = config.nthMessageTriggers || [];
  const aiTriggers = config.aiTriggers || [];

  const parseInvokeErrorMessage = async (err: any): Promise<string> => {
    const fallback = err?.message || "Failed to toggle bot";
    const context = err?.context;
    if (!context || typeof context.text !== "function") return fallback;
    try {
      const raw = await context.text();
      if (!raw) return fallback;
      try {
        const parsed = JSON.parse(raw);
        if (typeof parsed?.error === "string") return parsed.error;
        if (typeof parsed?.message === "string") return parsed.message;
      } catch { /* ignore */ }
      return raw;
    } catch { return fallback; }
  };

  const toggleBot = async (start: boolean) => {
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
      fetchWidget();
    } catch (err: any) {
      const msg = await parseInvokeErrorMessage(err);
      const needsReauth = /subscription missing proper authorization|auth must use app access token|missing required twitch scope|user:read:chat|user:write:chat/i.test(msg);
      if (needsReauth) {
        setShowReauthDialog(true);
        toast({ variant: "destructive", title: "Re-authorization required", description: "Your Twitch connection is missing required chat scopes. Please reconnect in the dialog." });
      } else {
        toast({ variant: "destructive", title: "Error", description: msg });
      }
    }
    setToggling(false);
  };

  if (loading) return <div className="min-h-screen flex items-center justify-center bg-background"><p className="text-muted-foreground">Loading...</p></div>;

  const hasTriggers = config.triggers.length > 0 || nthMessageTriggers.length > 0 || aiTriggers.length > 0;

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
        {/* Send As Selector */}
        {twitchSettings.connections.length > 1 && (
          <Card className="mb-6">
            <CardContent className="pt-6">
              <div className="flex items-center gap-4">
                <div className="space-y-1 flex-1">
                  <Label>Send messages as</Label>
                  <Select
                    value={config.sendConnectionId || ''}
                    onValueChange={(v) => setConfig(prev => ({ ...prev, sendConnectionId: v || null }))}
                  >
                    <SelectTrigger>
                      <SelectValue placeholder="Primary account (default)" />
                    </SelectTrigger>
                    <SelectContent>
                      {twitchSettings.connections.map(conn => (
                        <SelectItem key={conn.id} value={conn.id}>
                          {conn.twitch_username || 'Unknown'} ({conn.label === 'primary' ? 'Primary' : conn.label})
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <p className="text-xs text-muted-foreground">Choose which Twitch account sends bot responses</p>
                </div>
              </div>
            </CardContent>
          </Card>
        )}

        <div className="grid lg:grid-cols-3 gap-8">
          {/* Left: Triggers */}
          <div className="lg:col-span-2 space-y-4">
            <Tabs defaultValue="chat" className="w-full">
              <div className="flex justify-between items-center mb-4">
                <TabsList>
                  <TabsTrigger value="chat" className="gap-1.5">
                    <MessageSquare className="h-3.5 w-3.5" />Chat ({chatTriggers.length})
                  </TabsTrigger>
                  <TabsTrigger value="interval" className="gap-1.5">
                    <Clock className="h-3.5 w-3.5" />Interval ({intervalTriggers.length})
                  </TabsTrigger>
                  <TabsTrigger value="scheduled" className="gap-1.5">
                    <Calendar className="h-3.5 w-3.5" />Scheduled ({scheduledTriggers.length})
                  </TabsTrigger>
                  <TabsTrigger value="nthMessage" className="gap-1.5">
                    <Hash className="h-3.5 w-3.5" />Nth Msg ({nthMessageTriggers.length})
                  </TabsTrigger>
                  <TabsTrigger value="ai" className="gap-1.5">
                    <Brain className="h-3.5 w-3.5" />AI ({aiTriggers.length})
                  </TabsTrigger>
                </TabsList>
              </div>

              {/* Chat Triggers */}
              <TabsContent value="chat" className="space-y-4">
                <div className="flex justify-between items-center">
                  <p className="text-sm text-muted-foreground">Respond to chat messages matching a pattern</p>
                  <Button onClick={addChatTrigger} size="sm"><Plus className="mr-2 h-4 w-4" />Add Chat Trigger</Button>
                </div>

                {chatTriggers.length === 0 && (
                  <Card>
                    <CardContent className="py-12 text-center">
                      <MessageSquare className="h-12 w-12 mx-auto mb-4 text-muted-foreground" />
                      <p className="text-muted-foreground mb-4">No chat triggers yet.</p>
                      <Button onClick={addChatTrigger}><Plus className="mr-2 h-4 w-4" />Add Chat Trigger</Button>
                    </CardContent>
                  </Card>
                )}

                {chatTriggers.map((trigger) => (
                  <Card key={trigger.id} className={!trigger.enabled ? 'opacity-60' : ''}>
                    <CardContent className="pt-6 space-y-4">
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-3">
                          <Switch checked={trigger.enabled} onCheckedChange={(checked) => updateTrigger(trigger.id, { enabled: checked })} />
                          <Badge variant={trigger.enabled ? 'default' : 'secondary'}>{trigger.enabled ? 'Active' : 'Disabled'}</Badge>
                        </div>
                        <Button variant="ghost" size="icon" onClick={() => deleteTrigger(trigger.id)}>
                          <Trash2 className="h-4 w-4 text-destructive" />
                        </Button>
                      </div>
                      <div className="grid sm:grid-cols-2 gap-4">
                        <div className="space-y-2">
                          <Label>Match Type</Label>
                          <Select value={trigger.matchType} onValueChange={(v) => updateTrigger(trigger.id, { matchType: v as ChatTrigger['matchType'] })}>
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
                          <Input type="number" min={0} value={trigger.cooldown} onChange={(e) => updateTrigger(trigger.id, { cooldown: parseInt(e.target.value) || 0 })} />
                        </div>
                      </div>
                      <div className="space-y-2">
                        <Label>Pattern</Label>
                        <Input
                          placeholder={trigger.matchType === 'regex' ? 'e.g. ^!hello\\b' : 'e.g. !hello'}
                          value={trigger.pattern}
                          onChange={(e) => updateTrigger(trigger.id, { pattern: e.target.value })}
                        />
                        {trigger.matchType === 'regex' && <p className="text-xs text-muted-foreground">Use JavaScript-compatible regular expressions</p>}
                      </div>
                      <div className="space-y-2">
                        <Label>Response</Label>
                        <Textarea placeholder="Hello {user}! Welcome to the stream!" value={trigger.response} onChange={(e) => updateTrigger(trigger.id, { response: e.target.value })} rows={2} />
                        <p className="text-xs text-muted-foreground">
                          Placeholders: <code className="bg-muted px-1 rounded">{'{user}'}</code> = sender's name, <code className="bg-muted px-1 rounded">{'{message}'}</code> = original message
                        </p>
                      </div>
                    </CardContent>
                  </Card>
                ))}
              </TabsContent>

              {/* Interval Triggers */}
              <TabsContent value="interval" className="space-y-4">
                <div className="flex justify-between items-center">
                  <p className="text-sm text-muted-foreground">Auto-send messages at regular intervals</p>
                  <Button onClick={addIntervalTrigger} size="sm"><Plus className="mr-2 h-4 w-4" />Add Interval Trigger</Button>
                </div>

                {intervalTriggers.length === 0 && (
                  <Card>
                    <CardContent className="py-12 text-center">
                      <Clock className="h-12 w-12 mx-auto mb-4 text-muted-foreground" />
                      <p className="text-muted-foreground mb-4">No interval triggers yet. Send messages automatically every X minutes.</p>
                      <Button onClick={addIntervalTrigger}><Plus className="mr-2 h-4 w-4" />Add Interval Trigger</Button>
                    </CardContent>
                  </Card>
                )}

                {intervalTriggers.map((trigger) => (
                  <Card key={trigger.id} className={!trigger.enabled ? 'opacity-60' : ''}>
                    <CardContent className="pt-6 space-y-4">
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-3">
                          <Switch checked={trigger.enabled} onCheckedChange={(checked) => updateTrigger(trigger.id, { enabled: checked })} />
                          <Badge variant={trigger.enabled ? 'default' : 'secondary'}>{trigger.enabled ? 'Active' : 'Disabled'}</Badge>
                        </div>
                        <Button variant="ghost" size="icon" onClick={() => deleteTrigger(trigger.id)}>
                          <Trash2 className="h-4 w-4 text-destructive" />
                        </Button>
                      </div>
                      <div className="space-y-2">
                        <Label>Interval (minutes)</Label>
                        <Input
                          type="number"
                          min={1}
                          max={1440}
                          value={trigger.intervalMinutes}
                          onChange={(e) => updateTrigger(trigger.id, { intervalMinutes: Math.max(1, parseInt(e.target.value) || 15) })}
                        />
                        <p className="text-xs text-muted-foreground">Send this message every {trigger.intervalMinutes} minute{trigger.intervalMinutes !== 1 ? 's' : ''}</p>
                      </div>
                      <div className="space-y-2">
                        <Label>Message</Label>
                        <Textarea
                          placeholder="Don't forget to follow the channel! 💜"
                          value={trigger.response}
                          onChange={(e) => updateTrigger(trigger.id, { response: e.target.value })}
                          rows={2}
                        />
                      </div>
                    </CardContent>
                  </Card>
                ))}
              </TabsContent>

              {/* Scheduled Triggers */}
              <TabsContent value="scheduled" className="space-y-4">
                <div className="flex justify-between items-center">
                  <p className="text-sm text-muted-foreground">Send messages at specific times on selected days</p>
                  <Button onClick={addScheduledTrigger} size="sm"><Plus className="mr-2 h-4 w-4" />Add Scheduled Trigger</Button>
                </div>

                {scheduledTriggers.length === 0 && (
                  <Card>
                    <CardContent className="py-12 text-center">
                      <Calendar className="h-12 w-12 mx-auto mb-4 text-muted-foreground" />
                      <p className="text-muted-foreground mb-4">No scheduled triggers yet. Send messages at specific times of the day.</p>
                      <Button onClick={addScheduledTrigger}><Plus className="mr-2 h-4 w-4" />Add Scheduled Trigger</Button>
                    </CardContent>
                  </Card>
                )}

                {scheduledTriggers.map((trigger) => (
                  <Card key={trigger.id} className={!trigger.enabled ? 'opacity-60' : ''}>
                    <CardContent className="pt-6 space-y-4">
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-3">
                          <Switch checked={trigger.enabled} onCheckedChange={(checked) => updateTrigger(trigger.id, { enabled: checked })} />
                          <Badge variant={trigger.enabled ? 'default' : 'secondary'}>{trigger.enabled ? 'Active' : 'Disabled'}</Badge>
                        </div>
                        <Button variant="ghost" size="icon" onClick={() => deleteTrigger(trigger.id)}>
                          <Trash2 className="h-4 w-4 text-destructive" />
                        </Button>
                      </div>

                      <div className="space-y-2">
                        <Label>Days</Label>
                        <div className="flex flex-wrap gap-2">
                          {DAYS_OF_WEEK.map((day) => (
                            <label key={day} className="flex items-center gap-1.5 cursor-pointer">
                              <Checkbox
                                checked={trigger.days.includes(day)}
                                onCheckedChange={(checked) => {
                                  const newDays = checked
                                    ? [...trigger.days, day]
                                    : trigger.days.filter(d => d !== day);
                                  updateTrigger(trigger.id, { days: newDays } as any);
                                }}
                              />
                              <span className="text-sm">{day}</span>
                            </label>
                          ))}
                        </div>
                      </div>

                      <div className="grid sm:grid-cols-2 gap-4">
                        <div className="space-y-2">
                          <Label>Time</Label>
                          <Input
                            type="time"
                            value={trigger.time}
                            onChange={(e) => updateTrigger(trigger.id, { time: e.target.value })}
                          />
                        </div>
                        <div className="space-y-2">
                          <Label>Timezone</Label>
                          <Select value={trigger.timezone} onValueChange={(v) => updateTrigger(trigger.id, { timezone: v } as any)}>
                            <SelectTrigger><SelectValue /></SelectTrigger>
                            <SelectContent>
                              {['UTC', 'America/New_York', 'America/Chicago', 'America/Denver', 'America/Los_Angeles', 'Europe/London', 'Europe/Paris', 'Europe/Berlin', 'Asia/Tokyo', 'Asia/Shanghai', 'Australia/Sydney'].map(tz => (
                                <SelectItem key={tz} value={tz}>{tz.replace(/_/g, ' ')}</SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        </div>
                      </div>

                      <div className="space-y-2">
                        <Label>Message</Label>
                        <Textarea
                          placeholder="Stream starts in 10 minutes! Get ready! 🎮"
                          value={trigger.response}
                          onChange={(e) => updateTrigger(trigger.id, { response: e.target.value })}
                          rows={2}
                        />
                      </div>
                    </CardContent>
                  </Card>
                ))}
              </TabsContent>

              {/* Nth Message Triggers */}
              <TabsContent value="nthMessage" className="space-y-4">
                <div className="flex justify-between items-center">
                  <p className="text-sm text-muted-foreground">React when a user sends their Nth message in the current stream</p>
                  <Button onClick={addNthMessageTrigger} size="sm"><Plus className="mr-2 h-4 w-4" />Add Nth Message Trigger</Button>
                </div>

                {nthMessageTriggers.length === 0 && (
                  <Card>
                    <CardContent className="py-12 text-center">
                      <Hash className="h-12 w-12 mx-auto mb-4 text-muted-foreground" />
                      <p className="text-muted-foreground mb-4">No Nth message triggers yet. Greet users on their first message or celebrate milestones!</p>
                      <Button onClick={addNthMessageTrigger}><Plus className="mr-2 h-4 w-4" />Add Nth Message Trigger</Button>
                    </CardContent>
                  </Card>
                )}

                {nthMessageTriggers.map((trigger) => (
                  <Card key={trigger.id} className={!trigger.enabled ? 'opacity-60' : ''}>
                    <CardContent className="pt-6 space-y-4">
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-3">
                          <Switch checked={trigger.enabled} onCheckedChange={(checked) => updateNthTrigger(trigger.id, { enabled: checked })} />
                          <Badge variant={trigger.enabled ? 'default' : 'secondary'}>{trigger.enabled ? 'Active' : 'Disabled'}</Badge>
                        </div>
                        <Button variant="ghost" size="icon" onClick={() => deleteNthTrigger(trigger.id)}>
                          <Trash2 className="h-4 w-4 text-destructive" />
                        </Button>
                      </div>
                      <div className="grid sm:grid-cols-2 gap-4">
                        <div className="space-y-2">
                          <Label>Message Number</Label>
                          <Input
                            type="number"
                            min={1}
                            value={trigger.messageNumber}
                            onChange={(e) => updateNthTrigger(trigger.id, { messageNumber: Math.max(1, parseInt(e.target.value) || 1) })}
                          />
                          <p className="text-xs text-muted-foreground">
                            Fire when a user sends their {trigger.messageNumber === 1 ? '1st' : trigger.messageNumber === 2 ? '2nd' : trigger.messageNumber === 3 ? '3rd' : `${trigger.messageNumber}th`} message this stream
                          </p>
                        </div>
                        <div className="space-y-2">
                          <Label>Once Per User</Label>
                          <div className="flex items-center gap-2 pt-2">
                            <Switch checked={trigger.cooldownPerUser} onCheckedChange={(checked) => updateNthTrigger(trigger.id, { cooldownPerUser: checked })} />
                            <span className="text-sm text-muted-foreground">{trigger.cooldownPerUser ? 'Only once per user per stream' : 'Every time they hit this count'}</span>
                          </div>
                        </div>
                      </div>
                      <div className="space-y-2">
                        <Label>Response</Label>
                        <Textarea
                          placeholder="Welcome {user}! 🎉 (message #{count})"
                          value={trigger.response}
                          onChange={(e) => updateNthTrigger(trigger.id, { response: e.target.value })}
                          rows={2}
                        />
                        <p className="text-xs text-muted-foreground">
                          Placeholders: <code className="bg-muted px-1 rounded">{'{user}'}</code> = sender's name, <code className="bg-muted px-1 rounded">{'{count}'}</code> = message count
                        </p>
                      </div>
                    </CardContent>
                  </Card>
                ))}
              </TabsContent>

              {/* AI Triggers */}
              <TabsContent value="ai" className="space-y-4">
                <div className="flex justify-between items-center">
                  <p className="text-sm text-muted-foreground">AI-powered autonomous chat bot with custom personality</p>
                  <Button onClick={addAiTrigger} size="sm"><Plus className="mr-2 h-4 w-4" />Add AI Trigger</Button>
                </div>

                {aiTriggers.length === 0 && (
                  <Card>
                    <CardContent className="py-12 text-center">
                      <Brain className="h-12 w-12 mx-auto mb-4 text-muted-foreground" />
                      <p className="text-muted-foreground mb-4">No AI triggers yet. Create an AI bot that autonomously decides when and what to say in chat.</p>
                      <Button onClick={addAiTrigger}><Plus className="mr-2 h-4 w-4" />Add AI Trigger</Button>
                    </CardContent>
                  </Card>
                )}

                {aiTriggers.map((trigger) => (
                  <Card key={trigger.id} className={!trigger.enabled ? 'opacity-60' : ''}>
                    <CardContent className="pt-6 space-y-4">
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-3">
                          <Switch checked={trigger.enabled} onCheckedChange={(checked) => updateAiTrigger(trigger.id, { enabled: checked })} />
                          <Badge variant={trigger.enabled ? 'default' : 'secondary'}>{trigger.enabled ? 'Active' : 'Disabled'}</Badge>
                        </div>
                        <Button variant="ghost" size="icon" onClick={() => deleteAiTrigger(trigger.id)}>
                          <Trash2 className="h-4 w-4 text-destructive" />
                        </Button>
                      </div>

                      <div className="space-y-2">
                        <Label>Personality</Label>
                        <Textarea
                          placeholder="You are a sarcastic bot that roasts viewers in a friendly way. You love puns and dad jokes."
                          value={trigger.personality}
                          onChange={(e) => updateAiTrigger(trigger.id, { personality: e.target.value })}
                          rows={3}
                        />
                        <p className="text-xs text-muted-foreground">Define who the bot is — its tone, character, and vibe</p>
                      </div>

                      <div className="space-y-2">
                        <Label>Instructions</Label>
                        <Textarea
                          placeholder="Only respond to about 20% of messages. Never be truly mean or hurtful. Make jokes about the streamer occasionally. If someone asks a genuine question, be helpful."
                          value={trigger.instructions}
                          onChange={(e) => updateAiTrigger(trigger.id, { instructions: e.target.value })}
                          rows={3}
                        />
                        <p className="text-xs text-muted-foreground">Tell the AI how to behave — how often to respond, what to avoid, etc.</p>
                      </div>

                      <div className="grid sm:grid-cols-2 gap-4">
                        <div className="space-y-2">
                          <Label>Cooldown: {trigger.cooldownSeconds}s</Label>
                          <Slider
                            value={[trigger.cooldownSeconds]}
                            onValueChange={([v]) => updateAiTrigger(trigger.id, { cooldownSeconds: v })}
                            min={5}
                            max={300}
                            step={5}
                          />
                          <p className="text-xs text-muted-foreground">Minimum seconds between AI responses</p>
                        </div>
                        <div className="space-y-2">
                          <Label>Chat History Size</Label>
                          <Input
                            type="number"
                            min={5}
                            max={50}
                            value={trigger.historySize}
                            onChange={(e) => updateAiTrigger(trigger.id, { historySize: Math.max(5, Math.min(50, parseInt(e.target.value) || 20)) })}
                          />
                          <p className="text-xs text-muted-foreground">How many recent messages the AI sees as context</p>
                        </div>
                      </div>

                      <div className="space-y-2 pt-2 border-t border-border">
                        <div className="flex items-center justify-between">
                          <Label>Heartbeat: {trigger.heartbeatMinutes === 0 ? 'Off' : `${trigger.heartbeatMinutes} min`}</Label>
                          <Badge variant={trigger.heartbeatMinutes > 0 ? 'default' : 'secondary'}>
                            {trigger.heartbeatMinutes > 0 ? 'Active' : 'Disabled'}
                          </Badge>
                        </div>
                        <Slider
                          value={[trigger.heartbeatMinutes]}
                          onValueChange={([v]) => updateAiTrigger(trigger.id, { heartbeatMinutes: v })}
                          min={0}
                          max={60}
                          step={5}
                        />
                        <p className="text-xs text-muted-foreground">
                          When enabled, the AI will periodically try to start conversations even when nobody is chatting. Set to 0 to disable. (5–60 min)
                        </p>
                      </div>
                    </CardContent>
                  </Card>
                ))}
              </TabsContent>
            </Tabs>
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
                  <Button variant="destructive" className="w-full" onClick={() => toggleBot(false)} disabled={toggling}>
                    <PowerOff className="mr-2 h-4 w-4" />{toggling ? 'Stopping...' : 'Stop Bot'}
                  </Button>
                ) : (
                  <Button className="w-full" onClick={() => toggleBot(true)} disabled={toggling || !hasTriggers}>
                    <Power className="mr-2 h-4 w-4" />{toggling ? 'Starting...' : 'Start Bot'}
                  </Button>
                )}

                {!hasTriggers && !config.botActive && (
                  <p className="text-xs text-muted-foreground flex items-start gap-1">
                    <AlertCircle className="h-3 w-3 mt-0.5 shrink-0" />
                    Add at least one trigger before starting the bot
                  </p>
                )}

                {config.botActive && (
                  <>
                    <div className="rounded-md bg-muted/50 border border-border p-3 text-xs text-muted-foreground space-y-1">
                      <p className="font-medium text-foreground flex items-center gap-1.5">
                        <AlertCircle className="h-3.5 w-3.5 text-amber-500" />
                        Auto-pause when offline
                      </p>
                      <p>The bot automatically pauses all triggers (chat, timed, AI) when your stream goes offline and resumes when you go live.</p>
                    </div>

                    {(() => {
                      const testActive = config.testModeUntil && new Date(config.testModeUntil).getTime() > Date.now();
                      const streamIsOffline = config.streamOnline !== true;
                      return (
                        <div className="space-y-2">
                          {testActive ? (
                            <div className="rounded-md bg-amber-500/10 border border-amber-500/30 p-3 text-xs space-y-2">
                              <p className="font-medium text-amber-500 flex items-center gap-1.5">
                                <FlaskConical className="h-3.5 w-3.5" />
                                Test mode active
                              </p>
                              <p className="text-muted-foreground">
                                Triggers will fire even while offline until {new Date(config.testModeUntil!).toLocaleTimeString()}.
                              </p>
                              <Button
                                variant="outline"
                                size="sm"
                                className="w-full"
                                onClick={async () => {
                                  const newConfig = { ...config, testModeUntil: null };
                                  setConfig(newConfig);
                                  await supabase.from("widgets").update({ config: JSON.parse(JSON.stringify(newConfig)) }).eq("id", id);
                                  toast({ title: "Test mode disabled" });
                                }}
                              >
                                Stop Test Mode
                              </Button>
                            </div>
                          ) : streamIsOffline ? (
                            <Button
                              variant="outline"
                              size="sm"
                              className="w-full gap-1.5"
                              onClick={async () => {
                                const until = new Date(Date.now() + 10 * 60 * 1000).toISOString();
                                const newConfig = { ...config, testModeUntil: until };
                                setConfig(newConfig);
                                await supabase.from("widgets").update({ config: JSON.parse(JSON.stringify(newConfig)) }).eq("id", id);
                                toast({ title: "Test mode enabled", description: "Triggers will fire for 10 minutes even while offline" });
                              }}
                            >
                              <FlaskConical className="h-3.5 w-3.5" />
                              Enable Test Mode (10 min)
                            </Button>
                          ) : null}
                        </div>
                      );
                    })()}
                  </>
                )}
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle className="text-base">How It Works</CardTitle>
              </CardHeader>
              <CardContent className="text-sm text-muted-foreground space-y-2">
                <p><strong>Chat triggers</strong> — respond to messages matching a pattern</p>
                <p><strong>Interval triggers</strong> — auto-send messages every X minutes while the bot is active</p>
                <p><strong>Scheduled triggers</strong> — send messages at specific times on selected days</p>
                <p><strong>Nth message triggers</strong> — react when a user sends their Nth message in the current stream (e.g. greet first-time chatters)</p>
                <p><strong>AI triggers</strong> — an AI bot with a custom personality that autonomously decides when to respond and what to say</p>
                <p className="pt-2">Save your config and start the bot. It runs server-side — no need to keep this page open.</p>
              </CardContent>
            </Card>

            {/* OBS Webhook Control */}
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-base">
                  <Webhook className="h-4 w-4" />
                  OBS Webhook Control
                </CardTitle>
                <CardDescription>
                  Control this bot from OBS scene changes via a secure webhook
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                {!config.webhookControlSecret ? (
                  <Button
                    variant="outline"
                    className="w-full"
                    onClick={async () => {
                      const bytes = crypto.getRandomValues(new Uint8Array(32));
                      const secret = Array.from(bytes).map(b => b.toString(16).padStart(2, '0')).join('');
                      const newConfig = { ...config, webhookControlSecret: secret };
                      setConfig(newConfig);
                      await supabase.from("widgets").update({ config: JSON.parse(JSON.stringify(newConfig)) }).eq("id", id);
                      toast({ title: "Webhook secret generated", description: "You can now use the webhook URL to control this bot" });
                    }}
                  >
                    Generate Webhook Secret
                  </Button>
                ) : (
                  <>
                    <div className="space-y-2">
                      <Label className="text-xs">Webhook URL</Label>
                      <div className="flex gap-1">
                        <Input
                          readOnly
                          value={`${window.location.origin.replace(/:\d+$/, '').replace('http://', 'https://')}/functions/v1/twitch-bot-control`}
                          className="text-xs font-mono"
                          onClick={(e) => (e.target as HTMLInputElement).select()}
                        />
                        <Button
                          variant="ghost"
                          size="icon"
                          onClick={() => {
                            const baseUrl = import.meta.env.VITE_SUPABASE_URL || `https://${import.meta.env.VITE_SUPABASE_PROJECT_ID}.supabase.co`;
                            navigator.clipboard.writeText(`${baseUrl}/functions/v1/twitch-bot-control`);
                            toast({ title: "Copied!" });
                          }}
                        >
                          <Copy className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    </div>

                    <div className="space-y-2">
                      <Label className="text-xs">Secret</Label>
                      <div className="flex gap-1">
                        <Input
                          readOnly
                          value={config.webhookControlSecret}
                          className="text-xs font-mono"
                          onClick={(e) => (e.target as HTMLInputElement).select()}
                        />
                        <Button variant="ghost" size="icon" onClick={() => { navigator.clipboard.writeText(config.webhookControlSecret!); toast({ title: "Copied!" }); }}>
                          <Copy className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    </div>

                    <div className="space-y-2">
                      <Label className="text-xs">Welcome Message (on start)</Label>
                      <Input
                        placeholder="e.g. Bot is now active! 🤖"
                        value={config.webhookWelcomeMessage || ''}
                        onChange={(e) => setConfig(prev => ({ ...prev, webhookWelcomeMessage: e.target.value }))}
                      />
                    </div>

                    <div className="space-y-2">
                      <Label className="text-xs">Goodbye Message (on stop)</Label>
                      <Input
                        placeholder="e.g. Bot going offline, see you! 👋"
                        value={config.webhookGoodbyeMessage || ''}
                        onChange={(e) => setConfig(prev => ({ ...prev, webhookGoodbyeMessage: e.target.value }))}
                      />
                    </div>

                    <div className="flex gap-2">
                      <Button
                        variant="outline"
                        size="sm"
                        className="flex-1"
                        onClick={async () => {
                          const bytes = crypto.getRandomValues(new Uint8Array(32));
                          const secret = Array.from(bytes).map(b => b.toString(16).padStart(2, '0')).join('');
                          const newConfig = { ...config, webhookControlSecret: secret };
                          setConfig(newConfig);
                          await supabase.from("widgets").update({ config: JSON.parse(JSON.stringify(newConfig)) }).eq("id", id);
                          toast({ title: "Secret regenerated", description: "Old secret is now invalid" });
                        }}
                      >
                        <RefreshCw className="mr-1 h-3 w-3" />Regenerate
                      </Button>
                      <Button
                        variant="destructive"
                        size="sm"
                        className="flex-1"
                        onClick={async () => {
                          const newConfig = { ...config, webhookControlSecret: null };
                          setConfig(newConfig);
                          await supabase.from("widgets").update({ config: JSON.parse(JSON.stringify(newConfig)) }).eq("id", id);
                          toast({ title: "Webhook revoked", description: "Webhook control is now disabled" });
                        }}
                      >
                        <X className="mr-1 h-3 w-3" />Revoke
                      </Button>
                    </div>

                    {/* OBS Lua Script */}
                    <WebhookLuaScript
                      webhookUrl={(() => {
                        const baseUrl = import.meta.env.VITE_SUPABASE_URL || `https://${import.meta.env.VITE_SUPABASE_PROJECT_ID}.supabase.co`;
                        return `${baseUrl}/functions/v1/twitch-bot-control`;
                      })()}
                      secret={config.webhookControlSecret}
                    />
                  </>
                )}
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
              Your Twitch connection is missing required bot scopes (<code className="bg-muted px-1 rounded text-xs">user:bot</code>, <code className="bg-muted px-1 rounded text-xs">channel:bot</code>). Please disconnect and reconnect your Twitch account below to grant the required permissions.
            </DialogDescription>
          </DialogHeader>
          <TwitchConnectionCard
            twitchUsername={twitchSettings.twitchUsername}
            isConnected={twitchSettings.isConnected}
            onDisconnected={() => { twitchSettings.refetch(); }}
          />
        </DialogContent>
      </Dialog>
    </div>
  );
}
