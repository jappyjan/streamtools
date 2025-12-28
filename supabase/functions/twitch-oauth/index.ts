import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

serve(async (req) => {
  // Handle CORS preflight requests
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
    const { data: { user: authUser }, error: authError } = await supabaseAuth.auth.getUser(token);
    
    if (authError || !authUser) {
      console.error('Auth error:', authError);
      throw new Error('Unauthorized: Invalid or expired token');
    }
    
    console.log(`Authenticated user: ${authUser.id}`);
    
    const supabase = createClient(supabaseUrl, supabaseServiceKey);

    const { action, code, user_id, client_id, client_secret, redirect_uri } = await req.json();
    console.log(`Twitch OAuth action: ${action}`);

    if (action === 'exchange') {
      // Exchange authorization code for tokens
      // Use the authenticated user's ID, not from request body
      if (!code || !client_id || !client_secret || !redirect_uri) {
        throw new Error('Missing required parameters for token exchange');
      }

      console.log('Exchanging code for tokens...');
      const tokenResponse = await fetch('https://id.twitch.tv/oauth2/token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          client_id,
          client_secret,
          code,
          grant_type: 'authorization_code',
          redirect_uri,
        }),
      });

      if (!tokenResponse.ok) {
        const errorText = await tokenResponse.text();
        console.error('Token exchange failed:', errorText);
        throw new Error(`Token exchange failed: ${errorText}`);
      }

      const tokens = await tokenResponse.json();
      console.log('Tokens received, fetching user info...');

      // Get Twitch user info
      const userResponse = await fetch('https://api.twitch.tv/helix/users', {
        headers: {
          'Authorization': `Bearer ${tokens.access_token}`,
          'Client-Id': client_id,
        },
      });

      if (!userResponse.ok) {
        throw new Error('Failed to fetch Twitch user info');
      }

      const userData = await userResponse.json();
      const twitchUser = userData.data[0];
      console.log(`Twitch user: ${twitchUser.login}`);

      // Store/update in database
      const expiresAt = new Date(Date.now() + tokens.expires_in * 1000).toISOString();
      
      const { error: upsertError } = await supabase
        .from('twitch_connections')
        .upsert({
          user_id: authUser.id, // Use authenticated user, not request body
          twitch_user_id: twitchUser.id,
          twitch_username: twitchUser.login,
          client_id,
          client_secret,
          access_token: tokens.access_token,
          refresh_token: tokens.refresh_token,
          token_expires_at: expiresAt,
        }, { onConflict: 'user_id' });

      if (upsertError) {
        console.error('Database upsert error:', upsertError);
        throw new Error(`Failed to store tokens: ${upsertError.message}`);
      }

      return new Response(JSON.stringify({ 
        success: true, 
        twitch_username: twitchUser.login,
        twitch_user_id: twitchUser.id,
      }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    if (action === 'refresh') {
      // Refresh tokens for the authenticated user only
      console.log('Refreshing tokens for user:', authUser.id);
      
      const { data: connection, error: fetchError } = await supabase
        .from('twitch_connections')
        .select('*')
        .eq('user_id', authUser.id) // Use authenticated user, not request body
        .single();

      if (fetchError || !connection) {
        throw new Error('No Twitch connection found for user');
      }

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
        const errorText = await tokenResponse.text();
        console.error('Token refresh failed:', errorText);
        throw new Error(`Token refresh failed: ${errorText}`);
      }

      const tokens = await tokenResponse.json();
      const expiresAt = new Date(Date.now() + tokens.expires_in * 1000).toISOString();

      const { error: updateError } = await supabase
        .from('twitch_connections')
        .update({
          access_token: tokens.access_token,
          refresh_token: tokens.refresh_token,
          token_expires_at: expiresAt,
        })
        .eq('user_id', authUser.id); // Use authenticated user

      if (updateError) {
        throw new Error(`Failed to update tokens: ${updateError.message}`);
      }

      return new Response(JSON.stringify({ success: true }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    throw new Error(`Unknown action: ${action}`);
  } catch (error: any) {
    console.error('Twitch OAuth error:', error);
    return new Response(JSON.stringify({ error: error.message }), {
      status: 400,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }
});
