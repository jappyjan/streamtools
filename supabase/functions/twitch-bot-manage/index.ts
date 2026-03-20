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
  if (!res.ok && res.status !== 404) {
    console.error('Failed to delete EventSub subscription:', subscriptionId);
  }
}

serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: corsHeaders });

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
    const supabaseServiceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
    const supabaseAnonKey = Deno.env.get('SUPABASE_ANON_KEY')!;

    const authHeader = req.headers.get('Authorization');
    if (!authHeader) throw new Error('Unauthorized');

    const supabaseAuth = createClient(supabaseUrl, supabaseAnonKey);
    const token = authHeader.replace('Bearer ', '');
    const { data: { user }, error: userError } = await supabaseAuth.auth.getUser(token);
    if (userError || !user) throw new Error('Unauthorized');
    const userId = user.id;

    const supabase = createClient(supabaseUrl, supabaseServiceKey);
    const { action, widget_id } = await req.json();
    if (!widget_id) throw new Error('Missing widget_id');

    const { data: widget, error: widgetError } = await supabase.from('widgets').select('*').eq('id', widget_id).eq('user_id', userId).single();
    if (widgetError || !widget) throw new Error('Widget not found or not owned by user');

    // Always use primary connection for EventSub subscriptions
    const { data: connRaw } = await supabase.from('twitch_connections').select('*').eq('user_id', userId).eq('label', 'primary').single();
    if (!connRaw) throw new Error('No primary Twitch connection found. Please connect your Twitch account in Settings.');

    const [clientId, clientSecret, accessTokenEnc, refreshToken] = await Promise.all([
      decrypt(connRaw.client_id), decrypt(connRaw.client_secret),
      decrypt(connRaw.access_token), decrypt(connRaw.refresh_token),
    ]);

    const connection = { client_id: clientId, client_secret: clientSecret, access_token: accessTokenEnc, refresh_token: refreshToken, token_expires_at: connRaw.token_expires_at, label: connRaw.label };
    await refreshTokenIfNeeded(supabase, userId, connection);

    // Get app access token
    const appTokenRes = await fetch('https://id.twitch.tv/oauth2/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ client_id: clientId, client_secret: clientSecret, grant_type: 'client_credentials' }),
    });
    if (!appTokenRes.ok) throw new Error('Failed to get app access token: ' + await appTokenRes.text());
    const appAccessToken = (await appTokenRes.json()).access_token;

    const config = widget.config as any;
    const webhookUrl = `${supabaseUrl}/functions/v1/twitch-bot-webhook?widget_id=${widget_id}`;

    if (action === 'start') {
      // Clean up any existing subscriptions first (Bug 7: prevents orphaned subs)
      const oldSubIds: string[] = config?.eventsubSubscriptionIds || [];
      if (config?.eventsubSubscriptionId && !oldSubIds.includes(config.eventsubSubscriptionId)) {
        oldSubIds.push(config.eventsubSubscriptionId);
      }
      if (oldSubIds.length > 0) {
        await Promise.all(oldSubIds.filter(Boolean).map(id => deleteEventSubSubscription(appAccessToken, clientId, id)));
      }

      const webhookSecret = generateWebhookSecret();
      const broadcasterId = connRaw.twitch_user_id;

      // Create all three EventSub subscriptions in parallel
      const [chatSubId, onlineSubId, offlineSubId] = await Promise.all([
        createEventSubSubscription(appAccessToken, clientId, 'channel.chat.message', '1',
          { broadcaster_user_id: broadcasterId, user_id: broadcasterId }, webhookUrl, webhookSecret),
        createEventSubSubscription(appAccessToken, clientId, 'stream.online', '1',
          { broadcaster_user_id: broadcasterId }, webhookUrl, webhookSecret),
        createEventSubSubscription(appAccessToken, clientId, 'stream.offline', '1',
          { broadcaster_user_id: broadcasterId }, webhookUrl, webhookSecret),
      ]);

      await supabase.from('widgets').update({
        config: {
          ...config,
          webhookSecret,
          eventsubSubscriptionIds: [chatSubId, onlineSubId, offlineSubId],
          // Keep legacy field for backward compat
          eventsubSubscriptionId: chatSubId,
          botActive: true,
          // Reset stream tracking on start
          streamChatCounts: {},
          streamSessionId: null,
        },
      }).eq('id', widget_id);

      return new Response(JSON.stringify({ status: 'started', subscriptionId: chatSubId }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });

    } else if (action === 'stop') {
      // Delete all subscriptions
      const subIds: string[] = config?.eventsubSubscriptionIds || [];
      // Also try legacy single ID
      if (config?.eventsubSubscriptionId && !subIds.includes(config.eventsubSubscriptionId)) {
        subIds.push(config.eventsubSubscriptionId);
      }

      await Promise.all(subIds.filter(Boolean).map(id => deleteEventSubSubscription(appAccessToken, clientId, id)));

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
      }).eq('id', widget_id);

      return new Response(JSON.stringify({ status: 'stopped' }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });

    } else if (action === 'status') {
      return new Response(JSON.stringify({
        active: !!config?.botActive,
        subscriptionId: config?.eventsubSubscriptionId || null,
      }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });

    } else {
      throw new Error('Invalid action. Use "start", "stop", or "status".');
    }
  } catch (error: any) {
    console.error('Bot manage error:', error);
    return new Response(JSON.stringify({ error: error.message }), {
      status: 400,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }
});
