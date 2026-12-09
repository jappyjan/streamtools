import { query, mutation, internalQuery, internalMutation } from "./_generated/server";
import { v, ConvexError } from "convex/values";
import { getAuthUserId } from "@convex-dev/auth/server";

/** Settings page / bot editor: the signed-in user's connections (no secrets). */
export const mine = query({
  args: {},
  handler: async (ctx) => {
    const userId = await getAuthUserId(ctx);
    if (!userId) return { twitchUsername: null, connections: [] };
    const [conns, settings] = await Promise.all([
      ctx.db.query("twitchConnections").withIndex("by_user_label", (q) => q.eq("userId", userId)).collect(),
      ctx.db.query("userSettings").withIndex("by_user", (q) => q.eq("userId", userId)).unique(),
    ]);
    const connections = conns.map((c) => ({
      id: c._id as string,
      label: c.label,
      twitch_username: c.twitchUsername ?? null,
      twitch_user_id: c.twitchUserId ?? null,
    }));
    const primary = connections.find((c) => c.label === "primary");
    return {
      twitchUsername: settings?.twitchUsername ?? primary?.twitch_username ?? null,
      connections,
    };
  },
});

export const remove = mutation({
  args: { label: v.string() },
  handler: async (ctx, { label }) => {
    const userId = await getAuthUserId(ctx);
    if (!userId) throw new ConvexError("Not signed in");
    const conn = await ctx.db
      .query("twitchConnections")
      .withIndex("by_user_label", (q) => q.eq("userId", userId).eq("label", label))
      .unique();
    if (conn) await ctx.db.delete(conn._id);
    if (label === "primary") {
      const settings = await ctx.db.query("userSettings").withIndex("by_user", (q) => q.eq("userId", userId)).unique();
      if (settings) await ctx.db.patch(settings._id, { twitchUsername: undefined });
    }
  },
});

// ---- internal ----

export const getByLabel = internalQuery({
  args: { userId: v.id("users"), label: v.string() },
  handler: async (ctx, { userId, label }) =>
    await ctx.db
      .query("twitchConnections")
      .withIndex("by_user_label", (q) => q.eq("userId", userId).eq("label", label))
      .unique(),
});

/** Look up by Convex id or legacy Supabase id; must belong to userId. */
export const getById = internalQuery({
  args: { userId: v.id("users"), id: v.string() },
  handler: async (ctx, { userId, id }) => {
    const nid = ctx.db.normalizeId("twitchConnections", id);
    const conn = nid
      ? await ctx.db.get(nid)
      : await ctx.db.query("twitchConnections").withIndex("by_legacyId", (q) => q.eq("legacyId", id)).unique();
    return conn && conn.userId === userId ? conn : null;
  },
});

export const upsert = internalMutation({
  args: {
    userId: v.id("users"),
    label: v.string(),
    twitchUserId: v.string(),
    twitchUsername: v.string(),
    clientId: v.string(),
    clientSecret: v.string(),
    accessToken: v.string(),
    refreshToken: v.string(),
    tokenExpiresAt: v.number(),
  },
  handler: async (ctx, args) => {
    const existing = await ctx.db
      .query("twitchConnections")
      .withIndex("by_user_label", (q) => q.eq("userId", args.userId).eq("label", args.label))
      .unique();
    if (existing) await ctx.db.patch(existing._id, args);
    else await ctx.db.insert("twitchConnections", args);

    if (args.label === "primary") {
      const settings = await ctx.db.query("userSettings").withIndex("by_user", (q) => q.eq("userId", args.userId)).unique();
      if (settings) await ctx.db.patch(settings._id, { twitchUsername: args.twitchUsername });
      else await ctx.db.insert("userSettings", { userId: args.userId, twitchUsername: args.twitchUsername });
    }
  },
});

export const updateTokens = internalMutation({
  args: { id: v.id("twitchConnections"), accessToken: v.string(), refreshToken: v.string(), tokenExpiresAt: v.number() },
  handler: async (ctx, { id, ...tokens }) => {
    await ctx.db.patch(id, tokens);
  },
});
