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
    await supabase.from('twitch_connections').update({ access_token: encAccessToken, refresh_token: encRefreshToken, token_expires_at: newExpiresAt }).eq('user_id', userId);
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

async function sendChatMessage(
  supabase: any,
  userId: string,
  twitchUserId: string,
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
      broadcaster_id: twitchUserId,
      sender_id: twitchUserId,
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
      // Skip timed messages when stream is offline (auto-pause)
      if (config.streamOnline === false) continue;

      const triggers = config.triggers || [];
      let configUpdated = false;

      // Get Twitch connection for this user (lazy, only if needed)
      let connRaw: any = null;

      for (const trigger of triggers) {
        let shouldFire = false;

        if (trigger.triggerType === 'interval' && isIntervalDue(trigger as IntervalTrigger, now)) {
          shouldFire = true;
        } else if (trigger.triggerType === 'scheduled' && isScheduledDue(trigger as ScheduledTrigger, nowDate)) {
          shouldFire = true;
        }

        if (!shouldFire) continue;

        // Lazy-load connection
        if (!connRaw) {
          const { data } = await supabase.from('twitch_connections').select('*').eq('user_id', widget.user_id).single();
          connRaw = data;
          if (!connRaw) {
            console.error(`No Twitch connection for user ${widget.user_id}`);
            break;
          }
        }

        const success = await sendChatMessage(supabase, widget.user_id, connRaw.twitch_user_id, trigger.response, connRaw);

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

      if (configUpdated) {
        await supabase.from('widgets').update({ config: { ...config, triggers } }).eq('id', widget.id);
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
