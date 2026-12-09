import { internalMutation, internalAction } from "./_generated/server";
import { v } from "convex/values";
import { internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { buildResponse, isIntervalDue, isPaused, isScheduledDue, matchesTrigger } from "./lib/botRules";
import { getSendConnection, sendChatMessage } from "./lib/twitch";

const MAX_HISTORY = 50;

/**
 * Handle one chat message for a bot widget, in a single transaction: bump the
 * chatter's per-stream count, append to history, and decide which chat and
 * nth-message triggers fire (updating their cooldown state).
 * Returns the chat messages to send.
 */
export const recordChatMessage = internalMutation({
  args: { widgetId: v.id("widgets"), chatterId: v.string(), username: v.string(), message: v.string() },
  handler: async (ctx, { widgetId, chatterId, username, message }) => {
    const widget = await ctx.db.get(widgetId);
    if (!widget) return [];
    const config = widget.config ?? {};
    const now = Date.now();
    if (!config.botActive || isPaused(config, now)) return [];

    const counts = { ...(config.streamChatCounts ?? {}) };
    const count = (counts[chatterId] ?? 0) + 1;
    counts[chatterId] = count;
    const history = [...(config.recentChatHistory ?? []), { user: username, message, timestamp: now }].slice(-MAX_HISTORY);

    const out: string[] = [];
    const triggers = (config.triggers ?? []).map((t: any) => {
      if ((t.triggerType ?? "chat") !== "chat" || !t.response || !matchesTrigger(message, t)) return t;
      if (t.lastFiredAt && now - t.lastFiredAt < (t.cooldown ?? 0) * 1000) return t;
      out.push(buildResponse(t.response, username, message));
      return { ...t, lastFiredAt: now };
    });
    const nthMessageTriggers = (config.nthMessageTriggers ?? []).map((t: any) => {
      if (!t.enabled || !t.response || count !== (t.messageNumber || 1)) return t;
      const fired: string[] = t.firedUsers ?? [];
      if (t.cooldownPerUser !== false && fired.includes(chatterId)) return t;
      out.push(buildResponse(t.response, username, message, count));
      return { ...t, firedUsers: [...fired, chatterId] };
    });

    await ctx.db.patch(widgetId, {
      config: { ...config, streamChatCounts: counts, recentChatHistory: history, triggers, nthMessageTriggers },
    });
    return out;
  },
});

/** stream.online / stream.offline: reset per-stream state. */
export const setStreamOnline = internalMutation({
  args: { widgetId: v.id("widgets"), online: v.boolean(), sessionId: v.optional(v.string()) },
  handler: async (ctx, { widgetId, online, sessionId }) => {
    const widget = await ctx.db.get(widgetId);
    if (!widget) return;
    const config = widget.config ?? {};
    await ctx.db.patch(widgetId, {
      config: {
        ...config,
        streamOnline: online,
        streamSessionId: online ? (sessionId ?? crypto.randomUUID()) : null,
        streamChatCounts: {},
        recentChatHistory: [],
        nthMessageTriggers: (config.nthMessageTriggers ?? []).map((t: any) => ({ ...t, firedUsers: [] })),
      },
    });
  },
});

/** Find interval/scheduled triggers that are due on active bots and mark them fired. */
export const claimDueTimedMessages = internalMutation({
  args: {},
  handler: async (ctx) => {
    const now = Date.now();
    const nowDate = new Date(now);
    const bots = await ctx.db.query("widgets").withIndex("by_type", (q) => q.eq("type", "bot")).collect();
    const due: { widgetId: Id<"widgets">; messages: string[] }[] = [];
    for (const w of bots) {
      const config = w.config ?? {};
      if (!config.botActive) continue;
      let patch: Record<string, any> | null = null;
      if (config.testModeUntil && new Date(config.testModeUntil).getTime() <= now) {
        patch = { testModeUntil: null };
      }
      if (!isPaused(config, now)) {
        const messages: string[] = [];
        const triggers = (config.triggers ?? []).map((t: any) => {
          if (t.triggerType === "interval" && isIntervalDue(t, now)) {
            messages.push(t.response);
            return { ...t, lastFiredAt: now };
          }
          if (t.triggerType === "scheduled" && isScheduledDue(t, nowDate)) {
            messages.push(t.response);
            return { ...t, lastFiredAt: nowDate.toISOString() };
          }
          return t;
        });
        if (messages.length) {
          due.push({ widgetId: w._id, messages });
          patch = { ...(patch ?? {}), triggers };
        }
      }
      if (patch) await ctx.db.patch(w._id, { config: { ...config, ...patch } });
    }
    return due;
  },
});

/** Runs every minute from crons.ts (was the twitch-bot-timed edge function + pg_cron). */
export const sendTimedMessages = internalAction({
  args: {},
  handler: async (ctx) => {
    const due = await ctx.runMutation(internal.bot.claimDueTimedMessages, {});
    for (const { widgetId, messages } of due) {
      try {
        await sendFromWidget(ctx, widgetId, messages);
      } catch (e) {
        console.error(`Timed messages failed for widget ${widgetId}:`, e);
      }
    }
  },
});

/** Send messages to the widget owner's channel from the bot's send connection. */
export const sendMessages = internalAction({
  args: { widgetId: v.id("widgets"), messages: v.array(v.string()) },
  handler: async (ctx, { widgetId, messages }) => {
    await sendFromWidget(ctx, widgetId, messages);
  },
});

async function sendFromWidget(ctx: any, widgetId: Id<"widgets">, messages: string[]) {
  if (!messages.length) return;
  const widget = await ctx.runQuery(internal.widgets.getInternal, { id: widgetId });
  if (!widget) return;
  const primary = await ctx.runQuery(internal.twitchConnections.getByLabel, { userId: widget.userId, label: "primary" });
  if (!primary?.twitchUserId) {
    console.error(`No primary Twitch connection for user ${widget.userId}`);
    return;
  }
  const sender = await getSendConnection(ctx, widget.userId, widget.config, primary);
  for (const m of messages) await sendChatMessage(ctx, sender, primary.twitchUserId, m);
}
