import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

// Encryption utilities using AES-GCM
async function getEncryptionKey(): Promise<CryptoKey> {
  const keyString = Deno.env.get('TOKEN_ENCRYPTION_KEY');
  if (!keyString) {
    throw new Error('TOKEN_ENCRYPTION_KEY not configured');
  }
  
  // Hash the key to ensure it's exactly 256 bits
  const encoder = new TextEncoder();
  const keyData = await crypto.subtle.digest('SHA-256', encoder.encode(keyString));
  
  return await crypto.subtle.importKey(
    'raw',
    keyData,
    { name: 'AES-GCM' },
    false,
    ['encrypt', 'decrypt']
  );
}

async function encrypt(plaintext: string): Promise<string> {
  const key = await getEncryptionKey();
  const encoder = new TextEncoder();
  const iv = crypto.getRandomValues(new Uint8Array(12)); // 96-bit IV for AES-GCM
  
  const encrypted = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv },
    key,
    encoder.encode(plaintext)
  );
  
  // Combine IV + ciphertext and encode as base64
  const combined = new Uint8Array(iv.length + encrypted.byteLength);
  combined.set(iv, 0);
  combined.set(new Uint8Array(encrypted), iv.length);
  
  return btoa(String.fromCharCode(...combined));
}

async function decrypt(ciphertext: string): Promise<string> {
  const key = await getEncryptionKey();
  
  // Decode from base64
  const combined = new Uint8Array(atob(ciphertext).split('').map(c => c.charCodeAt(0)));
  
  // Extract IV and ciphertext
  const iv = combined.slice(0, 12);
  const encrypted = combined.slice(12);
  
  const decrypted = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv },
    key,
    encrypted
  );
  
  return new TextDecoder().decode(decrypted);
}

interface DecryptedConnection {
  client_id: string;
  client_secret: string;
  access_token: string;
  refresh_token: string;
  token_expires_at: string;
  twitch_user_id: string;
  twitch_username: string;
  label: string;
}

async function decryptConnection(connection: any): Promise<DecryptedConnection> {
  const [client_id, client_secret, access_token, refresh_token] = await Promise.all([
    decrypt(connection.client_id),
    decrypt(connection.client_secret),
    decrypt(connection.access_token),
    decrypt(connection.refresh_token)
  ]);
  
  return {
    client_id,
    client_secret,
    access_token,
    refresh_token,
    token_expires_at: connection.token_expires_at,
    twitch_user_id: connection.twitch_user_id,
    twitch_username: connection.twitch_username,
    label: connection.label,
  };
}

async function refreshTokenIfNeeded(
  supabase: any,
  userId: string,
  connection: DecryptedConnection
): Promise<string> {
  const expiresAt = new Date(connection.token_expires_at);
  const now = new Date();
  
  // Refresh if token expires in less than 5 minutes
  if (expiresAt.getTime() - now.getTime() < 5 * 60 * 1000) {
    console.log('Token expiring soon, refreshing...');
    
    const tokenResponse = await fetch('https://id.twitch.tv/oauth2/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        client_id: connection.client_id,
        client_secret: connection.client_secret,
        refresh_token: connection.refresh_token,
        grant_type: 'refresh_token',
      }),
    });

    if (!tokenResponse.ok) {
      throw new Error('Failed to refresh token');
    }

    const tokens = await tokenResponse.json();
    const newExpiresAt = new Date(Date.now() + tokens.expires_in * 1000).toISOString();

    // Encrypt new tokens before storing
    const [encryptedAccessToken, encryptedRefreshToken] = await Promise.all([
      encrypt(tokens.access_token),
      encrypt(tokens.refresh_token)
    ]);

    await supabase
      .from('twitch_connections')
      .update({
        access_token: encryptedAccessToken,
        refresh_token: encryptedRefreshToken,
        token_expires_at: newExpiresAt,
      })
      .eq('user_id', userId)
      .eq('label', 'primary');

    return tokens.access_token;
  }

  return connection.access_token;
}

async function fetchTwitchAPI(
  endpoint: string,
  accessToken: string,
  clientId: string
): Promise<any> {
  const response = await fetch(`https://api.twitch.tv/helix${endpoint}`, {
    headers: {
      'Authorization': `Bearer ${accessToken}`,
      'Client-Id': clientId,
    },
  });

  if (!response.ok) {
    const errorText = await response.text();
    console.error(`Twitch API error for ${endpoint}:`, errorText);
    throw new Error(`Twitch API error: ${response.status}`);
  }

  return response.json();
}

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
    const supabaseAnonKey = Deno.env.get('SUPABASE_ANON_KEY')!;
    const supabaseServiceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
    
    // Parse request body first
    const { data_types, user_id: bodyUserId } = await req.json();
    
    if (!data_types || !Array.isArray(data_types)) {
      throw new Error('Missing data_types');
    }
    
    let userId: string | null = null;
    
    // Try to authenticate via Authorization header (dashboard use)
    const authHeader = req.headers.get('Authorization');
    if (authHeader) {
      const token = authHeader.replace('Bearer ', '');
      const supabaseAuth = createClient(supabaseUrl, supabaseAnonKey);
      const { data: { user }, error: authError } = await supabaseAuth.auth.getUser(token);
      
      if (!authError && user) {
        userId = user.id;
        console.log(`Authenticated user: ${userId}`);
      }
    }
    
    // Fall back to user_id from body (overlay/public use)
    if (!userId && bodyUserId) {
      userId = bodyUserId;
      console.log(`Using user_id from request body: ${userId}`);
    }
    
    if (!userId) {
      throw new Error('No user identifier provided. Either authenticate or provide user_id.');
    }
    
    const supabase = createClient(supabaseUrl, supabaseServiceKey);

    console.log(`Fetching Twitch data for user ${userId}:`, data_types);

    // Get user's Twitch connection
    const { data: connectionRaw, error: fetchError } = await supabase
      .from('twitch_connections')
      .select('*')
      .eq('user_id', userId)
      .eq('label', 'primary')
      .single();

    if (fetchError || !connectionRaw) {
      throw new Error('No Twitch connection found. Please connect your Twitch account.');
    }

    // Decrypt stored credentials
    console.log('Decrypting stored credentials...');
    const connection = await decryptConnection(connectionRaw);

    // Refresh token if needed (using decrypted credentials)
    const accessToken = await refreshTokenIfNeeded(supabase, userId, connection);
    const clientId = connection.client_id;
    const broadcasterId = connection.twitch_user_id;

    const result: Record<string, any> = {
      twitch_username: connection.twitch_username,
    };

    // Fetch requested data types
    for (const dataType of data_types) {
      try {
        switch (dataType) {
          case 'subscribers':
            const subsData = await fetchTwitchAPI(
              `/subscriptions?broadcaster_id=${broadcasterId}&first=100`,
              accessToken,
              clientId
            );
            result.subscribers = subsData.data?.map((sub: any) => ({
              user_name: sub.user_name,
              tier: sub.tier,
              is_gift: sub.is_gift,
            })) || [];
            break;

          case 'followers':
            const followersData = await fetchTwitchAPI(
              `/channels/followers?broadcaster_id=${broadcasterId}&first=100`,
              accessToken,
              clientId
            );
            result.followers = followersData.data?.map((f: any) => ({
              user_name: f.user_name,
              followed_at: f.followed_at,
            })) || [];
            break;

          case 'chatters':
            const chattersData = await fetchTwitchAPI(
              `/chat/chatters?broadcaster_id=${broadcasterId}&moderator_id=${broadcasterId}&first=100`,
              accessToken,
              clientId
            );
            result.chatters = chattersData.data?.map((c: any) => ({
              user_name: c.user_name,
            })) || [];
            break;

          case 'cheerers':
            const cheersData = await fetchTwitchAPI(
              `/bits/leaderboard?count=100`,
              accessToken,
              clientId
            );
            result.cheerers = cheersData.data?.map((c: any) => ({
              user_name: c.user_name,
              score: c.score,
              rank: c.rank,
            })) || [];
            break;

          case 'top_cheerers_day':
            const topCheersDayData = await fetchTwitchAPI(
              `/bits/leaderboard?count=25&period=day`,
              accessToken,
              clientId
            );
            result.top_cheerers_day = topCheersDayData.data?.map((c: any) => ({
              user_name: c.user_name,
              score: c.score,
              rank: c.rank,
            })) || [];
            break;

          case 'top_cheerers_week':
            const topCheersWeekData = await fetchTwitchAPI(
              `/bits/leaderboard?count=25&period=week`,
              accessToken,
              clientId
            );
            result.top_cheerers_week = topCheersWeekData.data?.map((c: any) => ({
              user_name: c.user_name,
              score: c.score,
              rank: c.rank,
            })) || [];
            break;

          case 'recent_followers':
            const recentFollowersData = await fetchTwitchAPI(
              `/channels/followers?broadcaster_id=${broadcasterId}&first=25`,
              accessToken,
              clientId
            );
            result.recent_followers = recentFollowersData.data?.map((f: any) => ({
              user_name: f.user_name,
              followed_at: f.followed_at,
            })) || [];
            break;

          case 'recent_subscribers':
            const recentSubsData = await fetchTwitchAPI(
              `/subscriptions?broadcaster_id=${broadcasterId}&first=25`,
              accessToken,
              clientId
            );
            result.recent_subscribers = recentSubsData.data?.map((sub: any) => ({
              user_name: sub.user_name,
              tier: sub.tier,
              is_gift: sub.is_gift,
            })) || [];
            break;

          case 'moderators':
            const modsData = await fetchTwitchAPI(
              `/moderation/moderators?broadcaster_id=${broadcasterId}&first=100`,
              accessToken,
              clientId
            );
            result.moderators = modsData.data?.map((m: any) => ({
              user_name: m.user_name,
            })) || [];
            break;

          case 'vips':
            const vipsData = await fetchTwitchAPI(
              `/channels/vips?broadcaster_id=${broadcasterId}&first=100`,
              accessToken,
              clientId
            );
            result.vips = vipsData.data?.map((v: any) => ({
              user_name: v.user_name,
            })) || [];
            break;

          case 'stream_status':
            const streamData = await fetchTwitchAPI(
              `/streams?user_id=${broadcasterId}`,
              accessToken,
              clientId
            );
            result.stream_status = {
              is_live: (streamData.data?.length || 0) > 0,
              started_at: streamData.data?.[0]?.started_at || null,
            };
            break;

          default:
            console.log(`Unknown data type: ${dataType}`);
        }
      } catch (error: any) {
        console.error(`Error fetching ${dataType}:`, error.message);
        result[dataType] = { error: error.message };
      }
    }

    return new Response(JSON.stringify(result), {
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  } catch (error: any) {
    console.error('Twitch data error:', error);
    return new Response(JSON.stringify({ error: error.message }), {
      status: 400,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }
});