import { useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import { useAction, useQuery } from "convex/react";
import { api } from "@convex/_generated/api";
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
  // Live query: re-renders whenever the widget is saved in the editor.
  // The server also fills in the chat channel from the user's Twitch settings.
  const widget = useQuery(api.widgets.getPublic, id ? { id } : "skip") as (WidgetData & { id: string }) | null | undefined;
  const getTwitchData = useAction(api.twitch.getData);
  const [twitchData, setTwitchData] = useState<Record<string, any[]>>({});

  useEffect(() => {
    document.body.classList.add('overlay-body');
    return () => { document.body.classList.remove('overlay-body'); };
  }, [id]);

  // Credits data is fetched once per page load, like before.
  const isCredits = widget?.type === 'credits';
  useEffect(() => {
    if (!isCredits || !widget || !id) return;
    const enabledTypes = widget.config.sections?.filter((s: any) => s.enabled && s.dataType !== 'custom').map((s: any) => s.dataType) || [];
    if (enabledTypes.length === 0) return;
    getTwitchData({ widgetId: id, dataTypes: enabledTypes })
      .then((data) => setTwitchData(data))
      .catch((e) => console.error('Failed to fetch Twitch data:', e));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isCredits, id]);

  if (!widget) return null;

  const renderWidget = () => {
    switch (widget.type) {
      case 'credits':
        return <CreditsWidget config={widget.config} twitchData={twitchData} />;
      case 'scene':
        return <SceneWidget config={widget.config} />;
      case 'chat':
        return <ChatWidget config={widget.config} widgetId={widget.id} />;
      case 'alerts':
        return <AlertWidget config={widget.config as any} widgetId={widget.id} userId={widget.user_id} />;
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
