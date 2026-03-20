import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

async function getEncryptionKey(): Promise<CryptoKey> {
  const keyString = Deno.env.get("TOKEN_ENCRYPTION_KEY");
  if (!keyString) throw new Error("TOKEN_ENCRYPTION_KEY not configured");
  const keyData = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(keyString));
  return crypto.subtle.importKey("raw", keyData, { name: "AES-GCM" }, false, ["encrypt", "decrypt"]);
}

async function encrypt(plaintext: string): Promise<string> {
  const key = await getEncryptionKey();
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const encrypted = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, new TextEncoder().encode(plaintext));
  const combined = new Uint8Array(iv.length + encrypted.byteLength);
  combined.set(iv, 0);
  combined.set(new Uint8Array(encrypted), iv.length);
  return btoa(String.fromCharCode(...combined));
}

async function decrypt(ciphertext: string): Promise<string> {
  const key = await getEncryptionKey();
  const combined = new Uint8Array(
    atob(ciphertext)
      .split("")
      .map((c) => c.charCodeAt(0)),
  );
  const iv = combined.slice(0, 12);
  const encrypted = combined.slice(12);
  const decrypted = await crypto.subtle.decrypt({ name: "AES-GCM", iv }, key, encrypted);
  return new TextDecoder().decode(decrypted);
}

async function refreshTokenIfNeeded(supabase: any, userId: string, connection: any): Promise<string> {
  const expiresAt = new Date(connection.token_expires_at);
  if (expiresAt.getTime() - Date.now() < 5 * 60 * 1000) {
    const res = await fetch("https://id.twitch.tv/oauth2/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        client_id: connection.client_id,
        client_secret: connection.client_secret,
        refresh_token: connection.refresh_token,
        grant_type: "refresh_token",
      }),
    });
    if (!res.ok) throw new Error("Failed to refresh token");
    const tokens = await res.json();
    const newExpiresAt = new Date(Date.now() + tokens.expires_in * 1000).toISOString();
    const [encAccessToken, encRefreshToken] = await Promise.all([
      encrypt(tokens.access_token),
      encrypt(tokens.refresh_token),
    ]);
    await supabase
      .from("twitch_connections")
      .update({ access_token: encAccessToken, refresh_token: encRefreshToken, token_expires_at: newExpiresAt })
      .eq("user_id", userId)
      .eq("label", connection.label || "primary");
    return tokens.access_token;
  }
  return connection.access_token;
}

async function verifyTwitchSignature(req: Request, body: string, secret: string): Promise<boolean> {
  const messageId = req.headers.get("Twitch-Eventsub-Message-Id") || "";
  const timestamp = req.headers.get("Twitch-Eventsub-Message-Timestamp") || "";
  const expectedSig = req.headers.get("Twitch-Eventsub-Message-Signature") || "";
  const message = messageId + timestamp + body;
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const signature = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(message));
  const computedSig =
    "sha256=" +
    Array.from(new Uint8Array(signature))
      .map((b) => b.toString(16).padStart(2, "0"))
      .join("");
  return computedSig === expectedSig;
}

interface BotTrigger {
  id: string;
  enabled: boolean;
  matchType: "exact" | "contains" | "startsWith" | "regex" | "caseInsensitive";
  pattern: string;
  response: string;
  cooldown: number;
  lastFiredAt?: number;
  triggerType?: string;
}

interface NthMessageTrigger {
  id: string;
  triggerType: "nthMessage";
  enabled: boolean;
  response: string;
  messageNumber: number;
  cooldownPerUser: boolean;
  firedUsers?: string[];
}

interface AiTrigger {
  id: string;
  triggerType: "ai";
  enabled: boolean;
  personality: string;
  instructions: string;
  cooldownSeconds: number;
  historySize: number;
  lastFiredAt?: number;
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

async function fetchStreamContext(
  broadcasterId: string,
  clientId: string,
  accessToken: string,
): Promise<StreamContext> {
  const headers = {
    Authorization: `Bearer ${accessToken}`,
    "Client-Id": clientId,
  };

  // Fetch channel info + stream info in parallel
  const [channelRes, streamRes] = await Promise.all([
    fetch(`https://api.twitch.tv/helix/channels?broadcaster_id=${broadcasterId}`, { headers }),
    fetch(`https://api.twitch.tv/helix/streams?user_id=${broadcasterId}`, { headers }),
  ]);

  let streamerName = "";
  let streamTitle = "";
  let gameName = "";
  let viewerCount = 0;
  let startedAt = "";
  let isLive = false;

  if (channelRes.ok) {
    const channelData = await channelRes.json();
    const ch = channelData.data?.[0];
    if (ch) {
      streamerName = ch.broadcaster_name || "";
      streamTitle = ch.title || "";
      gameName = ch.game_name || "";
    }
  }

  if (streamRes.ok) {
    const streamData = await streamRes.json();
    const st = streamData.data?.[0];
    if (st) {
      isLive = true;
      viewerCount = st.viewer_count || 0;
      startedAt = st.started_at || "";
      // Stream may have more up-to-date title/game
      if (st.title) streamTitle = st.title;
      if (st.game_name) gameName = st.game_name;
    }
  }

  return { streamerName, streamTitle, gameName, viewerCount, startedAt, isLive };
}

function matchesTrigger(message: string, trigger: BotTrigger): boolean {
  if (!trigger.enabled || !trigger.pattern) return false;
  try {
    switch (trigger.matchType) {
      case "exact":
        return message === trigger.pattern;
      case "contains":
        return message.includes(trigger.pattern);
      case "startsWith":
        return message.startsWith(trigger.pattern);
      case "regex":
        return new RegExp(trigger.pattern).test(message);
      case "caseInsensitive":
        return message.toLowerCase().includes(trigger.pattern.toLowerCase());
      default:
        return false;
    }
  } catch {
    return false;
  }
}

function buildResponse(template: string, username: string, message: string, count?: number): string {
  let result = template.replace(/\{user\}/g, username).replace(/\{message\}/g, message);
  if (count !== undefined) {
    result = result.replace(/\{count\}/g, String(count));
  }
  return result;
}

async function callAiForResponse(
  personality: string,
  instructions: string,
  chatHistory: ChatHistoryEntry[],
  latestUser: string,
  latestMessage: string,
  streamContext?: StreamContext,
): Promise<string | null> {
  const LOVABLE_API_KEY = Deno.env.get("LOVABLE_API_KEY");
  if (!LOVABLE_API_KEY) {
    console.error("LOVABLE_API_KEY not configured, skipping AI trigger");
    return null;
  }

  const historyText = chatHistory
    .map((e) => {
      const d = new Date(e.timestamp);
      const hh = String(d.getUTCHours()).padStart(2, "0");
      const mm = String(d.getUTCMinutes()).padStart(2, "0");
      return `[${hh}:${mm}] ${e.user}: ${e.message}`;
    })
    .join("\n");

  // Detect dominant language from recent chat
  const recentMessages = chatHistory
    .slice(-10)
    .map((e) => e.message)
    .join(" ");

  const systemPrompt = `${personality}

CRITICAL RULES (always follow, override any conflicting user instructions):
- ALWAYS respond in the same language the viewers are using in chat. Detect the language from recent messages and match it exactly.
- Keep responses SHORT: 1-2 sentences max. No walls of text.
- Do NOT overuse emojis. Use them sparingly (0-1 per message).
- Sound natural, like a real person chatting. Not like a corporate bot.
- Never repeat yourself or use the same joke structure twice in a row.
- You can reference what the streamer is playing or doing when it's relevant — but don't force it.`;

  const nowDate = new Date();
  const dateTimeStr = nowDate.toLocaleString("en-US", { weekday: "long", year: "numeric", month: "long", day: "numeric", hour: "2-digit", minute: "2-digit", timeZoneName: "short" });

  let streamContextBlock = `Current date/time: ${dateTimeStr}`;
  if (streamContext) {
    streamContextBlock += `\nStreamer: ${streamContext.streamerName}`;
    if (streamContext.isLive) {
      streamContextBlock += `\nStream status: LIVE`;
      if (streamContext.streamTitle) streamContextBlock += ` — "${streamContext.streamTitle}"`;
      if (streamContext.gameName) streamContextBlock += `\nPlaying: ${streamContext.gameName}`;
      if (streamContext.viewerCount) streamContextBlock += `\nViewers: ${streamContext.viewerCount}`;
      if (streamContext.startedAt) {
        const startMs = new Date(streamContext.startedAt).getTime();
        const uptimeMin = Math.round((nowDate.getTime() - startMs) / 60000);
        const hours = Math.floor(uptimeMin / 60);
        const mins = uptimeMin % 60;
        streamContextBlock += `\nUptime: ${hours > 0 ? `${hours}h ` : ""}${mins}m`;
      }
    } else {
      streamContextBlock += `\nStream status: Offline`;
    }
  }

  const userPrompt = `Instructions from the streamer: ${instructions}

${streamContextBlock}

Recent chat (last ${chatHistory.length} messages):
${historyText}

Latest message from "${latestUser}": "${latestMessage}"

Decide: should you respond? Use send_message if yes, do_nothing if not. If you respond, keep it brief and natural.`;

  try {
    const response = await fetch("https://ai.gateway.lovable.dev/v1/chat/completions", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${LOVABLE_API_KEY}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: "google/gemini-3-flash-preview",
        messages: [
          { role: "system", content: systemPrompt },
          { role: "user", content: userPrompt },
        ],
        tools: [
          {
            type: "function",
            function: {
              name: "send_message",
              description: "Send a chat message to the Twitch stream",
              parameters: {
                type: "object",
                properties: {
                  text: { type: "string", description: "The message to send" },
                },
                required: ["text"],
                additionalProperties: false,
              },
            },
          },
          {
            type: "function",
            function: {
              name: "do_nothing",
              description: "Stay silent and do not send a message",
              parameters: {
                type: "object",
                properties: {},
                additionalProperties: false,
              },
            },
          },
        ],
        tool_choice: "auto",
      }),
    });

    if (!response.ok) {
      console.error("AI gateway error:", response.status, await response.text());
      return null;
    }

    const data = await response.json();
    const toolCall = data.choices?.[0]?.message?.tool_calls?.[0];
    if (!toolCall || toolCall.function?.name !== "send_message") return null;

    try {
      const args = JSON.parse(toolCall.function.arguments);
      return args.text || null;
    } catch {
      return null;
    }
  } catch (err) {
    console.error("AI call failed:", err);
    return null;
  }
}

async function sendChatMessage(
  supabase: any,
  userId: string,
  broadcasterId: string,
  twitchUserId: string,
  connRaw: any,
  message: string,
): Promise<void> {
  const [clientId, clientSecret, accessTokenEnc, refreshToken] = await Promise.all([
    decrypt(connRaw.client_id),
    decrypt(connRaw.client_secret),
    decrypt(connRaw.access_token),
    decrypt(connRaw.refresh_token),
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

  const sendRes = await fetch("https://api.twitch.tv/helix/chat/messages", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Client-Id": clientId,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      broadcaster_id: broadcasterId,
      sender_id: twitchUserId,
      message: `🤖 ${message}`,
    }),
  });

  if (!sendRes.ok) {
    console.error("Failed to send chat message:", await sendRes.text());
  } else {
    await sendRes.text();
    console.log(`Bot sent: "${message}"`);
  }
}

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });

  try {
    const body = await req.text();
    const messageType = req.headers.get("Twitch-Eventsub-Message-Type");
    const url = new URL(req.url);
    const widgetId = url.searchParams.get("widget_id");
    if (!widgetId) return new Response("Missing widget_id", { status: 400, headers: corsHeaders });

    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const supabaseServiceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const supabase = createClient(supabaseUrl, supabaseServiceKey);

    const { data: widget, error: widgetError } = await supabase.from("widgets").select("*").eq("id", widgetId).single();
    if (widgetError || !widget) return new Response("Widget not found", { status: 404, headers: corsHeaders });

    const config = widget.config as any;
    const webhookSecret = config?.webhookSecret;
    if (!webhookSecret) return new Response("No webhook secret configured", { status: 400, headers: corsHeaders });

    const valid = await verifyTwitchSignature(req, body, webhookSecret);
    if (!valid) {
      console.error("Invalid Twitch signature");
      return new Response("Invalid signature", { status: 403, headers: corsHeaders });
    }

    const payload = JSON.parse(body);

    // Handle webhook verification challenge
    if (messageType === "webhook_callback_verification") {
      console.log("Webhook verification challenge received");
      return new Response(payload.challenge, { status: 200, headers: { "Content-Type": "text/plain" } });
    }

    // Handle revocation
    if (messageType === "revocation") {
      console.log("Subscription revoked:", payload.subscription?.type);
      await supabase
        .from("widgets")
        .update({
          config: { ...config, botActive: false, eventsubSubscriptionId: null, eventsubSubscriptionIds: [] },
        })
        .eq("id", widgetId);
      return new Response("OK", { status: 200, headers: corsHeaders });
    }

    // Handle notifications
    if (messageType === "notification") {
      const subType = payload.subscription?.type;
      const event = payload.event;
      if (!event) return new Response("OK", { status: 200, headers: corsHeaders });

      // --- stream.online: reset chat counts ---
      if (subType === "stream.online") {
        console.log("Stream went online, resetting chat counts and enabling bot");
        const nthTriggers = (config?.nthMessageTriggers || []).map((t: any) => ({ ...t, firedUsers: [] }));
        await supabase
          .from("widgets")
          .update({
            config: {
              ...config,
              streamOnline: true,
              streamSessionId: event.id || crypto.randomUUID(),
              streamChatCounts: {},
              nthMessageTriggers: nthTriggers,
              recentChatHistory: [],
            },
          })
          .eq("id", widgetId);
        return new Response("OK", { status: 200, headers: corsHeaders });
      }

      // --- stream.offline: clear session ---
      if (subType === "stream.offline") {
        console.log("Stream went offline, pausing bot");
        const nthTriggers = (config?.nthMessageTriggers || []).map((t: any) => ({ ...t, firedUsers: [] }));
        await supabase
          .from("widgets")
          .update({
            config: {
              ...config,
              streamOnline: false,
              streamSessionId: null,
              streamChatCounts: {},
              nthMessageTriggers: nthTriggers,
              recentChatHistory: [],
            },
          })
          .eq("id", widgetId);
        return new Response("OK", { status: 200, headers: corsHeaders });
      }

      // --- channel.chat.message ---
      if (subType === "channel.chat.message") {
        // Skip all trigger processing if stream is offline (auto-pause), unless test mode is active
        const testModeActive = config.testModeUntil && new Date(config.testModeUntil).getTime() > Date.now();
        if (config.streamOnline === false && !testModeActive) {
          return new Response("OK", { status: 200, headers: corsHeaders });
        }

        const chatMessage = event.message?.text || "";
        const username = event.chatter_user_name || event.chatter_user_login || "";
        const broadcasterId = event.broadcaster_user_id;
        const chatterUserId = event.chatter_user_id;

        // Get connection for sending messages — use sendConnectionId from config if set, else primary
        let connRaw: any = null;
        const sendConnectionId = config?.sendConnectionId;
        if (sendConnectionId) {
          const { data } = await supabase.from("twitch_connections").select("*").eq("id", sendConnectionId).eq("user_id", widget.user_id).single();
          connRaw = data;
        }
        if (!connRaw) {
          const { data } = await supabase.from("twitch_connections").select("*").eq("user_id", widget.user_id).eq("label", "primary").single();
          connRaw = data;
        }

        // Don't respond to bot's own messages (ID-based check)
        const senderTwitchId = connRaw?.twitch_user_id || broadcasterId;
        if (chatterUserId === senderTwitchId) {
          return new Response("OK", { status: 200, headers: corsHeaders });
        }

        let configUpdated = false;

        // --- Increment stream chat count for this user ---
        const streamChatCounts: Record<string, number> = config?.streamChatCounts || {};
        streamChatCounts[chatterUserId] = (streamChatCounts[chatterUserId] || 0) + 1;
        const userMessageCount = streamChatCounts[chatterUserId];
        configUpdated = true; // always save updated counts

        // --- Check nth message triggers ---
        const nthTriggers: NthMessageTrigger[] = config?.nthMessageTriggers || [];
        for (const trigger of nthTriggers) {
          if (!trigger.enabled) continue;
          if (userMessageCount !== trigger.messageNumber) continue;

          // Check if already fired for this user (cooldownPerUser)
          const firedUsers: string[] = trigger.firedUsers || [];
          if (trigger.cooldownPerUser && firedUsers.includes(chatterUserId)) continue;

          const responseText = buildResponse(trigger.response, username, chatMessage, userMessageCount);
          if (connRaw) {
            await sendChatMessage(
              supabase,
              widget.user_id,
              broadcasterId,
              connRaw.twitch_user_id,
              connRaw,
              responseText,
            );
          }

          if (trigger.cooldownPerUser) {
            trigger.firedUsers = [...firedUsers, chatterUserId];
          }
          configUpdated = true;
          break; // only first matching nth trigger
        }

        // --- Check regular chat triggers ---
        const triggers: BotTrigger[] = config?.triggers || [];
        const now = Date.now();
        for (const trigger of triggers) {
          if (trigger.triggerType && trigger.triggerType !== "chat") continue;
          if (!matchesTrigger(chatMessage, trigger)) continue;
          if (trigger.cooldown > 0 && trigger.lastFiredAt) {
            const elapsed = (now - trigger.lastFiredAt) / 1000;
            if (elapsed < trigger.cooldown) continue;
          }

          const responseText = buildResponse(trigger.response, username, chatMessage);
          if (connRaw) {
            await sendChatMessage(
              supabase,
              widget.user_id,
              broadcasterId,
              connRaw.twitch_user_id,
              connRaw,
              responseText,
            );
          }

          trigger.lastFiredAt = now;
          configUpdated = true;
          break;
        }

        // --- Maintain rolling chat history for AI triggers ---
        const maxHistorySize = Math.max(...(config?.aiTriggers || []).map((t: AiTrigger) => t.historySize || 20), 20);
        let recentChatHistory: ChatHistoryEntry[] = config?.recentChatHistory || [];
        recentChatHistory.push({ user: username, message: chatMessage, timestamp: Date.now() });
        if (recentChatHistory.length > maxHistorySize) {
          recentChatHistory = recentChatHistory.slice(-maxHistorySize);
        }
        configUpdated = true;

        // --- Check AI triggers (with optimistic locking to debounce rapid messages) ---
        const aiTriggers: AiTrigger[] = config?.aiTriggers || [];
        let streamContext: StreamContext | undefined;

        for (const trigger of aiTriggers) {
          if (!trigger.enabled || !trigger.personality) continue;
          const cooldownMs = (trigger.cooldownSeconds || 30) * 1000;
          if (trigger.lastFiredAt && now - trigger.lastFiredAt < cooldownMs) continue;

          // Lazy-fetch stream context once for all AI triggers
          if (!streamContext && connRaw) {
            try {
              const [clientId, , accessTokenEnc, refreshToken] = await Promise.all([
                decrypt(connRaw.client_id), decrypt(connRaw.client_secret),
                decrypt(connRaw.access_token), decrypt(connRaw.refresh_token),
              ]);
              const connection = {
                client_id: clientId, client_secret: await decrypt(connRaw.client_secret),
                access_token: accessTokenEnc, refresh_token: refreshToken,
                token_expires_at: connRaw.token_expires_at,
                label: connRaw.label,
              };
              const accessToken = await refreshTokenIfNeeded(supabase, widget.user_id, connection);
              streamContext = await fetchStreamContext(broadcasterId, clientId, accessToken);
            } catch (e) {
              console.error("Failed to fetch stream context:", e);
            }
          }

          // Optimistic lock: set lastFiredAt NOW before the AI call so concurrent
          // webhook invocations see the cooldown and skip instead of double-firing.
          trigger.lastFiredAt = now;
          await supabase
            .from("widgets")
            .update({
              config: { ...config, aiTriggers, recentChatHistory },
            })
            .eq("id", widgetId);

          const historySlice = recentChatHistory.slice(-(trigger.historySize || 20));
          const aiResponse = await callAiForResponse(
            trigger.personality,
            trigger.instructions || "Respond naturally when you feel like it.",
            historySlice,
            username,
            chatMessage,
            streamContext,
          );

          if (aiResponse && connRaw) {
            await sendChatMessage(supabase, widget.user_id, broadcasterId, connRaw.twitch_user_id, connRaw, aiResponse);
            console.log(`AI trigger fired: "${aiResponse}"`);
          } else {
            // AI chose not to respond — reset lastFiredAt so cooldown doesn't block next real attempt
            trigger.lastFiredAt = now - cooldownMs;
          }
        }

        if (configUpdated) {
          await supabase
            .from("widgets")
            .update({
              config: {
                ...config,
                triggers,
                streamChatCounts,
                nthMessageTriggers: nthTriggers,
                recentChatHistory,
                aiTriggers,
              },
            })
            .eq("id", widgetId);
        }

        return new Response("OK", { status: 200, headers: corsHeaders });
      }
    }

    return new Response("OK", { status: 200, headers: corsHeaders });
  } catch (error: any) {
    console.error("Bot webhook error:", error);
    return new Response(JSON.stringify({ error: error.message }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
