import { useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import TimerWidget from "@/components/TimerWidget";
import CreditsWidget from "@/components/CreditsWidget";
import SceneWidget from "@/components/SceneWidget";
import ChatWidget from "@/components/ChatWidget";
import AlertWidget from "@/components/AlertWidget";

interface WidgetData {
  type: string;
  config: any;
  user_id: string;
}

export default function WidgetOverlay() {
  const { id } = useParams();
  const [widget, setWidget] = useState<WidgetData | null>(null);
  const [twitchData, setTwitchData] = useState<Record<string, any[]>>({});

  useEffect(() => {
    document.body.classList.add('overlay-body');
    fetchWidget();
    setupRealtimeSubscription();
    return () => { document.body.classList.remove('overlay-body'); };
  }, [id]);

  const setupRealtimeSubscription = () => {
    const channel = supabase.channel(`widget-${id}`).on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'widgets', filter: `id=eq.${id}` }, (payload) => { setWidget(payload.new as WidgetData); }).subscribe();
    return () => { supabase.removeChannel(channel); };
  };

  const fetchWidget = async () => {
    const { data } = await supabase.from("widgets").select("type, config, user_id").eq("id", id).single();
    if (data) {
      let widgetData = data as WidgetData;
      
      // For chat widgets, resolve channel from user_settings if not set
      if (data.type === 'chat' && !(data.config as any)?.channel) {
        const { data: settings } = await supabase
          .from("user_settings")
          .select("twitch_username")
          .eq("user_id", data.user_id)
          .maybeSingle();
        if (settings?.twitch_username) {
          widgetData = { ...widgetData, config: { ...widgetData.config, channel: settings.twitch_username } };
        }
      }
      
      setWidget(widgetData);
      if (data.type === 'credits') fetchTwitchData(data.user_id, data.config);
    }
  };

  const fetchTwitchData = async (userId: string, config: any) => {
    const enabledTypes = config.sections?.filter((s: any) => s.enabled && s.dataType !== 'custom').map((s: any) => s.dataType) || [];
    if (enabledTypes.length === 0) return;
    try {
      const { data } = await supabase.functions.invoke('twitch-data', { body: { user_id: userId, data_types: enabledTypes } });
      if (data) setTwitchData(data);
    } catch (e) { console.error('Failed to fetch Twitch data:', e); }
  };

  if (!widget) return null;

  const renderWidget = () => {
    switch (widget.type) {
      case 'credits':
        return <CreditsWidget config={widget.config} twitchData={twitchData} />;
      case 'scene':
        return <SceneWidget config={widget.config} />;
      case 'chat':
        return <ChatWidget config={widget.config} userId={widget.user_id} />;
      case 'alerts':
        return <AlertWidget config={widget.config as any} widgetId={id} userId={widget.user_id} />;
      case 'bot':
        return null;
      default:
        return <TimerWidget config={widget.config} />;
    }
  };

  const isFullscreen = widget.type === 'scene' || widget.type === 'chat' || widget.type === 'alerts' || widget.type === 'bot';

  return (
    <div className={isFullscreen ? 'w-full h-screen' : 'min-h-screen flex items-center justify-center p-8'}>
      {renderWidget()}
    </div>
  );
}
