import { useEffect, useState } from "react";
import { useNavigate, useParams, Link } from "react-router-dom";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { useToast } from "@/hooks/use-toast";
import { useTwitchSettings } from "@/hooks/useTwitchSettings";
import { ArrowLeft, Copy, Plus, Trash2, RefreshCw, GripVertical, ChevronUp, ChevronDown, Settings, CheckCircle2 } from "lucide-react";


interface CreditsSection {
  id: string;
  title: string;
  enabled: boolean;
  dataType: 'subscribers' | 'followers' | 'chatters' | 'cheerers' | 'moderators' | 'vips' | 'custom' | 'top_cheerers_day' | 'top_cheerers_week' | 'recent_followers' | 'recent_subscribers';
  customNames?: string[];
}

interface CreditsConfig {
  sections: CreditsSection[];
  fontSize: number;
  fontColor: string;
  titleFontSize: number;
  titleColor: string;
  scrollSpeed: number;
  backgroundColor: string;
  showBackground: boolean;
  excludedNames: string[];
}

interface WidgetData {
  id: string;
  name: string;
  config: CreditsConfig;
}

interface TwitchConnection {
  twitch_username: string;
  client_id: string;
}

const defaultSections: CreditsSection[] = [
  { id: '1', title: 'Subscribers', enabled: true, dataType: 'subscribers' },
  { id: '2', title: 'Followers', enabled: true, dataType: 'followers' },
  { id: '3', title: 'Top Cheerers', enabled: false, dataType: 'cheerers' },
  { id: '4', title: 'Chatters', enabled: false, dataType: 'chatters' },
  { id: '5', title: 'Moderators', enabled: false, dataType: 'moderators' },
  { id: '6', title: 'VIPs', enabled: false, dataType: 'vips' },
  { id: '7', title: 'Top Cheerers (Today)', enabled: false, dataType: 'top_cheerers_day' },
  { id: '8', title: 'Top Cheerers (This Week)', enabled: false, dataType: 'top_cheerers_week' },
  { id: '9', title: 'Recent Followers', enabled: false, dataType: 'recent_followers' },
  { id: '10', title: 'Recent Subscribers', enabled: false, dataType: 'recent_subscribers' },
];

export default function CreditsConfig() {
  const { id } = useParams();
  const [widget, setWidget] = useState<WidgetData | null>(null);
  const [loading, setLoading] = useState(true);
  const [twitchConnection, setTwitchConnection] = useState<TwitchConnection | null>(null);
  const [twitchData, setTwitchData] = useState<Record<string, any[]>>({});
  const [fetchingData, setFetchingData] = useState(false);
  const [clientId, setClientId] = useState('');
  const [clientSecret, setClientSecret] = useState('');
  const { user, loading: authLoading } = useAuth();
  const navigate = useNavigate();
  const { toast } = useToast();

  useEffect(() => {
    // Wait for auth to finish loading
    if (authLoading) return;
    
    if (!user) {
      navigate("/auth");
      return;
    }
    fetchWidget();
    fetchTwitchConnection();
  }, [id, user, authLoading]);

  const fetchWidget = async () => {
    try {
      const { data, error } = await supabase
        .from("widgets")
        .select("*")
        .eq("id", id)
        .eq("user_id", user?.id)
        .single();

      if (error || !data) {
        toast({ variant: "destructive", title: "Error", description: "Widget not found or access denied" });
        navigate("/dashboard");
        return;
      }

      const rawConfig = data.config as Record<string, unknown>;
      const savedSections = (rawConfig?.sections as CreditsSection[]) || [];
      
      // Merge saved sections with any new default sections that don't exist yet
      const existingDataTypes = new Set(savedSections.map(s => s.dataType));
      const missingSections = defaultSections.filter(s => !existingDataTypes.has(s.dataType));
      const mergedSections = [...savedSections, ...missingSections];
      
      const config: CreditsConfig = {
        sections: mergedSections,
        fontSize: (rawConfig?.fontSize as number) || 24,
        fontColor: (rawConfig?.fontColor as string) || '#ffffff',
        titleFontSize: (rawConfig?.titleFontSize as number) || 32,
        titleColor: (rawConfig?.titleColor as string) || '#ffffff',
        scrollSpeed: (rawConfig?.scrollSpeed as number) || 50,
        backgroundColor: (rawConfig?.backgroundColor as string) || '#000000',
        showBackground: (rawConfig?.showBackground as boolean) || false,
        excludedNames: (rawConfig?.excludedNames as string[]) || [],
      };
      setWidget({ ...data, config } as WidgetData);
    } catch (err) {
      console.error("Error fetching widget:", err);
      toast({ variant: "destructive", title: "Error", description: "Failed to load widget" });
      navigate("/dashboard");
    } finally {
      setLoading(false);
    }
  };

  const fetchTwitchConnection = async () => {
    try {
      const { data } = await supabase
        .from("twitch_connections")
        .select("twitch_username, client_id")
        .eq("user_id", user?.id)
        .maybeSingle();

      if (data) {
        setTwitchConnection(data);
      }
    } catch (err) {
      console.error("Error fetching twitch connection:", err);
    }
  };

  const updateWidget = async (updates: { name?: string; config?: CreditsConfig }) => {
    if (!widget) return;
    const { error } = await supabase.from("widgets").update(updates as any).eq("id", widget.id);
    if (error) {
      toast({ variant: "destructive", title: "Error", description: "Failed to update widget" });
    }
  };

  const handleConfigChange = (key: keyof CreditsConfig, value: any) => {
    if (!widget) return;
    const newConfig = { ...widget.config, [key]: value };
    setWidget({ ...widget, config: newConfig });
    updateWidget({ config: newConfig });
  };

  const handleSectionChange = (sectionId: string, key: keyof CreditsSection, value: any) => {
    if (!widget) return;
    const newSections = widget.config.sections.map(s => s.id === sectionId ? { ...s, [key]: value } : s);
    handleConfigChange('sections', newSections);
  };

  const addCustomSection = () => {
    if (!widget) return;
    const newSection: CreditsSection = { id: Date.now().toString(), title: 'Custom Section', enabled: true, dataType: 'custom', customNames: [] };
    handleConfigChange('sections', [...widget.config.sections, newSection]);
  };

  const removeSection = (sectionId: string) => {
    if (!widget) return;
    handleConfigChange('sections', widget.config.sections.filter(s => s.id !== sectionId));
  };

  const moveSection = (sectionId: string, direction: 'up' | 'down') => {
    if (!widget) return;
    const sections = [...widget.config.sections];
    const index = sections.findIndex(s => s.id === sectionId);
    if (index === -1) return;
    
    const newIndex = direction === 'up' ? index - 1 : index + 1;
    if (newIndex < 0 || newIndex >= sections.length) return;
    
    [sections[index], sections[newIndex]] = [sections[newIndex], sections[index]];
    handleConfigChange('sections', sections);
  };

  const handleNameChange = (name: string) => {
    if (!widget) return;
    setWidget({ ...widget, name });
    updateWidget({ name });
  };

  const copyOverlayUrl = () => {
    navigator.clipboard.writeText(`${window.location.origin}/overlay/${id}`);
    toast({ title: "Copied!", description: "Overlay URL copied to clipboard" });
  };

  const startTwitchOAuth = () => {
    if (!clientId || !clientSecret) {
      toast({ variant: "destructive", title: "Error", description: "Please enter your Twitch Client ID and Secret" });
      return;
    }
    sessionStorage.setItem('twitch_client_id', clientId);
    sessionStorage.setItem('twitch_client_secret', clientSecret);
    const redirectUri = `${window.location.origin}/twitch-callback`;
    const scopes = ['channel:read:subscriptions', 'moderator:read:followers', 'moderator:read:chatters', 'bits:read', 'moderation:read', 'channel:read:vips'].join(' ');
    window.location.href = `https://id.twitch.tv/oauth2/authorize?client_id=${clientId}&redirect_uri=${encodeURIComponent(redirectUri)}&response_type=code&scope=${encodeURIComponent(scopes)}`;
  };

  const fetchTwitchData = async () => {
    if (!twitchConnection) return;
    setFetchingData(true);
    try {
      const enabledTypes = widget?.config.sections.filter(s => s.enabled && s.dataType !== 'custom').map(s => s.dataType) || [];
      if (enabledTypes.length === 0) {
        toast({ title: "No sections", description: "Enable at least one Twitch data section" });
        return;
      }
      const { data, error } = await supabase.functions.invoke('twitch-data', { body: { user_id: user?.id, data_types: enabledTypes } });
      if (error) throw error;
      setTwitchData(data);
      toast({ title: "Data fetched!", description: `Fetched data for ${enabledTypes.length} sections` });
    } catch (error: any) {
      toast({ variant: "destructive", title: "Error", description: error.message || "Failed to fetch Twitch data" });
    } finally {
      setFetchingData(false);
    }
  };

  const disconnectTwitch = async () => {
    try {
      const { error } = await supabase
        .from("twitch_connections")
        .delete()
        .eq("user_id", user?.id);

      if (error) throw error;

      setTwitchConnection(null);
      setTwitchData({});
      toast({ title: "Disconnected", description: "Twitch account disconnected. You can reconnect with new credentials." });
    } catch (error: any) {
      toast({ variant: "destructive", title: "Error", description: error.message || "Failed to disconnect Twitch" });
    }
  };

  if (loading || authLoading) {
    return <div className="min-h-screen flex items-center justify-center bg-background"><p className="text-muted-foreground">Loading...</p></div>;
  }

  if (!widget) {
    return <div className="min-h-screen flex items-center justify-center bg-background"><p className="text-muted-foreground">Widget not found</p></div>;
  }

  return (
    <div className="min-h-screen bg-background">
      <header className="border-b border-border">
        <div className="container mx-auto px-4 py-4">
          <Button variant="ghost" onClick={() => navigate("/dashboard")}><ArrowLeft className="mr-2 h-4 w-4" />Back to Dashboard</Button>
        </div>
      </header>

      <main className="container mx-auto px-4 py-8 grid lg:grid-cols-2 gap-8">
        <div className="space-y-6">
          <Card>
            <CardHeader><CardTitle>Widget Settings</CardTitle><CardDescription>Configure your credits widget</CardDescription></CardHeader>
            <CardContent className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="name">Widget Name</Label>
                <Input id="name" value={widget.name} onChange={(e) => handleNameChange(e.target.value)} />
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label htmlFor="fontSize">Name Font Size</Label>
                  <Input id="fontSize" type="number" value={widget.config.fontSize} onChange={(e) => handleConfigChange("fontSize", parseInt(e.target.value))} min="12" max="100" />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="titleFontSize">Title Font Size</Label>
                  <Input id="titleFontSize" type="number" value={widget.config.titleFontSize} onChange={(e) => handleConfigChange("titleFontSize", parseInt(e.target.value))} min="16" max="120" />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label htmlFor="fontColor">Text Color</Label>
                  <div className="flex gap-2">
                    <Input id="fontColor" type="color" value={widget.config.fontColor} onChange={(e) => handleConfigChange("fontColor", e.target.value)} className="w-16 h-10" />
                    <Input value={widget.config.fontColor} onChange={(e) => handleConfigChange("fontColor", e.target.value)} className="flex-1" />
                  </div>
                </div>
                <div className="space-y-2">
                  <Label htmlFor="titleColor">Title Color</Label>
                  <div className="flex gap-2">
                    <Input id="titleColor" type="color" value={widget.config.titleColor} onChange={(e) => handleConfigChange("titleColor", e.target.value)} className="w-16 h-10" />
                    <Input value={widget.config.titleColor} onChange={(e) => handleConfigChange("titleColor", e.target.value)} className="flex-1" />
                  </div>
                </div>
              </div>
              <div className="space-y-2">
                <Label htmlFor="scrollSpeed">Scroll Speed (px/sec)</Label>
                <Input id="scrollSpeed" type="number" value={widget.config.scrollSpeed} onChange={(e) => handleConfigChange("scrollSpeed", parseInt(e.target.value))} min="10" max="200" />
              </div>
              <div className="flex items-center space-x-2">
                <Checkbox id="showBackground" checked={widget.config.showBackground} onCheckedChange={(checked) => handleConfigChange("showBackground", checked)} />
                <Label htmlFor="showBackground">Show Background</Label>
              </div>
              {widget.config.showBackground && (
                <div className="space-y-2">
                  <Label htmlFor="backgroundColor">Background Color</Label>
                  <div className="flex gap-2">
                    <Input id="backgroundColor" type="color" value={widget.config.backgroundColor} onChange={(e) => handleConfigChange("backgroundColor", e.target.value)} className="w-16 h-10" />
                    <Input value={widget.config.backgroundColor} onChange={(e) => handleConfigChange("backgroundColor", e.target.value)} className="flex-1" />
                  </div>
                </div>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Twitch Connection</CardTitle>
              <CardDescription>{twitchConnection ? `Connected as ${twitchConnection.twitch_username}` : 'Connect your Twitch account to fetch data'}</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              {!twitchConnection ? (
                <>
                  <div className="space-y-2">
                    <Label htmlFor="clientId">Twitch Client ID</Label>
                    <Input id="clientId" value={clientId} onChange={(e) => setClientId(e.target.value)} placeholder="Your Twitch app client ID" />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="clientSecret">Twitch Client Secret</Label>
                    <Input id="clientSecret" type="password" value={clientSecret} onChange={(e) => setClientSecret(e.target.value)} placeholder="Your Twitch app client secret" />
                  </div>
                  <Button onClick={startTwitchOAuth}><ExternalLink className="mr-2 h-4 w-4" />Connect Twitch</Button>
                  <p className="text-sm text-muted-foreground">Create a Twitch app at <a href="https://dev.twitch.tv/console/apps" target="_blank" rel="noopener noreferrer" className="underline">dev.twitch.tv</a>. Set redirect URL to: {window.location.origin}/twitch-callback</p>
                </>
              ) : (
                <div className="space-y-4">
                  <div className="flex gap-2">
                    <Button onClick={fetchTwitchData} disabled={fetchingData} className="flex-1">
                      <RefreshCw className={`mr-2 h-4 w-4 ${fetchingData ? 'animate-spin' : ''}`} />
                      {fetchingData ? 'Fetching...' : 'Fetch Data'}
                    </Button>
                    <Button variant="destructive" onClick={disconnectTwitch}>
                      <Unlink className="mr-2 h-4 w-4" />Disconnect
                    </Button>
                  </div>
                  <p className="text-sm text-muted-foreground">
                    If your credentials are invalid, disconnect and reconnect with new credentials.
                  </p>
                </div>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Exclude Usernames</CardTitle>
              <CardDescription>Hide specific usernames from all sections (e.g., bots)</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="space-y-2">
                <Label>Excluded Names (one per line)</Label>
                <textarea 
                  className="w-full min-h-[100px] p-2 rounded-md border border-input bg-background text-sm"
                  value={(widget.config.excludedNames || []).join('\n')} 
                  onChange={(e) => handleConfigChange('excludedNames', e.target.value.split('\n').filter(n => n.trim()))} 
                  placeholder="Enter usernames to exclude, one per line (e.g., Nightbot, StreamElements)"
                />
              </div>
              <p className="text-sm text-muted-foreground">
                These usernames will be hidden from all Twitch data sections. Matching is case-insensitive.
              </p>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="flex flex-row items-center justify-between">
              <div><CardTitle>Credit Sections</CardTitle><CardDescription>Configure which sections to show</CardDescription></div>
              <Button variant="outline" size="sm" onClick={addCustomSection}><Plus className="mr-2 h-4 w-4" />Add Custom</Button>
            </CardHeader>
            <CardContent className="space-y-4">
              {widget.config.sections.map((section, index) => (
                <div key={section.id} className="border border-border rounded-lg p-4 space-y-3">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-3">
                      <div className="flex flex-col">
                        <Button 
                          variant="ghost" 
                          size="icon" 
                          className="h-6 w-6" 
                          onClick={() => moveSection(section.id, 'up')}
                          disabled={index === 0}
                        >
                          <ChevronUp className="h-4 w-4" />
                        </Button>
                        <Button 
                          variant="ghost" 
                          size="icon" 
                          className="h-6 w-6" 
                          onClick={() => moveSection(section.id, 'down')}
                          disabled={index === widget.config.sections.length - 1}
                        >
                          <ChevronDown className="h-4 w-4" />
                        </Button>
                      </div>
                      <Checkbox checked={section.enabled} onCheckedChange={(checked) => handleSectionChange(section.id, 'enabled', checked)} />
                      <Input value={section.title} onChange={(e) => handleSectionChange(section.id, 'title', e.target.value)} className="w-48" />
                    </div>
                    {section.dataType === 'custom' && <Button variant="ghost" size="icon" onClick={() => removeSection(section.id)}><Trash2 className="h-4 w-4" /></Button>}
                  </div>
                  {section.dataType === 'custom' && section.enabled && (
                    <div className="space-y-2">
                      <Label>Names (one per line)</Label>
                      <textarea className="w-full min-h-[100px] p-2 rounded-md border border-input bg-background text-sm" value={(section.customNames || []).join('\n')} onChange={(e) => handleSectionChange(section.id, 'customNames', e.target.value.split('\n').filter(n => n.trim()))} placeholder="Enter names, one per line" />
                    </div>
                  )}
                  {section.dataType !== 'custom' && <p className="text-sm text-muted-foreground">Data type: {section.dataType}{twitchData[section.dataType] && <span className="ml-2">({twitchData[section.dataType].length} items)</span>}</p>}
                </div>
              ))}
            </CardContent>
          </Card>

          <Card>
            <CardHeader><CardTitle>Overlay URL</CardTitle><CardDescription>Use this URL in your streaming software</CardDescription></CardHeader>
            <CardContent>
              <div className="flex gap-2">
                <Input value={`${window.location.origin}/overlay/${id}`} readOnly className="flex-1" />
                <Button onClick={copyOverlayUrl}><Copy className="h-4 w-4" /></Button>
              </div>
            </CardContent>
          </Card>
        </div>

        <div>
          <Card>
            <CardHeader><CardTitle>Preview</CardTitle><CardDescription>Live preview at 1080x720 resolution</CardDescription></CardHeader>
            <CardContent className="bg-black rounded-lg overflow-hidden p-0">
              <div className="w-full" style={{ aspectRatio: '1080 / 720' }}>
                <iframe
                  src={`${window.location.origin}/overlay/${id}`}
                  className="w-full h-full border-0"
                  title="Widget Preview"
                />
              </div>
            </CardContent>
          </Card>
        </div>
      </main>
    </div>
  );
}
