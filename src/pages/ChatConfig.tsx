import { useEffect, useState } from "react";
import { useParams, useNavigate } from "react-router-dom";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Slider } from "@/components/ui/slider";
import { Switch } from "@/components/ui/switch";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { useToast } from "@/hooks/use-toast";
import { useTwitchSettings } from "@/hooks/useTwitchSettings";
import { ArrowLeft, Copy, ExternalLink, Settings, CheckCircle2 } from "lucide-react";
import TwitchChatRenderer, { type ChatStyleConfig } from "@/components/chat/TwitchChatRenderer";
import ChatStyleControls from "@/components/chat/ChatStyleControls";
import TwitchConnectionCard from "@/components/TwitchConnectionCard";

interface ChatConfig {
  channel: string;
  width: number;
  height: number;
  opacity: number;
  backgroundColor: string;
  showBackground: boolean;
  style: ChatStyleConfig;
}

const defaultStyleConfig: ChatStyleConfig = {
  fontSize: 16,
  fontFamily: 'sans',
  messageColor: '#ffffff',
  messageBgColor: '#000000',
  messageBgEnabled: false,
  messageBgOpacity: 50,
  messageSpacing: 4,
  messagePadding: 8,
  messageBorderRadius: 4,
  showUsernames: true,
  usernameStyle: 'inline',
  usernameBold: true,
  useUserColors: true,
  defaultUsernameColor: '#9147ff',
  showBadges: true,
  badgeSize: 18,
  animationStyle: 'fade',
  animationDuration: 300,
  maxMessages: 50,
  scrollDirection: 'bottom-to-top',
  textShadowEnabled: true,
  textShadowColor: '#000000',
  textShadowBlur: 2,
  show7TVEmotes: true,
};

const defaultConfig: ChatConfig = {
  channel: '',
  width: 400,
  height: 600,
  opacity: 100,
  backgroundColor: '#000000',
  showBackground: false,
  style: defaultStyleConfig,
};

export default function ChatConfigPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  const { toast } = useToast();
  const { twitchUsername, isConnected, loading: twitchLoading, refetch: refetchTwitch } = useTwitchSettings();
  const [name, setName] = useState("New Chat");
  const [config, setConfig] = useState<ChatConfig>(defaultConfig);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!user) {
      navigate("/auth");
      return;
    }
    fetchWidget();
  }, [user, id, navigate]);

  const fetchWidget = async () => {
    const { data, error } = await supabase
      .from("widgets")
      .select("*")
      .eq("id", id)
      .eq("user_id", user?.id)
      .single();

    if (error || !data) {
      toast({ variant: "destructive", title: "Error", description: "Widget not found" });
      navigate("/dashboard");
      return;
    }

    setName(data.name);
    const savedConfig = data.config as unknown as ChatConfig;
    setConfig({ 
      ...defaultConfig, 
      ...savedConfig,
      style: { ...defaultStyleConfig, ...(savedConfig?.style || {}) }
    });
    // If the widget has a channel override saved, use it
    if (savedConfig?.channel && savedConfig.channel !== '') {
      setChannelOverride(savedConfig.channel);
    }
    setLoading(false);
  };

  const saveConfig = async () => {
    setSaving(true);
    const { error } = await supabase
      .from("widgets")
      .update({ name, config: JSON.parse(JSON.stringify(config)) })
      .eq("id", id);

    if (error) {
      toast({ variant: "destructive", title: "Error", description: "Failed to save" });
    } else {
      toast({ title: "Saved", description: "Widget configuration saved" });
    }
    setSaving(false);
  };

  const copyOverlayUrl = () => {
    navigator.clipboard.writeText(`${window.location.origin}/overlay/${id}`);
    toast({ title: "Copied!", description: "Overlay URL copied to clipboard" });
  };

  const openOverlay = () => {
    window.open(`${window.location.origin}/overlay/${id}`, '_blank');
  };

  const updateStyle = (newStyle: ChatStyleConfig) => {
    setConfig({ ...config, style: newStyle });
  };

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background">
        <p className="text-muted-foreground">Loading...</p>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background">
      <header className="border-b border-border">
        <div className="container mx-auto px-4 py-4 flex justify-between items-center">
          <div className="flex items-center gap-4">
            <Button variant="ghost" onClick={() => navigate("/dashboard")}>
              <ArrowLeft className="mr-2 h-4 w-4" />Back
            </Button>
            <Input
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="text-xl font-bold w-64"
            />
          </div>
          <div className="flex gap-2">
            <Button variant="outline" onClick={copyOverlayUrl}>
              <Copy className="mr-2 h-4 w-4" />Copy URL
            </Button>
            <Button variant="outline" onClick={openOverlay}>
              <ExternalLink className="mr-2 h-4 w-4" />Preview
            </Button>
            <Button onClick={saveConfig} disabled={saving}>
              {saving ? "Saving..." : "Save"}
            </Button>
          </div>
        </div>
      </header>

      <main className="container mx-auto px-4 py-8">
        <div className="grid lg:grid-cols-2 gap-8">
          {/* Configuration Panel */}
          <div className="space-y-6 max-h-[calc(100vh-200px)] overflow-y-auto pr-2">
            <Tabs defaultValue="channel" className="w-full">
              <TabsList className="grid w-full grid-cols-3">
                <TabsTrigger value="channel">Channel</TabsTrigger>
                <TabsTrigger value="size">Size</TabsTrigger>
                <TabsTrigger value="style">Styling</TabsTrigger>
              </TabsList>

              <TabsContent value="channel" className="space-y-4 mt-4">
                <Card>
                  <CardHeader>
                    <CardTitle>Channel Settings</CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    {isConnected && twitchUsername ? (
                      <div className="space-y-2">
                        <p className="text-sm text-muted-foreground">
                          Using your Twitch channel: <span className="font-medium text-foreground">{twitchUsername}</span>
                        </p>
                        <div className="space-y-2">
                          <Label>Channel Override (optional)</Label>
                          <Input
                            value={channelOverride}
                            onChange={(e) => {
                              const val = e.target.value.toLowerCase().trim();
                              setChannelOverride(val);
                              setConfig({ ...config, channel: val });
                            }}
                            placeholder="Leave empty to use your channel"
                          />
                          <p className="text-xs text-muted-foreground">
                            Override to display a different channel's chat
                          </p>
                        </div>
                      </div>
                    ) : (
                      <div className="space-y-3">
                        <div className="space-y-2">
                          <Label>Twitch Channel</Label>
                          <Input
                            value={config.channel}
                            onChange={(e) => setConfig({ ...config, channel: e.target.value.toLowerCase().trim() })}
                            placeholder="Enter channel name (e.g., shroud)"
                          />
                        </div>
                        <Button variant="outline" size="sm" onClick={() => navigate("/settings")}>
                          <Settings className="mr-2 h-4 w-4" />Connect Twitch in Settings
                        </Button>
                      </div>
                    )}
                  </CardContent>
                </Card>
              </TabsContent>

              <TabsContent value="size" className="space-y-4 mt-4">
                <Card>
                  <CardHeader>
                    <CardTitle>Size & Position</CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    <div className="space-y-2">
                      <Label>Width: {config.width}px</Label>
                      <Slider
                        value={[config.width]}
                        onValueChange={([value]) => setConfig({ ...config, width: value })}
                        min={200}
                        max={800}
                        step={10}
                      />
                    </div>

                    <div className="space-y-2">
                      <Label>Height: {config.height}px</Label>
                      <Slider
                        value={[config.height]}
                        onValueChange={([value]) => setConfig({ ...config, height: value })}
                        min={200}
                        max={1200}
                        step={10}
                      />
                    </div>

                    <div className="space-y-2">
                      <Label>Opacity: {config.opacity}%</Label>
                      <Slider
                        value={[config.opacity]}
                        onValueChange={([value]) => setConfig({ ...config, opacity: value })}
                        min={10}
                        max={100}
                        step={5}
                      />
                    </div>

                    <div className="flex items-center justify-between">
                      <Label>Show Background</Label>
                      <Switch
                        checked={config.showBackground}
                        onCheckedChange={(checked) => setConfig({ ...config, showBackground: checked })}
                      />
                    </div>

                    {config.showBackground && (
                      <div className="space-y-2">
                        <Label>Background Color</Label>
                        <div className="flex gap-2">
                          <Input
                            type="color"
                            value={config.backgroundColor}
                            onChange={(e) => setConfig({ ...config, backgroundColor: e.target.value })}
                            className="w-12 h-10 p-1 cursor-pointer"
                          />
                          <Input
                            value={config.backgroundColor}
                            onChange={(e) => setConfig({ ...config, backgroundColor: e.target.value })}
                            className="flex-1"
                          />
                        </div>
                      </div>
                    )}
                  </CardContent>
                </Card>
              </TabsContent>

              <TabsContent value="style" className="space-y-4 mt-4">
                <ChatStyleControls style={config.style} onChange={updateStyle} />
              </TabsContent>
            </Tabs>
          </div>

          {/* Preview Panel */}
          <div className="lg:sticky lg:top-8">
            <Card>
              <CardHeader>
                <CardTitle>Preview</CardTitle>
              </CardHeader>
              <CardContent>
                <div 
                  className="rounded-lg overflow-hidden border border-border"
                  style={{ 
                    height: '500px',
                    background: 'repeating-conic-gradient(hsl(var(--muted)) 0% 25%, hsl(var(--background)) 0% 50%) 50%/20px 20px'
                  }}
                >
                  <div 
                    className="h-full flex items-center justify-center"
                    style={{
                      opacity: config.opacity / 100,
                      backgroundColor: config.showBackground ? config.backgroundColor : 'transparent',
                    }}
                  >
                    <TwitchChatRenderer
                      channel={channelOverride || config.channel || twitchUsername || ''}
                      style={config.style}
                      containerWidth={Math.min(config.width, 380)}
                      containerHeight={480}
                    />
                  </div>
                </div>
                <p className="text-xs text-muted-foreground mt-2 text-center">
                  Live chat preview - messages will appear when someone chats
                </p>
              </CardContent>
            </Card>
          </div>
        </div>
      </main>
    </div>
  );
}
