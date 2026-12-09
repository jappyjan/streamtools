import { action } from "./_generated/server";
import { v, ConvexError } from "convex/values";
import { getAuthUserId } from "@convex-dev/auth/server";
import { internal } from "./_generated/api";
import { encrypt } from "./lib/crypto";
import type { Doc } from "./_generated/dataModel";
import { getUserAccessToken, helix, setBotRunning, type BotRunResult } from "./lib/twitch";

/** OAuth code exchange after the Twitch redirect (was the twitch-oauth edge function). */
export const exchangeCode = action({
  args: { code: v.string(), clientId: v.string(), clientSecret: v.string(), redirectUri: v.string(), label: v.optional(v.string()) },
  handler: async (ctx, args) => {
    const userId = await getAuthUserId(ctx);
    if (!userId) throw new ConvexError("Not signed in");
    const label = args.label || "primary";

    const tokenRes = await fetch("https://id.twitch.tv/oauth2/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        client_id: args.clientId,
        client_secret: args.clientSecret,
        code: args.code,
        grant_type: "authorization_code",
        redirect_uri: args.redirectUri,
      }),
    });
    if (!tokenRes.ok) throw new ConvexError(`Token exchange failed: ${await tokenRes.text()}`);
    const tokens = await tokenRes.json();

    const userRes = await helix("/users", tokens.access_token, args.clientId);
    if (!userRes.ok) throw new ConvexError("Failed to fetch Twitch user info");
    const twitchUser = (await userRes.json()).data[0];

    await ctx.runMutation(internal.twitchConnections.upsert, {
      userId,
      label,
      twitchUserId: twitchUser.id,
      twitchUsername: twitchUser.login,
      clientId: await encrypt(args.clientId),
      clientSecret: await encrypt(args.clientSecret),
      accessToken: await encrypt(tokens.access_token),
      refreshToken: await encrypt(tokens.refresh_token),
      tokenExpiresAt: Date.now() + tokens.expires_in * 1000,
    });
    return { twitch_username: twitchUser.login as string, twitch_user_id: twitchUser.id as string, label };
  },
});

type DataSpec = { path: (b: string) => string; map: (d: any) => any; single?: boolean };
const userName = (x: any) => ({ user_name: x.user_name });
const cheer = (c: any) => ({ user_name: c.user_name, score: c.score, rank: c.rank });
const sub = (s: any) => ({ user_name: s.user_name, tier: s.tier, is_gift: s.is_gift });
const follower = (f: any) => ({ user_name: f.user_name, followed_at: f.followed_at });
const DATA_TYPES: Record<string, DataSpec> = {
  subscribers: { path: (b) => `/subscriptions?broadcaster_id=${b}&first=100`, map: sub },
  followers: { path: (b) => `/channels/followers?broadcaster_id=${b}&first=100`, map: follower },
  chatters: { path: (b) => `/chat/chatters?broadcaster_id=${b}&moderator_id=${b}&first=100`, map: userName },
  cheerers: { path: () => `/bits/leaderboard?count=100`, map: cheer },
  top_cheerers_day: { path: () => `/bits/leaderboard?count=25&period=day`, map: cheer },
  top_cheerers_week: { path: () => `/bits/leaderboard?count=25&period=week`, map: cheer },
  recent_followers: { path: (b) => `/channels/followers?broadcaster_id=${b}&first=25`, map: follower },
  recent_subscribers: { path: (b) => `/subscriptions?broadcaster_id=${b}&first=25`, map: sub },
  moderators: { path: (b) => `/moderation/moderators?broadcaster_id=${b}&first=100`, map: userName },
  vips: { path: (b) => `/channels/vips?broadcaster_id=${b}&first=100`, map: userName },
  stream_status: {
    path: (b) => `/streams?user_id=${b}`,
    single: true,
    map: (d: any) => ({ is_live: (d.data?.length || 0) > 0, started_at: d.data?.[0]?.started_at || null }),
  },
};

/**
 * Twitch data for credits widgets (was the twitch-data edge function).
 * Signed-in users get their own data; the public overlay passes the widget id.
 */
export const getData = action({
  args: { dataTypes: v.array(v.string()), widgetId: v.optional(v.string()) },
  handler: async (ctx, { dataTypes, widgetId }) => {
    let userId = await getAuthUserId(ctx);
    if (!userId && widgetId) {
      // Public overlays: credits widgets may read any data type, chat widgets only live status.
      const widget: Doc<"widgets"> | null = await ctx.runQuery(internal.widgets.getInternal, { id: widgetId });
      if (widget?.type === "credits") userId = widget.userId;
      if (widget?.type === "chat" && dataTypes.every((t) => t === "stream_status")) userId = widget.userId;
    }
    if (!userId) throw new ConvexError("Not signed in");

    const conn = await ctx.runQuery(internal.twitchConnections.getByLabel, { userId, label: "primary" });
    if (!conn || !conn.twitchUserId) throw new ConvexError("No Twitch connection found. Please connect your Twitch account.");
    const { clientId, accessToken } = await getUserAccessToken(ctx, conn);

    const result: Record<string, any> = { twitch_username: conn.twitchUsername };
    for (const type of dataTypes) {
      const spec = DATA_TYPES[type];
      if (!spec) continue;
      try {
        const res = await helix(spec.path(conn.twitchUserId), accessToken, clientId);
        if (!res.ok) throw new Error(`Twitch API error: ${res.status}`);
        const data = await res.json();
        result[type] = spec.single ? spec.map(data) : (data.data ?? []).map(spec.map);
      } catch (e: any) {
        result[type] = { error: e.message };
      }
    }
    return result;
  },
});

const ALERT_EVENT_TYPES = [
  { type: "channel.follow", version: "2", key: "follow", condition: (id: string) => ({ broadcaster_user_id: id, moderator_user_id: id }) },
  { type: "channel.subscribe", version: "1", key: "subscription", condition: (id: string) => ({ broadcaster_user_id: id }) },
  { type: "channel.subscription.message", version: "1", key: "resub", condition: (id: string) => ({ broadcaster_user_id: id }) },
  { type: "channel.subscription.gift", version: "1", key: "giftSub", condition: (id: string) => ({ broadcaster_user_id: id }) },
  { type: "channel.cheer", version: "1", key: "cheer", condition: (id: string) => ({ broadcaster_user_id: id }) },
  { type: "channel.raid", version: "1", key: "raid", condition: (id: string) => ({ to_broadcaster_user_id: id }) },
  { type: "channel.hype_train.begin", version: "2", key: "hypeTrainBegin", condition: (id: string) => ({ broadcaster_user_id: id }) },
  { type: "channel.hype_train.end", version: "2", key: "hypeTrainEnd", condition: (id: string) => ({ broadcaster_user_id: id }) },
  { type: "channel.chat.message", version: "1", key: "nthMessage", condition: (id: string) => ({ broadcaster_user_id: id, user_id: id }) },
  { type: "stream.online", version: "1", key: "nthMessage", condition: (id: string) => ({ broadcaster_user_id: id }) },
  { type: "stream.offline", version: "1", key: "nthMessage", condition: (id: string) => ({ broadcaster_user_id: id }) },
];

/** Alerts overlay: subscribe its EventSub WebSocket session (was the twitch-eventsub edge function). */
export const registerEventSub = action({
  args: { widgetId: v.string(), sessionId: v.string() },
  handler: async (ctx, { widgetId, sessionId }): Promise<{ subscriptions: any[]; broadcaster_id: string | null; message?: string }> => {
    const widget: Doc<"widgets"> | null = await ctx.runQuery(internal.widgets.getInternal, { id: widgetId });
    if (!widget) throw new ConvexError("Widget not found");
    const alertTypes: Record<string, any> = widget.config?.alertTypes ?? {};
    const enabled = ALERT_EVENT_TYPES.filter((e) => alertTypes[e.key]?.enabled === true);
    if (enabled.length === 0) return { subscriptions: [], broadcaster_id: null, message: "No alert types enabled" };

    const conn: Doc<"twitchConnections"> | null = await ctx.runQuery(internal.twitchConnections.getByLabel, { userId: widget.userId, label: "primary" });
    if (!conn || !conn.twitchUserId) throw new ConvexError("No Twitch connection found");
    const { clientId, accessToken } = await getUserAccessToken(ctx, conn);

    const results = [];
    for (const e of enabled) {
      try {
        const res = await helix("/eventsub/subscriptions", accessToken, clientId, {
          method: "POST",
          body: JSON.stringify({
            type: e.type,
            version: e.version,
            condition: e.condition(conn.twitchUserId),
            transport: { method: "websocket", session_id: sessionId },
          }),
        });
        const data = await res.json();
        if (res.ok) results.push({ type: e.type, status: "created" });
        else if (res.status === 403) results.push({ type: e.type, status: "skipped", reason: "missing scope" });
        else results.push({ type: e.type, status: "error", error: data.message || data.error });
      } catch (err: any) {
        results.push({ type: e.type, status: "error", error: err.message });
      }
    }
    return { subscriptions: results, broadcaster_id: conn.twitchUserId };
  },
});

/** Start/stop a bot from the editor (was the twitch-bot-manage edge function). */
export const manageBot = action({
  args: { widgetId: v.string(), action: v.union(v.literal("start"), v.literal("stop")) },
  handler: async (ctx, args): Promise<BotRunResult> => {
    const userId = await getAuthUserId(ctx);
    const widget: Doc<"widgets"> | null = await ctx.runQuery(internal.widgets.getInternal, { id: args.widgetId });
    if (!userId || !widget || widget.userId !== userId) throw new ConvexError("Widget not found or not owned by user");
    try {
      return await setBotRunning(ctx, widget, args.action === "start");
    } catch (e: any) {
      throw new ConvexError(e.message ?? String(e));
    }
  },
});
