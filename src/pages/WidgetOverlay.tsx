import { useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import TimerWidget from "@/components/TimerWidget";

interface WidgetData {
  config: {
    duration: number;
    mode: "countdown" | "countup";
    fontSize: number;
    fontColor: string;
  };
}

export default function WidgetOverlay() {
  const { id } = useParams();
  const [widget, setWidget] = useState<WidgetData | null>(null);

  useEffect(() => {
    fetchWidget();
    setupRealtimeSubscription();
  }, [id]);

  const setupRealtimeSubscription = () => {
    const channel = supabase
      .channel(`widget-${id}`)
      .on(
        'postgres_changes',
        {
          event: 'UPDATE',
          schema: 'public',
          table: 'widgets',
          filter: `id=eq.${id}`
        },
        (payload) => {
          setWidget(payload.new as WidgetData);
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  };

  const fetchWidget = async () => {
    const { data } = await supabase
      .from("widgets")
      .select("config")
      .eq("id", id)
      .single();

    if (data) {
      setWidget(data as any);
    }
  };

  if (!widget) {
    return null;
  }

  return (
    <div className="min-h-screen bg-transparent flex items-center justify-center p-8">
      <TimerWidget config={widget.config} />
    </div>
  );
}