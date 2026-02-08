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
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useToast } from "@/hooks/use-toast";
import { ArrowLeft, Copy, ExternalLink } from "lucide-react";
import ChatWidget from "@/components/ChatWidget";

interface ChatConfig {
  channel: string;
  theme: 'light' | 'dark';
  width: number;
  height: number;
  showHeader: boolean;
  borderRadius: number;
  opacity: number;
  backgroundColor: string;
  showBackground: boolean;
}

const defaultConfig: ChatConfig = {
  channel: '',
  theme: 'dark',
  width: 400,
  height: 600,
  showHeader: false,
  borderRadius: 0,
  opacity: 100,
  backgroundColor: '#000000',
  showBackground: false,
};

export default function ChatConfig() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  const { toast } = useToast();
  const [name, setName] = useState("New Chat");
  const [config, setConfig] = useState<ChatConfig>(defaultConfig);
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
    setConfig({ ...defaultConfig, ...(data.config as unknown as ChatConfig) });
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
          <div className="space-y-6">
            <Card>
              <CardHeader>
                <CardTitle>Channel Settings</CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="space-y-2">
                  <Label>Twitch Channel</Label>
                  <Input
                    value={config.channel}
                    onChange={(e) => setConfig({ ...config, channel: e.target.value.toLowerCase().trim() })}
                    placeholder="Enter channel name (e.g., shroud)"
                  />
                  <p className="text-xs text-muted-foreground">
                    Enter the Twitch username of the channel whose chat you want to display
                  </p>
                </div>

                <div className="space-y-2">
                  <Label>Theme</Label>
                  <Select
                    value={config.theme}
                    onValueChange={(value: 'light' | 'dark') => setConfig({ ...config, theme: value })}
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="dark">Dark</SelectItem>
                      <SelectItem value="light">Light</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </CardContent>
            </Card>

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
                  <Label>Border Radius: {config.borderRadius}px</Label>
                  <Slider
                    value={[config.borderRadius]}
                    onValueChange={([value]) => setConfig({ ...config, borderRadius: value })}
                    min={0}
                    max={50}
                    step={1}
                  />
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>Appearance</CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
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
                  <ChatWidget config={config} isPreview={true} />
                </div>
                <p className="text-xs text-muted-foreground mt-2 text-center">
                  Note: Chat embed may not display in preview due to security restrictions. Use "Preview" button to test.
                </p>
              </CardContent>
            </Card>
          </div>
        </div>
      </main>
    </div>
  );
}
