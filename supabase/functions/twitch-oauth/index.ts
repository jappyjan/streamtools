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
  return await crypto.subtle.importKey('raw', keyData, { name: 'AES-GCM' }, false, ['encrypt', 'decrypt']);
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

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
    const supabaseAnonKey = Deno.env.get('SUPABASE_ANON_KEY')!;
    const supabaseServiceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
    
    const authHeader = req.headers.get('Authorization');
    if (!authHeader) throw new Error('Missing authorization header');
    
    const token = authHeader.replace('Bearer ', '');
    const supabaseAuth = createClient(supabaseUrl, supabaseAnonKey);
    const { data: { user: authUser }, error: authError } = await supabaseAuth.auth.getUser(token);
    
    if (authError || !authUser) throw new Error('Unauthorized: Invalid or expired token');
    console.log(`Authenticated user: ${authUser.id}`);
    
    const supabase = createClient(supabaseUrl, supabaseServiceKey);
    const { action, code, client_id, client_secret, redirect_uri, label } = await req.json();
    const connectionLabel = label || 'primary';
    console.log(`Twitch OAuth action: ${action}, label: ${connectionLabel}`);

    if (action === 'exchange') {
      if (!code || !client_id || !client_secret || !redirect_uri) {
        throw new Error('Missing required parameters for token exchange');
      }

      const tokenResponse = await fetch('https://id.twitch.tv/oauth2/token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ client_id, client_secret, code, grant_type: 'authorization_code', redirect_uri }),
      });

      if (!tokenResponse.ok) {
        const errorText = await tokenResponse.text();
        throw new Error(`Token exchange failed: ${errorText}`);
      }

      const tokens = await tokenResponse.json();

      const userResponse = await fetch('https://api.twitch.tv/helix/users', {
        headers: { 'Authorization': `Bearer ${tokens.access_token}`, 'Client-Id': client_id },
      });
      if (!userResponse.ok) throw new Error('Failed to fetch Twitch user info');

      const userData = await userResponse.json();
      const twitchUser = userData.data[0];
      console.log(`Twitch user: ${twitchUser.login}, label: ${connectionLabel}`);

      const [encryptedClientId, encryptedClientSecret, encryptedAccessToken, encryptedRefreshToken] = await Promise.all([
        encrypt(client_id), encrypt(client_secret), encrypt(tokens.access_token), encrypt(tokens.refresh_token),
      ]);

      const expiresAt = new Date(Date.now() + tokens.expires_in * 1000).toISOString();
      
      // Upsert on (user_id, label) — this allows multiple accounts with different labels
      const { error: upsertError } = await supabase
        .from('twitch_connections')
        .upsert({
          user_id: authUser.id,
          twitch_user_id: twitchUser.id,
          twitch_username: twitchUser.login,
          client_id: encryptedClientId,
          client_secret: encryptedClientSecret,
          access_token: encryptedAccessToken,
          refresh_token: encryptedRefreshToken,
          token_expires_at: expiresAt,
          label: connectionLabel,
        }, { onConflict: 'user_id,label' });

      if (upsertError) {
        console.error('Database upsert error:', upsertError);
        throw new Error(`Failed to store tokens: ${upsertError.message}`);
      }

      return new Response(JSON.stringify({ 
        success: true, 
        twitch_username: twitchUser.login,
        twitch_user_id: twitchUser.id,
        label: connectionLabel,
      }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    if (action === 'refresh') {
      // Refresh tokens — if label specified, refresh that specific connection
      const query = supabase
        .from('twitch_connections')
        .select('*')
        .eq('user_id', authUser.id)
        .eq('label', connectionLabel)
        .single();

      const { data: connection, error: fetchError } = await query;
      if (fetchError || !connection) throw new Error('No Twitch connection found for user');

      const [decryptedClientId, decryptedClientSecret, decryptedRefreshToken] = await Promise.all([
        decrypt(connection.client_id), decrypt(connection.client_secret), decrypt(connection.refresh_token),
      ]);

      const tokenResponse = await fetch('https://id.twitch.tv/oauth2/token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          client_id: decryptedClientId, client_secret: decryptedClientSecret,
          refresh_token: decryptedRefreshToken, grant_type: 'refresh_token',
        }),
      });

      if (!tokenResponse.ok) {
        const errorText = await tokenResponse.text();
        throw new Error(`Token refresh failed: ${errorText}`);
      }

      const tokens = await tokenResponse.json();
      const expiresAt = new Date(Date.now() + tokens.expires_in * 1000).toISOString();

      const [encryptedAccessToken, encryptedRefreshToken] = await Promise.all([
        encrypt(tokens.access_token), encrypt(tokens.refresh_token),
      ]);

      await supabase
        .from('twitch_connections')
        .update({ access_token: encryptedAccessToken, refresh_token: encryptedRefreshToken, token_expires_at: expiresAt })
        .eq('id', connection.id);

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
