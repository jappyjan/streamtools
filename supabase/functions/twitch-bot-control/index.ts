import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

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

function generateWebhookSecret(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return Array.from(bytes).map(b => b.toString(16).padStart(2, '0')).join('');
}

async function createEventSubSubscription(
  appAccessToken: string, clientId: string, type: string, version: string,
  condition: Record<string, string>, webhookUrl: string, webhookSecret: string
): Promise<string> {
  const res = await fetch('https://api.twitch.tv/helix/eventsub/subscriptions', {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${appAccessToken}`,
      'Client-Id': clientId,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ type, version, condition, transport: { method: 'webhook', callback: webhookUrl, secret: webhookSecret } }),
  });
  const data = await res.json();
  if (!res.ok) {
    console.error(`Failed to create EventSub subscription (${type}):`, data);
    throw new Error(data.message || `Failed to create EventSub subscription: ${type}`);
  }
  return data.data?.[0]?.id;
}

async function deleteEventSubSubscription(appAccessToken: string, clientId: string, subscriptionId: string) {
  const res = await fetch(`https://api.twitch.tv/helix/eventsub/subscriptions?id=${subscriptionId}`, {
    method: 'DELETE',
    headers: { 'Authorization': `Bearer ${appAccessToken}`, 'Client-Id': clientId },
  });
  await res.text();
}

async function sendChatMessage(
  supabase: any, userId: string, broadcasterId: string, twitchUserId: string, connRaw: any, message: string
): Promise<void> {
  const [clientId, clientSecret, accessTokenEnc, refreshToken] = await Promise.all([
    decrypt(connRaw.client_id), decrypt(connRaw.client_secret),
    decrypt(connRaw.access_token), decrypt(connRaw.refresh_token),
  ]);
  const connection = {
    client_id: clientId, client_secret: clientSecret,
    access_token: accessTokenEnc, refresh_token: refreshToken,
    token_expires_at: connRaw.token_expires_at,
    label: connRaw.label,
  };
  const accessToken = await refreshTokenIfNeeded(supabase, userId, connection);
  const sendRes = await fetch('https://api.twitch.tv/helix/chat/messages', {
    method: 'POST',
    headers: { 'Authorization': `Bearer ${accessToken}`, 'Client-Id': clientId, 'Content-Type': 'application/json' },
    body: JSON.stringify({ broadcaster_id: broadcasterId, sender_id: twitchUserId, message }),

  });
  if (!sendRes.ok) {
    console.error('Failed to send chat message:', await sendRes.text());
  } else {
    await sendRes.text();
    console.log(`Webhook control sent: "${message}"`);
  }
}

serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: corsHeaders });

  try {
    if (req.method !== 'POST') {
      return new Response(JSON.stringify({ error: 'Method not allowed' }), { status: 405, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
    }

    const { secret, action, scene } = await req.json();
    if (!secret || typeof secret !== 'string') {
      return new Response(JSON.stringify({ error: 'Missing or invalid secret' }), { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
    }
    if (!['start', 'stop', 'toggle'].includes(action)) {
      return new Response(JSON.stringify({ error: 'Invalid action. Use "start", "stop", or "toggle".' }), { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
    }

    const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
    const supabaseServiceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
    const supabase = createClient(supabaseUrl, supabaseServiceKey);

    // Find widget by webhookControlSecret
    const { data: widgets, error: findErr } = await supabase
      .from('widgets')
      .select('*')
      .eq('type', 'bot')
      .limit(100);

    if (findErr) throw new Error('Database error');

    // Match secret from config JSON
    const widget = (widgets || []).find((w: any) => w.config?.webhookControlSecret === secret);
    if (!widget) {
      return new Response(JSON.stringify({ error: 'Invalid secret' }), { status: 403, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
    }

    const config = widget.config as any;
    const currentlyActive = !!config.botActive;

    // Determine desired state
    let shouldStart: boolean;
    if (action === 'toggle') shouldStart = !currentlyActive;
    else if (action === 'start') shouldStart = true;
    else shouldStart = false;

    // If already in desired state, return early
    if (shouldStart === currentlyActive) {
      return new Response(JSON.stringify({ status: currentlyActive ? 'started' : 'stopped', scene: scene || null, changed: false }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const userId = widget.user_id;

    // Get primary connection
    const { data: connRaw } = await supabase.from('twitch_connections').select('*').eq('user_id', userId).eq('label', 'primary').single();
    if (!connRaw) throw new Error('No primary Twitch connection found');

    const [clientId, clientSecret] = await Promise.all([decrypt(connRaw.client_id), decrypt(connRaw.client_secret)]);

    // Get app access token
    const appTokenRes = await fetch('https://id.twitch.tv/oauth2/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ client_id: clientId, client_secret: clientSecret, grant_type: 'client_credentials' }),
    });
    if (!appTokenRes.ok) throw new Error('Failed to get app access token');
    const appAccessToken = (await appTokenRes.json()).access_token;

    const webhookUrl = `${supabaseUrl}/functions/v1/twitch-bot-webhook?widget_id=${widget.id}`;

    if (shouldStart) {
      // Clean up any existing subscriptions first (prevents orphaned subs)
      const oldSubIds: string[] = config?.eventsubSubscriptionIds || [];
      if (config?.eventsubSubscriptionId && !oldSubIds.includes(config.eventsubSubscriptionId)) {
        oldSubIds.push(config.eventsubSubscriptionId);
      }
      if (oldSubIds.length > 0) {
        await Promise.all(oldSubIds.filter(Boolean).map(id => deleteEventSubSubscription(appAccessToken, clientId, id)));
      }

      // START: create EventSub subscriptions
      const evtWebhookSecret = generateWebhookSecret();
      const broadcasterId = connRaw.twitch_user_id;

      const [chatSubId, onlineSubId, offlineSubId] = await Promise.all([
        createEventSubSubscription(appAccessToken, clientId, 'channel.chat.message', '1',
          { broadcaster_user_id: broadcasterId, user_id: broadcasterId }, webhookUrl, evtWebhookSecret),
        createEventSubSubscription(appAccessToken, clientId, 'stream.online', '1',
          { broadcaster_user_id: broadcasterId }, webhookUrl, evtWebhookSecret),
        createEventSubSubscription(appAccessToken, clientId, 'stream.offline', '1',
          { broadcaster_user_id: broadcasterId }, webhookUrl, evtWebhookSecret),
      ]);

      await supabase.from('widgets').update({
        config: {
          ...config,
          webhookSecret: evtWebhookSecret,
          eventsubSubscriptionIds: [chatSubId, onlineSubId, offlineSubId],
          eventsubSubscriptionId: chatSubId,
          botActive: true,
          streamChatCounts: {},
          streamSessionId: null,
        },
      }).eq('id', widget.id);

      // Send welcome message
      const welcomeMsg = config.webhookWelcomeMessage;
      if (welcomeMsg) {
        // Resolve send connection
        let sendConn = connRaw;
        if (config.sendConnectionId) {
          const { data: sc } = await supabase.from('twitch_connections').select('*').eq('id', config.sendConnectionId).eq('user_id', userId).single();
          if (sc) sendConn = sc;
        }
        await sendChatMessage(supabase, userId, connRaw.twitch_user_id, sendConn.twitch_user_id, sendConn, welcomeMsg);
      }

      return new Response(JSON.stringify({ status: 'started', scene: scene || null, changed: true }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });

    } else {
      // STOP: delete EventSub subscriptions
      const subIds: string[] = config?.eventsubSubscriptionIds || [];
      if (config?.eventsubSubscriptionId && !subIds.includes(config.eventsubSubscriptionId)) {
        subIds.push(config.eventsubSubscriptionId);
      }
      await Promise.all(subIds.filter(Boolean).map(id => deleteEventSubSubscription(appAccessToken, clientId, id)));

      // Send goodbye message before deactivating
      const goodbyeMsg = config.webhookGoodbyeMessage;
      if (goodbyeMsg) {
        let sendConn = connRaw;
        if (config.sendConnectionId) {
          const { data: sc } = await supabase.from('twitch_connections').select('*').eq('id', config.sendConnectionId).eq('user_id', userId).single();
          if (sc) sendConn = sc;
        }
        await sendChatMessage(supabase, userId, connRaw.twitch_user_id, sendConn.twitch_user_id, sendConn, goodbyeMsg);
      }

      await supabase.from('widgets').update({
        config: {
          ...config,
          webhookSecret: null,
          eventsubSubscriptionId: null,
          eventsubSubscriptionIds: [],
          botActive: false,
          streamChatCounts: {},
          streamSessionId: null,
        },
      }).eq('id', widget.id);

      return new Response(JSON.stringify({ status: 'stopped', scene: scene || null, changed: true }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }
  } catch (error: any) {
    console.error('Bot control error:', error);
    return new Response(JSON.stringify({ error: error.message }), {
      status: 400,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }
});
