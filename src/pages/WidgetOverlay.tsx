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
    start_timestamp?: string | null;
    is_running?: boolean;
    current_time?: number;
    completion_behavior?: "keep" | "hide" | "message";
    completion_message?: string;
    completion_blink?: boolean;
    completion_color?: string;
  };
}

export default function WidgetOverlay() {
  const { id } = useParams();
  const [widget, setWidget] = useState<WidgetData | null>(null);

  useEffect(() => {
    // Add overlay-body class for transparent background
    document.body.classList.add('overlay-body');
    
    fetchWidget();
    setupRealtimeSubscription();

    return () => {
      document.body.classList.remove('overlay-body');
    };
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
    <div className="min-h-screen flex items-center justify-center p-8">
      <TimerWidget config={widget.config} />
    </div>
  );
}