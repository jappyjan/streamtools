/**
 * One-time import from the old Supabase (Lovable Cloud) backend.
 *
 *   npx convex run migration:importFromSupabase '{"exportUrl":"https://<ref>.supabase.co/functions/v1/export-for-convex","token":"..."}'
 *   npx convex run migration:restartActiveBots     # only on the public (cloud) deployment
 *
 * Safe to re-run: every record is matched on its Supabase id (legacyId) and updated in place.
 * See MIGRATION.md.
 */
import { internalAction, internalMutation, internalQuery } from "./_generated/server";
import { v } from "convex/values";
import { internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { encrypt } from "./lib/crypto";
import { setBotRunning } from "./lib/twitch";

type ExportData = {
  version: number;
  supabaseUrl: string;
  users: { id: string; email: string | null; encrypted_password: string | null; email_confirmed_at: string | null; created_at: string }[];
  widgets: { id: string; user_id: string; name: string; type: string; config: any; created_at: string; updated_at: string }[];
  twitch_connections: {
    id: string; user_id: string; label: string | null; twitch_user_id: string | null; twitch_username: string | null;
    client_id: string; client_secret: string; access_token: string | null; refresh_token: string | null; token_expires_at: string | null;
  }[];
  user_settings: { user_id: string; twitch_username: string | null }[];
  storage: { bucket: string; name: string }[];
  warnings?: string[];
};

const ts = (s: string | null | undefined) => (s ? new Date(s).getTime() : undefined);

export const importFromSupabase = internalAction({
  args: { exportUrl: v.string(), token: v.string(), skipFiles: v.optional(v.boolean()) },
  handler: async (ctx, { exportUrl, token, skipFiles }) => {
    const res = await fetch(exportUrl, { method: "POST", headers: { "x-export-token": token } });
    if (!res.ok) throw new Error(`Export request failed: ${res.status} ${await res.text()}`);
    const data = (await res.json()) as ExportData;
    const log: string[] = [...(data.warnings ?? []).map((w) => `export warning: ${w}`)];

    // 1. Users (+ their bcrypt password hashes)
    const userMap: Record<string, Id<"users">> = {};
    for (let i = 0; i < data.users.length; i += 100) {
      const batch = data.users.slice(i, i + 100).filter((u) => u.email);
      const ids = await ctx.runMutation(internal.migration.upsertUsers, {
        users: batch.map((u) => ({
          legacyId: u.id,
          email: u.email!.trim().toLowerCase(),
          passwordHash: u.encrypted_password || undefined,
          emailVerificationTime: ts(u.email_confirmed_at),
        })),
      });
      Object.assign(userMap, ids);
    }
    const noPassword = data.users.filter((u) => !u.encrypted_password).length;
    log.push(`users: ${Object.keys(userMap).length} imported (${noPassword} without a password hash)`);

    // 2. Storage files -> Convex file storage
    const urlMap: Record<string, string> = {};
    let copied = 0;
    let failed = 0;
    if (!skipFiles) {
      for (const f of data.storage) {
        const legacyPath = `${f.bucket}/${f.name}`;
        const existing = await ctx.runQuery(internal.migration.fileByLegacyPath, { legacyPath });
        if (existing) {
          urlMap[legacyPath] = existing;
          continue;
        }
        const ownerLegacyId = f.name.split("/")[0];
        const owner = userMap[ownerLegacyId];
        if (!owner) {
          log.push(`file skipped (unknown owner): ${legacyPath}`);
          continue;
        }
        const fileUrl = `${data.supabaseUrl}/storage/v1/object/public/${f.bucket}/${f.name.split("/").map(encodeURIComponent).join("/")}`;
        const fileRes = await fetch(fileUrl);
        if (!fileRes.ok) {
          failed++;
          log.push(`file download failed (${fileRes.status}): ${legacyPath}`);
          continue;
        }
        const storageId = await ctx.storage.store(await fileRes.blob());
        urlMap[legacyPath] = await ctx.runMutation(internal.migration.recordFile, { userId: owner, storageId, legacyPath });
        copied++;
      }
      log.push(`files: ${copied} copied, ${data.storage.length - copied - failed} already present/skipped, ${failed} failed`);
    }

    // 3. Twitch connections (re-encrypted with this deployment's TOKEN_ENCRYPTION_KEY)
    const connMap: Record<string, string> = {};
    for (const c of data.twitch_connections) {
      const userId = userMap[c.user_id];
      if (!userId) continue;
      connMap[c.id] = await ctx.runMutation(internal.migration.upsertConnection, {
        userId,
        legacyId: c.id,
        label: c.label || "primary",
        twitchUserId: c.twitch_user_id ?? undefined,
        twitchUsername: c.twitch_username ?? undefined,
        clientId: await encrypt(c.client_id),
        clientSecret: await encrypt(c.client_secret),
        accessToken: c.access_token ? await encrypt(c.access_token) : undefined,
        refreshToken: c.refresh_token ? await encrypt(c.refresh_token) : undefined,
        tokenExpiresAt: ts(c.token_expires_at),
      });
    }
    log.push(`twitch connections: ${Object.keys(connMap).length}`);

    // 4. User settings
    let settings = 0;
    for (const s of data.user_settings) {
      const userId = userMap[s.user_id];
      if (!userId) continue;
      await ctx.runMutation(internal.migration.upsertSettings, { userId, twitchUsername: s.twitch_username ?? undefined });
      settings++;
    }
    log.push(`user settings: ${settings}`);

    // 5. Widgets: rewrite storage URLs and connection ids inside config
    const storageUrl = /https?:\/\/[^"'\s]+?\/storage\/v1\/object\/public\/([a-z0-9-]+)\/([^"'\s?#]+)/g;
    let widgets = 0;
    for (const w of data.widgets) {
      const userId = userMap[w.user_id];
      if (!userId) {
        log.push(`widget skipped (unknown owner): ${w.id}`);
        continue;
      }
      const json = JSON.stringify(w.config ?? {}).replace(storageUrl, (match, bucket, path) => {
        let decoded = path;
        try { decoded = decodeURIComponent(path); } catch { /* keep raw */ }
        return urlMap[`${bucket}/${decoded}`] ?? urlMap[`${bucket}/${path}`] ?? match;
      });
      const config = JSON.parse(json);
      if (config.sendConnectionId && connMap[config.sendConnectionId]) config.sendConnectionId = connMap[config.sendConnectionId];
      await ctx.runMutation(internal.migration.upsertWidget, {
        legacyId: w.id,
        userId,
        name: w.name,
        type: w.type,
        config,
        createdAt: ts(w.created_at) ?? Date.now(),
        updatedAt: ts(w.updated_at) ?? Date.now(),
      });
      widgets++;
    }
    log.push(`widgets: ${widgets}`);
    const leftover = data.widgets.filter((w) => JSON.stringify(w.config).includes("/storage/v1/object/public/")).length;
    if (leftover && !skipFiles) log.push(`note: ${leftover} widget configs referenced Supabase storage (rewritten where the file was copied)`);
    return log;
  },
});

export const upsertUsers = internalMutation({
  args: {
    users: v.array(v.object({
      legacyId: v.string(),
      email: v.string(),
      passwordHash: v.optional(v.string()),
      emailVerificationTime: v.optional(v.number()),
    })),
  },
  handler: async (ctx, { users }) => {
    const out: Record<string, Id<"users">> = {};
    for (const u of users) {
      let user = await ctx.db.query("users").withIndex("by_legacyId", (q) => q.eq("legacyId", u.legacyId)).unique();
      if (!user) user = await ctx.db.query("users").withIndex("email", (q) => q.eq("email", u.email)).first();
      let userId: Id<"users">;
      if (user) {
        userId = user._id;
        await ctx.db.patch(userId, { legacyId: u.legacyId, email: u.email, emailVerificationTime: u.emailVerificationTime });
      } else {
        userId = await ctx.db.insert("users", { legacyId: u.legacyId, email: u.email, emailVerificationTime: u.emailVerificationTime });
      }
      const account = await ctx.db
        .query("authAccounts")
        .withIndex("providerAndAccountId", (q) => q.eq("provider", "password").eq("providerAccountId", u.email))
        .unique();
      if (account) {
        if (u.passwordHash) await ctx.db.patch(account._id, { userId, secret: u.passwordHash });
      } else {
        await ctx.db.insert("authAccounts", { userId, provider: "password", providerAccountId: u.email, secret: u.passwordHash });
      }
      out[u.legacyId] = userId;
    }
    return out;
  },
});

export const fileByLegacyPath = internalQuery({
  args: { legacyPath: v.string() },
  handler: async (ctx, { legacyPath }) =>
    (await ctx.db.query("files").withIndex("by_legacyPath", (q) => q.eq("legacyPath", legacyPath)).first())?.url ?? null,
});

export const recordFile = internalMutation({
  args: { userId: v.id("users"), storageId: v.id("_storage"), legacyPath: v.string() },
  handler: async (ctx, args) => {
    const url = await ctx.storage.getUrl(args.storageId);
    if (!url) throw new Error("Stored file has no URL");
    await ctx.db.insert("files", { ...args, url });
    return url;
  },
});

export const upsertConnection = internalMutation({
  args: {
    userId: v.id("users"),
    legacyId: v.string(),
    label: v.string(),
    twitchUserId: v.optional(v.string()),
    twitchUsername: v.optional(v.string()),
    clientId: v.string(),
    clientSecret: v.string(),
    accessToken: v.optional(v.string()),
    refreshToken: v.optional(v.string()),
    tokenExpiresAt: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    const existing =
      (await ctx.db.query("twitchConnections").withIndex("by_legacyId", (q) => q.eq("legacyId", args.legacyId)).unique()) ??
      (await ctx.db
        .query("twitchConnections")
        .withIndex("by_user_label", (q) => q.eq("userId", args.userId).eq("label", args.label))
        .unique());
    if (existing) {
      await ctx.db.patch(existing._id, args);
      return existing._id as string;
    }
    return (await ctx.db.insert("twitchConnections", args)) as string;
  },
});

export const upsertSettings = internalMutation({
  args: { userId: v.id("users"), twitchUsername: v.optional(v.string()) },
  handler: async (ctx, { userId, twitchUsername }) => {
    const existing = await ctx.db.query("userSettings").withIndex("by_user", (q) => q.eq("userId", userId)).unique();
    if (existing) await ctx.db.patch(existing._id, { twitchUsername });
    else await ctx.db.insert("userSettings", { userId, twitchUsername });
  },
});

export const upsertWidget = internalMutation({
  args: {
    legacyId: v.string(),
    userId: v.id("users"),
    name: v.string(),
    type: v.string(),
    config: v.any(),
    createdAt: v.number(),
    updatedAt: v.number(),
  },
  handler: async (ctx, args) => {
    const controlSecret =
      typeof args.config?.webhookControlSecret === "string" && args.config.webhookControlSecret ? args.config.webhookControlSecret : undefined;
    const existing = await ctx.db.query("widgets").withIndex("by_legacyId", (q) => q.eq("legacyId", args.legacyId)).unique();
    if (existing) await ctx.db.patch(existing._id, { ...args, controlSecret });
    else await ctx.db.insert("widgets", { ...args, controlSecret });
  },
});

/**
 * Bots that were running on Supabase have Twitch EventSub subscriptions pointing at the
 * old Supabase webhook. This deletes those and re-subscribes them to this deployment.
 */
export const restartActiveBots = internalAction({
  args: {},
  handler: async (ctx) => {
    const bots = await ctx.runQuery(internal.widgets.listBots, {});
    const log: string[] = [];
    for (const w of bots) {
      if (!w.config?.botActive) continue;
      try {
        await setBotRunning(ctx, w, true);
        log.push(`restarted ${w.name} (${w._id})`);
      } catch (e: any) {
        log.push(`FAILED ${w.name} (${w._id}): ${e.message}`);
      }
    }
    return log;
  },
});

export const stats = internalQuery({
  args: {},
  handler: async (ctx) => ({
    users: (await ctx.db.query("users").collect()).length,
    passwordAccounts: (await ctx.db.query("authAccounts").collect()).filter((a) => a.provider === "password").length,
    widgets: (await ctx.db.query("widgets").collect()).length,
    twitchConnections: (await ctx.db.query("twitchConnections").collect()).length,
    userSettings: (await ctx.db.query("userSettings").collect()).length,
    files: (await ctx.db.query("files").collect()).length,
  }),
});
