import { useEffect, useState, useCallback, useRef } from "react";
import { supabase } from "@/integrations/supabase/client";
import AlertRenderer from "./alerts/AlertRenderer";
import type { AlertEvent, AlertsConfig, defaultAlertsConfig } from "./alerts/types";

interface AlertWidgetProps {
  config: AlertsConfig;
  widgetId?: string;
  userId?: string;
}

export default function AlertWidget({ config, widgetId, userId }: AlertWidgetProps) {
  const [queue, setQueue] = useState<AlertEvent[]>([]);
  const [current, setCurrent] = useState<AlertEvent | null>(null);
  const wsRef = useRef<WebSocket | null>(null);
  const processingRef = useRef(false);

  // Process alert queue
  useEffect(() => {
    if (current || queue.length === 0 || processingRef.current) return;
    processingRef.current = true;
    const next = queue[0];
    setQueue(q => q.slice(1));
    setCurrent(next);
    processingRef.current = false;
  }, [queue, current]);

  const handleAlertComplete = useCallback(() => {
    setCurrent(null);
  }, []);

  const addAlert = useCallback((event: AlertEvent) => {
    // Check if this alert type is enabled
    const typeConfig = config.alertTypes[event.type];
    if (!typeConfig?.enabled) return;
    setQueue(q => [...q, event]);
  }, [config.alertTypes]);

  // Connect to Twitch EventSub WebSocket
  useEffect(() => {
    if (!widgetId || !userId) return;

    let ws: WebSocket | null = null;
    let keepaliveTimeout: ReturnType<typeof setTimeout> | null = null;
    let reconnectTimeout: ReturnType<typeof setTimeout> | null = null;

    const connect = () => {
      ws = new WebSocket('wss://eventsub.wss.twitch.tv/ws');
      wsRef.current = ws;

      ws.onmessage = async (event) => {
        const data = JSON.parse(event.data);
        const messageType = data.metadata?.message_type;

        if (messageType === 'session_welcome') {
          const sessionId = data.payload.session.session_id;
          console.log('EventSub WebSocket connected, session:', sessionId);

          // Register subscriptions via edge function
          try {
            const { data: result, error } = await supabase.functions.invoke('twitch-eventsub', {
              body: { widget_id: widgetId, session_id: sessionId },
            });
            if (error) console.error('EventSub registration error:', error);
            else console.log('EventSub subscriptions created:', result);
          } catch (e) {
            console.error('Failed to register EventSub:', e);
          }
        }

        if (messageType === 'session_keepalive') {
          // Reset keepalive timeout
          if (keepaliveTimeout) clearTimeout(keepaliveTimeout);
          keepaliveTimeout = setTimeout(() => {
            console.log('Keepalive timeout, reconnecting...');
            ws?.close();
          }, 15000);
        }

        if (messageType === 'notification') {
          const eventType = data.metadata.subscription_type;
          const payload = data.payload.event;
          let alertEvent: AlertEvent | null = null;

          switch (eventType) {
            case 'channel.follow':
              alertEvent = {
                id: crypto.randomUUID(),
                type: 'follow',
                username: payload.user_name,
                timestamp: Date.now(),
              };
              break;
            case 'channel.subscribe':
              alertEvent = {
                id: crypto.randomUUID(),
                type: 'subscription',
                username: payload.user_name,
                tier: payload.tier,
                timestamp: Date.now(),
              };
              break;
            case 'channel.subscription.gift':
              alertEvent = {
                id: crypto.randomUUID(),
                type: 'giftSub',
                username: payload.user_name,
                amount: payload.total,
                tier: payload.tier,
                timestamp: Date.now(),
              };
              break;
            case 'channel.cheer':
              alertEvent = {
                id: crypto.randomUUID(),
                type: 'cheer',
                username: payload.user_name,
                amount: payload.bits,
                message: payload.message,
                timestamp: Date.now(),
              };
              break;
            case 'channel.raid':
              alertEvent = {
                id: crypto.randomUUID(),
                type: 'raid',
                username: payload.from_broadcaster_user_name,
                viewers: payload.viewers,
                timestamp: Date.now(),
              };
              break;
          }

          if (alertEvent) addAlert(alertEvent);
        }

        if (messageType === 'session_reconnect') {
          const reconnectUrl = data.payload.session.reconnect_url;
          console.log('Reconnecting to:', reconnectUrl);
          ws?.close();
          ws = new WebSocket(reconnectUrl);
          wsRef.current = ws;
        }
      };

      ws.onclose = () => {
        console.log('EventSub WebSocket closed');
        // Reconnect after delay
        reconnectTimeout = setTimeout(connect, 5000);
      };

      ws.onerror = (err) => {
        console.error('EventSub WebSocket error:', err);
      };
    };

    connect();

    return () => {
      ws?.close();
      wsRef.current = null;
      if (keepaliveTimeout) clearTimeout(keepaliveTimeout);
      if (reconnectTimeout) clearTimeout(reconnectTimeout);
    };
  }, [widgetId, userId, addAlert]);

  return (
    <div className="w-full h-full">
      {current && (
        <AlertRenderer
          key={current.id}
          alert={current}
          config={config}
          onComplete={handleAlertComplete}
        />
      )}
    </div>
  );
}
