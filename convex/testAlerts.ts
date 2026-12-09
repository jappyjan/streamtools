import { query, mutation } from "./_generated/server";
import { v, ConvexError } from "convex/values";
import { getAuthUserId } from "@convex-dev/auth/server";
import { findWidget } from "./lib/widgets";

/** Editor's "Test on Overlay": the live overlay picks this up via `latest`. */
export const send = mutation({
  args: { widgetId: v.string(), payload: v.any() },
  handler: async (ctx, { widgetId, payload }) => {
    const userId = await getAuthUserId(ctx);
    const widget = await findWidget(ctx, widgetId);
    if (!userId || !widget || widget.userId !== userId) throw new ConvexError("Widget not found");
    const old = await ctx.db.query("testAlerts").withIndex("by_widget", (q) => q.eq("widgetId", widget._id)).collect();
    for (const a of old) await ctx.db.delete(a._id);
    await ctx.db.insert("testAlerts", { widgetId: widget._id, payload });
  },
});

export const latest = query({
  args: { widgetId: v.string() },
  handler: async (ctx, { widgetId }) => {
    const widget = await findWidget(ctx, widgetId);
    if (!widget) return null;
    const alert = await ctx.db
      .query("testAlerts")
      .withIndex("by_widget", (q) => q.eq("widgetId", widget._id))
      .order("desc")
      .first();
    return alert ? { id: alert._id as string, createdAt: alert._creationTime, payload: alert.payload } : null;
  },
});
