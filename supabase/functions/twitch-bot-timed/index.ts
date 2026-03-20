import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

// Encryption utilities (same as other bot functions)
async function getEncryptionKey(): Promise<CryptoKey> {
  const keyString = Deno.env.get('TOKEN_ENCRYPTION_KEY');
  if (!keyString) throw new Error('TOKEN_ENCRYPTION_KEY not configured');
  const keyData = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(keyString));
  return crypto.subtle.importKey('raw', keyData, { name: 'AES-GCM' }, false, ['encrypt', 'decrypt']);
}

async function encrypt(plaintext: string): Promise<string> {
  const key = await getEncryptionKey();
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const encrypted = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(plaintext));
  const combined = new Uint8Array(iv.length + encrypted.byteLength);
  combined.set(iv, 0);
  combined.set(new Uint8Array(encrypted), iv.length);
  return btoa(String.fromCharCode(...combined));
}

async function decrypt(ciphertext: string): Promise<string> {
  const key = await getEncryptionKey();
  const combined = new Uint8Array(atob(ciphertext).split('').map(c => c.charCodeAt(0)));
  const iv = combined.slice(0, 12);
  const encrypted = combined.slice(12);
  const decrypted = await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, key, encrypted);
  return new TextDecoder().decode(decrypted);
}

async function refreshTokenIfNeeded(supabase: any, userId: string, connection: any): Promise<string> {
  const expiresAt = new Date(connection.token_expires_at);
  if (expiresAt.getTime() - Date.now() < 5 * 60 * 1000) {
    const res = await fetch('https://id.twitch.tv/oauth2/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        client_id: connection.client_id,
        client_secret: connection.client_secret,
        refresh_token: connection.refresh_token,
        grant_type: 'refresh_token',
      }),
    });
    if (!res.ok) throw new Error('Failed to refresh token');
    const tokens = await res.json();
    const newExpiresAt = new Date(Date.now() + tokens.expires_in * 1000).toISOString();
    const [encAccessToken, encRefreshToken] = await Promise.all([encrypt(tokens.access_token), encrypt(tokens.refresh_token)]);
    await supabase.from('twitch_connections').update({ access_token: encAccessToken, refresh_token: encRefreshToken, token_expires_at: newExpiresAt }).eq('user_id', userId).eq('label', connection.label || 'primary');
    return tokens.access_token;
  }
  return connection.access_token;
}

// Day mapping: JS getDay() => short name
const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

interface IntervalTrigger {
  id: string;
  triggerType: 'interval';
  enabled: boolean;
  response: string;
  intervalMinutes: number;
  lastFiredAt?: number;
}

interface ScheduledTrigger {
  id: string;
  triggerType: 'scheduled';
  enabled: boolean;
  response: string;
  days: string[];
  time: string; // HH:MM
  timezone: string;
  lastFiredAt?: string; // ISO date string
}

function isIntervalDue(trigger: IntervalTrigger, now: number): boolean {
  if (!trigger.enabled || !trigger.response) return false;
  if (!trigger.lastFiredAt) return true;
  const elapsed = (now - trigger.lastFiredAt) / 1000 / 60;
  return elapsed >= trigger.intervalMinutes;
}

function isScheduledDue(trigger: ScheduledTrigger, now: Date): boolean {
  if (!trigger.enabled || !trigger.response || !trigger.days?.length) return false;

  // Get current time in trigger's timezone
  const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone: trigger.timezone || 'UTC',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
    weekday: 'short',
  });

  const parts = formatter.formatToParts(now);
  const weekday = parts.find(p => p.type === 'weekday')?.value || '';
  const hour = parts.find(p => p.type === 'hour')?.value || '00';
  const minute = parts.find(p => p.type === 'minute')?.value || '00';

  const currentTime = `${hour}:${minute}`;
  const [targetH, targetM] = trigger.time.split(':').map(Number);
  const [currentH, currentM] = currentTime.split(':').map(Number);

  // Check if current day matches
  if (!trigger.days.includes(weekday)) return false;

  // Check if we're within 1 minute of the target time
  const targetMinutes = targetH * 60 + targetM;
  const currentMinutes = currentH * 60 + currentM;
  if (Math.abs(currentMinutes - targetMinutes) > 0) return false;

  // Check if already fired today (within last 2 minutes to prevent double-fires)
  if (trigger.lastFiredAt) {
    const lastFired = new Date(trigger.lastFiredAt);
    const diffMs = now.getTime() - lastFired.getTime();
    if (diffMs < 2 * 60 * 1000) return false; // fired less than 2 min ago
  }

  return true;
}

// --- AI Heartbeat types & helpers ---

interface AiTrigger {
  id: string;
  triggerType: 'ai';
  enabled: boolean;
  personality: string;
  instructions: string;
  cooldownSeconds: number;
  historySize: number;
  heartbeatMinutes: number;
  lastFiredAt?: number;
  lastHeartbeatAt?: number;
}

interface ChatHistoryEntry {
  user: string;
  message: string;
  timestamp: number;
}

interface StreamContext {
  streamerName: string;
  streamTitle: string;
  gameName: string;
  viewerCount: number;
  startedAt: string;
  isLive: boolean;
}

async function fetchStreamContext(broadcasterId: string, clientId: string, accessToken: string): Promise<StreamContext> {
  const headers = { Authorization: `Bearer ${accessToken}`, 'Client-Id': clientId };
  const [channelRes, streamRes] = await Promise.all([
    fetch(`https://api.twitch.tv/helix/channels?broadcaster_id=${broadcasterId}`, { headers }),
    fetch(`https://api.twitch.tv/helix/streams?user_id=${broadcasterId}`, { headers }),
  ]);
  let streamerName = '', streamTitle = '', gameName = '', viewerCount = 0, startedAt = '', isLive = false;
  if (channelRes.ok) {
    const d = await channelRes.json();
    const ch = d.data?.[0];
    if (ch) { streamerName = ch.broadcaster_name || ''; streamTitle = ch.title || ''; gameName = ch.game_name || ''; }
  }
  if (streamRes.ok) {
    const d = await streamRes.json();
    const st = d.data?.[0];
    if (st) { isLive = true; viewerCount = st.viewer_count || 0; startedAt = st.started_at || ''; if (st.title) streamTitle = st.title; if (st.game_name) gameName = st.game_name; }
  }
  return { streamerName, streamTitle, gameName, viewerCount, startedAt, isLive };
}

async function callAiHeartbeat(personality: string, instructions: string, chatHistory: ChatHistoryEntry[], streamContext?: StreamContext): Promise<string | null> {
  const LOVABLE_API_KEY = Deno.env.get('LOVABLE_API_KEY');
  if (!LOVABLE_API_KEY) return null;

  const historyText = chatHistory.length > 0
    ? chatHistory.map(e => { const d = new Date(e.timestamp); return `[${String(d.getUTCHours()).padStart(2,'0')}:${String(d.getUTCMinutes()).padStart(2,'0')}] ${e.user}: ${e.message}`; }).join('\n')
    : '(No recent messages — chat is quiet)';

  const nowDate = new Date();
  const dateTimeStr = nowDate.toLocaleString('en-US', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric', hour: '2-digit', minute: '2-digit', timeZoneName: 'short' });

  let contextBlock = `Current date/time: ${dateTimeStr}`;
  if (streamContext) {
    contextBlock += `\nStreamer: ${streamContext.streamerName}`;
    if (streamContext.isLive) {
      contextBlock += `\nStream status: LIVE`;
      if (streamContext.streamTitle) contextBlock += ` — "${streamContext.streamTitle}"`;
      if (streamContext.gameName) contextBlock += `\nPlaying: ${streamContext.gameName}`;
      if (streamContext.viewerCount) contextBlock += `\nViewers: ${streamContext.viewerCount}`;
      if (streamContext.startedAt) {
        const uptimeMin = Math.round((nowDate.getTime() - new Date(streamContext.startedAt).getTime()) / 60000);
        const hours = Math.floor(uptimeMin / 60), mins = uptimeMin % 60;
        contextBlock += `\nUptime: ${hours > 0 ? `${hours}h ` : ''}${mins}m`;
      }
    }
  }

  const systemPrompt = `${personality}

CRITICAL RULES:
- This is a HEARTBEAT — you're starting a conversation or keeping the chat alive, not responding to someone.
- ALWAYS match the language used in recent chat messages. If no messages, use English.
- Keep it SHORT: 1 sentence max. Be casual and natural.
- Do NOT overuse emojis (0-1 per message).
- Be creative — comment on the game, ask a question, make a joke, react to stream events. Don't repeat yourself.
- If chat has been active recently, you may reference what people were talking about.`;

  const userPrompt = `Instructions from the streamer: ${instructions}

${contextBlock}

Recent chat history:
${historyText}

This is a heartbeat check. Decide: should you say something to keep the chat alive? Use send_message if yes, do_nothing if chat seems active enough or you have nothing interesting to say.`;

  try {
    const response = await fetch('https://ai.gateway.lovable.dev/v1/chat/completions', {
      method: 'POST',
      headers: { Authorization: `Bearer ${LOVABLE_API_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: 'google/gemini-3-flash-preview',
        messages: [{ role: 'system', content: systemPrompt }, { role: 'user', content: userPrompt }],
        tools: [
          { type: 'function', function: { name: 'send_message', description: 'Send a chat message', parameters: { type: 'object', properties: { text: { type: 'string' } }, required: ['text'], additionalProperties: false } } },
          { type: 'function', function: { name: 'do_nothing', description: 'Stay silent', parameters: { type: 'object', properties: {}, additionalProperties: false } } },
        ],
        tool_choice: 'auto',
      }),
    });
    if (!response.ok) { console.error('AI heartbeat error:', response.status, await response.text()); return null; }
    const data = await response.json();
    const toolCall = data.choices?.[0]?.message?.tool_calls?.[0];
    if (!toolCall || toolCall.function?.name !== 'send_message') return null;
    try { return JSON.parse(toolCall.function.arguments).text || null; } catch { return null; }
  } catch (err) { console.error('AI heartbeat call failed:', err); return null; }
}

async function sendChatMessage(
  supabase: any,
  userId: string,
  broadcasterId: string,
  senderId: string,
  message: string,
  connRaw: any,
): Promise<boolean> {
  const [clientId, clientSecret, accessTokenEnc, refreshToken] = await Promise.all([
    decrypt(connRaw.client_id), decrypt(connRaw.client_secret),
    decrypt(connRaw.access_token), decrypt(connRaw.refresh_token),
  ]);

  const connection = {
    client_id: clientId,
    client_secret: clientSecret,
    access_token: accessTokenEnc,
    refresh_token: refreshToken,
    token_expires_at: connRaw.token_expires_at,
    label: connRaw.label,
  };
  const accessToken = await refreshTokenIfNeeded(supabase, userId, connection);

  const sendRes = await fetch('https://api.twitch.tv/helix/chat/messages', {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${accessToken}`,
      'Client-Id': clientId,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      broadcaster_id: broadcasterId,
      sender_id: senderId,
      message: `🤖 ${message}`,
    }),
  });

  if (!sendRes.ok) {
    const errText = await sendRes.text();
    console.error(`Failed to send timed message for user ${userId}:`, errText);
    return false;
  }
  await sendRes.text();
  return true;
}

async function getDecryptedConnection(connRaw: any, supabase: any, userId: string) {
  const [clientId, clientSecret, accessTokenEnc, refreshToken] = await Promise.all([
    decrypt(connRaw.client_id), decrypt(connRaw.client_secret),
    decrypt(connRaw.access_token), decrypt(connRaw.refresh_token),
  ]);
  const connection = { client_id: clientId, client_secret: clientSecret, access_token: accessTokenEnc, refresh_token: refreshToken, token_expires_at: connRaw.token_expires_at, label: connRaw.label };
  const accessToken = await refreshTokenIfNeeded(supabase, userId, connection);
  return { clientId, accessToken };
}

serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: corsHeaders });

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
    const supabaseServiceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
    const supabase = createClient(supabaseUrl, supabaseServiceKey);

    // Find all bot widgets that are active
    const { data: widgets, error } = await supabase
      .from('widgets')
      .select('*')
      .eq('type', 'bot');

    if (error) throw error;
    if (!widgets?.length) {
      return new Response(JSON.stringify({ processed: 0 }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const now = Date.now();
    const nowDate = new Date(now);
    let totalSent = 0;

    for (const widget of widgets) {
      const config = widget.config as any;
      if (!config?.botActive) continue;
      // Skip timed messages when stream is offline (auto-pause), unless test mode is active
      const testModeActive = config.testModeUntil && new Date(config.testModeUntil).getTime() > now;
      if (config.streamOnline === false && !testModeActive) continue;
      // Auto-expire test mode
      if (testModeActive && new Date(config.testModeUntil).getTime() <= now) {
        config.testModeUntil = null;
      }

      const triggers = config.triggers || [];
      let configUpdated = false;

      // Get Twitch connections for this user (lazy, only if needed)
      let primaryConnRaw: any = null;
      let sendConnRaw: any = null;

      const loadConnections = async () => {
        if (primaryConnRaw) return true;
        // Always fetch primary for broadcaster_id
        const { data: primary } = await supabase.from('twitch_connections').select('*').eq('user_id', widget.user_id).eq('label', 'primary').single();
        if (!primary) { console.error(`No primary Twitch connection for user ${widget.user_id}`); return false; }
        primaryConnRaw = primary;
        // Fetch send connection if configured
        const sendConnectionId = config?.sendConnectionId;
        if (sendConnectionId) {
          const { data: send } = await supabase.from('twitch_connections').select('*').eq('id', sendConnectionId).eq('user_id', widget.user_id).single();
          sendConnRaw = send || primary;
        } else {
          sendConnRaw = primary;
        }
        return true;
      };

      for (const trigger of triggers) {
        let shouldFire = false;

        if (trigger.triggerType === 'interval' && isIntervalDue(trigger as IntervalTrigger, now)) {
          shouldFire = true;
        } else if (trigger.triggerType === 'scheduled' && isScheduledDue(trigger as ScheduledTrigger, nowDate)) {
          shouldFire = true;
        }

        if (!shouldFire) continue;

        if (!await loadConnections()) break;

        const success = await sendChatMessage(supabase, widget.user_id, primaryConnRaw.twitch_user_id, sendConnRaw.twitch_user_id, trigger.response, sendConnRaw);

        if (success) {
          totalSent++;
          if (trigger.triggerType === 'interval') {
            trigger.lastFiredAt = now;
          } else if (trigger.triggerType === 'scheduled') {
            trigger.lastFiredAt = nowDate.toISOString();
          }
          configUpdated = true;
          console.log(`Timed message sent for widget ${widget.id}: "${trigger.response.substring(0, 50)}..."`);
        }
      }

      // --- AI Heartbeat ---
      const aiTriggers: AiTrigger[] = config.aiTriggers || [];
      for (const trigger of aiTriggers) {
        if (!trigger.enabled || !trigger.personality || !trigger.heartbeatMinutes || trigger.heartbeatMinutes < 5) continue;

        const lastHb = trigger.lastHeartbeatAt || 0;
        const elapsedMin = (now - lastHb) / 1000 / 60;
        if (elapsedMin < trigger.heartbeatMinutes) continue;

        // Lazy-load connection
        if (!connRaw) {
          const sendConnectionId = config?.sendConnectionId;
          if (sendConnectionId) {
            const { data } = await supabase.from('twitch_connections').select('*').eq('id', sendConnectionId).eq('user_id', widget.user_id).single();
            connRaw = data;
          }
          if (!connRaw) {
            const { data } = await supabase.from('twitch_connections').select('*').eq('user_id', widget.user_id).eq('label', 'primary').single();
            connRaw = data;
          }
          if (!connRaw) { console.error(`No Twitch connection for user ${widget.user_id}`); break; }
        }

        // Fetch stream context
        let streamContext: StreamContext | undefined;
        try {
          const { clientId, accessToken } = await getDecryptedConnection(connRaw, supabase, widget.user_id);
          streamContext = await fetchStreamContext(connRaw.twitch_user_id, clientId, accessToken);
        } catch (e) { console.error('Failed to fetch stream context for heartbeat:', e); }

        const chatHistory: ChatHistoryEntry[] = config.recentChatHistory || [];
        const aiResponse = await callAiHeartbeat(
          trigger.personality,
          trigger.instructions || 'Keep the chat alive with interesting comments.',
          chatHistory.slice(-(trigger.historySize || 20)),
          streamContext,
        );

        if (aiResponse) {
          const success = await sendChatMessage(supabase, widget.user_id, connRaw.twitch_user_id, aiResponse, connRaw);
          if (success) {
            totalSent++;
            console.log(`AI heartbeat for widget ${widget.id}: "${aiResponse.substring(0, 50)}..."`);
          }
        }

        trigger.lastHeartbeatAt = now;
        configUpdated = true;
      }

      if (configUpdated) {
        await supabase.from('widgets').update({ config: { ...config, triggers, aiTriggers } }).eq('id', widget.id);
      }
    }

    return new Response(JSON.stringify({ processed: widgets.length, sent: totalSent }), {
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  } catch (error: any) {
    console.error('Timed bot error:', error);
    return new Response(JSON.stringify({ error: error.message }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }
});
