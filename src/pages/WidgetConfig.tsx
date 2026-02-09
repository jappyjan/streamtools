import { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Checkbox } from "@/components/ui/checkbox";
import { useToast } from "@/hooks/use-toast";
import { ArrowLeft, Copy } from "lucide-react";
import TimerWidget from "@/components/TimerWidget";

interface WidgetData {
  id: string;
  name: string;
  config: {
    duration: number;
    mode: "countdown" | "countup";
    countdown_type?: "duration" | "datetime";
    target_datetime?: string;
    fontSize: number;
    fontColor: string;
    start_timestamp?: string | null;
    is_running?: boolean;
    current_time?: number;
    completion_behavior?: "keep" | "hide" | "message";
    completion_message?: string;
    completion_blink?: boolean;
    completion_color?: string;
  };
}

export default function WidgetConfig() {
  const { id } = useParams();
  const [widget, setWidget] = useState<WidgetData | null>(null);
  const [loading, setLoading] = useState(true);
  const { user } = useAuth();
  const navigate = useNavigate();
  const { toast } = useToast();

  useEffect(() => {
    if (!user) {
      navigate("/auth");
      return;
    }
    fetchWidget();
  }, [id, user, navigate]);

  const fetchWidget = async () => {
    const { data, error } = await supabase
      .from("widgets")
      .select("*")
      .eq("id", id)
      .eq("user_id", user?.id)
      .single();

    if (error || !data) {
      toast({
        variant: "destructive",
        title: "Error",
        description: "Widget not found or access denied",
      });
      navigate("/dashboard");
    } else {
      setWidget(data as any);
    }
    setLoading(false);
  };

  const updateWidget = async (updates: Partial<WidgetData>) => {
    if (!widget) return;

    const { error } = await supabase
      .from("widgets")
      .update(updates)
      .eq("id", widget.id);

    if (error) {
      toast({
        variant: "destructive",
        title: "Error",
        description: "Failed to update widget",
      });
    }
  };

  const handleConfigChange = (key: string, value: any) => {
    if (!widget) return;
    
    const newConfig = { ...widget.config, [key]: value };
    setWidget({ ...widget, config: newConfig });
    updateWidget({ config: newConfig });
  };

  const handleNameChange = (name: string) => {
    if (!widget) return;
    setWidget({ ...widget, name });
    updateWidget({ name });
  };

  const handleTimerStateUpdate = (updates: { start_timestamp?: string | null; is_running?: boolean; current_time?: number }) => {
    if (!widget) return;
    
    const newConfig = { ...widget.config, ...updates };
    setWidget({ ...widget, config: newConfig });
    updateWidget({ config: newConfig });
  };

  const copyOverlayUrl = () => {
    const url = `${window.location.origin}/overlay/${id}`;
    navigator.clipboard.writeText(url);
    toast({
      title: "Copied!",
      description: "Overlay URL copied to clipboard",
    });
  };

  if (loading || !widget) {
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
            <ArrowLeft className="mr-2 h-4 w-4" />
            Back to Dashboard
          </Button>
        </div>
      </header>

      <main className="container mx-auto px-4 py-8 grid lg:grid-cols-2 gap-8">
        <div className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle>Widget Settings</CardTitle>
              <CardDescription>Configure your timer widget</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="name">Widget Name</Label>
                <Input
                  id="name"
                  value={widget.name}
                  onChange={(e) => handleNameChange(e.target.value)}
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="mode">Timer Mode</Label>
                <Select 
                  value={widget.config.mode} 
                  onValueChange={(v) => handleConfigChange("mode", v)}
                >
                  <SelectTrigger id="mode">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="countdown">Countdown</SelectItem>
                    <SelectItem value="countup">Count Up</SelectItem>
                  </SelectContent>
              </Select>
              </div>

              {widget.config.mode === "countdown" && (
                <div className="space-y-2">
                  <Label htmlFor="countdown_type">Countdown Type</Label>
                  <Select 
                    value={widget.config.countdown_type || "duration"} 
                    onValueChange={(v) => handleConfigChange("countdown_type", v)}
                  >
                    <SelectTrigger id="countdown_type">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="duration">Fixed Duration</SelectItem>
                      <SelectItem value="datetime">Target Date/Time</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              )}

              {widget.config.mode === "countdown" && widget.config.countdown_type === "datetime" ? (
                <div className="space-y-2">
                  <Label htmlFor="target_datetime">Target Date & Time</Label>
                  <Input
                    id="target_datetime"
                    type="datetime-local"
                    value={widget.config.target_datetime || ""}
                    onChange={(e) => handleConfigChange("target_datetime", e.target.value)}
                  />
                </div>
              ) : (
                <div className="space-y-2">
                  <Label htmlFor="duration">Duration (seconds)</Label>
                  <Input
                    id="duration"
                    type="number"
                    value={widget.config.duration}
                    onChange={(e) => handleConfigChange("duration", parseInt(e.target.value))}
                    min="1"
                  />
                </div>
              )}

              <div className="space-y-2">
                <Label htmlFor="fontSize">Font Size (px)</Label>
                <Input
                  id="fontSize"
                  type="number"
                  value={widget.config.fontSize}
                  onChange={(e) => handleConfigChange("fontSize", parseInt(e.target.value))}
                  min="12"
                  max="200"
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="fontColor">Font Color</Label>
                <div className="flex gap-2">
                  <Input
                    id="fontColor"
                    type="color"
                    value={widget.config.fontColor}
                    onChange={(e) => handleConfigChange("fontColor", e.target.value)}
                    className="w-20 h-10"
                  />
                  <Input
                    value={widget.config.fontColor}
                    onChange={(e) => handleConfigChange("fontColor", e.target.value)}
                    className="flex-1"
                  />
                </div>
              </div>

              <div className="space-y-2">
                <Label htmlFor="completionBehavior">When Timer Completes</Label>
                <Select 
                  value={widget.config.completion_behavior || "keep"} 
                  onValueChange={(v) => handleConfigChange("completion_behavior", v)}
                >
                  <SelectTrigger id="completionBehavior">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="keep">Keep at 00:00 / duration</SelectItem>
                    <SelectItem value="hide">Hide timer</SelectItem>
                    <SelectItem value="message">Show custom message</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              {widget.config.completion_behavior === "message" && (
                <div className="space-y-2">
                  <Label htmlFor="completionMessage">Completion Message</Label>
                  <Input
                    id="completionMessage"
                    value={widget.config.completion_message || ""}
                    onChange={(e) => handleConfigChange("completion_message", e.target.value)}
                    placeholder="Time's up!"
                  />
                </div>
              )}

              {(widget.config.completion_behavior === "keep" || widget.config.completion_behavior === "message") && (
                <>
                  <div className="space-y-2">
                    <Label htmlFor="completionColor">Completion Color</Label>
                    <div className="flex gap-2">
                      <Input
                        id="completionColor"
                        type="color"
                        value={widget.config.completion_color || widget.config.fontColor}
                        onChange={(e) => handleConfigChange("completion_color", e.target.value)}
                        className="w-20 h-10"
                      />
                      <Input
                        value={widget.config.completion_color || widget.config.fontColor}
                        onChange={(e) => handleConfigChange("completion_color", e.target.value)}
                        className="flex-1"
                      />
                    </div>
                  </div>

                  <div className="flex items-center space-x-2">
                    <Checkbox
                      id="completionBlink"
                      checked={widget.config.completion_blink || false}
                      onCheckedChange={(checked) => handleConfigChange("completion_blink", checked)}
                    />
                    <Label htmlFor="completionBlink" className="cursor-pointer">
                      Blink when complete
                    </Label>
                  </div>
                </>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Overlay URL</CardTitle>
              <CardDescription>Use this URL in your streaming software (OBS, Streamlabs, etc.)</CardDescription>
            </CardHeader>
            <CardContent>
              <div className="flex gap-2">
                <Input 
                  value={`${window.location.origin}/overlay/${id}`} 
                  readOnly 
                  className="flex-1"
                />
                <Button onClick={copyOverlayUrl}>
                  <Copy className="h-4 w-4" />
                </Button>
              </div>
            </CardContent>
          </Card>
        </div>

        <div className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle>Preview</CardTitle>
              <CardDescription>Live preview at 1080x720 resolution</CardDescription>
            </CardHeader>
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

          <Card>
            <CardHeader>
              <CardTitle>Controls</CardTitle>
              <CardDescription>Control your timer</CardDescription>
            </CardHeader>
            <CardContent>
              <TimerWidget 
                config={widget.config} 
                showControls={true} 
                onUpdateState={handleTimerStateUpdate}
              />
            </CardContent>
          </Card>
        </div>
      </main>
    </div>
  );
}