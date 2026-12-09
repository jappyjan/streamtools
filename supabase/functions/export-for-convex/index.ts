// One-time data export from the old Lovable/Supabase backend, consumed by
// `convex/migration.ts` (importFromSupabase). See MIGRATION.md.
//
// Deploy it in Lovable (Lovable Cloud) after adding the secret CONVEX_EXPORT_TOKEN
// (a long random value). Callers must send it in the `x-export-token` header.
// DELETE THE FUNCTION AND THE SECRET after the import: the response contains
// password hashes and decrypted Twitch credentials.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import postgres from "npm:postgres@3.4.5";

const EXPORT_TOKEN = Deno.env.get("CONVEX_EXPORT_TOKEN") ?? "";
const BUCKETS = ["scene-images", "alert-media"];

async function decrypt(ciphertext: string): Promise<string> {
  const keyString = Deno.env.get("TOKEN_ENCRYPTION_KEY");
  if (!keyString) throw new Error("TOKEN_ENCRYPTION_KEY not configured");
  const keyData = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(keyString));
  const key = await crypto.subtle.importKey("raw", keyData, { name: "AES-GCM" }, false, ["decrypt"]);
  const combined = Uint8Array.from(atob(ciphertext), (c) => c.charCodeAt(0));
  const plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv: combined.slice(0, 12) }, key, combined.slice(12));
  return new TextDecoder().decode(plain);
}

function safeEqual(a: string, b: string) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

Deno.serve(async (req) => {
  if (req.method !== "POST") return new Response("Method not allowed", { status: 405 });
  const token = req.headers.get("x-export-token") ?? "";
  if (EXPORT_TOKEN.length < 32 || !safeEqual(token, EXPORT_TOKEN)) {
    return new Response("Unauthorized", { status: 401 });
  }

  const warnings: string[] = [];
  const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
  const admin = createClient(supabaseUrl, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });

  const selectAll = async (table: string) => {
    const rows: any[] = [];
    for (let from = 0; ; from += 1000) {
      const { data, error } = await admin.from(table).select("*").range(from, from + 999);
      if (error) throw new Error(`${table}: ${error.message}`);
      rows.push(...(data ?? []));
      if (!data || data.length < 1000) return rows;
    }
  };

  try {
    // Users with bcrypt password hashes, and storage object paths, straight from Postgres.
    let users: any[] = [];
    let storage: { bucket: string; name: string }[] = [];
    const dbUrl = Deno.env.get("SUPABASE_DB_URL");
    if (dbUrl) {
      const sql = postgres(dbUrl, { prepare: false, max: 1 });
      try {
        users = await sql`select id, email, encrypted_password, email_confirmed_at, created_at from auth.users`;
        storage = await sql`select bucket_id as bucket, name from storage.objects where bucket_id = any(${BUCKETS})`;
      } finally {
        await sql.end();
      }
    } else {
      warnings.push("SUPABASE_DB_URL is not available: password hashes were NOT exported (users will need new passwords)");
      for (let page = 1; ; page++) {
        const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 1000 });
        if (error) throw error;
        users.push(...data.users.map((u) => ({ id: u.id, email: u.email, encrypted_password: null, email_confirmed_at: u.email_confirmed_at, created_at: u.created_at })));
        if (data.users.length < 1000) break;
      }
      const walk = async (bucket: string, prefix: string) => {
        const { data, error } = await admin.storage.from(bucket).list(prefix, { limit: 1000 });
        if (error) throw error;
        for (const entry of data ?? []) {
          const path = prefix ? `${prefix}/${entry.name}` : entry.name;
          if (entry.id) storage.push({ bucket, name: path });
          else await walk(bucket, path);
        }
      };
      for (const b of BUCKETS) await walk(b, "");
    }

    const [widgets, connectionsRaw, user_settings] = await Promise.all([
      selectAll("widgets"),
      selectAll("twitch_connections"),
      selectAll("user_settings"),
    ]);

    const twitch_connections = [];
    for (const c of connectionsRaw) {
      try {
        twitch_connections.push({
          id: c.id,
          user_id: c.user_id,
          label: c.label,
          twitch_user_id: c.twitch_user_id,
          twitch_username: c.twitch_username,
          client_id: await decrypt(c.client_id),
          client_secret: await decrypt(c.client_secret),
          access_token: c.access_token ? await decrypt(c.access_token) : null,
          refresh_token: c.refresh_token ? await decrypt(c.refresh_token) : null,
          token_expires_at: c.token_expires_at,
        });
      } catch (e) {
        warnings.push(`twitch connection ${c.id} (${c.twitch_username}) could not be decrypted: ${(e as Error).message}`);
      }
    }

    return new Response(
      JSON.stringify({ version: 1, supabaseUrl, users, widgets, twitch_connections, user_settings, storage, warnings }),
      { headers: { "Content-Type": "application/json" } },
    );
  } catch (e) {
    return new Response(JSON.stringify({ error: (e as Error).message }), { status: 500, headers: { "Content-Type": "application/json" } });
  }
});
