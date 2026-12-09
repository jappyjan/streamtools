import { query, mutation, internalQuery, internalMutation } from "./_generated/server";
import { v, ConvexError } from "convex/values";
import { getAuthUserId } from "@convex-dev/auth/server";
import type { MutationCtx, QueryCtx } from "./_generated/server";
import { findWidget, toClient, sanitizeForOverlay, mergeBotConfig } from "./lib/widgets";

async function requireUser(ctx: QueryCtx) {
  const userId = await getAuthUserId(ctx);
  if (!userId) throw new ConvexError("Not signed in");
  return userId;
}

async function requireOwnedWidget(ctx: QueryCtx | MutationCtx, id: string) {
  const userId = await requireUser(ctx);
  const widget = await findWidget(ctx, id);
  if (!widget || widget.userId !== userId) throw new ConvexError("Widget not found");
  return widget;
}

export const list = query({
  args: {},
  handler: async (ctx) => {
    const userId = await getAuthUserId(ctx);
    if (!userId) return [];
    const widgets = await ctx.db.query("widgets").withIndex("by_user", (q) => q.eq("userId", userId)).collect();
    return widgets.sort((a, b) => b.createdAt - a.createdAt).map(toClient);
  },
});

/** Owner-only read used by the editor pages. Returns null if missing or not owned. */
export const get = query({
  args: { id: v.string() },
  handler: async (ctx, { id }) => {
    const userId = await getAuthUserId(ctx);
    if (!userId) return null;
    const widget = await findWidget(ctx, id);
    if (!widget || widget.userId !== userId) return null;
    return toClient(widget);
  },
});

/** Public read for the OBS overlay page (no auth). Secrets are stripped. */
export const getPublic = query({
  args: { id: v.string() },
  handler: async (ctx, { id }) => {
    const widget = await findWidget(ctx, id);
    if (!widget) return null;
    let config = sanitizeForOverlay(widget.config);
    if (widget.type === "chat" && !config?.channel) {
      const settings = await ctx.db.query("userSettings").withIndex("by_user", (q) => q.eq("userId", widget.userId)).unique();
      if (settings?.twitchUsername) config = { ...config, channel: settings.twitchUsername };
    }
    return { id: widget._id as string, type: widget.type, config, user_id: widget.userId as string };
  },
});

export const create = mutation({
  args: { name: v.string(), type: v.string(), config: v.any() },
  handler: async (ctx, args) => {
    const userId = await requireUser(ctx);
    const now = Date.now();
    const id = await ctx.db.insert("widgets", { userId, ...args, createdAt: now, updatedAt: now });
    return id as string;
  },
});

export const update = mutation({
  args: { id: v.string(), name: v.optional(v.string()), config: v.optional(v.any()) },
  handler: async (ctx, { id, name, config }) => {
    const widget = await requireOwnedWidget(ctx, id);
    const patch: Record<string, any> = { updatedAt: Date.now() };
    if (name !== undefined) patch.name = name;
    if (config !== undefined) {
      const next = widget.type === "bot" ? mergeBotConfig(config, widget.config) : config;
      patch.config = next;
      patch.controlSecret = typeof next?.webhookControlSecret === "string" && next.webhookControlSecret ? next.webhookControlSecret : undefined;
    }
    await ctx.db.patch(widget._id, patch);
  },
});

export const remove = mutation({
  args: { id: v.string() },
  handler: async (ctx, { id }) => {
    const widget = await requireOwnedWidget(ctx, id);
    const alerts = await ctx.db.query("testAlerts").withIndex("by_widget", (q) => q.eq("widgetId", widget._id)).collect();
    for (const a of alerts) await ctx.db.delete(a._id);
    await ctx.db.delete(widget._id);
  },
});

// ---- internal helpers for actions ----

export const getInternal = internalQuery({
  args: { id: v.string() },
  handler: async (ctx, { id }) => await findWidget(ctx, id),
});

export const getByControlSecret = internalQuery({
  args: { secret: v.string() },
  handler: async (ctx, { secret }) =>
    await ctx.db.query("widgets").withIndex("by_controlSecret", (q) => q.eq("controlSecret", secret)).first(),
});

export const listBots = internalQuery({
  args: {},
  handler: async (ctx) => await ctx.db.query("widgets").withIndex("by_type", (q) => q.eq("type", "bot")).collect(),
});

/** Shallow-merge keys into a widget's config. */
export const patchConfig = internalMutation({
  args: { id: v.id("widgets"), patch: v.any() },
  handler: async (ctx, { id, patch }) => {
    const widget = await ctx.db.get(id);
    if (!widget) return;
    await ctx.db.patch(id, { config: { ...widget.config, ...patch }, updatedAt: Date.now() });
  },
});
