import { useEffect, useState, useCallback, useMemo } from "react";
import { useParams, useNavigate } from "react-router-dom";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { useToast } from "@/hooks/use-toast";
import { ArrowLeft, Copy, ExternalLink, Play, Radio } from "lucide-react";
import AlertStyleControls from "@/components/alerts/AlertStyleControls";
import AlertRenderer from "@/components/alerts/AlertRenderer";
import type { AlertsConfig as AlertsConfigType, AlertEvent, AlertType } from "@/components/alerts/types";
import { defaultAlertsConfig, normalizeAlertsConfig, ALERT_TYPE_LABELS } from "@/components/alerts/types";

const testAlertData: Record<AlertType, Omit<AlertEvent, 'id' | 'timestamp'>> = {
  follow: { type: 'follow', username: 'TestUser123' },
  subscription: { type: 'subscription', username: 'SubFan99', tier: '1' },
  resub: { type: 'resub', username: 'LoyalViewer', tier: '1', months: 12, message: 'Love this stream!' },
  giftSub: { type: 'giftSub', username: 'GenerousGifter', amount: 5, tier: '1' },
  cheer: { type: 'cheer', username: 'BitKing', amount: 500, message: 'Great stream!' },
  raid: { type: 'raid', username: 'RaidLeader', viewers: 150 },
  hypeTrainBegin: { type: 'hypeTrainBegin', username: '', level: 1, total: 500 },
  hypeTrainEnd: { type: 'hypeTrainEnd', username: '', level: 3, total: 2500 },
  nthMessage: { type: 'nthMessage', username: 'FirstTimer', count: 1 },
};

export default function AlertsConfig() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  const { toast } = useToast();
  const [name, setName] = useState("New Alerts");
  const [config, setConfig] = useState<AlertsConfigType>(defaultAlertsConfig());
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [testAlert, setTestAlert] = useState<AlertEvent | null>(null);
  const [activeType, setActiveType] = useState<AlertType | null>('follow');
  const [testing, setTesting] = useState(false);

  useEffect(() => {
    if (!user) { navigate("/auth"); return; }
    fetchWidget();
  }, [user, id, navigate]);

  const fetchWidget = async () => {
    const { data, error } = await supabase.from("widgets").select("*").eq("id", id).eq("user_id", user?.id).single();
    if (error || !data) { toast({ variant: "destructive", title: "Error", description: "Widget not found" }); navigate("/dashboard"); return; }
    setName(data.name);
    setConfig(normalizeAlertsConfig(data.config as unknown as AlertsConfigType));
    setLoading(false);
  };

  const saveConfig = async () => {
    setSaving(true);
    const { error } = await supabase.from("widgets").update({ name, config: JSON.parse(JSON.stringify(config)) }).eq("id", id);
    if (error) toast({ variant: "destructive", title: "Error", description: "Failed to save" });
    else toast({ title: "Saved", description: "Alert configuration saved" });
    setSaving(false);
  };

  const copyOverlayUrl = () => {
    navigator.clipboard.writeText(`${window.location.origin}/overlay/${id}`);
    toast({ title: "Copied!", description: "Overlay URL copied to clipboard" });
  };

  const fireTestAlert = () => {
    if (!activeType) return;
    const data = testAlertData[activeType];
    setTestAlert(null);
    setTesting(true);
    setTimeout(() => setTestAlert({ ...data, id: crypto.randomUUID(), timestamp: Date.now() }), 500);
  };

  const fireLiveTestAlert = async () => {
    if (!activeType || !id) return;
    const data = testAlertData[activeType];
    const alertEvent = { ...data, id: crypto.randomUUID(), timestamp: Date.now() };
    const channel = supabase.channel(`overlay-test-${id}`);
    await channel.subscribe();
    await channel.send({ type: 'broadcast', event: 'test-alert', payload: alertEvent });
    supabase.removeChannel(channel);
    toast({ title: "Sent!", description: "Test alert sent to live overlay" });
  };

  const handleTestComplete = useCallback(() => {
    setTestAlert(null);
    setTesting(false);
  }, []);

  const previewAlert = useMemo<AlertEvent | null>(() => {
    if (!activeType || testing) return null;
    const data = testAlertData[activeType];
    return { ...data, id: `preview-${Date.now()}`, timestamp: Date.now() };
  }, [activeType, testing]);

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
            <Button variant="outline" onClick={() => window.open(`${window.location.origin}/overlay/${id}`, '_blank')}><ExternalLink className="mr-2 h-4 w-4" />Preview</Button>
            <Button onClick={saveConfig} disabled={saving}>{saving ? "Saving..." : "Save"}</Button>
          </div>
        </div>
      </header>

      <main className="container mx-auto px-4 py-8">
        <div className="grid lg:grid-cols-2 gap-8">
          <div className="space-y-6 max-h-[calc(100vh-200px)] overflow-y-auto pr-2">
            <AlertStyleControls config={config} onChange={setConfig} onActiveTypeChange={setActiveType} />
          </div>

          <div className="lg:sticky lg:top-8 space-y-4">
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  Preview
                  {testing && (
                    <Badge variant="secondary" className="animate-pulse text-xs gap-1">
                      <span className="h-1.5 w-1.5 rounded-full bg-primary inline-block" />
                      Testing
                    </Badge>
                  )}
                </CardTitle>
              </CardHeader>
              <CardContent>
                <div
                  className="rounded-lg overflow-hidden border border-border relative"
                  style={{
                    height: '400px',
                    background: 'repeating-conic-gradient(hsl(var(--muted)) 0% 25%, hsl(var(--background)) 0% 50%) 50%/20px 20px',
                  }}
                >
                  {testing && testAlert ? (
                    <AlertRenderer alert={testAlert} config={config} onComplete={handleTestComplete} />
                  ) : !testing && previewAlert ? (
                    <AlertRenderer alert={previewAlert} config={config} preview />
                  ) : null}
                </div>
              </CardContent>
            </Card>

            <div className="flex gap-2">
              <Button className="flex-1" variant="outline" onClick={fireTestAlert} disabled={!activeType || testing}>
                <Play className="mr-2 h-4 w-4" />
                Test {activeType ? ALERT_TYPE_LABELS[activeType] : 'Alert'}
              </Button>
              <Button className="flex-1" variant="secondary" onClick={fireLiveTestAlert} disabled={!activeType}>
                <Radio className="mr-2 h-4 w-4" />
                Test on Overlay
              </Button>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
