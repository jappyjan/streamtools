import { useEffect, useState, useCallback, useRef } from "react";
import { supabase } from "@/integrations/supabase/client";
import AlertRenderer from "./alerts/AlertRenderer";
import type { AlertEvent, AlertsConfig, AlertTypeConfig } from "./alerts/types";
import { normalizeAlertsConfig } from "./alerts/types";

interface AlertWidgetProps {
  config: AlertsConfig;
  widgetId?: string;
  userId?: string;
}

export default function AlertWidget({ config: rawConfig, widgetId, userId }: AlertWidgetProps) {
  const config = normalizeAlertsConfig(rawConfig);
  const [queue, setQueue] = useState<AlertEvent[]>([]);
  const [current, setCurrent] = useState<AlertEvent | null>(null);
  const chatCountsRef = useRef<Record<string, number>>({});
  const configRef = useRef(config);
  configRef.current = config;
  const activeSoundsRef = useRef<Set<HTMLAudioElement>>(new Set());

  // Process alert queue
  useEffect(() => {
    if (current || queue.length === 0) return;
    const next = queue[0];
    setQueue(q => q.slice(1));
    setCurrent(next);
  }, [queue, current]);

  const handleAlertComplete = useCallback(() => setCurrent(null), []);

  // Fire-and-forget sound playback with GC protection and concurrency cap
  const playSoundImmediate = useCallback((soundUrl: string) => {
    const active = activeSoundsRef.current;
    if (active.size >= 5) {
      console.warn('[AlertWidget] Sound cap reached, skipping');
      return;
    }
    const audio = new Audio(soundUrl);
    active.add(audio);
    audio.onended = () => active.delete(audio);
    audio.onerror = (e) => {
      console.error('[AlertWidget] Audio load error:', e);
      active.delete(audio);
    };
    audio.play().then(() => {
      console.log('[AlertWidget] Sound playing:', soundUrl);
    }).catch((err) => {
      console.warn('[AlertWidget] Sound play failed (autoplay?):', err.message);
      active.delete(audio);
    });
  }, []);

  // Check if an alert type is "sound-only" (no visuals)
  const isSoundOnly = useCallback((tc: AlertTypeConfig): boolean => {
    return !tc.videoUrl && !tc.imageUrl && !tc.messageTemplate && !!tc.soundUrl;
  }, []);

  const addAlert = useCallback((event: AlertEvent) => {
    const typeConfig = configRef.current.alertTypes[event.type];
    if (!typeConfig?.enabled) return;

    // Sound-only alerts bypass the queue entirely
    if (isSoundOnly(typeConfig)) {
      console.log('[AlertWidget] Sound-only fast path for', event.type);
      playSoundImmediate(typeConfig.soundUrl);
      return;
    }

    setQueue(q => [...q, event]);
  }, [isSoundOnly, playSoundImmediate]);

  // Listen for broadcast test alerts
  useEffect(() => {
    if (!widgetId) return;
    const channel = supabase.channel(`overlay-test-${widgetId}`).on('broadcast', { event: 'test-alert' }, (msg) => {
      if (msg.payload) addAlert(msg.payload as AlertEvent);
    }).subscribe();
    return () => { supabase.removeChannel(channel); };
  }, [widgetId, addAlert]);

  // Connect to Twitch EventSub WebSocket
  useEffect(() => {
    if (!widgetId || !userId) return;

    let ws: WebSocket | null = null;
    let keepaliveTimeout: ReturnType<typeof setTimeout> | null = null;
    let reconnectTimeout: ReturnType<typeof setTimeout> | null = null;
    let keepaliveMs = 15000; // default, overridden by session_welcome

    const connect = () => {
      ws = new WebSocket('wss://eventsub.wss.twitch.tv/ws');

      ws.onopen = () => {
        console.log('[AlertWidget] WebSocket connected to Twitch EventSub');
      };

      ws.onmessage = async (event) => {
        const data = JSON.parse(event.data);
        const messageType = data.metadata?.message_type;
        console.log('[AlertWidget] WS message type:', messageType);

        if (messageType === 'session_welcome') {
          const sessionId = data.payload.session.id;
          const serverTimeout = data.payload.session.keepalive_timeout_seconds;
          if (serverTimeout) {
            keepaliveMs = (serverTimeout + 5) * 1000;
          }
          console.log('[AlertWidget] Session welcome, keepalive timeout:', keepaliveMs, 'ms, registering subscriptions...', { widgetId, sessionId });
          // Start keepalive timer immediately after welcome
          if (keepaliveTimeout) clearTimeout(keepaliveTimeout);
          keepaliveTimeout = setTimeout(() => { console.log('[AlertWidget] Keepalive timeout after welcome, reconnecting'); ws?.close(); }, keepaliveMs);
          try {
            const { data: result, error } = await supabase.functions.invoke('twitch-eventsub', {
              body: { widget_id: widgetId, session_id: sessionId },
            });
            if (error) {
              console.error('[AlertWidget] EventSub invoke error:', error);
            } else {
              console.log('[AlertWidget] EventSub registered:', result);
            }
          } catch (e) {
            console.error('[AlertWidget] Failed to register EventSub:', e);
          }
        }

        if (messageType === 'session_keepalive') {
          if (keepaliveTimeout) clearTimeout(keepaliveTimeout);
          keepaliveTimeout = setTimeout(() => { console.log('[AlertWidget] Keepalive timeout, reconnecting'); ws?.close(); }, keepaliveMs);
        }

        if (messageType === 'notification') {
          const eventType = data.metadata.subscription_type;
          const p = data.payload.event;
          let alertEvent: AlertEvent | null = null;

          switch (eventType) {
            case 'channel.follow':
              alertEvent = { id: crypto.randomUUID(), type: 'follow', username: p.user_name, timestamp: Date.now() };
              break;
            case 'channel.subscribe':
              alertEvent = { id: crypto.randomUUID(), type: 'subscription', username: p.user_name, tier: p.tier, timestamp: Date.now() };
              break;
            case 'channel.subscription.message':
              alertEvent = { id: crypto.randomUUID(), type: 'resub', username: p.user_name, tier: p.tier, months: p.cumulative_months, message: p.message?.text, timestamp: Date.now() };
              break;
            case 'channel.subscription.gift':
              alertEvent = { id: crypto.randomUUID(), type: 'giftSub', username: p.user_name, amount: p.total, tier: p.tier, timestamp: Date.now() };
              break;
            case 'channel.cheer':
              alertEvent = { id: crypto.randomUUID(), type: 'cheer', username: p.user_name, amount: p.bits, message: p.message, timestamp: Date.now() };
              break;
            case 'channel.raid':
              alertEvent = { id: crypto.randomUUID(), type: 'raid', username: p.from_broadcaster_user_name, viewers: p.viewers, timestamp: Date.now() };
              break;
            case 'channel.hype_train.begin':
              alertEvent = { id: crypto.randomUUID(), type: 'hypeTrainBegin', username: '', level: p.level, total: p.total, timestamp: Date.now() };
              break;
            case 'channel.hype_train.end':
              alertEvent = { id: crypto.randomUUID(), type: 'hypeTrainEnd', username: '', level: p.level, total: p.total, timestamp: Date.now() };
              break;

            // Stream session tracking for nth message
            case 'stream.online':
              console.log('Stream online — resetting chat counts');
              chatCountsRef.current = {};
              break;
            case 'stream.offline':
              console.log('Stream offline — clearing chat counts');
              chatCountsRef.current = {};
              break;

            // Chat message: track counts and fire nth message alerts
            case 'channel.chat.message': {
              const chatterUserId = p.chatter_user_id;
              const chatterName = p.chatter_user_name || p.chatter_user_login || '';
              chatCountsRef.current[chatterUserId] = (chatCountsRef.current[chatterUserId] || 0) + 1;
              const count = chatCountsRef.current[chatterUserId];
              console.log(`[AlertWidget] Chat msg from ${chatterName} (count: ${count})`);

              const nthConfig = configRef.current.alertTypes.nthMessage;
              const n = nthConfig?.messageNumber ?? 1;
              const shouldFire = nthConfig?.repeatNth
                ? (count % n === 0 && count > 0)
                : (count === n);
              console.log(`[AlertWidget] nthMessage check: enabled=${nthConfig?.enabled}, n=${n}, count=${count}, repeat=${nthConfig?.repeatNth}, shouldFire=${shouldFire}`);
              if (nthConfig?.enabled && shouldFire) {
                alertEvent = {
                  id: crypto.randomUUID(),
                  type: 'nthMessage',
                  username: chatterName,
                  count,
                  timestamp: Date.now(),
                };
              }
              break;
            }
          }

          if (alertEvent) addAlert(alertEvent);
        }

        if (messageType === 'session_reconnect') {
          ws?.close();
          ws = new WebSocket(data.payload.session.reconnect_url);
        }
      };

      ws.onclose = (e) => {
        console.log('[AlertWidget] WebSocket closed, code:', e.code, 'reason:', e.reason);
        reconnectTimeout = setTimeout(connect, 5000);
      };

      ws.onerror = (err) => console.error('[AlertWidget] WebSocket error:', err);
    };

    connect();

    return () => {
      ws?.close();
      if (keepaliveTimeout) clearTimeout(keepaliveTimeout);
      if (reconnectTimeout) clearTimeout(reconnectTimeout);
    };
  }, [widgetId, userId, addAlert]);

  return (
    <div className="w-full h-full">
      {current && (
        <AlertRenderer key={current.id} alert={current} config={config} onComplete={handleAlertComplete} />
      )}
    </div>
  );
}
