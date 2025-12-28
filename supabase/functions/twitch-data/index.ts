import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

interface TwitchConnection {
  client_id: string;
  client_secret: string;
  access_token: string;
  refresh_token: string;
  token_expires_at: string;
  twitch_user_id: string;
  twitch_username: string;
}

async function refreshTokenIfNeeded(
  supabase: any,
  userId: string,
  connection: TwitchConnection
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

    await supabase
      .from('twitch_connections')
      .update({
        access_token: tokens.access_token,
        refresh_token: tokens.refresh_token,
        token_expires_at: newExpiresAt,
      })
      .eq('user_id', userId);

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
    
    // Verify the caller's identity from the Authorization header
    const authHeader = req.headers.get('Authorization');
    if (!authHeader) {
      throw new Error('Missing authorization header');
    }
    
    const token = authHeader.replace('Bearer ', '');
    const supabaseAuth = createClient(supabaseUrl, supabaseAnonKey);
    const { data: { user }, error: authError } = await supabaseAuth.auth.getUser(token);
    
    if (authError || !user) {
      console.error('Auth error:', authError);
      throw new Error('Unauthorized: Invalid or expired token');
    }
    
    console.log(`Authenticated user: ${user.id}`);
    
    // Use the authenticated user's ID - ignore any user_id from request body
    const userId = user.id;
    
    const supabase = createClient(supabaseUrl, supabaseServiceKey);

    const { data_types } = await req.json();
    
    if (!data_types || !Array.isArray(data_types)) {
      throw new Error('Missing data_types');
    }

    console.log(`Fetching Twitch data for user ${userId}:`, data_types);

    // Get user's Twitch connection
    const { data: connection, error: fetchError } = await supabase
      .from('twitch_connections')
      .select('*')
      .eq('user_id', userId)
      .single();

    if (fetchError || !connection) {
      throw new Error('No Twitch connection found. Please connect your Twitch account.');
    }

    // Refresh token if needed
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
            // Requires channel:read:subscriptions scope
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
            // Get channel followers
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
            // Get chatters in channel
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
            // Get bits leaderboard (all time)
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
            // Get bits leaderboard for today (current stream approximation)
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
            // Get bits leaderboard for this week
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
            // Get most recent followers (useful for "new followers this stream")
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
            // Get recent subscribers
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
