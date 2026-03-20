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

// All possible event types with their config key mapping
const ALL_EVENT_TYPES = [
  { type: 'channel.follow', version: '2', configKey: 'follow', condition: (id: string) => ({ broadcaster_user_id: id, moderator_user_id: id }) },
  { type: 'channel.subscribe', version: '1', configKey: 'subscription', condition: (id: string) => ({ broadcaster_user_id: id }) },
  { type: 'channel.subscription.message', version: '1', configKey: 'resub', condition: (id: string) => ({ broadcaster_user_id: id }) },
  { type: 'channel.subscription.gift', version: '1', configKey: 'giftSub', condition: (id: string) => ({ broadcaster_user_id: id }) },
  { type: 'channel.cheer', version: '1', configKey: 'cheer', condition: (id: string) => ({ broadcaster_user_id: id }) },
  { type: 'channel.raid', version: '1', configKey: 'raid', condition: (id: string) => ({ to_broadcaster_user_id: id }) },
  { type: 'channel.hype_train.begin', version: '2', configKey: 'hypeTrainBegin', condition: (id: string) => ({ broadcaster_user_id: id }) },
  { type: 'channel.hype_train.end', version: '2', configKey: 'hypeTrainEnd', condition: (id: string) => ({ broadcaster_user_id: id }) },
  { type: 'channel.chat.message', version: '1', configKey: 'nthMessage', condition: (id: string) => ({ broadcaster_user_id: id, user_id: id }) },
  { type: 'stream.online', version: '1', configKey: '_nthMessageHelper', condition: (id: string) => ({ broadcaster_user_id: id }) },
  { type: 'stream.offline', version: '1', configKey: '_nthMessageHelper', condition: (id: string) => ({ broadcaster_user_id: id }) },
];

function getEnabledEventTypes(widgetConfig: any): typeof ALL_EVENT_TYPES {
  const alertTypes = widgetConfig?.alertTypes || {};

  return ALL_EVENT_TYPES.filter(et => {
    // stream.online/offline are helpers for nthMessage count resets
    if (et.configKey === '_nthMessageHelper') {
      return alertTypes.nthMessage?.enabled === true;
    }
    // channel.chat.message is needed for nthMessage
    if (et.configKey === 'nthMessage') {
      return alertTypes.nthMessage?.enabled === true;
    }
    // Standard alert types
    const tc = alertTypes[et.configKey];
    return tc?.enabled === true;
  });
}

serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: corsHeaders });

  try {
    let body: any;
    try {
      body = await req.json();
    } catch {
      return new Response(JSON.stringify({ status: 'ok' }), { headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
    }
    const { widget_id, session_id } = body;
    if (!widget_id || !session_id) {
      console.warn('Missing widget_id or session_id in body:', JSON.stringify(body));
      return new Response(JSON.stringify({ error: 'Missing widget_id or session_id' }), { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
    }
    console.log('EventSub registration request received:', { widget_id, session_id });

    const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
    const supabaseServiceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
    const supabase = createClient(supabaseUrl, supabaseServiceKey);

    // Get widget to find user_id and config
    const { data: widget, error: widgetError } = await supabase.from('widgets').select('user_id, config').eq('id', widget_id).single();
    if (widgetError || !widget) throw new Error('Widget not found');

    // Determine which event types to subscribe to based on config
    const enabledEvents = getEnabledEventTypes(widget.config as any);
    console.log('Enabled event types:', enabledEvents.map(e => e.type));

    if (enabledEvents.length === 0) {
      console.log('No alert types enabled, skipping all subscriptions');
      return new Response(JSON.stringify({ subscriptions: [], broadcaster_id: null, message: 'No alert types enabled' }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    // Get Twitch connection
    const { data: connRaw, error: connError } = await supabase.from('twitch_connections').select('*').eq('user_id', widget.user_id).eq('label', 'primary').single();
    if (connError || !connRaw) throw new Error('No Twitch connection found');

    // Decrypt credentials
    const [clientId, clientSecret, accessTokenEnc, refreshToken] = await Promise.all([
      decrypt(connRaw.client_id), decrypt(connRaw.client_secret),
      decrypt(connRaw.access_token), decrypt(connRaw.refresh_token),
    ]);

    const connection = { client_id: clientId, client_secret: clientSecret, access_token: accessTokenEnc, refresh_token: refreshToken, token_expires_at: connRaw.token_expires_at, label: connRaw.label };
    const accessToken = await refreshTokenIfNeeded(supabase, widget.user_id, connection);

    // Create EventSub subscriptions only for enabled types
    const results = [];
    for (const eventType of enabledEvents) {
      try {
        const res = await fetch('https://api.twitch.tv/helix/eventsub/subscriptions', {
          method: 'POST',
          headers: {
            'Authorization': `Bearer ${accessToken}`,
            'Client-Id': clientId,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            type: eventType.type,
            version: eventType.version,
            condition: eventType.condition(connRaw.twitch_user_id),
            transport: { method: 'websocket', session_id },
          }),
        });

        const data = await res.json();
        if (res.ok) {
          results.push({ type: eventType.type, status: 'created' });
        } else if (res.status === 403) {
          console.warn(`Skipping ${eventType.type}: missing required scope`);
          results.push({ type: eventType.type, status: 'skipped', reason: 'missing scope' });
        } else {
          console.error(`Failed to create ${eventType.type}:`, data);
          results.push({ type: eventType.type, status: 'error', error: data.message || data.error });
        }
      } catch (e: any) {
        results.push({ type: eventType.type, status: 'error', error: e.message });
      }
    }

    return new Response(JSON.stringify({ subscriptions: results, broadcaster_id: connRaw.twitch_user_id }), {
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  } catch (error: any) {
    console.error('EventSub error:', error);
    return new Response(JSON.stringify({ error: error.message }), {
      status: 400,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }
});
