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

    const { action, code, client_id, client_secret, redirect_uri } = await req.json();
    console.log(`Twitch OAuth action: ${action}`);

    if (action === 'exchange') {
      // Exchange authorization code for tokens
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

      // Encrypt sensitive data before storing
      console.log('Encrypting sensitive tokens...');
      const [
        encryptedClientId,
        encryptedClientSecret,
        encryptedAccessToken,
        encryptedRefreshToken
      ] = await Promise.all([
        encrypt(client_id),
        encrypt(client_secret),
        encrypt(tokens.access_token),
        encrypt(tokens.refresh_token)
      ]);

      // Store/update in database with encrypted values
      const expiresAt = new Date(Date.now() + tokens.expires_in * 1000).toISOString();
      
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
        }, { onConflict: 'user_id' });

      if (upsertError) {
        console.error('Database upsert error:', upsertError);
        throw new Error(`Failed to store tokens: ${upsertError.message}`);
      }

      console.log('Tokens stored securely with encryption');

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
        .eq('user_id', authUser.id)
        .single();

      if (fetchError || !connection) {
        throw new Error('No Twitch connection found for user');
      }

      // Decrypt stored credentials
      console.log('Decrypting stored credentials...');
      const [decryptedClientId, decryptedClientSecret, decryptedRefreshToken] = await Promise.all([
        decrypt(connection.client_id),
        decrypt(connection.client_secret),
        decrypt(connection.refresh_token)
      ]);

      const tokenResponse = await fetch('https://id.twitch.tv/oauth2/token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          client_id: decryptedClientId,
          client_secret: decryptedClientSecret,
          refresh_token: decryptedRefreshToken,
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

      // Encrypt new tokens before storing
      console.log('Encrypting new tokens...');
      const [encryptedAccessToken, encryptedRefreshToken] = await Promise.all([
        encrypt(tokens.access_token),
        encrypt(tokens.refresh_token)
      ]);

      const { error: updateError } = await supabase
        .from('twitch_connections')
        .update({
          access_token: encryptedAccessToken,
          refresh_token: encryptedRefreshToken,
          token_expires_at: expiresAt,
        })
        .eq('user_id', authUser.id);

      if (updateError) {
        throw new Error(`Failed to update tokens: ${updateError.message}`);
      }

      console.log('Tokens refreshed and stored securely');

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