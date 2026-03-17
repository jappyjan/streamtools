import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { useToast } from "@/hooks/use-toast";
import { Timer, Copy, Settings as SettingsIcon, Trash2, LogOut, Film, Plus, Layers, MessageSquare, Bell, Bot } from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

interface Widget {
  id: string;
  name: string;
  type: string;
  config: any;
  created_at: string;
}

export default function Dashboard() {
  const [widgets, setWidgets] = useState<Widget[]>([]);
  const [loading, setLoading] = useState(true);
  const { user, signOut } = useAuth();
  const navigate = useNavigate();
  const { toast } = useToast();

  useEffect(() => {
    if (!user) {
      navigate("/auth");
      return;
    }
    fetchWidgets();
    setupRealtimeSubscription();
  }, [user, navigate]);

  const setupRealtimeSubscription = () => {
    const channel = supabase
      .channel('widgets-changes')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'widgets' }, () => fetchWidgets())
      .subscribe();
    return () => { supabase.removeChannel(channel); };
  };

  const fetchWidgets = async () => {
    const { data, error } = await supabase.from("widgets").select("*").eq("user_id", user?.id).order("created_at", { ascending: false });
    if (error) { toast({ variant: "destructive", title: "Error", description: "Failed to load widgets" }); }
    else { setWidgets(data || []); }
    setLoading(false);
  };

  const createTimerWidget = async () => {
    const { data, error } = await supabase.from("widgets").insert({ user_id: user?.id, name: "New Timer", type: "timer", config: { duration: 600, mode: "countdown", fontSize: 48, fontColor: "#ffffff", completion_behavior: "keep", completion_message: "Time's up!", completion_blink: false, completion_color: "#ff0000" } }).select().single();
    if (error) { toast({ variant: "destructive", title: "Error", description: "Failed to create widget" }); }
    else { navigate(`/widget/${data.id}`); }
  };

  const createCreditsWidget = async () => {
    const { data, error } = await supabase.from("widgets").insert({ user_id: user?.id, name: "New Credits", type: "credits", config: { sections: [{ id: '1', title: 'Subscribers', enabled: true, dataType: 'subscribers' }, { id: '2', title: 'Followers', enabled: true, dataType: 'followers' }], fontSize: 24, fontColor: "#ffffff", titleFontSize: 32, titleColor: "#ffffff", scrollSpeed: 50, backgroundColor: "#000000", showBackground: false } }).select().single();
    if (error) { toast({ variant: "destructive", title: "Error", description: "Failed to create widget" }); }
    else { navigate(`/credits/${data.id}`); }
  };

  const createSceneWidget = async () => {
    const { data, error } = await supabase.from("widgets").insert({ 
      user_id: user?.id, 
      name: "New Scene", 
      type: "scene", 
      config: { 
        background: { type: 'particles', particleType: 'stars', color: '#8b5cf6', speed: 1, particleCount: 500, particleSize: 2 }, 
        images: [], 
        texts: [] 
      } 
    }).select().single();
    if (error) { toast({ variant: "destructive", title: "Error", description: "Failed to create widget" }); }
    else { navigate(`/scene/${data.id}`); }
  };

  const createChatWidget = async () => {
    const { data, error } = await supabase.from("widgets").insert({ 
      user_id: user?.id, 
      name: "New Chat", 
      type: "chat", 
      config: { 
        channel: '',
        theme: 'dark',
        width: 400,
        height: 600,
        showHeader: false,
        borderRadius: 0,
        opacity: 100,
        backgroundColor: '#000000',
        showBackground: false
      } 
    }).select().single();
    if (error) { toast({ variant: "destructive", title: "Error", description: "Failed to create widget" }); }
    else { navigate(`/chat/${data.id}`); }
  };

  const createAlertsWidget = async () => {
    const { data, error } = await supabase.from("widgets").insert({ 
      user_id: user?.id, name: "New Alerts", type: "alerts", config: {} 
    }).select().single();
    if (error) { toast({ variant: "destructive", title: "Error", description: "Failed to create widget" }); }
    else { navigate(`/alerts/${data.id}`); }
  };

  const createBotWidget = async () => {
    const { data, error } = await supabase.from("widgets").insert({ 
      user_id: user?.id, name: "New Bot", type: "bot", config: { triggers: [], botActive: false } 
    }).select().single();
    if (error) { toast({ variant: "destructive", title: "Error", description: "Failed to create widget" }); }
    else { navigate(`/bot/${data.id}`); }
  };

  const deleteWidget = async (id: string) => {
    const { error } = await supabase.from("widgets").delete().eq("id", id);
    if (error) { toast({ variant: "destructive", title: "Error", description: "Failed to delete widget" }); }
    else { toast({ title: "Success", description: "Widget deleted" }); }
  };

  const copyOverlayUrl = (id: string) => {
    navigator.clipboard.writeText(`${window.location.origin}/overlay/${id}`);
    toast({ title: "Copied!", description: "Overlay URL copied to clipboard" });
  };

  const handleSignOut = async () => { await signOut(); navigate("/auth"); };

  if (loading) {
    return <div className="min-h-screen flex items-center justify-center bg-background"><p className="text-muted-foreground">Loading...</p></div>;
  }

  return (
    <div className="min-h-screen bg-background">
      <header className="border-b border-border">
        <div className="container mx-auto px-4 py-4 flex justify-between items-center">
          <h1 className="text-2xl font-bold">StreamKit</h1>
          <div className="flex gap-2">
            <Button variant="outline" onClick={() => navigate("/settings")}><SettingsIcon className="mr-2 h-4 w-4" />Settings</Button>
            <Button variant="outline" onClick={handleSignOut}><LogOut className="mr-2 h-4 w-4" />Sign Out</Button>
          </div>
        </div>
      </header>
      <main className="container mx-auto px-4 py-8">
        <div className="flex justify-between items-center mb-8">
          <div>
            <h2 className="text-3xl font-bold mb-2">Your Widgets</h2>
            <p className="text-muted-foreground">Create and manage your stream overlays</p>
          </div>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button><Plus className="mr-2 h-4 w-4" />New Widget</Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem onClick={createTimerWidget}>
                <Timer className="mr-2 h-4 w-4" />Timer
              </DropdownMenuItem>
              <DropdownMenuItem onClick={createCreditsWidget}>
                <Film className="mr-2 h-4 w-4" />Credits
              </DropdownMenuItem>
              <DropdownMenuItem onClick={createSceneWidget}>
                <Layers className="mr-2 h-4 w-4" />Scene
              </DropdownMenuItem>
              <DropdownMenuItem onClick={createChatWidget}>
                <MessageSquare className="mr-2 h-4 w-4" />Chat
              </DropdownMenuItem>
              <DropdownMenuItem onClick={createAlertsWidget}>
                <Bell className="mr-2 h-4 w-4" />Alerts
              </DropdownMenuItem>
              <DropdownMenuItem onClick={createBotWidget}>
                <Bot className="mr-2 h-4 w-4" />Bot
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
        {widgets.length === 0 ? (
          <Card>
            <CardContent className="py-12 text-center">
              <Timer className="h-12 w-12 mx-auto mb-4 text-muted-foreground" />
              <p className="text-muted-foreground mb-4">No widgets yet. Create your first widget!</p>
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button><Plus className="mr-2 h-4 w-4" />Create Widget</Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent>
                  <DropdownMenuItem onClick={createTimerWidget}>
                    <Timer className="mr-2 h-4 w-4" />Timer
                  </DropdownMenuItem>
                  <DropdownMenuItem onClick={createCreditsWidget}>
                    <Film className="mr-2 h-4 w-4" />Credits
                  </DropdownMenuItem>
                  <DropdownMenuItem onClick={createSceneWidget}>
                    <Layers className="mr-2 h-4 w-4" />Scene
                  </DropdownMenuItem>
                   <DropdownMenuItem onClick={createChatWidget}>
                     <MessageSquare className="mr-2 h-4 w-4" />Chat
                   </DropdownMenuItem>
                   <DropdownMenuItem onClick={createAlertsWidget}>
                     <Bell className="mr-2 h-4 w-4" />Alerts
                   </DropdownMenuItem>
                   <DropdownMenuItem onClick={createBotWidget}>
                     <Bot className="mr-2 h-4 w-4" />Bot
                   </DropdownMenuItem>
                 </DropdownMenuContent>
               </DropdownMenu>
            </CardContent>
          </Card>
        ) : (
          <div className="space-y-8">
            {['timer', 'credits', 'scene', 'chat', 'alerts', 'bot'].filter(type => widgets.some(w => w.type === type)).map(type => (
              <div key={type}>
                <h3 className="text-lg font-semibold mb-3 flex items-center gap-2">
                  {type === 'credits' ? <Film className="h-5 w-5" /> : type === 'scene' ? <Layers className="h-5 w-5" /> : type === 'chat' ? <MessageSquare className="h-5 w-5" /> : type === 'alerts' ? <Bell className="h-5 w-5" /> : type === 'bot' ? <Bot className="h-5 w-5" /> : <Timer className="h-5 w-5" />}
                  {type.charAt(0).toUpperCase() + type.slice(1) + (type.endsWith('s') || type === 'chat' || type === 'bot' ? '' : 's')}
                </h3>
                <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
                  {widgets.filter(w => w.type === type).map((widget) => (
                    <Card key={widget.id} className="hover:shadow-lg transition-shadow">
                      <CardHeader>
                        <CardTitle>{widget.name}</CardTitle>
                        <CardDescription>Created {new Date(widget.created_at).toLocaleDateString()}</CardDescription>
                      </CardHeader>
                      <CardContent>
                        <div className="flex gap-2">
                          <Button variant="secondary" className="flex-1" onClick={() => navigate(widget.type === 'credits' ? `/credits/${widget.id}` : widget.type === 'scene' ? `/scene/${widget.id}` : widget.type === 'chat' ? `/chat/${widget.id}` : widget.type === 'alerts' ? `/alerts/${widget.id}` : widget.type === 'bot' ? `/bot/${widget.id}` : `/widget/${widget.id}`)}><SettingsIcon className="mr-2 h-4 w-4" />Configure</Button>
                          <Button variant="outline" onClick={() => copyOverlayUrl(widget.id)}><Copy className="h-4 w-4" /></Button>
                          <Button variant="destructive" onClick={() => deleteWidget(widget.id)}><Trash2 className="h-4 w-4" /></Button>
                        </div>
                      </CardContent>
                    </Card>
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}
      </main>
    </div>
  );
}
