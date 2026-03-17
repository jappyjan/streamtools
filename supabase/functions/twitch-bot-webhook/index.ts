import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

// Encryption utilities (same pattern as twitch-data)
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
    await supabase.from('twitch_connections').update({ access_token: encAccessToken, refresh_token: encRefreshToken, token_expires_at: newExpiresAt }).eq('user_id', userId);
    return tokens.access_token;
  }
  return connection.access_token;
}

// HMAC-SHA256 verification for Twitch EventSub webhooks
async function verifyTwitchSignature(req: Request, body: string, secret: string): Promise<boolean> {
  const messageId = req.headers.get('Twitch-Eventsub-Message-Id') || '';
  const timestamp = req.headers.get('Twitch-Eventsub-Message-Timestamp') || '';
  const expectedSig = req.headers.get('Twitch-Eventsub-Message-Signature') || '';

  const message = messageId + timestamp + body;
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const signature = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(message));
  const computedSig = 'sha256=' + Array.from(new Uint8Array(signature)).map(b => b.toString(16).padStart(2, '0')).join('');

  return computedSig === expectedSig;
}

interface BotTrigger {
  id: string;
  enabled: boolean;
  matchType: 'exact' | 'contains' | 'startsWith' | 'regex' | 'caseInsensitive';
  pattern: string;
  response: string;
  cooldown: number;
  lastFiredAt?: number;
}

function matchesTrigger(message: string, trigger: BotTrigger): boolean {
  if (!trigger.enabled || !trigger.pattern) return false;

  try {
    switch (trigger.matchType) {
      case 'exact':
        return message === trigger.pattern;
      case 'contains':
        return message.includes(trigger.pattern);
      case 'startsWith':
        return message.startsWith(trigger.pattern);
      case 'regex':
        return new RegExp(trigger.pattern).test(message);
      case 'caseInsensitive':
        return message.toLowerCase().includes(trigger.pattern.toLowerCase());
      default:
        return false;
    }
  } catch {
    return false;
  }
}

function buildResponse(template: string, username: string, message: string): string {
  return template
    .replace(/\{user\}/g, username)
    .replace(/\{message\}/g, message);
}

serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: corsHeaders });

  try {
    const body = await req.text();
    const messageType = req.headers.get('Twitch-Eventsub-Message-Type');

    // We need the widget_id from the callback URL query param
    const url = new URL(req.url);
    const widgetId = url.searchParams.get('widget_id');
    if (!widgetId) {
      return new Response('Missing widget_id', { status: 400, headers: corsHeaders });
    }

    const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
    const supabaseServiceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
    const supabase = createClient(supabaseUrl, supabaseServiceKey);

    // Look up widget to get webhook secret and triggers
    const { data: widget, error: widgetError } = await supabase.from('widgets').select('*').eq('id', widgetId).single();
    if (widgetError || !widget) {
      return new Response('Widget not found', { status: 404, headers: corsHeaders });
    }

    const config = widget.config as any;
    const webhookSecret = config?.webhookSecret;

    if (!webhookSecret) {
      return new Response('No webhook secret configured', { status: 400, headers: corsHeaders });
    }

    // Verify Twitch signature
    const valid = await verifyTwitchSignature(req, body, webhookSecret);
    if (!valid) {
      console.error('Invalid Twitch signature');
      return new Response('Invalid signature', { status: 403, headers: corsHeaders });
    }

    const payload = JSON.parse(body);

    // Handle webhook verification challenge
    if (messageType === 'webhook_callback_verification') {
      console.log('Webhook verification challenge received');
      return new Response(payload.challenge, {
        status: 200,
        headers: { 'Content-Type': 'text/plain' },
      });
    }

    // Handle revocation
    if (messageType === 'revocation') {
      console.log('Subscription revoked:', payload.subscription?.type);
      // Update widget config to reflect bot is stopped
      await supabase.from('widgets').update({
        config: { ...config, botActive: false, eventsubSubscriptionId: null },
      }).eq('id', widgetId);
      return new Response('OK', { status: 200, headers: corsHeaders });
    }

    // Handle notification (chat message)
    if (messageType === 'notification') {
      const event = payload.event;
      if (!event) return new Response('OK', { status: 200, headers: corsHeaders });

      const chatMessage = event.message?.text || '';
      const username = event.chatter_user_name || event.chatter_user_login || '';
      const broadcasterId = event.broadcaster_user_id;
      const chatterUserId = event.chatter_user_id;

      // Don't respond to the bot's own messages (prefixed with 🤖)
      if (chatterUserId === broadcasterId && chatMessage.startsWith('🤖')) {
        console.log('Skipping bot\'s own message to prevent loop');
        return new Response('OK', { status: 200, headers: corsHeaders });
      }

      const triggers: BotTrigger[] = config?.triggers || [];
      const now = Date.now();
      let configUpdated = false;

      for (const trigger of triggers) {
        if (!matchesTrigger(chatMessage, trigger)) continue;

        // Check cooldown
        if (trigger.cooldown > 0 && trigger.lastFiredAt) {
          const elapsed = (now - trigger.lastFiredAt) / 1000;
          if (elapsed < trigger.cooldown) continue;
        }

        // Build and send response
        const responseText = buildResponse(trigger.response, username, chatMessage);

        // Get Twitch credentials to send message
        const { data: connRaw } = await supabase.from('twitch_connections').select('*').eq('user_id', widget.user_id).single();
        if (!connRaw) {
          console.error('No Twitch connection for user');
          break;
        }

        const [clientId, clientSecret, accessTokenEnc, refreshToken] = await Promise.all([
          decrypt(connRaw.client_id), decrypt(connRaw.client_secret),
          decrypt(connRaw.access_token), decrypt(connRaw.refresh_token),
        ]);

        const connection = { client_id: clientId, client_secret: clientSecret, access_token: accessTokenEnc, refresh_token: refreshToken, token_expires_at: connRaw.token_expires_at };
        const accessToken = await refreshTokenIfNeeded(supabase, widget.user_id, connection);

        const sendRes = await fetch('https://api.twitch.tv/helix/chat/messages', {
          method: 'POST',
          headers: {
            'Authorization': `Bearer ${accessToken}`,
            'Client-Id': clientId,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            broadcaster_id: broadcasterId,
            sender_id: connRaw.twitch_user_id,
            message: `🤖 ${responseText}`,
          }),
        });

        if (!sendRes.ok) {
          const errText = await sendRes.text();
          console.error('Failed to send chat message:', errText);
        } else {
          await sendRes.text();
          console.log(`Bot responded to "${chatMessage}" with "${responseText}"`);
        }

        // Update cooldown
        trigger.lastFiredAt = now;
        configUpdated = true;

        // Only respond with the first matching trigger
        break;
      }

      // Save updated cooldowns
      if (configUpdated) {
        await supabase.from('widgets').update({ config: { ...config, triggers } }).eq('id', widgetId);
      }

      return new Response('OK', { status: 200, headers: corsHeaders });
    }

    return new Response('OK', { status: 200, headers: corsHeaders });
  } catch (error: any) {
    console.error('Bot webhook error:', error);
    return new Response(JSON.stringify({ error: error.message }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }
});
